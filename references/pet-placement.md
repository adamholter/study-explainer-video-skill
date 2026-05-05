# Pet Placement And Motion Planning

Pet placement is authored per image. Do not blindly place the pet bottom-right. Inspect each generated image, mark the important visual regions, then choose one or more pet positions that avoid covering text, faces, arrows, labels, and the main subject.

## Coordinate System

Use final rendered video coordinates, usually `1280x720` for 16:9.

Bounding boxes use:

```json
{ "x": 0, "y": 0, "w": 320, "h": 180 }
```

Positions use:

```json
{ "x": 860, "y": 292, "scale": 2.0, "state": "review" }
```

`x` and `y` are the top-left corner of the rendered pet sprite after scaling. Codex pet cells are `192x208`, so a `scale` of `2.0` produces a `384x416` overlay.

## Required Per-Slide Metadata

Create `pet-placement.json` in the work folder:

```json
{
  "canvas": { "w": 1280, "h": 720 },
  "pet": {
    "atlas": "${CODEX_HOME}/pets/clawd/spritesheet.png",
    "cell": { "w": 192, "h": 208 },
    "defaultScale": 2
  },
  "slides": [
    {
      "id": "slide_01",
      "image": "slides/slide_01.png",
      "importantBoxes": [
        { "label": "title", "x": 20, "y": 20, "w": 1240, "h": 130 }
      ],
      "avoidBoxes": [
        { "label": "main subject", "x": 320, "y": 170, "w": 520, "h": 390 }
      ],
      "positions": [
        {
          "label": "presenter-right",
          "x": 880,
          "y": 295,
          "scale": 1.85,
          "state": "review",
          "reason": "Uses right whitespace without covering title or main object."
        }
      ],
      "motion": [
        {
          "type": "enter",
          "state": "running-right",
          "from": { "x": -240, "y": 300 },
          "to": { "x": 880, "y": 295 },
          "durationSec": 0.7
        }
      ]
    }
  ]
}
```

## Placement Rules

- Avoid title text unless the pet is intentionally interacting with the title.
- Avoid generated labels and captions. If a caption must appear, reserve a caption band and keep the pet outside it.
- Avoid covering faces, tools, arrows, and the main explanatory object.
- Prefer placing the pet near the thing it is reacting to, not detached in a random corner.
- Use multiple positions within a slide when the pet has a job: enter, point, react, move away.
- Keep the pet fully in frame unless a run-through transition intentionally starts off-screen.
- If no safe full-size position exists, reduce scale before covering content.
- If the slide is already packed, use the pet only during the transition or as a tiny corner reaction.

## Movement Patterns

Use pet rows as motion language:

- `waving`: intro, greeting, section open.
- `review`: reading or explaining dense content.
- `idle`: neutral presenter hold.
- `running-right`: rightward slide push, entering a new idea.
- `running-left`: leftward slide push.
- `jumping`: reveal, punchline, strong emphasis.
- `failed`: misconception, bad example, broken tool call.
- `waiting`: suspense or "thinking".

Recommended slide push:

1. Pet starts near the current slide's safe position.
2. Pet switches to `running-right` and moves across the bottom or through a safe corridor.
3. Background pushes from slide A to slide B.
4. Pet lands at slide B's first safe position and switches to `review` or `idle`.

## QA

Before final render, sample at least one frame per slide and one frame per transition. Check that:

- pet does not cover readable text
- pet does not cover the main educational object
- pet motion has a clear purpose
- captions and pet do not collide
- pet scale is consistent unless a deliberate close-up is happening
