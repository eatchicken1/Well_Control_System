# Prototype Instructions

Run the local server yourself and open the preview in the browser available to this environment. Do not give the user server-start instructions when you can run it.

Before making substantial visual changes, use the Product Design plugin's `get-context` skill when the visual source is unclear or no longer matches the current goal. When the user gives durable prototype-specific design feedback, preferences, or decisions, record them in `AGENTS.md`.

When implementing from a selected generated mock, treat that image as the source of truth for layout, component anatomy, density, spacing, color, typography, visible content, and hierarchy.

Build app UI in `src/`. Keep `.openai/hosting.json`, `worker/index.js`, `scripts/prepare-sites-build.mjs`, and `tests/sites-worker.test.mjs` intact so the same local prototype can be handed to Sites. Before a Sites handoff, run `npm run build` and `npm run test:sites`; the build must leave `dist/client/index.html`, `dist/server/index.js`, and `dist/.openai/hosting.json`.

## Accepted design decisions
- 2026-10-30: 事件详情曲线须同时绘制对应证据的锚点/参考值，量、单位、比较窗口和观测时刻保持一致；不使用首个测点代替算法锚点。长事件按有限测点分段读取，翻页只加载趋势，切换事件取消旧请求，数据不变不重绘。实时/历史泳道事件历时使用完整源时间戳，不追加8小时；持久化事件投影、生命周期和实测帧必须输出同一源时钟，旧时间口径缓存不得复用。
- 2026-10-30: 用户明确本轮一致性核查以“已检出判断的描述与实际曲线/测量一致”为准；不以现场发现时间或提前量替代。判定统计值与同刻原始测点分别展示，公开其实际观测量、单位、统计方法、参考/观测子窗口和证据时刻；保留证据不能写成当前趋势。组合压力只能使用后端给出的同量序列，禁止前端用原始立压/套压替代或重算。参考窗口在事件前时明确标为判定参考背景，不改变事件起点或归并事件身份。
- 2026-10-28（用户最新纠正，覆盖此前向下追加的方案）: 最新测点始终位于泳道底部；单点显示在底部，不足所选窗口时从会话首点到最新点按实际源时间比例铺满全高，不按点序均分。达到所选时长后按固定时长连续滚动；测量、时间/井深、事件等级、光标及悬浮共用同一源时间窗口。15/30/60/90 分钟保持一致，短窗口不得裁掉一小时缓存。暂停恢复、切页及缓存裁剪不得重新锚定，切井/模式/新会话各自独立。顶部始终保持最新测点，事件身份与缺测规则不变。
- 2026-10-27: 多井总览仅显示一口井时采用单井聚焦布局（含筛选后仅余一井）：顶部集中井号、工况、区域与井深；循环示意保持有界高度和设备比例，右侧集中状态、事件处置、实时监测、历史回放与启停。实际仅配置一井时隐藏无用的筛选、搜索和分页；多井仍保留独立循环行，不增加总览趋势图。
- 2026-10-27（用户纠正，覆盖 2026-10-18 顶部随光标变化的约定）: 监测与回放的悬浮浮窗只展示所指测点的数据，顶部参数、最新测点时钟与事件等级始终展示最新测点，不能随光标改变。右侧事件等级曲线悬浮展示该测点关联事件的简介，按服务端事件身份匹配，缺测或身份不明不得借用邻近事件；点击仍进入事件列表。
- 2026-10-26: 用户要求“最新设计”结合当前实际页面同步更新，并继续优化详情页，提升至企业级软件交付质量。后续交付需同步共享组件、图集与源码包，并明确真实后端验收和隔离合成场景的边界。
- 2026-10-20: 所有测点、坐标轴、等级曲线、事件历时和时间筛选统一保留源数据字面时钟；数值时间采用 UTC 字段作算术坐标，显示时禁止再加 8 小时或调用本地时区字段。源数据不足完整窗口时也不得逐通道独立拉伸时间轴。API 请求继续遵守后端显式源时区契约，时区标识不能当作前端显示补偿。时间契约升级后隔离旧数值测点缓存，后端 UTC 存储与源时间往返语义保持有效。
- 2026-10-19（用户纠正，覆盖摘要卡与 Git 式事件轨迹方案）: 右侧事件泳道必须保持窄幅（约 130px），像回放 PNG 一样用 L0–L4 阶梯曲线及等级填色表达逐测点公开告警，纵向与参数曲线共享真实时间轴。禁止大块摘要卡、常驻说明与加宽事件侧栏；只保留紧凑的事件列表入口，点击曲线也直接进入事件列表。光标读数对应悬浮测点，缺测保持断线，禁止用历史最高等级覆盖过程等级。
- 2026-10-19: 后端公开告警等级在同一生命周期状态内仍可变化，事件泳道与详情时间线必须保留这些服务端等级记录，也必须保留保持期结束后的 L0；不得只读取状态切换。同步失败或尚未同步时不能显示“当前窗口暂无事件”。研究图件与在线结果仅在检测版本、测量契约、配置、输入及因果起点一致时进行逐点比较。
- 2026-10-19: 压力组合量与单独立压是不同观测量。标题、事实、参考中心和比较曲线必须声明并使用同一量；套压对齐由后端完成，前端禁止直接用当前套压与立压相加重建。组合量参考不得叠加在单独立压曲线上。
- 2026-10-19: 参考偏差、窗口净变与持续趋势分别表达，不能仅凭 Residual 类型生成“持续上升”。事实必须对应证据自己的观测时间及参考来源；不得把过期证据配上末次测量，不得把局部参考变化写成同工况长期参考降幅。池量下降后趋稳属于背景信息，不属于池量增加。证据页同时标明末次测量时间与异常说明观测时间。
- 2026-10-19: 事件说明标注其对应的异常观测时间，局部证据持续时间不得充当整个事件历时。“当前告警”与历史峰值、末次测量分别表达；关闭待复核不表示观测已恢复正常。真实缺测保留断线，不通过连线掩盖。回放分页必须延续同一引擎身份，不得把不同开始时刻的同号事件合并。
- 2026-10-18: 回放启动以当前输入框中的有效起点为准，默认载入、恢复或手动选择的时间均可直接点击“开始回放”；不增加独立的隐藏确认标记。起点为空时禁用启动，清除操作保留为空，不自动回填另一时间。
- 2026-10-18: 监测和回放的曲线、左侧时间/井深/钻头位置及事件泳道共用测点完整时间戳（流数据优先使用 timestampMs），禁止用显示时钟或点数均分替代。悬浮读数和顶部参数显示光标对应时刻的实测值，移出后恢复最新测点；缺测和数据间断处显示“—”，不得以最新值补齐。
- 2026-10-18: 事件泳道按真实等级变迁分段着色，最高等级只作摘要。事件详情使用本事件的测点和单位，缺测显示“—”；参数卡片客观展示首末测点净变与实测范围，不按标题方向选择最大摆幅。列表、详情、时间线统一使用“事件历时”，与连续告警时长区分；读取失败不得展示为空事件结论。
- 2026-10-18: 事件泳道、列表、预览和详情共用后端事件身份及同一标题、事实说明。禁止按时间邻近合并不同事件，禁止将普通测量变化推断为事件状态。当前告警、最高告警、事件状态和人工确认分别展示；文案简洁、客观，使用现场操作术语，去除汇报口吻及实现说明。事件时间轴只展示服务端状态记录和真实人工记录。
- User selected option 1: precision white. Keep white chart canvas, neutral gray toolbars, navy text, cobalt navigation. No permanent left navigation.
- Primary monitoring MUST retain multi-curve vertical plots in six categories, overlay related signals inside each category; never use one lane per signal.
- Categories: flow (入口流量 L/s and 出口流量 % have independent scales), pit volume, pressure, drilling load, rotary, gas.
- Prioritize curve height and readable values at 1366 x 768. Keep source repo untouched. This is a synthetic-data design prototype.
- 2026-09-11: Replace overview with selected circulation-flow layout from ../concepts/overview-hydraulic-refined-v2.png. Use independent well rows, equipment-linked readings and event actions; no overview trend charts or ordinary card grid.
- All UI, settings, legends and CSV use 出口流量. Preserve actual supplied units and values (% is not converted to L/s by renaming). User priority: professional, compelling information, unconventional, drilling-specific.
- 2026-09-11: Keep the same-event Git-style timeline in the main monitoring event lane, aligned to the curve clock; include an event-detail timeline tab. Never connect unrelated events or place a before-window event at a false timestamp.
- 2026-09-11: Global top bar includes fullscreen, sun/moon theme switch and logout. Persist theme locally and adapt all text, charts, grids, tables, badges and tooltips together.
- Merge well structure and BHA; prefer realistic transparent CAD-style assets with live HTML parameter annotations. User rejected plain stacked blocks. Keep qualitative/non-scale status explicit.
- Login uses drilling-site context with readable form; overview retains per-well realtime, history and start/pause actions in addition to circulation and events.
- 2026-09-12: Refine existing circulation overview; preserve equipment proportions and unclipped arrows, compact the central process, and reserve a readable right-hand state/action area. Avoid duplicate entry points; retain direct per-well monitoring and replay. Prefer simple, predictable controls with visible results over additional panels.
- 2026-09-12: The interactive preview is fully backend-driven (no synthetic fallback). `vite.config.mjs` proxies `/api` to the KickDetectionSystem backend (VITE_API_TARGET, default 127.0.0.1:5007); `src/backendRuntime.js` logs in against `/api/auth/login`, streams well frames via `/api/realtime/wells/{key}/stream` (history_replay session started via `/api/monitoring/sessions`, resume from `afterSampleTime`), polls `/realtime/wells` + `/warnings/events`, and feeds the same `runtime` contract the main app uses. Frames arrive batched (1s flush) so fast replays never block the main thread. Backend capacity note: each running replay session performs per-frame detection writes; on the dev machine multiple concurrent replays saturate MySQL — prefer one well at a time.
- 2026-09-12: Well directory keeps the per-well 总览展示 checkbox (monitoredWellIds) wired to backend selected-wells; engineering page shows depth-positioned casing labels and tabbed 井身结构参数/BHA 组合 parameter tables.
- 2026-09-12: Overview return loop — 出口流量/全烃 readings belong to the circulation loop itself (vertically centered on the return pipe, instrument icons inline), never floating top-right. Connector lines stay uniformly thin (1.05) with small arrowheads sitting ON the loop line (short segments, no bold arrow dashes). The circuit middle is width-capped (max-width 1180px, headers follow) so the loop stays compact on wide screens; return readings use fixed min-width blocks so live value changes never shift the layout.
- 2026-09-13: Supersedes the 09-12 width cap. The overview lane grid is `var(--well-col) minmax(0,1fr) var(--event-col)`: the side columns are sized to their content and the process loop is capped by `--loop-max` (1240px) and centred inside the middle column. Capping the *column* instead stretched both sides and left an empty band between the well block and the loop — never do that again. Stations and column headers must share the track's left edge (`.process-station{justify-content:flex-start;padding:0 12px 12px}`), so "01 循环池" sits directly above the tank rather than above the track centre.
- 2026-09-13: Numbers are bounded globally. Axis ticks and readouts use at most two decimals (`formatTick`), depths are integers (`formatDepth`), and the channel scale row shows the configured read range when the window is flat instead of a synthetic ±1 (`adaptiveSeriesRange` prefers `series.range`). A single malformed channel must never unmount a page, so every `setOption` is wrapped and logs instead of throwing.
- 2026-09-13: Left time lane (`时间 / 井深`) stacks the clock on its own line with 井深 and 钻头位置 on the next line; the lane is 118px wide (126px at ≥1600px). Never put the clock and the two depths on one row — they overflow into the plot.
- 2026-09-13: 报警与事件 rows are a compact, uniform 74px: single-line title with ellipsis plus a short measured digest (active parameters · elapsed time). The full backend narrative belongs to the preview panel (`.preview-detail`) and the event-detail page; the big preview slot carries the elapsed time, never a paragraph of prose in display type.
- 2026-09-15: Keep every workspace shell fixed to the browser viewport, including when fullscreen is exited. Content that exceeds the viewport must remain reachable through an internal, low-contrast 6px scrollbar (page, overview, event list, parameter table, or monitoring lanes); never clip content and never create a browser-level scrollbar.
