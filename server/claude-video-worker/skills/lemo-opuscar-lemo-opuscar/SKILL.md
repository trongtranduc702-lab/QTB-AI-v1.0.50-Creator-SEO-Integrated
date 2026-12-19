---
name: lemo-opuscar
description: Create scene-based animated videos using the selected Lemo Opuscar visual style.
---

# Lemo Opuscar rendering adapter

Read `input/storyboard.json` first. Use its selected template name, reference, colors, layout, scene text, image paths, frame ranges, FPS, and total duration as the source of truth. Before drawing, find the matching style in `styleboard/catalog.json` and read its `styles/<style>/STYLE.md` or linked reference. Keep the requested style recognizable while adapting its composition to the user's subject and supplied images.

Create the animation in the current `render/` directory with the local renderer tools only. Use SVG, Canvas, CSS, WebGL, or Remotion when they fit the selected style. Keep every scene inside its assigned frames, preserve the exact total frame count and 30 FPS, include readable Vietnamese diacritics, and render silent `output.mp4`; Creator adds the selected narration afterward. Do not fetch assets or packages from the network, read outside this skill and job workspace, or use shell tools outside the provided video renderer.
