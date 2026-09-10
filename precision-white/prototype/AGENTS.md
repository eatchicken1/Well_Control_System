# Prototype Instructions

Run the local server yourself and open the preview in the browser available to this environment. Do not give the user server-start instructions when you can run it.

Before making substantial visual changes, use the Product Design plugin's `get-context` skill when the visual source is unclear or no longer matches the current goal. When the user gives durable prototype-specific design feedback, preferences, or decisions, record them in `AGENTS.md`.

When implementing from a selected generated mock, treat that image as the source of truth for layout, component anatomy, density, spacing, color, typography, visible content, and hierarchy.

Build app UI in `src/`. Keep `.openai/hosting.json`, `worker/index.js`, `scripts/prepare-sites-build.mjs`, and `tests/sites-worker.test.mjs` intact so the same local prototype can be handed to Sites. Before a Sites handoff, run `npm run build` and `npm run test:sites`; the build must leave `dist/client/index.html`, `dist/server/index.js`, and `dist/.openai/hosting.json`.

## Accepted design decisions
- User selected option 1: precision white. Keep white chart canvas, neutral gray toolbars, navy text, cobalt navigation. No permanent left navigation.
- Primary monitoring MUST retain multi-curve vertical plots in six categories, overlay related signals inside each category; never use one lane per signal.
- Categories: flow (inlet L/s and outlet proxy % have independent scales), pit volume, pressure, drilling load, rotary, gas.
- Prioritize curve height and readable values at 1366 x 768. Keep source repo untouched. This is a synthetic-data design prototype.
- Production page content must use a pure white background. Do not allow the legacy gray-blue application background to show through the precision-white workspace.
- The operations overview must show only wells explicitly selected for monitoring in the well directory; the well directory is the source of truth for overview inclusion.
