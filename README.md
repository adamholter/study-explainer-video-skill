# Study Explainer Video Skill

Open-source Codex skill for making short study/explainer videos from a script, topic, notes, paper, or article.

The core idea:

- Generate lots of simple teaching images.
- Narrate with TTS.
- Align narration with STT timestamps.
- Use a Codex pet as the on-screen presenter.
- Use local programmatic transitions by default.
- Spend on AI video transitions only when explicitly choosing fancy mode.

## Modes

### Low-Cost Pet Presenter

Default mode. Uses generated images, TTS/STT alignment, local ffmpeg/Remotion motion, optional local GIF/meme packs, and Codex pet overlays.

AI video cost: `$0`.

### Fancy Seedance

Uses the hosted fal/Seedance image-to-video transition pipeline. For `N` slides:

```text
seedance_jobs = 1 + (N - 1)
```

At the observed 720p Seedance Lite price of `$0.18/job`, a 6-slide video is about `$1.08` before TTS/STT.

### Absolute Zero Outside-Cost

Uses local Kokoro 82M for TTS and NVIDIA Parakeet for STT timestamps:

- TTS: Kokoro 82M
- STT: `nvidia/parakeet-tdt-0.6b-v3`
- English fallback: `nvidia/parakeet-tdt-0.6b-v2`

## Pet Placement

Do not blindly put the pet bottom-right. Each slide should have placement metadata:

- `importantBoxes`: title, labels, main subject, captions
- `avoidBoxes`: no-cover regions
- `positions`: safe pet positions
- `motion`: enter, run-through, reaction, settle

See [`references/pet-placement.md`](references/pet-placement.md).

## Styles

Default style: [`styles/ms-paint.md`](styles/ms-paint.md).

Other style: [`styles/editorial-ink.md`](styles/editorial-ink.md).

## Frontend

The static explainer frontend lives in [`frontend/`](frontend/). Open `frontend/index.html` in a browser.

## Security

No API keys are included. Hosted fal mode requires:

```sh
export FAL_KEY="..."
```

Zero outside-cost mode should not call hosted APIs.
