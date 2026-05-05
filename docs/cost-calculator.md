# Cost Calculator

## Inputs

```json
{
  "slideCount": 6,
  "seedanceEnabled": false,
  "openingLoop": false,
  "seedanceUnitCostUsd": 0.18,
  "ttsCostUsd": 0.0,
  "sttCostUsd": 0.0,
  "imageGenerationCostUsd": 0.0
}
```

## Formula

```text
seedanceJobs = 0
if seedanceEnabled:
  seedanceJobs += openingLoop ? 1 : 0
  seedanceJobs += max(0, slideCount - 1)

total = (seedanceJobs * seedanceUnitCostUsd)
      + ttsCostUsd
      + sttCostUsd
      + imageGenerationCostUsd
```

## Notes

- In Adam's Codex workflow, image generation is treated as subscription-covered.
- Low-cost pet-presenter mode sets `seedanceEnabled = false`.
- Absolute zero outside-cost mode uses local Kokoro 82M and Parakeet, so TTS/STT are `$0` after local setup.
