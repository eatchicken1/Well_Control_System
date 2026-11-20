"""Record the primary reviewer's final judgments after browser acceptance.

These judgments are manual review results, not conclusions inferred from a build.
"""
from pathlib import Path
import json
from PIL import Image, ImageStat

ROOT = Path(__file__).resolve().parents[1]
DESIGN = ROOT / '最新设计'
EVIDENCE = ROOT / 'output/playwright/enterprise-audit'


def write_json(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + '\n', encoding='utf-8', newline='\n')


def main():
    captures = json.loads((EVIDENCE / 'after-captures.json').read_text(encoding='utf-8'))
    pages = json.loads((DESIGN / 'manifest.json').read_text(encoding='utf-8'))
    results = json.loads((DESIGN / '企业级验收结果.json').read_text(encoding='utf-8'))
    interactions = json.loads((EVIDENCE / 'interactions.json').read_text(encoding='utf-8'))
    # Preserve the first failed reload check and its successful repair separately.
    for item in interactions:
        if item['id'] == 'annotation-persistence':
            item.update(passed=False, status='初验失败，R3 已修复', observations='覆盖率和 CSV 已持久化，但初验发现重载默认表单未回显，后由 R3 修复并另行复测。')
        if item['id'] == 'association-narrow-layout':
            item['observations'] = '1366/1024/900 宽度的工程关联表单无横向溢出；900 时表单移到图下方，通过内部滚动可达。'
    additions = [
        ('display-empty-range-focus', '空入口量程被拒绝，两个边界 aria-invalid=true，焦点移到入口流量最小量程。'),
        ('display-at-least-one-group', '取消六组后保存被拒绝，显示请至少保留一组曲线，焦点定位第一组。'),
        ('display-apply-persist-reset', '手工40–60实际应用；重新打开runtime监测再进配置仍读回40。点击恢复默认后监测实际量程恢复50/52/54。'),
        ('plot-panel-gap-repair', 'R3 后第二单位顶部距上一底刻度底部14px，无重叠；纵向泳道未变。'),
        ('event-review-failure-escape', '合成写入失败保留中文备注和错误；由确认按钮实际打开后Escape关闭，焦点返回触发按钮。'),
        ('hover-header-regression', '监测/回放×明暗：09:20浮窗压力22.12MPa，顶部仍22.3MPa、09:30；事件浮窗L3及简介，顶部仍最新L2。8张悬浮截图头部文本均前后一致。'),
        ('login-demo-label-contrast', '独立读取深色环境标签计算样式，前景rgb(219,233,255)、背景rgb(48,75,112)，对比约7.23:1；未据此声称整页无障碍合规。'),
        ('single-waiting-first-point', '没有首点时未启动、缺测—、监测中0/1；合成开始后等待首点、监测中1/1，已知活动事件始终保留。真实现场启停未验证。'),
        ('fresh-tab-all-states-console', '稳定代码45种状态在新标签逐一打开，无console error/warn。'),
    ]
    existing = {item['id'] for item in interactions}
    for identifier, note in additions:
        if identifier not in existing:
            interactions.append(dict(id=identifier, passed=True, observations=note))
    findings = {
        'A01': '深色事件/基线时钟和测斜轴名可读；横向双子图单位经返修留出14px净间距。',
        'A02': '示例基线有实测曲线和参考线，量程容纳两者；runtime无测点显示空态，不显示假零或演示时钟。真实重置API未联调。',
        'A03': '1366首屏唯一详情按钮可见，侧栏正文单独滚动，保留事件身份。',
        'A04': '空值/范围/至少一组均验证；错误焦点、手工范围跨重载及恢复自适应实际通过。',
        'A05': '动作按连接/提示/密码分开；不支持项只读。连接失败保留草稿，现有服务调用已接线；未输入或修改正式凭据，真实写入未联调。',
        'A06': '数据表只读，出口解释明确全局；未知不默认单位，显式保存、失败和同会话回读通过；1366/1024/900无横向溢出。',
        'A07': '示例资料标明来源；runtime逐井未知资料不显示齐全、固定更新时间或数据连续性。',
        'A08': '资料加载/失败/空态与重试通过；缺资料不借示例，示例井深一致2814m，缺测与登记值区分，无假编辑成功。',
        'A09': '示例本机标注选择不保存、83%禁完成、保存后100%、CSV、重载回显与冻结通过；正式runtime无数据集显示空态，不伪造一致率。',
        'A10': '辅助文案与环境标签对比改善；深色表单背景正确；正式认证未联调。',
        'A11': 'Enter激活统计定位后焦点转到event-parameter-statistics，内部滚动及分段展开通过。',
        'A12': '前端未知值/无首点/已知事件处理通过；已归一化为0的原始缺失等级无法在本层还原，真实数据契约仍需核实。',
    }
    notes = [
        '保留设备关联的多井循环行；已展示井数与监测中数量分开，已知事件不被缺测抹除。原始等级归一化限制见A12。',
        '保留六组纵向曲线；参数及事件悬浮回归通过，顶部最新时钟、参数与等级不随光标变化。',
        '修复详情入口落到首屏外；正文可滚动，底部查看详情保持可见。',
        '保留关键状态和首屏阶段，深色横轴可读；1366和1920双主题通过。',
        '增加统计/分段定位；Enter后目标接收焦点，内部滚动可达。深色时钟可读。',
        '保留逐阶段源时间与等级；关闭待复核、L0和长编号状态重新截图，内部滚动保持。',
        '保留记录/操作分栏；保存失败保留备注，真实按钮触发后Escape返回焦点。正式服务写入未联调。',
        '保留回放结构，双主题参数与事件悬浮通过；15分钟/清空起点的fixture缺少更新方法，真实运行时端到端仍待后端联调，未记为通过。',
        '修复示例实测曲线；实测与参考量程一致，真实无点空态无假零和演示时间轴。',
        '示例与运行时来源分明；逐井未知资料、更新时间及接入连续性不再凭空确定。',
        '保留工程图/表对照，资料缺失不借样例。图底部通过内部滚动可达；维护写入明确由资料系统管理。',
        '保留测斜角度和表格；深色轴名改为可读主题文字，真实缺资料保持空态。',
        '明确全局出口解释、未知值与显式保存；成功内存回读/失败草稿及900/1024/1366布局通过。',
        '示例图底部与顶部均2814m；runtime缺测显示—，无假正常等级或演示时钟；已知关联事件可进入。',
        '数字边界及至少一组验证、字段错误/焦点、40–60保存重载和恢复50–54自适应通过。',
        '按实际能力应用连接；未知出口保留未确认，失败保留草稿。无能力时只读，真实API未验证。',
        '未接入报警声音/过期设置不再给假保存；仅保留明确标识的本机示例试听。实际报警音效未实现。',
        '独立更新密码动作与字段标签，使用既有认证能力；本轮未输入或修改凭据，真实认证/失败状态需用户环境验证。',
        '本机区间草稿/覆盖率/显式保存/完成门槛/CSV通过；修复重载表单不回显；正式数据集未接入，不显示伪造算法一致率。',
        '保留登录结构；辅助文字与深色表单改善，环境标签对比约7.23:1。真实登录和全页无障碍合规未验证。',
        '保留单井聚焦布局，1366/1920双主题通过；事件摘要与操作相邻，未收到测点时等待数据。',
        '正常状态由已知测点给出；仅配置一井时省去筛选、搜索、分页，保留监测/回放入口。',
        '暂停保留已知末值、既有事件和开始入口；未知首点不冒充已保留末值。现场启停未联调。',
    ]
    assert len(notes) == 23
    results.update(
        overall='23个页面视图已逐页审查；12类整改完成前端范围独立验收，经过三轮返修。保留合理结构。真实后端与原始缺失等级归一化边界未完成生产验收。',
        afterCaptures=len(captures), totalPageStates=len(pages), interactions=interactions,
        pages={p['key']:dict(status='前端验收通过' if p['route'] != 'history' else '设计通过 · 运行时待联调', note=note) for p, note in zip(pages[:23], notes)},
        repairs=[
            dict(id='R1', found='工程关联窄面板溢出、深色环境标签过浅、缺少恢复默认量程、横向子图单位挤压。', result='前三项独立复测通过；子图间距继续R3。', evidence=['audit-acceptance/engineering-association-1024.jpg','audit-acceptance/engineering-association-900.jpg','audit-acceptance/display-restored-adaptive.jpg']),
            dict(id='R2', found='基线/井筒空测点仍显示零图例和演示时钟；无首点总览误称保留末值且丢失已知事件入口。', result='独立复测通过，缺测、等待、既有事件分别表达。', evidence=['images/06b-baseline-empty.jpg','images/09b-wellbore-empty.jpg','images/01e-overview-unknown.jpg']),
            dict(id='R3', found='横向子图第二单位仍贴近上一底刻度；标注重载默认表单未读取保存记录。', result='单位净间距14px；重载立即回显循环/静止/中文备注，复测通过。', evidence=['images/12-research.jpg','audit-acceptance/annotation-reloaded-correct.jpg']),
        ],
    )
    for finding in results['findings']:
        finding.update(status='前端范围通过' if finding['id'] != 'A12' else '前端通过 · 上游契约待核实', note=findings[finding['id']])
    results['validation'].update(
        prototypeTests={'command':'npm test','passed':80,'failed':0},
        mainBuild={'command':'npm run build','result':'passed','warning':'existing JS bundle over500kB; no new dependency'},
        whitespace='git diff --check on modified product sources: passed',
        images='100 current images;90 at1366×768 and10 at1920×1080; dimensions, nonblank, UTF-8 and browser/internal page overflow checks passed',
        responsive='工程关联1366/1024/900 independent browser checks passed; proof views also include1280×720',
        console='fresh tab45 scenarios:0 error/warn',
        acceptanceFixtureOrigin='127.0.0.1:5181 used for clean deterministic captures; same shared sources as5173',
        unresolved=[
            '真实后端未运行：正式登录/认证权限/API持久化/现场启停/并发与长时间稳定性未验收。',
            '既有WellControlContext将原始缺失advisoryLevel规范化为0；UI不能从0还原缺失来源，本轮不修改检测契约。',
            '历史回放fixture不提供更新起点/时间窗口的方法；15分钟与清空起点的UI端到端测试未完成，逻辑隔离测试通过。',
            '正式离线数据集、报警声音策略、过期策略未接入；明确空态或只读，未以假成功替代。',
        ],
    )
    write_json(DESIGN / '企业级验收结果.json', results)
    quality = json.loads((DESIGN / 'quality-checks.json').read_text(encoding='utf-8'))
    quality['enterpriseRevision'] = {key:results[key] for key in ['version','overall','reviewedViews','beforeCaptures','afterCaptures','validation']}
    for row in captures:
        im = Image.open(DESIGN / row['src']).convert('RGB')
        expected = (1920,1080) if row['wide'] else (1366,768)
        assert im.size == expected and max(ImageStat.Stat(im).stddev) > 2
        assert row['encodingOk'] and not row['browserOverflow'] and not row['pageOverflow']
        if 'hoverKeepsHeader' in row:
            assert row['hoverKeepsHeader']
        row.update(imageDimensions=list(im.size), contentPresent=True, runtimeError=False)
    quality['checks'] = captures
    write_json(DESIGN / 'quality-checks.json', quality)
    document = (DESIGN / '企业级设计审查.md').read_text(encoding='utf-8')
    document = document.replace('P1：83% 时完成按钮仍可用；选择待标注区间即算 100%，无需保存；导出不一定是标注', 'P1：83% 时完成按钮仍可点击（原处理器有拦截）；选择待标注区间即算 100%，无需保存；导出不一定是标注')
    document = document.split('## 实施与最终验收')[0] + '## 实施与最终验收\n\n'
    document += results['overall'] + '\n\n'
    document += '| 项目 | 独立验收结论 |\n| --- | --- |\n'
    document += '\n'.join(f"| {item['id']} · {item['title']} | {item['note']} |" for item in results['findings']) + '\n\n'
    document += '主代理保留43张改前证据，重新拍摄100张当前截图，覆盖45种状态、明暗主题及指定宽屏。页面合理部分保留；完整逐页结论和前后截图见[企业级审查对照](企业级审查对照.html)，交互、三轮返修和未验证边界见[验收结果](企业级验收结果.json)。\n\n'
    document += '验收中发现的标注重载问题已记录为初验失败，并在R3后另行通过，未删去失败记录。工程关联1024/900、量程输入焦点和重置、CSV实际下载、统计键盘定位、事件弹窗失败及Escape均经过实际操作。\n\n'
    document += '构建通过；80项原型测试通过，0失败；45种状态的新浏览器标签无error/warn。100张图像尺寸、非空、中文编码及页面溢出检查通过。未新增依赖。\n\n'
    document += '### 尚未完成的生产验证\n\n' + '\n'.join(f'- {note}' for note in results['validation']['unresolved']) + '\n\n'
    document += '这是前端设计和隔离场景验收结果，不是整套系统企业生产准入或无障碍合规认证。\n'
    (DESIGN / '企业级设计审查.md').write_text(document, encoding='utf-8', newline='\n')
    summary = (DESIGN / '验收报告.md').read_text(encoding='utf-8').replace('当前版本：2026-10-27.2', '当前版本：2026-10-27.3')
    marker = '## 2026-10-27 企业级全页面审查'
    if marker not in summary:
        section = '''## 2026-10-27 企业级全页面审查

本轮由主代理审查23个页面视图，给出12类整改要求，交由GPT-6.1 Terra（xhigh/极高）实施，主代理独立验收并提出三轮返修。最终覆盖45种状态、100张当前截图，另保留43张改前原图及交互证据。以下旧轮次的数量和测试项数仅用于追溯。

重点整改：深色图表文字、基线实测与缺测、事件详情入口、量程验证与恢复自适应、设置的真实保存边界、全局出口语义、每井资料可信度、工程资料空态、本机离线标注与CSV、登录对比和证据定位。总览、纵向曲线和事件详情合理结构保留；悬浮顶部不变和单井聚焦继续回归。

80项原型测试、主构建、UTF-8及定向差异空白检查通过；45状态新标签无console error/warn。100张最终图片尺寸与内容检查通过。

逐页判断、优化要求和对照请看[企业级设计审查](企业级设计审查.md)、[前后对照](企业级审查对照.html)和[独立验收结果](企业级验收结果.json)。真实后端不可达、回放fixture未提供更新方法、原始缺失等级被既有归一化转为0等边界已明确列出，未记为生产通过。

'''
        position = summary.index('## 2026-10-27 单井总览修订')
        summary = summary[:position] + section + summary[position:]
    (DESIGN / '验收报告.md').write_text(summary, encoding='utf-8', newline='\n')
    print('Recorded 23 page verdicts,12 findings,3 repair rounds and100 final images.')


if __name__ == '__main__':
    main()
