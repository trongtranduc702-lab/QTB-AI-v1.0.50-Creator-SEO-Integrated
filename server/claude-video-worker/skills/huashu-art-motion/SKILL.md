---
name: huashu-art-motion
description: Design and animate voice-led visual stories using Huashu Art Motion references.
---

# Huashu Art Motion rendering adapter

Read `input/storyboard.json` and the matching references under `references/` before composing. Use the storyboard's frame ranges, narration, images, colors, and selected reference to design one coherent visual story. Keep recurring characters and visual motifs consistent across scenes. Use scene changes to follow the narration's meaning, with restrained camera movement and enough screen time for text to be read.

Build the animation in the current `render/` directory using local SVG, Canvas, WebGL, or Remotion code and the provided renderer tool. Preserve the exact total frames and 30 FPS, render silent `output.mp4`, and let Creator add the selected narration. Do not fetch assets or packages from the network, access paths outside the skill/job workspace, or run commands except through the video renderer tool.
