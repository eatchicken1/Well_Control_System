"""Build the local audit report from the parent's captured evidence and verdicts.

Run after independent browser verification. Screenshots are copied byte for byte.
"""
from pathlib import Path
import html
import json
import shutil

ROOT = Path(__file__).resolve().parents[1]
DESIGN = ROOT / "最新设计"
EVIDENCE = ROOT / "output/playwright/enterprise-audit"


def escape(value):
    return html.escape(str(value), quote=True)


def main():
    before = json.loads((EVIDENCE / "before-captures.json").read_text(encoding="utf-8"))
    pages = json.loads((DESIGN / "manifest.json").read_text(encoding="utf-8"))
    results = json.loads((DESIGN / "企业级验收结果.json").read_text(encoding="utf-8"))
    rows = []
    for line in (DESIGN / "企业级设计审查.md").read_text(encoding="utf-8").splitlines():
        cells = [cell.strip() for cell in line.strip("|").split("|")]
        if len(cells) == 4 and cells[0].isdigit():
            rows.append(cells)
    assert len(rows) == 23
    (DESIGN / "audit-before").mkdir(exist_ok=True)
    for capture in before:
        target = DESIGN / "audit-before" / Path(capture["path"]).name
        shutil.copy2(capture["path"], target)
    sections = []
    for row, page in zip(rows, pages[:23]):
        number, title, finding, recommendation = row
        status = results.get("pages", {}).get(page["key"], {}).get("status", "待验收")
        note = results.get("pages", {}).get(page["key"], {}).get("note", "")
        images = []
        for theme, label in [("light", "浅色"), ("dark", "深色")]:
            if not any(item["key"] == page["key"] and item["theme"] == theme for item in before):
                continue
            previous = f"audit-before/{theme}-{page['key']}.jpg"
            current = page["darkSrc"] if theme == "dark" else page["src"]
            assert (DESIGN / previous).is_file() and (DESIGN / current).is_file()
            images.append(f'<details {"open" if theme == "light" else ""}><summary>{label} · 改前 / 改后</summary><div class="comparison">'
                          f'<figure><a href="{escape(previous)}" target="_blank"><img loading="lazy" src="{escape(previous)}" alt="{escape(title)} · 改前 · {label}"></a><figcaption>改前 · 本轮实际截图</figcaption></figure>'
                          f'<figure><a href="{escape(current)}" target="_blank"><img loading="lazy" src="{escape(current)}" alt="{escape(title)} · 改后 · {label}"></a><figcaption>改后 · 主代理独立验收截图</figcaption></figure></div></details>')
        sections.append(f'<section id="step-{number}"><div class="section-title"><h2>{number} · {escape(title)}</h2><span class="verdict">{escape(status)}</span></div>'
                        f'<p><b>改前判断：</b>{escape(finding)}</p><p><b>整改要求：</b>{escape(recommendation)}</p><p><b>独立验收：</b>{escape(note)}</p>{"".join(images)}</section>')
    nav = "".join(f'<a href="#step-{row[0]}">{row[0]} {escape(row[1])}</a>' for row in rows)
    validation = escape(json.dumps(results.get("validation", {}), ensure_ascii=False, indent=2))
    document = f'''<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>WCS · 全页面设计审查与独立验收</title>
<style>:root{{color-scheme:light;--ink:#19324f;--muted:#53677e;--blue:#195bd7;--line:#d5dfe9}}*{{box-sizing:border-box}}html{{scroll-behavior:smooth}}body{{margin:0;font:14px/1.7 'Segoe UI','Microsoft YaHei',sans-serif;background:#f5f7fa;color:var(--ink)}}header{{padding:32px max(24px,calc((100% - 1440px)/2));background:#fff;border-bottom:1px solid var(--line)}}header h1{{font-size:26px;margin:0 0 8px}}header p{{max-width:1050px;margin:8px 0;color:var(--muted)}}a{{color:var(--blue);text-decoration:none}}a:hover{{text-decoration:underline}}a:focus-visible,summary:focus-visible{{outline:2px solid var(--blue);outline-offset:4px}}main{{max-width:1488px;margin:24px auto;padding:0 24px}}nav{{display:flex;flex-wrap:wrap;gap:8px 18px;padding:20px;background:#fff;border:1px solid var(--line)}}nav a{{font-size:12px;min-height:28px;display:inline-flex;align-items:center}}section{{background:#fff;border:1px solid var(--line);padding:24px;margin:20px 0;scroll-margin-top:20px}}.section-title{{display:flex;align-items:center;justify-content:space-between;gap:16px}}h2{{font-size:20px;margin:0}}.verdict{{font-size:12px;color:#28664f;background:#e9f4ef;padding:3px 10px;border-radius:3px;white-space:nowrap}}section p{{margin:8px 0}}details{{margin-top:14px;border-top:1px solid var(--line);padding-top:14px}}summary{{cursor:pointer;color:var(--blue);min-height:28px}}.comparison{{display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-top:12px}}figure{{margin:0;min-width:0}}img{{width:100%;height:auto;border:1px solid var(--line);display:block}}figcaption{{font-size:12px;color:var(--muted);margin-top:6px}}pre{{white-space:pre-wrap;overflow-wrap:anywhere;font:12px/1.6 ui-monospace,monospace;background:#f3f6f9;padding:20px}}footer{{padding:20px 0 40px;color:var(--muted);font-size:12px}}@media(max-width:900px){{.comparison{{grid-template-columns:1fr}}header h1{{font-size:22px}}section{{padding:16px}}}}@media(prefers-reduced-motion:reduce){{html{{scroll-behavior:auto}}}}</style></head><body>
<header><h1>WCS · 全页面设计审查与独立验收</h1><p>2026-10-27 · 审查与验收：主代理 · 实施：GPT-6.1 Terra / xhigh（极高）</p><p>{escape(results.get('overall', '待独立验收'))}</p><p>本轮改前证据 {len(before)} 张。页面结论、业务状态和截图均分别核对；保留合理设计，优先修正会误导判断与操作的问题。后端不可达，合成场景验收不能替代正式数据、权限、现场启停和写入验证。</p><a href="design-gallery.html">当前设计图集</a> · <a href="企业级设计审查.md">完整审查要求</a> · <a href="企业级验收结果.json">原始验收记录</a></header>
<main><nav aria-label="逐页审查目录">{nav}</nav>{''.join(sections)}<section><h2>构建、检查与验证边界</h2><pre>{validation}</pre><p>可访问性以 <a href="https://www.w3.org/TR/WCAG22/">WCAG 2.2</a> 的相关条目作检查依据；未完成完整合规认证。真实后端和操作权限待联调。</p></section><footer>截图由当前共享组件实际渲染；改前图片复制原文件，未作图像修饰。点击任一截图查看原尺寸。</footer></main></body></html>'''
    (DESIGN / "企业级审查对照.html").write_text(document, encoding="utf-8", newline="\n")
    print(f"Exported {len(rows)} page verdicts with {len(before)} original before captures.")


if __name__ == "__main__":
    main()
