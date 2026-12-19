# External repository integration notes

## VoltAgent/awesome-design-md

This is a curated set of Markdown design-system analyses, not a runtime UI kit. QTB.AI uses its `DESIGN.md` pattern for the project-root [`DESIGN.md`](../DESIGN.md) and the HTML → MP4 tool's local `DESIGN.md` palette import. The import reads only hex color values in the browser; it does not upload or execute the file. The upstream collection is MIT-licensed; keep attribution and its license if individual upstream files are ever vendored.

Upstream: <https://github.com/VoltAgent/awesome-design-md>

## HeyGen HyperFrames

HyperFrames turns HTML compositions into deterministic MP4 using a frame-seeking browser renderer and FFmpeg. QTB.AI's HTML → MP4 Studio creates a self-contained composition with composition and track timing metadata, previews it locally in a sandboxed iframe, and lets the user download HTML to render with the upstream CLI. Its motion rules are captured in [`docs/FRAME.md`](FRAME.md), extending the product's root [`DESIGN.md`](../DESIGN.md). It does not run arbitrary user HTML on the QTB.AI server.

The upstream CLI currently documents Node.js 22+ and FFmpeg requirements. HyperFrames is Apache-2.0. QTB.AI's existing Creator Studio uses Remotion; this HTML-first workflow complements that React-first pipeline instead of replacing it.

Upstream: <https://github.com/heygen-com/hyperframes>

Quickstart: <https://hyperframes.heygen.com/quickstart>

## Remotion Prompt to Motion Graphics SaaS

The official template turns a natural-language prompt into animated Remotion content using validation, focused motion-design guidance, code generation, and preview. QTB.AI adapts that workflow to its existing Express + Remotion renderer: OpenAI returns a constrained storyboard schema, then a trusted Remotion composition renders title, steps, metrics, quotes, charts, and closing scenes. Generated output is treated as text/data; AI-generated React or JavaScript is never evaluated or rendered directly. The page is linked from the main tools menu at [`/motion-graphics.html`](../public/motion-graphics.html).

Upstream: <https://github.com/remotion-dev/template-prompt-to-motion-graphics-saas>

License note: the upstream template points to Remotion's license terms. QTB.AI uses its existing Remotion installation and does not vendor the upstream Next.js app or its generated-code runtime. Check the current Remotion license for the organization and automated-rendering use case before production deployment.

## OpenAI Sora sample

The OpenAI Sora sample app was not installed because the Videos API and Sora 2 endpoints were shut down on 2026-09-24. QTB.AI uses its working OpenAI Responses API and Remotion pipeline for prompt-driven animation instead.

Upstream: <https://github.com/openai/openai-sora-sample-app>
