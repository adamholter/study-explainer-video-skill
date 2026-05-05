#!/usr/bin/env node
/**
 * linkedin-video build orchestrator (v4 — Seedance 1.0 Lite transitions).
 *
 * Reads a plan.json describing slides + per-slide VO lines, produces an MP4
 * with word-aligned slide timing AND AI-generated transitions between slides.
 *
 * Usage:
 *   node build-video.cjs --plan plan.json --out ~/Downloads/<slug>.mp4 [--keep-work]
 *                        [--reuse-audio path/to/voiceover.mp3]
 *                        [--reuse-alignment path/to/alignment.json]
 *                        [--no-transitions]   (fall back to xfade if true)
 *                        [--no-music]         (debug/silent render only)
 *
 * Plan shape:
 *   {
 *     "voice": "Iapetus",
 *     "title": "...",
 *     "slides": [
 *       { "png": "/abs/path/slide_01.png", "say": "spoken text for this slide" },
 *       ...
 *     ]
 *   }
 *
 * Pipeline:
 *   1. Concat all `say` → script
 *   2. Gemini 3.1 Flash TTS (voice from plan, default Iapetus) → voiceover.mp3
 *      (skip if --reuse-audio provided)
 *   3. ElevenLabs Scribe V2 → word-level transcript → alignment per slide
 *      (skip if --reuse-alignment provided)
 *   4. AI transitions: Seedance 1.0 Lite generations IN PARALLEL,
 *      opening loop (slide_1 → slide_1) + each pair (slide_i → slide_{i+1}),
 *      29 frames at 720p.
 *      Opening loop plays at 24fps = ~1.21s. Transitions play at 16fps = ~1.81s.
 *   5. Compose: loop_1 + still_1 (hold_1) + trans_12 + still_2 (hold_2) + ... + still_8 (hold_8)
 *      where hold_i = aligned_duration_i - transition_duration (for i < N), minus the loop on slide 1.
 *      Last slide: hold = full aligned duration.
 *      Mix royalty-free background music under the voiceover, then mux audio.
 */

const fs = require('fs');
const path = require('path');
const os = require('os');
const { execSync } = require('child_process');

const FAL_KEY = process.env.FAL_KEY;

const TTS_ENDPOINT  = 'https://fal.run/fal-ai/gemini-tts';
const STT_ENDPOINT  = 'https://fal.run/fal-ai/elevenlabs/speech-to-text/scribe-v2';
const SEEDANCE_ENDPOINT = 'https://fal.run/fal-ai/bytedance/seedance/v1/lite/image-to-video';

// Seedance transition parameters
const SEEDANCE_FRAMES = 29;
const LOOP_FPS = 24;
const TRANSITION_FPS = 16;
const LOOP_DURATION = SEEDANCE_FRAMES / LOOP_FPS; // ~1.21s
const TRANSITION_DURATION = SEEDANCE_FRAMES / TRANSITION_FPS; // ~1.81s
const TARGET_MAX_DIM = 720;
const DEFAULT_MUSIC_URL = 'https://files.freemusicarchive.org/storage-freemusicarchive-org/tracks/tB4pGWPxMNsaf0SB5htUTe7WuJZYt93b8Rib44iU.mp3';
const DEFAULT_MUSIC_ATTRIBUTION = 'Music: "Upbeat Corporate" by Music for Creators, licensed under CC BY 4.0 via Free Music Archive.';
const DEFAULT_MUSIC_GAIN = 0.38;

// ---------- helpers ----------

function parseArgs() {
  const args = process.argv.slice(2);
  const out = {
    plan: null, out: null, keepWork: false,
    reuseAudio: null, reuseAlignment: null,
    noTransitions: false,
    noMusic: false,
  };
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--plan') out.plan = args[++i];
    else if (args[i] === '--out') out.out = args[++i];
    else if (args[i] === '--keep-work') out.keepWork = true;
    else if (args[i] === '--reuse-audio') out.reuseAudio = args[++i];
    else if (args[i] === '--reuse-alignment') out.reuseAlignment = args[++i];
    else if (args[i] === '--no-transitions') out.noTransitions = true;
    else if (args[i] === '--no-music') out.noMusic = true;
  }
  if (!out.plan || !out.out) {
    console.error('Usage: build-video.cjs --plan plan.json --out output.mp4');
    process.exit(1);
  }
  return out;
}

function normalizeWord(s) {
  return (s || '')
    .toLowerCase()
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[^a-z0-9]/g, '');
}

function ffprobeAudioDuration(file) {
  return parseFloat(execSync(
    `ffprobe -v quiet -of csv=p=0 -show_entries format=duration "${file}"`
  ).toString().trim());
}

function ffprobeImageDims(file) {
  const out = execSync(
    `ffprobe -v quiet -of csv=p=0 -show_entries stream=width,height "${file}"`
  ).toString().trim();
  const [w, h] = out.split(',').map(Number);
  return { w, h };
}

function transitionDimsForImage(file) {
  const { w, h } = ffprobeImageDims(file);
  const scale = TARGET_MAX_DIM / Math.max(w, h);
  const even = n => Math.max(2, Math.round(n / 2) * 2);
  return { w: even(w * scale), h: even(h * scale) };
}

async function falFetch(url, body) {
  if (!FAL_KEY) {
    throw new Error('FAL_KEY is required for hosted TTS/STT/Seedance mode. Use local Kokoro/Parakeet mode for zero outside-cost renders.');
  }
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Authorization': `Key ${FAL_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const t = await res.text();
    throw new Error(`fal ${res.status} (${url.slice(-40)}): ${t.slice(0, 400)}`);
  }
  return res.json();
}

async function downloadTo(url, outPath) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`download ${res.status} ${url}`);
  fs.writeFileSync(outPath, Buffer.from(await res.arrayBuffer()));
}

async function prepareAudioForMux(voicePath, workDir, noMusic) {
  if (noMusic) return voicePath;

  const musicPath = path.join(workDir, 'background-music.mp3');
  const mixedPath = path.join(workDir, 'mixed-audio.m4a');
  console.error(`[music] downloading royalty-free background track`);
  await downloadTo(DEFAULT_MUSIC_URL, musicPath);
  fs.writeFileSync(path.join(workDir, 'music-attribution.txt'), `${DEFAULT_MUSIC_ATTRIBUTION}\n`);

  const dur = ffprobeAudioDuration(voicePath);
  console.error(`[music] mixing background music under voiceover`);
  execSync(
    [
      'ffmpeg', '-y',
      '-i', `"${voicePath}"`,
      '-i', `"${musicPath}"`,
      '-filter_complex',
      `"[0:a]pan=stereo|c0=c0|c1=c0,volume=1.0[voice];` +
        `[1:a]atrim=0:${dur.toFixed(3)},asetpts=PTS-STARTPTS,aformat=channel_layouts=stereo,` +
        `afade=t=in:st=0:d=0.5,afade=t=out:st=${Math.max(0, dur - 2.28).toFixed(3)}:d=2.28,` +
        `volume=${DEFAULT_MUSIC_GAIN}[music];` +
        `[voice][music]amix=inputs=2:duration=first:dropout_transition=0:normalize=0,` +
        `alimiter=limit=0.94,aresample=48000[mix]"`,
      '-map', '"[mix]"',
      '-c:a', 'aac',
      '-b:a', '192k',
      `"${mixedPath}"`,
    ].join(' '),
    { stdio: ['ignore', 'ignore', 'inherit'] }
  );
  return mixedPath;
}

function pngToDataUrl(filePath) {
  const b64 = fs.readFileSync(filePath).toString('base64');
  return `data:image/png;base64,${b64}`;
}

function normalizeSlideForTransition(pngPath, outPath, dims) {
  const cmd = [
    'ffmpeg', '-y',
    '-i', `"${pngPath}"`,
    '-vf', `"scale=${dims.w}:${dims.h}:force_original_aspect_ratio=decrease,pad=${dims.w}:${dims.h}:(ow-iw)/2:(oh-ih)/2:color=#f5f3ee,setsar=1"`,
    '-frames:v', '1',
    `"${outPath}"`,
  ].join(' ');
  execSync(cmd, { stdio: ['ignore', 'ignore', 'ignore'] });
}

// ---------- step 1: TTS ----------

async function generateVO(script, voice, outPath) {
  console.error(`[tts] voice=${voice}, ${script.length} chars`);
  const result = await falFetch(TTS_ENDPOINT, {
    prompt: script,
    voice: voice || 'Iapetus',
    model: 'gemini-2.5-flash-tts',
    style_instructions: 'Read as an energetic, conversational LinkedIn video voiceover. Keep it clear, upbeat, and natural, with a brisk but intelligible pace.',
  });
  const audioUrl = result.audio?.url;
  if (!audioUrl) throw new Error(`no audio url: ${JSON.stringify(result).slice(0, 300)}`);
  await downloadTo(audioUrl, outPath);
  const dur = ffprobeAudioDuration(outPath);
  console.error(`[tts] saved ${dur.toFixed(2)}s → ${outPath}`);
  return { localPath: outPath, sourceUrl: audioUrl, durationSec: dur };
}

// ---------- step 2: STT ----------

async function transcribeWords(audioUrl) {
  console.error(`[stt] transcribing`);
  const result = await falFetch(STT_ENDPOINT, {
    audio_url: audioUrl,
    language_code: 'eng',
    tag_audio_events: false,
    diarize: false,
  });
  const words = (result.words || []).filter(w => w.type === 'word');
  console.error(`[stt] ${words.length} words`);
  return words;
}

// ---------- step 3: alignment ----------

function alignSlidesToWords(slides, words, totalAudioDur) {
  const stream = words.map(w => ({ ...w, _norm: normalizeWord(w.text) }));
  let cursor = 0;
  const aligned = [];
  let unmatched = 0;

  for (let s = 0; s < slides.length; s++) {
    const sayWords = slides[s].say.split(/\s+/).map(normalizeWord).filter(Boolean);
    if (sayWords.length === 0) {
      aligned.push({ ...slides[s], startSec: null, endSec: null });
      continue;
    }
    let matchStart = -1;
    for (let i = cursor; i < stream.length; i++) {
      if (stream[i]._norm === sayWords[0]) {
        let okCount = 0;
        const checkLen = Math.min(sayWords.length, 4);
        for (let k = 0; k < checkLen && (i + k) < stream.length; k++) {
          if (stream[i + k]._norm === sayWords[k]) okCount++;
        }
        if (okCount >= Math.max(2, Math.ceil(checkLen * 0.6))) { matchStart = i; break; }
      }
    }
    if (matchStart < 0) {
      console.error(`[align] slide ${s + 1}: fallback (no match for "${slides[s].say.slice(0, 40)}")`);
      unmatched++;
      const startSec = stream[cursor]?.start ?? 0;
      const endIdx = Math.min(cursor + sayWords.length, stream.length - 1);
      const endSec = stream[endIdx]?.end ?? totalAudioDur;
      aligned.push({ ...slides[s], startSec, endSec, fallback: true });
      cursor = endIdx + 1;
      continue;
    }
    const startSec = stream[matchStart].start;
    let endIdx = matchStart;
    for (let k = 0; k < sayWords.length && (matchStart + k) < stream.length; k++) {
      if (stream[matchStart + k]._norm === sayWords[k]) endIdx = matchStart + k;
    }
    aligned.push({ ...slides[s], startSec, endSec: stream[endIdx].end, matchStart, endIdx });
    cursor = endIdx + 1;
  }

  if (aligned[0]) aligned[0].startSec = 0;
  if (aligned[aligned.length - 1]) aligned[aligned.length - 1].endSec = totalAudioDur;
  for (let i = 0; i < aligned.length - 1; i++) aligned[i].endSec = aligned[i + 1].startSec;
  for (const a of aligned) a.durationSec = Math.max(0.5, a.endSec - a.startSec);
  if (unmatched > 0) console.error(`[align] ${unmatched} fallback`);
  return aligned;
}

// ---------- step 4: AI transitions (Seedance 1.0 Lite) ----------

async function generateTransitions(slides, workDir) {
  const dims = transitionDimsForImage(slides[0].png);
  console.error(`[seedance] normalizing slides for 720p transitions @ ${dims.w}x${dims.h}`);
  const transitionSlides = slides.map((s, i) => {
    const out = path.join(workDir, `transition_slide_${String(i + 1).padStart(2, '0')}.png`);
    normalizeSlideForTransition(s.png, out, dims);
    return out;
  });
  const dataUrls = transitionSlides.map(pngToDataUrl);

  async function requestSeedance(startIdx, endIdx, outName, prompt) {
    const t0 = Date.now();
    const res = await falFetch(SEEDANCE_ENDPOINT, {
      prompt,
      image_url: dataUrls[startIdx],
      end_image_url: dataUrls[endIdx],
      aspect_ratio: 'auto',
      resolution: '720p',
      num_frames: SEEDANCE_FRAMES,
    });
    const url = res.video?.url;
    if (!url) throw new Error(`no video url for ${outName}: ${JSON.stringify(res).slice(0, 200)}`);
    const out = path.join(workDir, `${outName}_raw.mp4`);
    await downloadTo(url, out);
    const elapsed = ((Date.now() - t0) / 1000).toFixed(1);
    console.error(`[seedance] ${outName} done in ${elapsed}s → ${path.basename(out)}`);
    return { raw: out, sourceUrl: url };
  }

  console.error(`[seedance] generating opening motion + ${slides.length - 1} transitions in parallel`);
  const openingLoop = requestSeedance(
    0, 0, 'loop_01',
    'Create a subtle looping motion clip from this finished illustrated LinkedIn slide. Keep the slide design, text, character, layout, and typography unchanged. Use slight camera breathing and tiny paper texture motion only. No new text, no logos, no new objects.'
  );

  const promises = [openingLoop];
  for (let i = 0; i < slides.length - 1; i++) {
    const p = (async () => {
      const result = await requestSeedance(
        i, i + 1,
        `trans_${String(i + 1).padStart(2, '0')}_${String(i + 2).padStart(2, '0')}`,
        'Seamless smooth video transition animation between two finished illustrated LinkedIn carousel slides. Preserve the exact slide text and overall style. Use a subtle page or camera transition. No new text, no logos, no new objects, no distorted typography.'
      );
      return { idx: i, ...result };
    })();
    promises.push(p);
  }
  const [loop, ...transitions] = await Promise.all(promises);
  return { loop, transitions, dims };
}

// ---------- step 5: ffmpeg compose ----------

function makeStillClip(pngPath, durationSec, outPath, dims) {
  const cmd = [
    'ffmpeg', '-y',
    '-loop', '1',
    '-t', durationSec.toFixed(3),
    '-i', `"${pngPath}"`,
    '-vf', `"scale=${dims.w}:${dims.h}:force_original_aspect_ratio=decrease,pad=${dims.w}:${dims.h}:(ow-iw)/2:(oh-ih)/2:color=#f5f3ee,setsar=1"`,
    '-r', '30',
    '-c:v', 'libx264',
    '-pix_fmt', 'yuv420p',
    '-preset', 'medium',
    '-crf', '18',
    '-an',
    `"${outPath}"`,
  ].join(' ');
  execSync(cmd, { stdio: ['ignore', 'ignore', 'ignore'] });
}

function retimeClip(inPath, outPath, dims, inputFps) {
  const cmd = [
    'ffmpeg', '-y',
    '-r', String(inputFps),                              // INPUT fps override (must be before -i)
    '-i', `"${inPath}"`,
    '-vf', `"fps=30,scale=${dims.w}:${dims.h}:force_original_aspect_ratio=decrease,pad=${dims.w}:${dims.h}:(ow-iw)/2:(oh-ih)/2:color=#f5f3ee,setsar=1"`,
    '-c:v', 'libx264',
    '-pix_fmt', 'yuv420p',
    '-preset', 'medium',
    '-crf', '18',
    '-an',
    `"${outPath}"`,
  ].join(' ');
  execSync(cmd, { stdio: ['ignore', 'ignore', 'ignore'] });
}

function composeFinal(aligned, transitionBundle, audioPath, workDir, outPath) {
  const { loop, transitions, dims } = transitionBundle;
  console.error(`[ffmpeg] composing opening loop + ${aligned.length} stills + ${transitions.length} transitions @ ${dims.w}x${dims.h}`);

  // Build still clips
  const segments = [];
  const loopOut = path.join(workDir, 'loop_01.mp4');
  retimeClip(loop.raw, loopOut, dims, LOOP_FPS);
  segments.push(loopOut);

  for (let i = 0; i < aligned.length; i++) {
    let holdDur = aligned[i].durationSec;
    if (i === 0) {
      holdDur = Math.max(0.4, holdDur - LOOP_DURATION);
    }
    if (i < aligned.length - 1 && transitions.length > 0) {
      // Transition consumes the last TRANSITION_DURATION of this slide's window
      holdDur = Math.max(0.4, holdDur - TRANSITION_DURATION);
    }
    const stillOut = path.join(workDir, `still_${String(i + 1).padStart(2, '0')}.mp4`);
    console.error(`  still ${i + 1}: hold=${holdDur.toFixed(2)}s`);
    makeStillClip(aligned[i].png, holdDur, stillOut, dims);
    segments.push(stillOut);
    if (i < aligned.length - 1 && transitions.length > 0) {
      const trans = transitions.find(t => t.idx === i);
      if (trans) {
        const retimed = path.join(workDir, `trans_${String(i + 1).padStart(2, '0')}_${String(i + 2).padStart(2, '0')}.mp4`);
        retimeClip(trans.raw, retimed, dims, TRANSITION_FPS);
        segments.push(retimed);
      }
    }
  }

  // Concat via demuxer
  const listFile = path.join(workDir, 'concat.txt');
  fs.writeFileSync(listFile, segments.map(s => `file '${s}'`).join('\n') + '\n');
  const concatOut = path.join(workDir, 'concat.mp4');
  execSync(
    `ffmpeg -y -f concat -safe 0 -i "${listFile}" -c copy "${concatOut}"`,
    { stdio: ['ignore', 'ignore', 'ignore'] }
  );

  // Mux audio. Drop -shortest so audio plays in full even if video is briefly
  // shorter (we hold the last frame). Use -fflags +shortest with a tolerance
  // by setting video duration via -t to audio duration.
  const audioDur = ffprobeAudioDuration(audioPath);
  execSync(
    `ffmpeg -y -i "${concatOut}" -i "${audioPath}" -c:v copy -c:a aac -b:a 192k -t ${audioDur.toFixed(3)} "${outPath}"`,
    { stdio: ['ignore', 'inherit', 'inherit'] }
  );
}

// xfade fallback (for --no-transitions)
function composeXfade(aligned, audioPath, workDir, outPath) {
  const dims = ffprobeImageDims(aligned[0].png);
  const xfadeDur = 0.4;
  const stills = [];
  for (let i = 0; i < aligned.length; i++) {
    const stillOut = path.join(workDir, `still_${String(i + 1).padStart(2, '0')}.mp4`);
    makeStillClip(aligned[i].png, aligned[i].durationSec, stillOut, dims);
    stills.push({ path: stillOut, dur: aligned[i].durationSec });
  }
  if (stills.length === 1) {
    execSync(`ffmpeg -y -i "${stills[0].path}" -i "${audioPath}" -c:v copy -c:a aac -shortest "${outPath}"`, { stdio: 'inherit' });
    return;
  }
  const inputs = stills.map(c => `-i "${c.path}"`).join(' ');
  let filter = '';
  let prevLabel = '[0:v]';
  let cumOffset = stills[0].dur - xfadeDur;
  for (let i = 1; i < stills.length; i++) {
    const out = i === stills.length - 1 ? '[v]' : `[v${i}]`;
    filter += `${prevLabel}[${i}:v]xfade=transition=fade:duration=${xfadeDur}:offset=${cumOffset.toFixed(3)}${out};`;
    prevLabel = out;
    cumOffset += stills[i].dur - xfadeDur;
  }
  filter = filter.replace(/;$/, '');
  const audioIdx = stills.length;
  execSync(
    `ffmpeg -y ${inputs} -i "${audioPath}" -filter_complex "${filter}" -map "[v]" -map ${audioIdx}:a -c:v libx264 -pix_fmt yuv420p -preset medium -crf 18 -c:a aac -b:a 192k -shortest "${outPath}"`,
    { stdio: 'inherit' }
  );
}

// ---------- main ----------

async function main() {
  const args = parseArgs();
  const plan = JSON.parse(fs.readFileSync(args.plan, 'utf8'));
  if (!plan.slides?.length) throw new Error('plan.slides is empty');
  for (const s of plan.slides) {
    if (!s.png || !s.say) throw new Error(`slide missing png or say: ${JSON.stringify(s)}`);
    if (!fs.existsSync(s.png)) throw new Error(`png not found: ${s.png}`);
  }

  const script = plan.slides.map(s => s.say.trim()).join(' ');
  console.error(`[plan] ${plan.slides.length} slides, ${script.split(/\s+/).length} script words`);

  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lkv2-'));
  console.error(`[work] ${workDir}`);
  fs.writeFileSync(path.join(workDir, 'script.txt'), script);

  // PARALLEL track A: TTS → STT → align
  // PARALLEL track B: Seedance opening loop + transitions for all slide pairs
  // Both kick off as soon as slides + script are ready. compose waits for both.
  const voPath = path.join(workDir, 'voiceover.mp3');

  const trackAudio = (async () => {
    let vo;
    if (args.reuseAudio && fs.existsSync(args.reuseAudio)) {
      fs.copyFileSync(args.reuseAudio, voPath);
      const dur = ffprobeAudioDuration(voPath);
      console.error(`[tts] reused ${args.reuseAudio} (${dur.toFixed(2)}s)`);
      vo = { localPath: voPath, sourceUrl: null, durationSec: dur };
    } else {
      vo = await generateVO(script, plan.voice || 'Iapetus', voPath);
    }

    let aligned;
    if (args.reuseAlignment && fs.existsSync(args.reuseAlignment)) {
      const cached = JSON.parse(fs.readFileSync(args.reuseAlignment, 'utf8'));
      aligned = cached.map((c, i) => ({
        ...c,
        png: plan.slides[i].png,
        say: plan.slides[i].say,
      }));
      console.error(`[align] reused ${args.reuseAlignment} (${aligned.length} slides)`);
    } else {
      if (!vo.sourceUrl) {
        throw new Error('cannot transcribe without fal source URL — pass --reuse-alignment if reusing audio');
      }
      const words = await transcribeWords(vo.sourceUrl);
      aligned = alignSlidesToWords(plan.slides, words, vo.durationSec);
      fs.writeFileSync(path.join(workDir, 'alignment.json'), JSON.stringify(aligned.map(a => ({
        png: path.basename(a.png),
        say: a.say,
        startSec: a.startSec,
        endSec: a.endSec,
        durationSec: a.durationSec,
        fallback: !!a.fallback,
      })), null, 2));
    }
    return { vo, aligned };
  })();

  const trackTransitions = args.noTransitions
    ? Promise.resolve(null)
    : generateTransitions(plan.slides, workDir);

  console.error(`[parallel] audio track + transitions track running concurrently`);
  const [{ vo, aligned }, transitionBundle] = await Promise.all([trackAudio, trackTransitions]);

  for (const a of aligned) {
    console.error(`  ${path.basename(a.png)}: ${a.startSec.toFixed(2)}s → ${a.endSec.toFixed(2)}s (${a.durationSec.toFixed(2)}s)${a.fallback ? ' [fallback]' : ''}`);
  }

  const muxAudioPath = await prepareAudioForMux(voPath, workDir, args.noMusic);

  // Compose
  if (args.noTransitions || !transitionBundle) {
    console.error(`[compose] xfade fallback`);
    composeXfade(aligned, muxAudioPath, workDir, args.out);
  } else {
    composeFinal(aligned, transitionBundle, muxAudioPath, workDir, args.out);
  }

  console.error(`\n✓ video → ${args.out}`);
  console.error(`  audio: ${vo.durationSec.toFixed(2)}s`);
  console.error(`  music: ${args.noMusic ? 'disabled' : DEFAULT_MUSIC_ATTRIBUTION}`);
  console.error(`  slides: ${aligned.length}`);
  if (args.keepWork) {
    console.error(`  work dir: ${workDir}`);
  } else {
    fs.rmSync(workDir, { recursive: true, force: true });
  }
}

main().catch(err => {
  console.error('FAIL:', err.message);
  if (err.stack) console.error(err.stack);
  process.exit(1);
});
