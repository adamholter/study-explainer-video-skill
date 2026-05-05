---
name: study-explainer-video
description: Create short study-friendly explainer videos from a topic, question, notes, article, or syllabus using Codex-written scripts, liberal image generation, universal TTS/STT alignment, Codex pet presenters, optional meme/GIF overlays, programmatic or Seedance transitions, and MP4 assembly. Use when Adam asks for a Codex-made educational video, study video, illustrated explainer, low-cost video mode, MS Paint-style explainer, pet-presented video, or a video like the screenshot with simple recurring characters and generated visuals.
user_invocable: true
---

# Study Explainer Video

Create a short illustrated explainer video that helps Adam study or understand a topic. The target is a simple, memorable YouTube/TikTok-style education video: generated visual metaphors, a Codex pet presenter, clear narration, timestamp alignment, and enough motion polish to feel alive without always paying for AI video.

## Default Output

- Final video: `~/Downloads/<slug>-study-explainer.mp4`
- Work folder: `/tmp/study-explainer-<slug>/`
- Format: 16:9 by default for YouTube-style study videos; use 9:16 only if Adam asks for Shorts/TikTok/Reels
- Length: 60-120 seconds unless Adam gives another target
- Voice: TTS is required even for demos; do not use silent videos as demos
- Alignment: STT with timestamps is required even for demos when the output is meant to validate the workflow
- Renderer: use either the existing `linkedin-video-codex` builder for Seedance mode, or a local ffmpeg/Remotion renderer for low-cost pet-presenter mode

## Cost Modes

Always choose and report a cost mode before rendering.

### Low-Cost Pet Presenter Mode

Default for demos, prototypes, and open-source examples.

- Use image generation liberally for slides, cutaways, title cards, meme panels, fake diagrams, and reaction frames.
- Use TTS and STT for narration and timestamps.
- Use local/programmatic transitions: pan, zoom, wipe, push, snap zoom, bounce, split-screen, paper slide, freeze-frame, shake, and caption reveals.
- Use the user's Codex pet as an animated presenter over the generated images.
- Use pet animation to make transitions feel alive: run right during slide pushes, wave before a new section, review/idle during dense explanation, failed/dizzy for wrong-answer reveals, and jumping for punchlines.
- Avoid AI image-to-video calls unless Adam asks for fancy mode.
- Outside cost target: TTS + STT only. If local TTS/STT are configured, outside cost can be zero.

### Fancy Seedance Mode

Use when Adam asks for the LinkedIn-style video pipeline, generated video transitions, or a polished social-video pass.

- Use the existing `linkedin-video-codex` plan format and builder.
- Generate one finished image per beat.
- Use Seedance 1.0 Lite for the opening loop and each inter-slide transition.
- Measure cost explicitly: Seedance jobs = `1 + (slide_count - 1)` unless transitions are disabled. At 720p / 5 seconds / 29 frames, use the currently observed fal price of `$0.18` per Seedance job unless live pricing says otherwise.
- Report TTS/STT costs separately when available.

### Absolute Zero Outside-Cost Mode

Use only when Adam asks for no external spend or when preparing open-source demos that should run without hosted paid APIs.

- TTS: use local Kokoro 82M as the default small voice model. If not installed, document the setup step instead of silently switching to paid TTS.
- STT: use local NVIDIA Parakeet for timestamp alignment. Prefer `nvidia/parakeet-tdt-0.6b-v3` for current multilingual 600M timestamp-capable ASR. Use `nvidia/parakeet-tdt-0.6b-v2` as an English-only stable fallback.
- Use NeMo timestamp transcription (`timestamps=True`) and consume word-level timestamps when available.
- Rendering, transitions, pet overlay, GIF overlays, captions, and composition are local ffmpeg/Remotion work.
- Image generation can still be used liberally when covered by the user's Codex subscription; for fully offline open-source demos, use provided image assets or local static examples.

## Workflow

1. **Clarify the learning goal only if needed.** If Adam gives a topic or question, proceed. If the topic is broad, choose a focused explainer question and state it briefly.
2. **Research or read source material.** For current factual claims, browse or inspect provided source files. For stable historical/scientific concepts, use reliable sources when uncertainty matters.
3. **Write a study script.** Build a short sequence of beats:
   - Hook: a concrete question or surprising constraint.
   - Setup: define the terms without textbook fog.
   - Mechanism: show how the thing works.
   - Example: make it concrete.
   - Memory hook: one simple phrase, comparison, or visual summary.
4. **Storyboard 6-10 visual beats.** Each beat should have one image prompt and one spoken line. Prefer fewer, stronger images over a dense slide deck.
5. **Generate finished key images liberally.** Use Codex image generation for the main slide frames and for useful extra inserts: reaction panels, diagram variants, wrong-answer frames, title cards, prop closeups, and meme-like cutaways. Image generation is part of the normal workflow, not a scarce resource, unless Adam explicitly sets a limit.
6. **Add a Codex pet presenter.** Find the active/default pet under `${CODEX_HOME:-$HOME/.codex}/pets/<pet>/pet.json`. Use `spritesheetPath` to locate the atlas. Codex pet atlases are 8 columns by 9 rows of 192x208 cells. Common rows:
   - `idle`: row 0, 6 frames
   - `running-right`: row 1, 8 frames
   - `running-left`: row 2, 8 frames
   - `waving`: row 3, 4 frames
   - `jumping`: row 4, 5 frames
   - `failed`: row 5, 8 frames
   - `waiting`: row 6, 6 frames
   - `running`: row 7, 6 frames
   - `review`: row 8, 6 frames
7. **Animate pet and transitions locally.** Superimpose the pet on generated images. Use row choice as direction:
   - intro: `waving`
   - explaining: `idle` or `review`
   - slide transition to the right: `running-right`
   - slide transition to the left: `running-left`
   - emphasis/punchline: `jumping`
   - misconception or failure: `failed`
   - loading/anticipation: `waiting`
8. **Generate narration with TTS.** TTS is universal: demos must have generated narration. Do not use a manual voiceover or silent placeholder unless Adam explicitly asks.
9. **Run STT/timestamp alignment.** STT is universal for workflow demos: align words or segments back to the generated narration so slides, captions, and pet reactions can sync.
10. **Assemble audio and video.** For Fancy Seedance Mode, use the existing `linkedin-video-codex` plan format:

```json
{
  "voice": "Iapetus",
  "title": "short title",
  "slides": [
    { "png": "/tmp/study-explainer-topic/slide_01.png", "say": "spoken line for slide 1" }
  ]
}
```

Then render:

```bash
node ~/.codex/skills/linkedin-video-codex/scripts/build-video.cjs \
  --plan /tmp/study-explainer-topic/plan.json \
  --out ~/Downloads/topic-study-explainer.mp4 \
  --keep-work
```

For Low-Cost Pet Presenter Mode, render with local ffmpeg or Remotion:

- Build each slide/cutaway as an image layer.
- Create camera and transition motion programmatically.
- Crop pet frames from the atlas and overlay them with alpha.
- Use timestamp alignment to place slide changes, pet reactions, captions, and cutaways.
- If using GIFs or memes, prefer local media packs. Optional provider adapters like `gifgrep`, Giphy, Tenor, or Klipy must be opt-in because provider terms, API keys, and content rights vary.

11. **Write a cost report.** Save `cost-report.json` in the work folder. Include image generation count, TTS/STT provider, AI video jobs, Seedance unit price if used, local render cost, and estimated total.
12. **QA before delivery.** Use `ffprobe` for duration/stream checks. When practical, sample frames or preview playback to catch blank frames, unreadable text, bad cropping, silent audio, or mismatched timing.

## Visual Style

Match the spirit of the screenshot: intentionally simple, hand-drawn education animation rather than glossy AI cinema.

- White or off-white background.
- Black linework, simple shapes, sparse color.
- Recurring doodle narrator or topic mascot when useful.
- Big clear props: food, tools, maps, bones, arrows, timers, diagrams.
- Minimal visible text, ideally one title or label per image.
- Keep compositions readable on mobile.
- Prefer memorable visual analogy over literal encyclopedia illustration.
- Avoid corporate gradient decks, dark sci-fi visuals, tiny charts, photoreal people, and text-heavy slides.

For MS Paint-style requests:

- Use plain white background, jagged mouse-drawn black lines, bucket-fill colors, awkward arrows, simple props, and sparse caption text.
- Keep it intentionally crude, but still readable.
- Do not imitate a specific living creator's exact style. Capture broad traits such as crude educational doodles, deadpan framing, and low-budget visual jokes.

## Script Style

- Direct, curious, and specific.
- Explain the causal chain, not just facts.
- Use short sentences that sound natural when spoken.
- Put dates, numbers, and names in narration only when they help the learner remember.
- Include a final recap that can fit in one sentence.
- Avoid fake certainty. If historians/scientists disagree, say what is known and what is inferred.

## Study Features

When useful, add one or more of these:

- A closing "remember it like this" line.
- A quick compare/contrast table as a generated diagram.
- A three-step mental model.
- A mini quiz question at the end, with the answer revealed after a pause.
- A work folder note file with sources and the final script.

## Asset Strategy

- Use generated images for concept scenes and recurring character art.
- Use generated images liberally; do not ration them in normal Codex-subscribed workflows.
- Use real screenshots, paper figures, or official diagrams for factual interfaces, charts, or source documents.
- Use Codex pet spritesheets for the presenter whenever available.
- Use local GIF/meme packs for reusable reaction beats. Hosted meme/GIF search is optional and should be documented as provider-dependent.
- For source-heavy topics, save `sources.md` in the work folder with links and one-line relevance notes.
- If Adam provides a style image, screenshot, or generated mockup, treat it as the target style, not loose inspiration.

## Local TTS/STT Setup Notes

Use these for open-source or no-outside-cost runs. Do not make a network call when Adam requested absolute zero outside cost.

For concrete renderer notes, pet row mappings, cost formulas, and local media-pack guidance, read `references/low-cost-pet-presenter.md`.

For pet position planning, bounding-box metadata, and motion QA, read `references/pet-placement.md`.

For visual style defaults, read `styles/ms-paint.md`. Use `styles/editorial-ink.md` only when Adam asks for a cleaner/polished social-video look.

### Kokoro 82M TTS

- Default local TTS target: Kokoro 82M.
- Use it to generate narration WAV/MP3 locally.
- Cache model files in a documented local model directory.
- If the model is missing, stop and provide the install command/path expected by the local runner.

### NVIDIA Parakeet STT

- Default local timestamp STT target: `nvidia/parakeet-tdt-0.6b-v3`.
- English-only stable fallback: `nvidia/parakeet-tdt-0.6b-v2`.
- Use NVIDIA NeMo ASR with `timestamps=True`.
- Consume `output[0].timestamp["word"]` when available; fall back to segment timestamps if word timestamps are missing.
- Save raw STT output and normalized alignment JSON in the work folder for debugging.

## Fallbacks

- If image generation is unavailable, create simple SVG/HTML frames or Remotion scenes in the same hand-drawn style, but report that image generation was skipped.
- If fal/video transitions fail, render a clean narrated slideshow with ffmpeg instead of stopping.
- If TTS fails, produce the script, storyboard, and image frames, then clearly report the blocker and remaining render command.
- If STT fails, render the video only if exact timing can be derived from known TTS segment durations; otherwise stop and report the alignment blocker.

## Hard Rules

- Do not ask Adam to manually stitch the video together.
- Do not make silent demos. TTS and STT should be part of the video workflow even for demos.
- Do not skip image generation in normal runs just to save effort; use it generously for better teaching visuals.
- Do not hide costs. Always produce or update a cost report.
- Do not use corporate background music by default for crude/MS Paint educational explainers. Prefer dry narration, sparse sound effects, or no music.
- Do not use generic stock-like AI visuals for the main educational scenes.
- Do not call the video done without checking the MP4 exists and has audio/video streams.
- Do not invent factual claims to make the story smoother.
- Do not overfit to the screenshot's exact topic; copy the format and learning value, not the specific ancient-food subject unless requested.
