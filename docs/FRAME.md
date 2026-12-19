# QTB.AI Frame System

This camera-first companion extends the project-root [`DESIGN.md`](../DESIGN.md) for HTML-native motion compositions and HyperFrames exports.

## Composition

- Use a single clear message per composition and keep important text inside the central 80% safe area.
- Use 9:16 for short-form social video by default. Keep the design adaptable to 16:9 and 1:1 when the project needs them.
- Treat the opening 1.5 seconds as the hook. Introduce the label, headline, supporting line, then one restrained graphic accent.
- Use large high-contrast type, short supporting copy, and no more than two accent colors.

## Motion

- Use seekable CSS animations with explicit durations and delays. Avoid animation that depends on a wall clock, random values, or network timing.
- Keep transitions readable at 30 fps; favor opacity and transform over layout changes.
- Hold the final message long enough to read before the composition ends.
- Respect source media aspect ratio and keep text clear of player controls and platform overlays.

## Export

- Mark the composition root with its ID, frame width and height, and total duration.
- Mark timed layers with start, duration, and track index.
- Keep imported media local to the project where possible. Use a stable font fallback and avoid remote font dependencies.
