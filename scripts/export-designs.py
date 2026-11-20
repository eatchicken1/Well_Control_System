"""Prepare and package the current design review. Screenshots come from the browser.

python scripts/export-designs.py prepare
python scripts/export-designs.py package
"""
from pathlib import Path
import hashlib
import json
import sys
import zipfile

ROOT = Path(__file__).resolve().parents[1]
DESIGN = ROOT / "最新设计"


def write(path, text):
    path.write_text(text, encoding="utf-8", newline="\n")


def prepare():
    pages = json.loads((DESIGN / "manifest.json").read_text(encoding="utf-8-sig"))
    pages = [p for p in pages if not p.get("acceptance")]
    descriptions = {
        "02-monitoring": "六类参数共用真实时间轴，事件道保持窄幅，以 L0–L4 阶梯曲线表达公开告警。",
        "04-event-detail": "关键状态集中展示；异常观测、末次测量与事件窗口趋势分层呈现，首屏可见四条事件阶段。",
        "04b-event-evidence": "按事件自身测点展示趋势，提供首末净变、实测范围及可展开的分段变化；保留原始单位。",
        "04d-event-timeline": "逐条呈现服务端状态和等级变化；当前告警、历史最高与人工确认独立展示。",
        "04c-event-actions": "人工复核记录与操作区分栏；知悉确认、误报复核分别说明，保存状态与错误就地反馈。",
    }
    tabs = {"04b-event-evidence":"证据与参数", "04d-event-timeline":"事件时间线", "04c-event-actions":"处置记录",
            "08b-survey":"测斜轨迹", "08d-association":"数据关联", "11b-sound":"报警提示", "11c-account":"账户安全"}
    for page in pages:
        page["src"] = f"images/{page['key']}.jpg"
        page["darkSrc"] = f"images/dark-{page['key']}.jpg"
        page["desc"] = descriptions.get(page["key"], page["desc"])
        page["group"] = "事件复核" if page["route"] in ["event", "alarms"] else "作业监测" if page["route"] in ["overview", "monitoring", "history", "baseline"] else "资料与设置"
        if page["key"] in tabs:
            page["tab"] = tabs[page["key"]]
        if page["route"] == "event":
            page["wideSrc"] = f"images/wide-{page['key']}.jpg"
            page["darkWideSrc"] = f"images/dark-wide-{page['key']}.jpg"
    for suffix, title, state, desc in [
        ("b", "循环监测总览 · 单井预警", "single-well", "仅一口井时集中展示井况、循环流程与状态操作，设备保持比例，事件入口与摘要相邻。"),
        ("c", "循环监测总览 · 单井正常", "single-normal", "无活动报警时保留实时监测与历史回放入口；仅配置一井时省去筛选、搜索和分页。"),
        ("d", "循环监测总览 · 单井暂停", "single-paused", "暂停时明确保留末值，提供开始监测入口，不清除已有事件状态。"),
    ]:
        key = f"01{suffix}-overview-single"
        entry = dict(key=key, title=title, route="overview", state=state, desc=desc,
                     src=f"images/{key}.jpg", darkSrc=f"images/dark-{key}.jpg", group="作业监测", acceptance=True)
        if state == "single-well":
            entry.update(wideSrc=f"images/wide-{key}.jpg", darkWideSrc=f"images/dark-wide-{key}.jpg")
        pages.append(entry)
    states = [
        ("04e-event-loading", "事件详情 · 加载中", "loading", None, "读取过程明确反馈，尚未取得的测量值显示占位。"),
        ("04f-event-error", "事件详情 · 读取失败", "error", None, "失败状态与空数据区分，保留事件身份并提供重试入口。"),
        ("04g-event-empty", "事件详情 · 无窗口测点", "empty", "证据与参数", "无事件测点时展示明确空态，末次测量不以当前井数据替代。"),
        ("04h-event-missing", "事件详情 · 测量缺失", "missing", "证据与参数", "总池体积缺测保持断线；通道缺失不以零值或末值填补。"),
        ("04i-event-closed", "事件详情 · 关闭待复核", "closed", "事件时间线", "保留过程等级变化与末尾 L0；关闭待复核、当前告警和历史峰值独立表达。"),
        ("04j-event-reviewed", "事件详情 · 已人工确认", "acknowledged", "处置记录", "展示真实记录结构中的确认人、时间与备注，确认后保留监测等级。"),
        ("04k-event-confirm", "事件详情 · 知悉确认弹窗", "ready", None, "原生模态对话框约束焦点、支持 Escape；保存期间禁用重复提交。"),
        ("04l-event-review-failed", "事件详情 · 保存失败", "save-error", None, "保存失败保留备注，错误在弹窗内展示，允许重试。"),
        ("04m-event-no-record", "事件详情 · 暂无事件", "no-events", None, "无事件与读取失败分开表达，不用 L0 标识未知事件。"),
        ("04n-event-parameters", "事件详情 · 参数统计与分段", "ready", "证据与参数", "内部滚动可达全部测量统计；可展开分段时段、变化量与平均变化率。"),
    ]
    for key, title, state, tab, desc in states:
        page = dict(key=key, title=title, route="event", state=state, tab=tab, desc=desc,
                    src=f"images/{key}.jpg", darkSrc=f"images/dark-{key}.jpg", group="状态验收", acceptance=True)
        if key in ["04k-event-confirm", "04l-event-review-failed"]:
            page["dialog"] = True
        if key == "04l-event-review-failed":
            page["submit"] = True
        if key == "04n-event-parameters":
            page["scroll"] = True
        pages.append(page)
    for route, prefix, label in [("monitoring", "02", "实时监测"), ("history", "05", "历史回放")]:
        for suffix, hover, name, desc in [
            ("b", "point", "测点悬浮", "浮窗只显示悬浮时刻的测量；顶部参数、最新时钟与事件等级始终保留最新测点。"),
            ("c", "event", "事件简介", "右侧等级曲线悬浮显示按服务端事件编号匹配的事件标题、简介和测点等级，顶部不随光标变化。"),
        ]:
            key = f"{prefix}{suffix}-{route}-hover"
            pages.append(dict(key=key, title=f"{label} · {name}", desc=desc, route=route, hover=hover,
                              src=f"images/{key}.jpg", darkSrc=f"images/dark-{key}.jpg", group="状态验收", acceptance=True))
    enterprise_states = DESIGN / "enterprise-states.json"
    if enterprise_states.exists():
        for entry in json.loads(enterprise_states.read_text(encoding="utf-8")):
            pages.append({**entry, "acceptance": True, "group": "状态验收",
                          "src": f"images/{entry['key']}.jpg", "darkSrc": f"images/dark-{entry['key']}.jpg"})
    curve_states = DESIGN / "curve-fill-states.json"
    if curve_states.exists():
        for entry in json.loads(curve_states.read_text(encoding="utf-8")):
            pages.append({**entry, "acceptance": True, "group": "曲线推进验收",
                          "src": f"images/{entry['key']}.png", "darkSrc": f"images/dark-{entry['key']}.png"})
    write(DESIGN / "manifest.json", json.dumps(pages, ensure_ascii=False, indent=2) + "\n")
    template = (ROOT / "scripts/design-gallery.template.html").read_text(encoding="utf-8")
    write(DESIGN / "design-gallery.html", template.replace("__MANIFEST__", json.dumps(pages, ensure_ascii=False).replace("</", "<\\/")))
    screenshot_count = sum(bool(page.get(key)) for page in pages for key in ["src", "darkSrc", "wideSrc", "darkWideSrc"])
    write(DESIGN / "阅读说明.txt", f"""WCS / 最新设计 · 2026-10-28

design-gallery.html：直接双击打开。支持搜索、分组、明暗主题、1366/1920 尺寸及键盘切换。
preview.html：在已运行的本地开发服务中查看交互验收。
本地入口：http://127.0.0.1:5173/最新设计/design-gallery.html
详情预览：http://127.0.0.1:5173/最新设计/preview.html?page=event

图集保留此前45状态/100张合成设计基准，新增方案一曲线推进的当前共享组件验收；合计{len(pages)}个状态、{screenshot_count}张截图。事件详情与单井总览另有1920×1080视图。
2026-10-28 曲线推进：按用户最新更正，最新点始终位于泳道底部；未满窗按实际已有时间跨度铺开，满所选30分钟/1小时后再整体上移。监测、回放、左侧时钟及事件曲线共用窗口。边界、跨日、跟随暂停和真实历史效果见曲线推进验收.html。
2026-10-27 企业级审查：主代理逐页审查，GPT-6.1 Terra（xhigh）实施，主代理独立验收；保留合理布局，修订数据状态、保存行为、操作入口及双主题可读性。
2026-10-27 单井更新：总览仅显示一口井时自动聚焦井况与有界循环流程，状态和操作集中展示；覆盖正常、预警、暂停与双主题。
2026-10-27 更新：参数悬浮仅改变浮窗，顶部始终显示最新测点；右侧事件曲线悬浮显示关联事件简介。
设计图集使用明确标注的隔离合成数据。事件与服务端写入仅在隔离设计场景模拟；真实后端证据在真实联调与曲线推进验收中分别说明，不混淆数据来源。
正式应用按原认证与后端数据流程运行。新增真实联调/index.html 单独记录本轮正式页面、后端接口和受控验收数据结果；既有图集保留为此前设计基准。

验收报告.md：本次发现、修订范围、验证记录、已知限制。
企业级设计审查.md：逐页判断、整改要求及独立验收结论。
企业级审查对照.html：逐页改前/改后截图与结论，可直接双击打开。
企业级验收结果.json：主代理独立交互检查、返修记录及验证边界。
真实联调/index.html：正式前后端联调、独立返修和实际截图；以其中标注的验证范围为准。
quality-checks.json：浏览器检查记录。
release.json：截图校验值和交付版本。
precision-white-designs.zip：本次图集与验收说明。
precision-white-source.zip：完整前端工作快照（不包含 .env、凭据、node_modules 或旧压缩包）。

后续更新：先改共享页面组件，再重新浏览器截图，最后运行 python scripts/export-designs.py package。
不要手工修图代替真实组件渲染，也不要将合成数据接入正式运行入口。
""")
    print(f"Prepared {len(pages)} page states.")


def package():
    pages = json.loads((DESIGN / "manifest.json").read_text(encoding="utf-8"))
    paths = sorted({p[key] for p in pages for key in ["src", "darkSrc", "wideSrc", "darkWideSrc"] if p.get(key)})
    missing = [path for path in paths if not (DESIGN / path).is_file()]
    if missing:
        raise SystemExit(f"Missing screenshots: {missing}")
    audit_paths = sorted(path.relative_to(DESIGN).as_posix() for folder in ["audit-before", "audit-acceptance"]
                         for path in (DESIGN / folder).rglob("*") if path.is_file())
    audit_docs = [path for path in ["企业级设计审查.md", "企业级审查对照.html", "企业级验收结果.json", "enterprise-states.json"] if (DESIGN / path).is_file()]
    real_paths = sorted(path.relative_to(DESIGN).as_posix() for path in (DESIGN / "真实联调").rglob("*") if path.is_file())
    real_results_path = DESIGN / "真实联调/验收结果.json"
    real_results = json.loads(real_results_path.read_text(encoding="utf-8")) if real_results_path.exists() else None
    curve_docs = [name for name in ["curve-fill-preview.html", "curve-fill-preview.jsx", "curve-fill-states.json", "曲线推进验收.html", "curve-fill-results.json"] if (DESIGN / name).is_file()]
    curve_paths = sorted(path.relative_to(DESIGN).as_posix() for path in (DESIGN / "曲线推进证据").rglob("*") if path.is_file())
    curve_results = DESIGN / "curve-fill-results.json"
    release = {"version":"2026-10-28.2" if curve_results.exists() else "2026-10-27.4" if real_results else "2026-10-27.3", "pageStates":len(pages), "screenshots":len(paths),
               "data":"design baseline: isolated synthetic fixtures; real integration evidence separately scoped", "backendValidation":real_results["overall"] if real_results else "unavailable",
               "curveFillValidation":json.loads(curve_results.read_text(encoding="utf-8"))["overall"] if curve_results.exists() else "unavailable",
               "images":{path:hashlib.sha256((DESIGN/path).read_bytes()).hexdigest() for path in paths},
               "auditEvidence":{path:hashlib.sha256((DESIGN/path).read_bytes()).hexdigest() for path in audit_paths},
               "realIntegrationEvidence":{path:hashlib.sha256((DESIGN/path).read_bytes()).hexdigest() for path in real_paths},
               "curveFillEvidence":{path:hashlib.sha256((DESIGN/path).read_bytes()).hexdigest() for path in curve_paths}}
    write(DESIGN / "release.json", json.dumps(release, ensure_ascii=False, indent=2) + "\n")
    with zipfile.ZipFile(DESIGN / "precision-white-designs.zip", "w", zipfile.ZIP_DEFLATED) as archive:
        for relative in paths + audit_paths + audit_docs + real_paths + curve_docs + curve_paths + ["manifest.json", "design-gallery.html", "阅读说明.txt", "验收报告.md", "release.json", "quality-checks.json"]:
            archive.write(DESIGN / relative, relative)
    source_paths = ["src", "public", "precision-white/prototype/src", "precision-white/prototype/public", "precision-white/prototype/worker", "precision-white/prototype/tests", "precision-white/prototype/scripts", "scripts"]
    with zipfile.ZipFile(DESIGN / "precision-white-source.zip", "w", zipfile.ZIP_DEFLATED) as archive:
        for relative in source_paths:
            for file in (ROOT / relative).rglob("*"):
                if (file.is_file() and not any(part in {"__pycache__", "node_modules", ".git"} for part in file.parts)
                        and not file.name.startswith(".env")):
                    archive.write(file, file.relative_to(ROOT).as_posix())
        for relative in ["AGENTS.md", "README.md", "ATTRIBUTIONS.md", "package.json", "package-lock.json", "pnpm-lock.yaml", "pnpm-workspace.yaml", "postcss.config.mjs", "default_shadcn_theme.css", "index.html", "vite.config.ts", "tsconfig.json", "vite-env.d.ts", "precision-white/prototype/package.json", "precision-white/prototype/package-lock.json", "precision-white/prototype/vite.config.mjs", "precision-white/prototype/index.html", "precision-white/prototype/AGENTS.md", "precision-white/prototype/.openai/hosting.json", "最新设计/preview.html", "最新设计/review.jsx", "最新设计/阅读说明.txt", "最新设计/验收报告.md", "plan/曲线推进方案一-2026-10-28.md"]:
            if (ROOT/relative).is_file():
                archive.write(ROOT / relative, relative)
        for relative in audit_docs:
            archive.write(DESIGN / relative, f"最新设计/{relative}")
        for relative in real_paths:
            archive.write(DESIGN / relative, f"最新设计/{relative}")
        for relative in curve_docs + curve_paths:
            archive.write(DESIGN / relative, f"最新设计/{relative}")
    print(f"Packaged {len(paths)} screenshots and the current frontend sources.")


if __name__ == "__main__":
    if len(sys.argv) != 2 or sys.argv[1] not in ["prepare", "package"]:
        raise SystemExit("Usage: python scripts/export-designs.py prepare|package")
    {"prepare":prepare, "package":package}[sys.argv[1]]()
