# Low-Cost Pet Presenter Implementation

Use this reference when building the local/programmatic version of a study explainer video.

## Cost Model

Outside-cost components:

- Hosted TTS: provider dependent.
- Hosted STT/timestamp alignment: provider dependent.
- AI video transitions: optional. Seedance 1.0 Lite 720p 5-second jobs were observed at `$0.18` each in Adam's fal UI.
- Local ffmpeg/Remotion rendering: `$0`.
- Codex pet overlay: `$0`.
- Local GIF/media pack overlay: `$0`.
- Image generation: treat as covered by Adam's Codex subscription in Adam's workflow; for open-source users, document their own image generation cost or use sample assets.

Seedance cost formula:

```text
seedance_jobs = opening_loop ? 1 : 0
seedance_jobs += transitions_enabled ? max(0, slide_count - 1) : 0
seedance_cost = seedance_jobs * seedance_unit_cost
```

Low-cost mode should usually set `seedance_jobs = 0`.

## Pet Atlas

Codex pets live under:

```text
${CODEX_HOME:-$HOME/.codex}/pets/<pet-id>/
  pet.json
  spritesheet.png or spritesheet.webp
```

`pet.json` points to the spritesheet:

```json
{
  "id": "clawd",
  "displayName": "Clawd",
  "spritesheetPath": "spritesheet.png"
}
```

Atlas geometry:

- 8 columns
- 9 rows
- cell size `192x208`
- transparent RGBA cells

Rows:

| Row | State | Frames | Use |
|---:|---|---:|---|
| 0 | `idle` | 6 | default presenter breathing/blinking |
| 1 | `running-right` | 8 | rightward slide push/transition |
| 2 | `running-left` | 8 | leftward slide push/transition |
| 3 | `waving` | 4 | intro, greeting, section open |
| 4 | `jumping` | 5 | emphasis, reveal, punchline |
| 5 | `failed` | 8 | wrong answer, misconception |
| 6 | `waiting` | 6 | suspense/loading |
| 7 | `running` | 6 | generic motion |
| 8 | `review` | 6 | reading, thinking, dense explanation |

## Programmatic Motion

Use local ffmpeg, Remotion, canvas, or Pillow-generated frames for:

- pan and zoom
- horizontal push
- wipe
- snap zoom
- shake
- bounce
- freeze-frame
- caption reveal
- split-screen comparison
- pet running across the foreground while the slide changes behind it

Recommended transition pattern:

1. Last 0.5-0.8s of slide A: pet switches to `running-right`.
2. Background pushes from slide A to slide B.
3. First 0.3s of slide B: pet lands, then switches to `idle` or `review`.

## Local TTS

Default no-outside-cost model:

- Kokoro 82M.

Requirements:

- Generate narration from the same script that the renderer uses.
- Save `voice.wav` or `voice.mp3` in the work folder.
- Save the exact script text beside the audio.
- Demos should use generated TTS, not manual voiceover.

## Local STT

Default no-outside-cost model:

- `nvidia/parakeet-tdt-0.6b-v3`

Fallback:

- `nvidia/parakeet-tdt-0.6b-v2` for English-only stable runs.

NeMo usage shape:

```python
import nemo.collections.asr as nemo_asr

asr_model = nemo_asr.models.ASRModel.from_pretrained(
    model_name="nvidia/parakeet-tdt-0.6b-v3"
)
output = asr_model.transcribe(["voice.wav"], timestamps=True)
word_timestamps = output[0].timestamp["word"]
```

Save:

- raw transcript JSON
- normalized word timestamps
- slide alignment JSON

## GIF And Meme Media

Default to local packs:

```text
assets/memes/
assets/gifs/
```

Each asset should include provenance notes when possible:

```json
{
  "file": "confused-computer.gif",
  "source": "user-provided",
  "license": "user responsibility",
  "tags": ["confused", "computer", "debugging"]
}
```

Hosted adapters are optional:

- `gifgrep` for CLI search across providers
- Giphy
- Tenor
- Klipy

Do not make hosted GIF providers mandatory in an open-source skill. They introduce API keys, terms, and rights questions.
