# QTB.AI Design System

This is the product's visual source of truth for future interface work. It follows the plain-text `DESIGN.md` approach used by [VoltAgent/awesome-design-md](https://github.com/VoltAgent/awesome-design-md), while preserving QTB.AI's existing product identity.

## Visual direction

- Dark, calm creator workspace; prioritize the content being edited.
- Use purple for creative and navigation emphasis, teal/green for progress and successful actions, and orange only for secondary highlights.
- Keep surfaces distinct with restrained borders and small shadows. Avoid large decorative gradients behind controls.
- Mobile layouts must fit 320 CSS pixels through current iPhone sizes, respect safe areas, and keep primary actions reachable.

## Tokens

| Role | Token | Default |
| --- | --- | --- |
| Page background | `--qtb-bg` | `#0b0d12` |
| Raised surface | `--qtb-panel` | `#12151c` |
| Border | `--qtb-line` | `#292e39` |
| Primary accent | `--qtb-accent` | `#7c5cff` |
| Secondary accent | brand highlight | `#22d3ee` |
| Success | `--qtb-success` | `#35c886` |
| Main text | `--qtb-text` | `#f5f7fb` |
| Muted text | `--qtb-muted` | `#969daa` |

## Typography and layout

- Use Inter when available, then system UI sans-serif.
- Page titles use a clear hierarchy and tight tracking; body copy should remain readable at 14–16 px.
- Prefer CSS Grid with `minmax(0, 1fr)` and `min-width: 0` for responsive columns.
- Use a spacing rhythm based on 4, 8, 12, 16, 24, and 32 px.
- Touch targets should be at least 44 px high. Inputs on mobile should use 16 px text to avoid browser zoom.

## Components and motion

- Primary buttons use a single accent fill and high-contrast text; secondary buttons use a quiet surface and border.
- Cards use 12–16 px radii. Inputs use 8–10 px radii.
- Animate opacity and transforms for small interface changes. Avoid animating layout dimensions.
- Honor `prefers-reduced-motion`; essential state changes must remain clear without animation.

## Using external design references

Use reference `DESIGN.md` files to understand layout and token roles, then map those roles to QTB.AI tokens. Do not copy another company's logo, exact page, or proprietary assets. Keep imported reference text as user-supplied data and never execute it.
