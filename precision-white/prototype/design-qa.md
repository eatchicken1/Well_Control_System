# Design QA · Precision White

**Final result: passed**

Scope: visual design and the primary demonstration journey. This is not production acceptance of a well-control system or backend algorithms.

## Sources and comparison evidence

- Selected visual truth: `C:/Users/23127/.codex/generated_images/01a08673-f8e6-7490-90aa-544705381a1f/exec-57f9b751-9b8e-41b6-9f0e-63fb152dae6f.png`.
- User direction supersedes mock errors: white background; no permanent left navigation; categorized, overlaid curves; professional precise scales and values.
- Source: 1672×943. Normalized with preserved aspect ratio into 1366×768 for comparison.
- Browser implementation: `qa/monitoring-1366x768.jpg`; CSS viewport 1366×768, devicePixelRatio 1. Native browser screenshot output is JPEG despite the screenshot API; the file extension reflects the actual format.
- Full-view source and rendered implementation are combined in `qa/full-comparison.png`.
- Focused legend/header/scale comparison: `qa/header-comparison.png`.
- Small-display evidence: `qa/monitoring-1280x720.jpg`.
- Clear deliverable: `../images/02-monitoring.png`, exported from rendered DOM and ECharts SVG at 2× pixel density, 2732×1536. Clear exports supplement, rather than replace, the native-browser QA evidence.
- State: J001, 30-minute window ending 2026-09-10 01:16 CST, L2 active event, unacknowledged. Source menu-open versus implementation menu-closed is an intentional state difference.

## Comparison history and fixes

1. [P2] Initial legends and numeric readouts were too small at 1366×768. Increased group titles to 15 px and key values to 13 px; aligned units, restored the distinct colored per-signal scales. Re-captured and inspected the focused comparison.
2. [P1] The selected generated mock used a shared scale for dissimilar units and depicted falling pit volume beside an increase event. Implemented per-series domains and deterministic sample values. The pit series ends at 102.1 m³ after a 98.0 m³ reference; its increase matches +4.1 m³. Outlet proxy is %, with an independent range from inlet L/s. Pressure, load, rotary also use independent scales.
3. [P2] Initial event workspace required excessive vertical space before reaching its action. Reduced heading, summary and preview spacing; retained a clear event list and evidence preview. Full clear exports and browser inspection cover the final view.
4. [P1] The inherited wellbore asset carried a generic 6000 m depth ruler beside J001 values of 2814 m. Replaced it with a generated unscaled structural illustration containing no quantitative ruler. Numerical engineering data remains in the table. No gas-invasion location is asserted. Inspected `../images/08-engineering.png` and `../images/09-wellbore.png`.
5. [P2] Initial survey tab reused the structural illustration. Replaced it with an ECharts survey plot using the same five MD/inclination/azimuth records shown in its table; explicit separate scales. Inspected `../images/08b-survey.png`.
6. [P2] Browser full-page screenshot export added blank canvas and compressed small type. Kept native viewport captures for verification and exported the final gallery directly from the rendered DOM at 2× density. Verified actual PNG format and dimensions. Disabled button transitions to prevent intermediate colors in exports.

## Required fidelity surfaces

- **Fonts / typography:** Segoe UI and Microsoft YaHei provide real, consistently rendered Chinese and tabular numbers. The generated mock's raster lettering is intentionally replaced with actual font metrics. Key values and units stay on one line at the two verified widths. Clear PNG exports were read visually.
- **Spacing / layout:** white full-width plot canvas, compact horizontal navigation, two toolbars totaling 86 px. Six grouped lanes and a separate event marker column. At 1366×768 the net curve plot is 521 px tall. No document overflow at 1366×768 or 1280×720. Management and engineering documents can scroll vertically; main monitoring does not.
- **Colors / tokens:** white canvas, #F7F8FA toolbar, #19324F text, #195BD7 navigation, neutral separators. Color identifies channels and alarm levels instead of framing every panel. Slightly quieter engineering curve colors than the raster mock are intentional. Meaningful lines use both color and dash style.
- **Image / asset fidelity:** ECharts renders actual data series and axes. Phosphor icons are used consistently. The wellbore asset is a generated illustration, not a disguised measured schematic. It is displayed with preserved aspect ratio and explicit non-scale language.
- **Copy / content:** no fabricated model identifiers or raw backend flags in the main operator flow. L1 observation is distinct from formal L2+ events. Human acknowledgment does not end an event. Synthetic-data labels are present. Historical data is distinguished from live data in the header.

## Verification

- Browser: Codex in-app browser, using its supported CUA / locator APIs.
- Main navigation and tools; 15 / 30 minute selection; follow/pause label; L1 observation queue; multi-character search; J001 event acknowledgment; saving a disposition note; engineering and settings tabs.
- Edited inlet display maximum from 80 to 90, saved, and observed the lane header change to 0 / 45 / 90. Reload restored the default sample for the delivered monitoring image.
- Human confirmation changed to 已确认 while the event remained 活动中. Disposition notes appeared on the event timeline.
- Responsive DOM measurements: 1366×768 → scrollWidth 1366, scrollHeight 768, six groups; 1280×720 → scrollWidth 1280, scrollHeight 720, six groups.
- Browser error/warning log inspected after navigation and detailed-state capture: empty.
- `npm run build`: passed. Vite reports an expected large-bundle advisory because the design prototype imports the full ECharts library; this does not affect the local visual acceptance.

## Remaining limits / follow-up

- Backend CRUD, authentication, streaming measurements, industrial alarm audio policies and actual replay sessions are not implemented or safety-validated. Form and secondary actions can be demonstration-only.
- No claim of pixel identity to the generated mock: scales, sample curves, precise typography and compact spacing deliberately correct its inaccuracies.
- P3: field validation with operators, gloves/touch targets, screen brightness and additional hardware dimensions should inform a production implementation.
- No actionable P0/P1/P2 visual findings remain within this design-review scope.

final result: passed
