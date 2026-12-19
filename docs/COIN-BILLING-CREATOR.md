# Coin billing for Creator

Creator charges only for provider work that uses a paid API. Local storyboard splitting, local fallback text, Remotion/Three.js rendering, preview playback, and file export do not consume AI Coins.

## Paid Creator actions

- **AI storyboard (TraMai, Claude style presets, Kim 2.5D):** the user sees a maximum quote before the API call. The server settles Coin from the provider's reported input/output token usage after a valid result.
- **Claude Agent video render:** before export, the user sees the worker's configured USD budget ceiling converted to Coin. A completed render is charged from the Agent SDK's reported `total_cost_usd`; if that field is unavailable, the configured ceiling is used. The Creator still combines the MP4 and any voice track.
- **ElevenLabs voice:** continues to use the existing per-character quote and charge, separately from Claude Agent.
- **AI Scene Director, scene rewrite, Creator Copilot and Creator AI Tools:** each has a server-generated maximum quote and confirmation step. Real OpenAI usage is settled after a valid result. Local fallback paths cost 0 Coin.
- **AI image/video jobs, reference analysis, TTS, Vietsub and downloads:** retain their existing billing routes.

## Safeguards

The browser-sent price is checked against a fresh server quote; balances, account plans, and spend limits are checked server-side. Creator AI endpoints are rate-limited. Failed provider calls do not debit a completed-result charge. Provider credentials remain server-side.

`QTB_CLAUDE_VIDEO_MAX_USD` sets the maximum budget allowed to the Claude Agent worker (default: `$1`). The checkout quote converts this ceiling using `USD_VND_RATE`, `Q_COIN_VND`, and `QTB_SERVICE_COST_MULTIPLIER`; successful jobs settle using reported actual cost when available.

Claude text price defaults are set in `server/services/service-pricing.js` and should be reviewed when the selected model or provider price changes. The rate card covers base input, output, and Claude cache tokens; images or additional modalities must receive their own pricing before they are enabled in a billed Creator action.
