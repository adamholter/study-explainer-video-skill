# Audio + transitions workflow (fal.ai)

All three endpoints used by `scripts/build-video.cjs`. Auth: `Authorization: Key $FAL_KEY`. The script bakes a default key and respects `$FAL_KEY` env override.

## 1. Gemini 3.1 Flash TTS

`POST https://fal.run/fal-ai/gemini-3.1-flash-tts`

```json
{
  "prompt": "<full VO script — all slide say lines joined>",
  "voice": "Iapetus",
  "output_format": "mp3",
  "temperature": 0.9
}
```

Response → `result.audio.url` (fal CDN, hand directly to STT — don't re-download/re-upload).

**Voice**: `Iapetus` is the default for Adam. Don't change unless asked. Other Gemini voices exist but the brand voice is Iapetus.

**Emotion cues**: inline tags like `[short pause]`, `[laughing]`, `[whispering]`. Use rarely. The model overuses them if you sprinkle them throughout — one per script max, only when the post explicitly calls for it.

**Length**: no hard cap encountered. The Exa test ran 46s VO (~110 words) with no truncation.

## 2. ElevenLabs Scribe V2 (word-level STT)

`POST https://fal.run/fal-ai/elevenlabs/speech-to-text/scribe-v2`

```json
{
  "audio_url": "<fal URL from TTS step>",
  "language_code": "eng",
  "tag_audio_events": false,
  "diarize": false
}
```

Response → `result.words` array. Each word: `{ text, start, end, type }`. Filter `type === "word"` (skips punctuation/spacing entries).

The build script does fuzzy first-3-word matching to locate each slide's `say` text in the word stream, with a cursor advance to prevent backtracking. Falls back to proportional duration if a slide can't be located.

## 3. Seedance 1.0 Lite (image-to-video loop + transitions)

`POST https://fal.run/fal-ai/bytedance/seedance/v1/lite/image-to-video`

This is the default automated animation model for both the opening loop and all inter-slide transitions. Do not substitute other video models unless Adam explicitly asks.

```json
{
  "prompt": "Seamless smooth video transition animation between two slides. Subtle camera move, no text or new objects.",
  "image_url": "data:image/png;base64,<slide_i>",
  "end_image_url": "data:image/png;base64,<slide_{i+1}>",
  "aspect_ratio": "auto",
  "resolution": "720p",
  "num_frames": 29
}
```

Response → `result.video.url`.

**Frame rate gotcha**: Seedance returns 29 frames at native ~24fps (1.21s). For smoother feel we want 1.8125s playback. The script uses `ffmpeg -r 16 -i input.mp4` — `-r` BEFORE `-i` is an INPUT fps override, reinterpreting the 29 frames as 16fps so they span 29/16 = 1.8125s. Then re-encode to 30fps for concat compatibility.

**Parallelism**: 1 opening loop + 7 transitions for an 8-slide deck, all kicked off via `Promise.all`. Wall time ~30–50s (limited by the slowest one, not the sum).

**Data URLs** are used so we don't have to upload PNGs to fal storage first. fal accepts base64 data URLs in `image_url` / `end_image_url`.

**Model policy**:

- Opening loop: Seedance 1.0 Lite with slide 1 as both `image_url` and `end_image_url`.
- Inter-slide transitions: Seedance 1.0 Lite with slide N as `image_url` and slide N+1 as `end_image_url`.
- Resolution: 720p.
- Frames: 29.
- Ignore model names from one-off manual examples unless Adam explicitly asks to use them.

## 4. Optional: fal hosted ffmpeg API

Not currently used — local ffmpeg (homebrew) is faster for this workload because the assets are already on the local disk. If we ever need to compose remotely (e.g. running headless on a server with no ffmpeg), fal has an ffmpeg-API endpoint family. Stay on local ffmpeg for now.

## Parallelism design

```
              ┌── TTS ──→ STT ──→ alignment ──┐
slides ready ─┤                                ├── compose (ffmpeg)
              └── Seedance ×8 (loop + transitions) ─────┘
```

`Promise.all([trackAudio, trackTransitions])` in `main()`. The slowest of the two tracks dominates wall time. Compose is fast (~5s) once both finish.
