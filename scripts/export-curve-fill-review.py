"""Render the primary reviewer's recorded browser checks; never infer passes."""
from pathlib import Path
import html
import json

ROOT = Path(__file__).resolve().parents[1]
DESIGN = ROOT / '最新设计'


def esc(value):
    return html.escape(str(value), quote=True)


def main():
    result = json.loads((DESIGN / 'curve-fill-results.json').read_text(encoding='utf-8'))
    sections = []
    for case in result['cases']:
        proofs = []
        for shot in case.get('screenshots', []):
            assert (DESIGN / shot['path']).is_file(), shot['path']
            proofs.append(f'<figure><a href="{esc(shot["path"])}" target="_blank"><img loading="lazy" src="{esc(shot["path"])}" alt="{esc(shot["title"])}"></a><figcaption>{esc(shot["title"])}</figcaption></figure>')
        sections.append(f'<section><div class="title"><h2>{esc(case["title"])}</h2><span>{esc(case["status"])}</span></div><p>{esc(case["note"])}</p><div class="proofs">{"".join(proofs)}</div></section>')
    repairs = ''.join(f'<li><b>{esc(item["finding"])}</b><p>{esc(item["result"])}</p></li>' for item in result['repairs'])
    limits = ''.join(f'<li>{esc(item)}</li>' for item in result['limitations'])
    content = f'''<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>WCS · 曲线推进方案一验收</title><style>
:root{{color-scheme:light;--ink:#17324f;--muted:#52667c;--line:#d4dfe9;--blue:#195bd7}}*{{box-sizing:border-box}}body{{margin:0;background:#f4f7fa;color:var(--ink);font:14px/1.75 'Segoe UI','Microsoft YaHei',sans-serif}}header{{background:#fff;border-bottom:1px solid var(--line);padding:32px max(24px,calc((100% - 1392px)/2))}}h1{{font-size:26px;margin:0 0 10px}}header p{{max-width:1100px;margin:8px 0}}main{{max-width:1440px;margin:auto;padding:24px}}section{{border:1px solid var(--line);background:white;margin-bottom:20px;padding:24px}}.title{{display:flex;justify-content:space-between;align-items:center;gap:16px}}h2{{font-size:19px;margin:0}}.title span{{font-size:12px;white-space:nowrap;border:1px solid var(--line);padding:3px 9px}}a{{color:var(--blue);text-decoration:none}}a:hover{{text-decoration:underline}}a:focus-visible{{outline:2px solid var(--blue);outline-offset:3px}}.proofs{{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px}}figure{{margin:12px 0 0;min-width:0}}img{{max-width:100%;border:1px solid var(--line)}}figcaption{{font-size:12px;color:var(--muted)}}pre{{white-space:pre-wrap;overflow-wrap:anywhere;padding:18px;background:#f3f6fa;font:12px/1.6 ui-monospace,monospace}}li{{margin-bottom:14px}}@media(max-width:900px){{.proofs{{grid-template-columns:1fr}}section{{padding:16px}}h1{{font-size:22px}}}}
</style></head><body><header><h1>WCS · 最新点固定底部，满窗后滚动</h1><p>2026-10-28 · 实施：GPT-6.1 Terra / xhigh（极高） · 规划与独立验收：主代理</p><p>{esc(result['overall'])}</p><p>同一井、同一模式、同一会话，以首个有效源测点为锚点。最新点始终在泳道底部；未满窗时最旧点在顶部，按已有实际时间跨度铺开；满窗后按固定时长整体上移。顶部保留最新测点，悬浮只读该时刻。</p><p><a href="design-gallery.html">设计图集</a> · <a href="curve-fill-preview.html?minutes=10&amp;range=30&amp;theme=light">合成隔离交互</a> · <a href="curve-fill-results.json">验收记录</a> · <a href="曲线推进证据/底部固定/browser-facts.json">浏览器事实</a> · <a href="曲线推进证据/底部固定/package-check.json">交付校验</a> · <a href="真实联调/index.html">此前真实联调</a></p></header><main>{''.join(sections)}<section><h2>独立验收返修</h2><ol>{repairs}</ol></section><section><h2>构建与检查</h2><pre>{esc(json.dumps(result['validation'],ensure_ascii=False,indent=2))}</pre></section><section><h2>验证边界</h2><ul>{limits}</ul></section></main></body></html>'''
    (DESIGN / '曲线推进验收.html').write_text(content, encoding='utf-8', newline='\n')
    print(f'Rendered {len(result["cases"])} independently recorded case verdicts.')


if __name__ == '__main__':
    main()
