# 事件标题与真实溢流：现场标注和回放版本独立核查

核查日期：2026-10-29；续核完成：2026-10-30。范围为本地现场资料、标签、冻结回放与当前检测器源码；本记录不修改算法、说明投影或数据库，不把离线回放当成当前在线事件接口。当前页面标题和详情的实际生成结果由主任务另行核对。

## 结论与解释边界

现场资料确实含有水侵、液面上涨、关井压力、排气点火和压井处置记录，不能将这些已发生的复杂事件笼统当作“只有模拟数据”。但现场记录、算法观察事件、L0–L4 和人工复核是不同对象：同一现场事件窗口内可有多个算法事件，早期压力或出口观察不能仅凭落在同一文件中就认定与后来溢流具有一对一关系。

最新完整对照应使用 **2026-10-23 完成的 `candidate_fixed`**，版本为 `unified-kick-detection-v2-clean-reference-fluid-watch`。旧 H4 的机械变化单独触发 L1 已在该最终版本修正，不能把旧案例直接算作当前缺陷。本次重新计算冻结清单列出的 21 个当前 Domain 源文件 SHA-256，**21/21 一致，无缺失或差异**。这是检测源码身份核查，不证明当前在线进程已经加载同一二进制，也不证明旧数据库事件自动重算了标题。来源：[当前版本常量](D:/swpu_research/project/kick_detection_system/src/KickDetectionSystem.Domain/Algorithms/AlgorithmCatalog.cs)、[最终源码清单](D:/swpu_research/project/kick_detection_system/output/detection_optimization_20261022/final_source_manifest.json)、[最终验收记录](D:/swpu_research/project/kick_detection_system/output/detection_optimization_20261022/final_acceptance.json)。

## 标签来源与精度

- [event_timeline.csv](D:/swpu_research/data/paper/data/metadata/event_timeline.csv) 有 72 行，来自 `时间.xlsx`、逐井《溢流、井涌、井喷信息.xls》和《选17口井压井模拟.xls》等。72 行 `event_time` 的秒位均为 `00`；原始表的时间常为分钟，不能当成精确到秒的物理侵入起点。
- [治理清单](D:/swpu_research/data/paper/data/metadata/event_anchor_governance.csv) 有 154 个锚点，其中 72 个具有相应可用实时数据；[治理摘要](D:/swpu_research/data/paper/data/metadata/p0_e00_governance_summary.json) 记录 58 口有可用主事件的井。`confidence` 是资料治理字段，本次不把其数值解释成经校准的事件概率。
- [现场阶段标签](D:/swpu_research/project/kick_detection_system/tools/ret_runner_workspace/field_response_labels.reviewed.tsv) 有 3 条 `reviewed`（丰深1、磨溪019-H9、磨溪039-H6），另有 2 条 `telemetry_candidate`；`reviewer` 和 `label_confidence` 未填。它们属于处置/停泵/重启阶段标签，不能冒充全部 72 窗的逐段真值或独立阴性标注。[标签协议](D:/swpu_research/project/kick_detection_system/tools/ret_runner_workspace/FIELD_RESPONSE_LABELS.md) 明确区分发现时间、首次处置时间和停泵时间，时间线推得的候选不能计为正式人工裁决。
- [最终阶段指标](D:/swpu_research/project/kick_detection_system/output/detection_optimization_20261022/comparison_final/phase_metrics.json) 的口径为记录时间前后 20 分钟、StablePumping、L2+、新鲜流体证据不超过 15 秒、连续至少 15 秒和 3 帧。71 个近窗有数据的窗口中有 48 个满足该响应口径；它不是现场溢流召回率，也不能将其余窗口统一算作漏检。
- [最终背景统计](D:/swpu_research/project/kick_detection_system/output/detection_optimization_20261022/final-background-burden.json) 明确写明：8 个“最早记录前 4–3 小时”的背景窗未经独立裁决，约 475.13 分钟，L2+ 约 59.60 分钟。它只说明告警负担，不支持计算误报率或精准率。事件前两小时排除/保护策略同样不等于两小时以外全部正常。

## 四个现场记录与最终回放对照

### 1. 丰深1：存在贴近现场记录的强告警，但不能把强告警等同已识别水侵类别

原始来源：[逐井事件表](D:/swpu_research/data/paper/data/raw/丰深1/event_records/溢流、井涌、井喷信息.xls)，工作表“溢流、井涌、井喷信息”第 2 行。结构化发生时间为 **2025-08-25 04:53**；“溢流经过”写钻进至 6274.45 m 发生水侵；关井溢流量 0.40 m³、关井套压 5.40 MPa。本次将该暂存文件与 [event_source_manifest.csv](D:/swpu_research/data/paper/data/metadata/event_source_manifest.csv) 的原始 SHA-256 比较，完全一致。

实际最终回放：[源 CSV](D:/swpu_research/data/ret/detection_optimization_20261022/candidate_fixed/part2/丰深1-EV-0001.full.window.algorithm.csv)，[逐窗审计](D:/swpu_research/project/kick_detection_system/output/detection_optimization_20261022/final_review/丰深1-EV-0001.json)。

| 采样时间 | 输出 | 实际观测 |
| --- | --- | --- |
| 04:52:01 | L4 / Open / StablePumping | 入口 40.26 L/s；出口 25.37%；池量 203.69 m³；立压 26.30 MPa；支持种类 PitIncreaseResidual、PressureDropResidual |
| 04:52:23 | L4 / Hold / PumpTransition | 入口降至 9.08 L/s；出口 25.10%；池量 203.87 m³；立压 11.75 MPa；存在泵送边界和受污染出口质量状态 |

04:52:01 比记录时间早 59 秒，因此“现场记录附近已产生强告警”的判断有直接证据；由于现场时间为分钟级，提前量宜表达为约 1 分钟。它没有满足评估额外要求的完整 15 秒 StablePumping 新鲜流体连续段，不能因此写成“没有检测到”。反过来，L4 和该处测量也不能证明模型已经识别“水侵”类型、计算出 0.40 m³ 侵入量，或证明停泵后仍在持续发生新的侵入。

### 2. 包004-X6：结构化发现时间晚于原文气侵时间，不能用一个锚点宣称提前近两小时

原始来源：[时间.xlsx](D:/swpu_research/data/paper/data/metadata/时间.xlsx)，Sheet1 **第 38 行**，Sheet2 第 39 行重复。结构化“发现溢流时间”为 **2019-05-31 23:37**、“关井时间”为 23:40；“溢流发生经过”另写 **22:22** 钻至 3131.97 m 气侵，至 23:37 循环观察，出口密度 2.09–2.11 g/cm³、进口密度 2.15 g/cm³、总池体积上涨 0.4 m³。

最终回放：[源 CSV](D:/swpu_research/data/ret/detection_optimization_20261022/candidate_fixed/part0/包004-X6-EV-0001.full.window.algorithm.csv)，[逐窗审计](D:/swpu_research/project/kick_detection_system/output/detection_optimization_20261022/final_review/包004-X6-EV-0001.json)。

| 时间 | 事件输出或指标 | 与现场记录的关系 |
| --- | --- | --- |
| 21:45:55 | 全窗口首次 L2，OutletIncreaseResidual、DensityDropResidual | 比 23:37 发现早 111 分 05 秒；比原文 22:22 气侵早 36 分 05 秒。尚需证明这一早期事件与后续气侵的连续关联 |
| 23:07:14 | 首次 L3；此时具备池量证据 | 已在原文气侵之后；不能称为在气侵发生前预警 |
| 23:20:12 | 审计记录的近窗首个新鲜稳定泵送强告警时间 | 这是满足该附加口径的 L3+ 时间，不是首次 L4 |
| 23:34:46 | 首次 L4；PressureDropResidual、PitIncreaseResidual | 比发现早 2 分 14 秒，但已晚于原文 22:22 气侵 72 分 46 秒 |

因此，该井“池量/压力异常”与后来现场复杂事件存在同窗证据；“已提前近两小时发现真实溢流”缺乏逐段关联和统一起点支持。详情页若只有算法事件开始时间和记录发现时间，不宜把它们的差值直接当作正式提前预警成绩。

### 3. 蓬阳113：全窗口首次 L2 与记录附近连续响应不是同一个时间

原始来源：[逐井原表](D:/swpu_research/data/溢流预警/统计/井数据2026/蓬阳113/溢流、井涌、井喷信息.xls)，第 2 行。结构化发生时间为 **2025-06-07 10:22**，关井溢流量 0.40 m³、立压 1.51 MPa、套压 5.68 MPa；正文描述 12:43 以后的控压循环及 12:46 点火。后续气体与处置记录确实存在，但当前三小时回放的可用数据截至 11:32:02，不能从该窗口声称已经复现后续全部排气过程。

最终回放：[源 CSV](D:/swpu_research/data/ret/detection_optimization_20261022/candidate_fixed/part2/蓬阳113-EV-0001.full.window.algorithm.csv)，[逐窗审计](D:/swpu_research/project/kick_detection_system/output/detection_optimization_20261022/final_review/蓬阳113-EV-0001.json)。

- **09:22:03** 首次 L2，来自池量候选；对应合格连续新鲜响应段为 09:22:03–09:22:42，39 秒、19 帧。它比记录早 59 分 57 秒，处在 ±20 分钟评价窗外。
- **10:21:26–10:21:47** 是近窗的一段连续响应，21 秒、10 帧，段起点约比记录早 34 秒。起点测量为入口 32.32 L/s、出口 43.30%、池量 144.77 m³、立压 17.25 MPa。
- “约提前 34 秒”是近窗合格段起点相对记录的差值；它既不是全窗口首次 L2，也不是在线已经累计满 15 秒的判定时刻。不能把回顾性片段起点和在线实时确认证据时刻混为一谈。

### 4. 蓬兴1：真实事件存在，早期出口变化也存在，但池量与出口的方向并非始终一致

原始来源：[逐井原表](<D:/swpu_research/data/溢流预警/统计/井数据1/蓬兴1井/溢流、井涌、井喷信息 (1).xls>)，第 3 行。发生时间 **2024-09-13 12:51**；叙述 12:53 上提关井，后续控压循环加重，13:55 出口点火，15:36 前气测达峰。关井溢流量栏为 0，不能因这一单个字段为 0 就否认原文处置和气体记录。

最终回放：[源 CSV](D:/swpu_research/data/ret/detection_optimization_20261022/candidate_fixed/part2/蓬兴1-EV-0002.full.window.algorithm.csv)，[逐窗审计](D:/swpu_research/project/kick_detection_system/output/detection_optimization_20261022/final_review/蓬兴1-EV-0002.json)。

| 采样时间 | 等级 | 入口/L·s⁻¹ | 出口/% | 池量/m³ |
| --- | ---: | ---: | ---: | ---: |
| 11:31:11 | L0 | 33.46 | 51.06 | 148.93 |
| 12:01:21 | L2 | 33.46 | 57.99 | 148.27 |
| 12:41:28 | L0 | 33.45 | 62.46 | 147.52 |
| 12:50:59 | L0 | 32.79 | 66.74 | 147.71 |

这段数据支持“出口代理读数相对抬升”等限定观察，不支持将整个阶段一概写成“总池体积持续增加、出口持续升高，已确认溢流”。池量在上述中期区间下降，出口单位为百分比代理，`flow_balance_evaluable=0`。当前参考保护版本已修正旧 H4 参考追随高平台的问题；这不自动使每一条早期出口 L1/L2 与后来真实侵入完成事件归因。

## 两个不能遗漏的补充边界

1. **磨溪019-H9**：原始 [事件表](D:/swpu_research/data/paper/data/raw/磨溪019-H9/event_records/溢流、井涌、井喷信息.xls) 第 2、4 行均关联 2025-01-22 18:51，含井漏、液面上涨 0.6 m³、关井与排气叙述；主井/侧钻井深不同。同表侧钻的 1 月 29 日记录正文还误写“1 月 22 日”，说明源资料也需核查。最终回放在 18:50:59 为 L0，原始气测值为 19.1，正式气测证据能力仍标为 `disabled_due_to_unit_contract`。因此 L0 不能解释为现场“没有气侵或所有通道正常”；该窗最新审计归为“仅停泵出口核查满足连续指标”。
2. **双鱼001-H2**：最终回放 2019-11-12 20:43:59 的出口原值为 490.1429，却带 `%` 契约，`outlet_health=Dropout`、L0；最终逐窗统计有 851 个近窗出口量程冲突帧。[源 CSV](D:/swpu_research/data/ret/detection_optimization_20261022/candidate_fixed/part0/双鱼001-H2-EV-0001.full.window.algorithm.csv) 与 [逐窗对照](D:/swpu_research/project/kick_detection_system/output/detection_optimization_20261022/event_comparison_72.csv) 可复核。不能以该“不可用的百分比出口信号”给出出口正常或已排除溢流的结论，也不能猜测除以 10 修复。

## 本次实际验证

本次重新计算了 21 个当前 Domain 源文件哈希，读取并交叉比对 72 行现场时间线、154 行锚点治理表、最终逐窗对照与选取井次的完整源 CSV；解析原始 XML 格式 `.xls` 和 `时间.xlsx`，核对丰深1及磨溪019-H9两份暂存现场表的原始哈希。没有进行新的检测回放，没有补写标签，没有向数据库写入。

结论尺度应为：**部分标题可匹配当前观测；部分强告警与现场记录在时间和物理迹象上可关联；尚不能宣称所有算法事件标题、详情和真实溢流一一匹配。** 当前在线事件内容仍须核对其会话、算法版本、输入起点、配置、说明投影版本和具体现场记录。
