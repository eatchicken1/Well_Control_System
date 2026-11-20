"""Record the primary reviewer's observed real integration verdicts.

These are manual acceptance findings, not results inferred from screenshot presence.
Run only after the browser interactions documented in this session.
"""
from pathlib import Path
import json
import shutil
import zipfile

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'output/playwright/real-integration-20261027'
DEST = ROOT / '最新设计/真实联调'
BACKEND = Path('D:/swpu_research/project/kick_detection_system')


def main():
    cases = [
        ('replay-input', '回放起点清空与真实首点', '通过',
         '清空后输入为空、开始禁用。丰深1实际时间索引含224896条历史测点；输入2025-08-24 00:00后，后端日志确认回放源窗口从该点开始，不再被发现时间2025-08-25 04:53覆盖。实际创建会话返回202。',
         ['01-replay-empty', '03-history-paused']),
        ('hover', '测点悬浮与顶部最新值', '通过',
         '最终版暂停在00:01:25；压力悬浮显示00:00:30、立管28.54 MPa和套管0.39 MPa，顶部仍为最新00:01:25。悬浮前后全部strong显示值逐项相等。',
         ['04-real-hover', '27-history-final-light']),
        ('replay-isolation', '暂停、停止与实时隔离', '通过',
         '15/30分钟窗口可切换，暂停保留末值；停止后显示回放已结束和重新开始。切回实时页所有通道保持缺测，未沿用历史值。仅停止本轮创建的历史会话。',
         ['26-history-stopped', '28-realtime-isolation']),
        ('well-maintenance', '井资料创建、更新与失败反馈', '通过（停用验收井）',
         '新增QA-20261027-UI验收，数值ID31，规范井号QA-20261027-UI，状态inactive，数据表rt_000027。普通区块PUT返回200且列表GET读回；九项通道字段原样保留，池体积标定仍为unconfigured。使用重复井号触发409，弹窗保留草稿和明确错误；取消后重开仍为原井号。',
         ['17-qa-save-readback', '29-profile-save-conflict', '07-profile-dark']),
        ('identity', '数值主键与工程深链接', '通过',
         '/well-management/31准确选中未加入总览的验收井；/well-management/3准确定位大深001-H5，其管理规范井号为大深001H5。未按显示名称或数组顺序猜测身份。新井无工程资料时显示明确空态。',
         ['18-qa-deeplink', '20-engineering-id3']),
        ('overview', '单井布局和连续选择', '通过',
         '快速连续取消三井后仅丰深1，刷新仍保持。单井页集中展示井信息、循环流程和状态操作，不展示多井筛选与分页；明暗主题均核查。最后连续恢复原四井并刷新确认：丰深1、大深001-H5、磨溪019-H9、J001。',
         ['15-overview-one-dark', '16-overview-one-light', '30-overview-wide']),
        ('baseline', '参考基线等待态与未执行重置', '通过',
         '无参考快照时显示等待会话/暂无参考，不再暗示正在积累，也不取临时历史回放冒充实时参考。仅在停用验收井测试重置：后端200但reset:false/status:not_running，弹窗保留说明并明确参考未重置。SI单位、真实零和未知语义由定向测试覆盖。',
         ['23-baseline-waiting', '19-baseline-no-reset']),
        ('settings', '当前井通道配置和设置边界', '通过',
         '设置与数据关联展示当前井实际九项测量配置；J001入口/出口为已标定L/s，版本和池标定标识来自服务端。全局设置不承诺改变现场检测语义；未接入的报警提示如实说明。数据表只读，未修改现场连接、标定或账户。',
         ['10-settings-contract', '25-data-association', '31-settings-wide']),
        ('engineering-quality', '工程资料与源数据核查', '通过（原始资料待核查）',
         '真实井结构、BHA、轨迹和数据关联可达。大深登记井深3540.61m，但源结构最高6132m、已提供BHA长度合计3546m；页面就地提示核查源资料，保留全部原始行，没有修造数据库或把超限值隐藏。无遥测时井筒动态参数保持缺测。',
         ['20-engineering-id3', '24-survey-real', '21-wellbore-empty']),
        ('offline', '离线盲标完整文件流程', '通过（本机合成验收文件）',
         '仅使用明确标识synthetic-ui-acceptance-only的7点本机文件，不接入现场检测。完成09:00–09:06覆盖、导出原始/审计CSV、重新导入恢复；拒绝含v1FineLabel的非法文件且保留现有标注。完成覆盖后导入QA对照并揭示，再追加带原因的修订。揭示前后原始盲标CSV字节相同，审计CSV含RevealAuditEvent和PostRevealRevision。中文标签、真实零与缺测说明均核查。',
         ['09-offline-reject', '22-offline-revision']),
        ('events', '事件空态与非空事件范围', '空态通过；真实非空事件未验证',
         'J001事件接口返回200且0条，页面显示空态并禁用空记录导出。未创建虚假告警或修改真实事件确认记录。跨日完整源时间排序、右侧事件简介匹配和未知等级由契约/原型测试覆盖；没有把此前合成事件页面认作真实事件端到端验收。',
         ['11-events-empty']),
        ('readiness', '缺测、公开等级与检查点状态', '展示通过；J001现场检测仍受阻',
         'J001无样本时显示—与告警等级尚不可用，不伪造L0；其检查点与当前运行版本不兼容，横幅带井名、中文摘要和可展开原始原因。未清空检查点或修改检测算法。其他井未完成检查点评估也按实际gate展示。',
         ['12-monitor-gate']),
        ('login', '正式认证与记住账户', '正式会话通过；记住选项为代码核查',
         '保留用户手动建立的正式登录会话，刷新和服务重启后仍可访问保护页面。记住账户受控传入真实提交逻辑，仅按选择保存/移除用户名；密码不写入该存储。为保留用户会话，本轮未退出再登录验证两个分支。', []),
    ]
    titles = {shot: title for _, title, _, _, shots in cases for shot in shots}
    shots = []
    for shot, title in titles.items():
        file = OUT / 'after' / f'{shot}.png'
        assert file.is_file(), file
        shots.append({'id': shot, 'title': title, 'path': file.relative_to(OUT).as_posix()})
    repairs = [
        ('R01', '历史警告代理仍指向不存在的5009端口。', '本机警告代理目标修正为实际后端5007；正式请求恢复200。'),
        ('R02', '清空起点会回填；异步时间索引以发现时间覆盖输入。', '清空保留为空、按钮禁用，使用实际首末点约束；真实源窗口复测通过。'),
        ('R03', '暂停后停止仍标为已暂停。', '停止状态优先显示回放已结束，最终复测通过。'),
        ('R04', '未配置标定的新井不能编辑普通资料。', '前后端允许保留已有unconfigured；事务行锁阻止旧草稿清除已批准标定，10项C#测试和真实PUT/GET通过。'),
        ('R05', '未加入总览的新井被静默切回J001。', '保留独立当前选井，ID31深链接及下拉复测通过。'),
        ('R06', '连续切换总览井会丢失先前选择。', '采用顺序保存和一次初始化；连续切换、刷新及恢复原四井均通过。'),
        ('R07', '检查点横幅不带井名、原始英文难理解。', '添加井名和中文摘要，原始原因可展开核查。'),
        ('R08', '离线标注英文交互和缺测默认量程容易误解。', '界面中文化且保留契约枚举/CSV键；缺测显示无可用测点。'),
        ('R09', '无参考会话仍称积累中；工程原始资料超出登记井深未提示。', '基线等待态和源资料核查提示均在正式页面验证。'),
        ('R10', '真实工程资料存在重名React key，资料弹窗React18 ref告警。', '保留重名源行并改用唯一键；遮罩转发Radix的ref。主代理重新打开大深工程与资料表单，新增控制台错误/警告为0。'),
    ]
    result = {
        'version': '2026-10-27.4',
        'deliveryReviewDate': '2026-10-28',
        'overall': '本轮正式页面与既有后端适配完成，已执行的关键链路通过独立联调；J001现场检测、真实非空事件和原始工程资料仍有明确保留项。',
        'cases': [dict(id=i, title=t, status=s, note=n, evidence=e) for i, t, s, n, e in cases],
        'screenshots': shots,
        'repairs': [dict(id=i, finding=f, result=r) for i, f, r in repairs],
        'validation': {
            'primary_frontend_build': 'pnpm build：通过（有现有大包与pnpm配置警告）',
            'primary_types': 'pnpm exec tsc --noEmit：通过',
            'primary_prototype_tests': 'npm test：86/86通过，包含跨日排序、事件悬浮、单位和工程核查',
            'primary_contract_tests': 'node --test：57/57通过，覆盖遥测、源时间、分页、盲标、测量契约和顺序保存',
            'primary_backend_tests': 'dotnet vstest 隔离构建的WellManagementContractTests：10/10通过',
            'backend_runtime': '正常重建启动5007，/health/ready 200，persistence ready；真实POST201、PUT200、GET200、预期冲突409、历史会话202及停止200均核查',
            'browser': '1366×768明暗主题；1920×1080总览/设置；返修后重新打开真实工程页与资料表单，新增控制台错误/警告0条',
            'encoding_and_package': '源码、报告与导出文本严格UTF-8往返；前后端相关差异空白检查、压缩包完整性和逐文件哈希校验通过（见package-check.json）',
        },
        'limitations': [
            'J001检查点与当前算法/运行契约不兼容，持续现场检测尚不能视为可用；需要单独确定检查点迁移或重建方案，本轮未重置。',
            '大深工程源资料的深度与BHA长度存在一致性问题，已提示核查；本轮不修改源数据库。',
            '真实非空事件详情、确认保存和完整事件至回放链本轮未端到端验证；合成设计基准与单元测试不能替代此项。',
            '离线标注仅在当前页面会话保留，需导出CSV继续；无服务端标注持久化API。验收文件为合成文件，不能作为现场研究结论。',
            '验收保留1口明确标识的停用测试井ID31/rt_000027；未删除该记录。创建过3个受控历史会话，均为丰深1历史回放；未启动现场实时监测，未删除衍生持久化记录。',
            '正式记住用户名的两个登录分支未再次退出登录实测；移动端、长时间稳定性与部署性能不属于本轮桌面联调结论。',
        ],
    }
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / 'results.json').write_text(json.dumps(result, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    DEST.mkdir(parents=True, exist_ok=True)
    for name in ['terra-implementation.md', 'hover-latest-invariant.json', 'baseline-reset-not-running.json',
                 'qa-well-save-readback.json', 'qa-save-conflict.json', 'final-replay-sessions.json',
                 'replay-service-evidence.txt', 'qa-primary-blind.csv', 'qa-primary-after-reveal.csv', 'qa-revision-after-reveal.csv', 'browser-final-console.json']:
        shutil.copy2(OUT / name, DEST / name)
    backend_files = ['src/KickDetectionSystem.Infrastructure/Services/MySqlWellProfileService.cs',
                     'tests/KickDetectionSystem.Domain.Tests/WellManagementContractTests.cs']
    with zipfile.ZipFile(DEST / 'backend-adaptation-source.zip', 'w', zipfile.ZIP_DEFLATED) as archive:
        for name in backend_files:
            archive.write(BACKEND / name, name)
    print(f'Recorded {len(cases)} manual verdicts and {len(shots)} selected screenshots.')


if __name__ == '__main__':
    main()
