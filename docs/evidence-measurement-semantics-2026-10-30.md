# 已检测事件的标题、说明与测量语义核查

2026-10-30。按用户纠正后的范围，本记录只核查“已经检测出的判断”如何被命名和描述，以及这些文字与实际曲线/测量是否对应。不讨论现场发现时间、提前量、召回率或事件真值。

输入为主任务已通过当前 C# 说明生成器执行的 [9 个真实观测结果](D:/swpu_research/project/Well_Control_System/tmp/event-title-match-audit/results.json) 和其 [原始证据输入](D:/swpu_research/project/Well_Control_System/tmp/event-title-match-audit/input.json)。本次又读取相关源 CSV，独立重算了这些观测的原始时间窗中位数，并沿 `EvidenceMeasurement → OperatorEventPresentationBuilder` 核对生成路径。没有重跑检测器、调整等级或修改业务代码。

## 结论

存在两类明确文字偏差，以及一类造成用户核对困难的统计口径缺口：

1. 保留的旧“短时增加”证据进入当前标题，即使当前曲线已在下降；正文标了旧时刻，标题却没有。
2. 百分比出口代理的停泵核查，标题仍统一写“持续不断流”，强于实际观测“信号持续非零”。
3. 多数描述数字是有依据的窗口中位数，不是当前测点；当前信息没有完整说明各统计子窗，用户将其与曲线光标/末次实测逐点核对时，会看到明显差值。不能把这些数字差值全部报告成算错。

## 1. 旧短时增量进入当前标题，和当前曲线方向相反

**可复现观测：丰深1，2025-08-25 04:52:01，L4。** 当前生成标题为：

> L4：总池体积偏高、总池体积短时增加、立压短时下降

其中“总池体积短时增加”来自 **04:51:38** 的 `PitIncreaseResidual`，比当前判断早 23 秒。该原子比较 04:51:08–04:51:38 的首末分段中位数，参考 202.87 m³、末段 204.74 m³、差值 +1.87 m³。这个过去发生的局部增加本身有数据支持。

但当前曲线的最近一段为：

| 源时间 | 原始总池体积/m³ |
| --- | ---: |
| 04:51:32 | 204.78 |
| 04:51:38 | 204.70 |
| 04:51:52 | 203.73 |
| 04:52:01 | 203.69 |

最近可见约 30 秒首末净变是 **−1.09 m³**；所以操作者在 04:52:01 对照曲线看标题“总池体积短时增加”，确实会看到方向冲突。当前“较本工况锚点偏高”可以仍成立，但它不能替代“当前继续增加”的事实。

原因在 [OperatorEventPresentationBuilder.cs:31](D:/swpu_research/project/kick_detection_system/src/KickDetectionSystem.Infrastructure/Services/OperatorEventPresentationBuilder.cs:31)：说明器接受 120 秒以内证据；[标题汇总:86](D:/swpu_research/project/kick_detection_system/src/KickDetectionSystem.Infrastructure/Services/OperatorEventPresentationBuilder.cs:86) 直接从这组保留原子取名称；[LabelForEvidence:276](D:/swpu_research/project/kick_detection_system/src/KickDetectionSystem.Infrastructure/Services/OperatorEventPresentationBuilder.cs:276) 把 `short_window + PitIncreaseResidual` 命名为“总池体积短时增加”。标题没有使用原子的观测时刻。正文在 [205 行](D:/swpu_research/project/kick_detection_system/src/KickDetectionSystem.Infrastructure/Services/OperatorEventPresentationBuilder.cs:205) 会加上“04:51:38”，所以**正文没有将这笔旧增量与新值硬拼接，标题时态仍然存在偏差**。

建议：检测器保留旧支持证据及原等级；当前标题只概括当前观测仍支持的变化，旧局部增量进入“本事件曾出现的证据”，附其时间。也可用“池量偏高，伴先前短时增量”等显式历史语义。不要为了让标题与曲线同向而改动检测状态或删除旧证据。

## 2. 描述中的“末段中位数”真实存在，但没有完整标出统计子窗

[EvidenceMeasurement 定义:1366](D:/swpu_research/project/kick_detection_system/src/KickDetectionSystem.Domain/Algorithms/UnifiedKickDetectionEngine.cs:1366) 只有一个总窗口起止，缺少参考统计区间、观测统计区间和统计方式的独立字段。`ObservedValue` 的具体含义随 `Basis` 改变：

| Basis/生成路径 | ReferenceValue 实际含义 | ObservedValue 实际含义 |
| --- | --- | --- |
| short_window，池量快速增量 | 最近最多 30 秒内前约 1/5 点的中位数 | 同窗末约 1/5 点的中位数 |
| short_window，局部压力/出口 | 最多 5 分钟范围内、最近 15 秒之前那段的中位数 | 最近 15 秒的中位数 |
| operation_anchor | 之前建立并冻结的作业库存锚点 | 最近 30 秒池量中位数 |
| rising_window | 多段趋势首段中位数 | 多段趋势末段中位数 |
| conditional_reference | 条件参考预测值 | 本次创新比较使用的值；该比较路径允许使用因果预处理值，不应默认等同原始曲线点 |

对应源码：[快速池量:4128](D:/swpu_research/project/kick_detection_system/src/KickDetectionSystem.Domain/Algorithms/UnifiedKickDetectionEngine.cs:4128)、[局部窗口分段:4757](D:/swpu_research/project/kick_detection_system/src/KickDetectionSystem.Domain/Algorithms/UnifiedKickDetectionEngine.cs:4757)、[作业池量:4445](D:/swpu_research/project/kick_detection_system/src/KickDetectionSystem.Domain/Algorithms/UnifiedKickDetectionEngine.cs:4445)、[窗口趋势:4728](D:/swpu_research/project/kick_detection_system/src/KickDetectionSystem.Domain/Algorithms/UnifiedKickDetectionEngine.cs:4728)、[条件参考比较:5608](D:/swpu_research/project/kick_detection_system/src/KickDetectionSystem.Domain/Algorithms/UnifiedKickDetectionEngine.cs:5608)。时间窗路径使用测量时序缓存，[2537 行](D:/swpu_research/project/kick_detection_system/src/KickDetectionSystem.Domain/Algorithms/UnifiedKickDetectionEngine.cs:2537) 在替换成平滑判定帧前入缓存；因此下面两例的差值不能归因于前端单位换算或平滑算法误差。

**实际数值复核：**

| 观测 | 曲线当点 | 文案使用值 | 独立重算及含义 |
| --- | ---: | ---: | --- |
| 蓬阳113 09:22:03 池量 | 142.50 m³ | 143.45 m³ | 09:21:33–09:22:03 共 16 个原始点的中位数为 143.445，文案保留两位 |
| 丰深1 04:52:01 池量 | 203.69 m³ | 204.36 m³ | 04:51:32–04:52:01 共 15 个原始点的中位数为 204.36 |
| 丰深1 04:52:01 立压 | 26.30 MPa | 26.61 MPa | 最近 15 秒的 8 个原始点中位数为 26.61 |

蓬阳113文案为“本工况锚点141.88m³，末段中位数143.45m³，高1.57m³”，存储的锚点精确值 141.875、中位数 143.445，差值 1.57 正确；但若操作者按当前点 142.50 去减同一锚点，得到 0.625，当然无法与 1.57 对上。丰深1同理：当前点相对锚点203.59只高0.10，而近30秒中位数相对该锚点高0.77。

[说明器:221](D:/swpu_research/project/kick_detection_system/src/KickDetectionSystem.Infrastructure/Services/OperatorEventPresentationBuilder.cs:221) 将所有非条件参考值统一叫“末段中位数”；[226 行](D:/swpu_research/project/kick_detection_system/src/KickDetectionSystem.Infrastructure/Services/OperatorEventPresentationBuilder.cs:226) 显示的是总窗口。在作业锚点例中，界面显示的总窗口可跨数十分钟，实际观测中位数却仅来自最后 30 秒。这是**统计范围和当点实测没有完整对齐说明**，并非已证实的数值计算错误。

建议：明确区分“当点实测”“近期统计值”“比较参考”，并为参考和观测各自保留 `WindowStart/End` 与 `Statistic`。例如显示“近30秒池量中位数143.45m³；作业锚点141.88m³；较锚点高1.57m³；当点142.50m³”。若主界面只允许简短文案，可先把“末段中位数”改成具体“近30秒中位数”，并给展开后的精确范围；不要把统计值直接改成当前点而保持原差值。

## 3. 百分比出口代理仍被标题描述为已确认“不断流”

实际结果包括：丰深1 **04:52:48** 出口 23.01%、蓬兴1 **12:53:09** 的停泵观测。输入语义为 `ValveOpeningProxy`，当前标题统一为“停泵后出口流量持续不断流”，正文则为“停泵后出口流量持续非零”，并在 `uncertainties` 声明不能计算返出体积或进出口流量差。

这里不是出口数值读错。[Domain 的停泵证据:5158](D:/swpu_research/project/kick_detection_system/src/KickDetectionSystem.Domain/Algorithms/UnifiedKickDetectionEngine.cs:5158) 根据原生单位门槛及稳定停泵窗口评价持续非零信号，能支持流动核查；但标题 [349 行](D:/swpu_research/project/kick_detection_system/src/KickDetectionSystem.Infrastructure/Services/OperatorEventPresentationBuilder.cs:349) 不区分真流量和代理信号，强于正文 [162 行](D:/swpu_research/project/kick_detection_system/src/KickDetectionSystem.Infrastructure/Services/OperatorEventPresentationBuilder.cs:162) 的限定。

建议保持“出口流量”这一已约定通道名称，但代理场景用“停泵后出口流量信号持续非零，待核查流动状态”；真实体积流量才使用不带信号限定的“持续不断流”。标题、主参数、事实和不确定性应使用一致的测量语义。

## 已排除的误判和测试边界

- 当前普通正残差已经命名为“偏高/低于参考”，不是一律写“持续增加/下降”；`conditional_reference` 与局部 `short_window` 的参考也已分别表达。不能把此前已修复的残差→持续趋势问题重复当成当前所有文案的缺陷。
- 当前正文会给较早原子标自身时刻，并优先用其自己的 `Measurement`。本次 9 观测中没有发现旧原子被无条件配上最新原始值；发现的是第 1 项的**标题未保留时间边界**。
- 当前中位数与曲线末点不同是设计口径差异，9 个观测中已复核的数值与源 CSV 的相应统计相符。展示缺口和算术错误应分开报告。
- 已重新构建并执行 `dotnet test tests/KickDetectionSystem.Domain.Tests/KickDetectionSystem.Domain.Tests.csproj --no-restore --filter FullyQualifiedName~OperatorEventPresentationBuilderTests --nologo -v minimal`，17/17 通过。既有 `RetainedEvidenceCannotBorrowALaterRawMeasurement` 验证正文不借用新值，却未要求标题标明旧时刻；`PaddleOpeningNeverClaimsVolumetricFlowOrANormalEnvelopeExceedance` 验证单位和不确定性，未要求代理标题避免“不断流”。这些测试通过不否定上述文字偏差。

建议补的回归应直接锁定：旧池增原子仍参与事件资格、当前池量已回落时，标题不能表现为当点仍增加；`operation_anchor` 描述必须声明近30秒统计子窗；代理停泵标题与正文的信号级措辞一致。检测器等级和原始曲线均应保持不变。
