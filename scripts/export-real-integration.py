"""Render the primary reviewer's real-backend acceptance evidence.

Populate results.json only after independently exercising the formal frontend.
"""
from pathlib import Path
import html
import json
import shutil

ROOT = Path(__file__).resolve().parents[1]
EVIDENCE = ROOT / 'output/playwright/real-integration-20261027'
DESTINATION = ROOT / '最新设计/真实联调'


def esc(value):
    return html.escape(str(value), quote=True)


def main():
    results = json.loads((EVIDENCE / 'results.json').read_text(encoding='utf-8'))
    DESTINATION.mkdir(parents=True, exist_ok=True)
    (DESTINATION / 'images').mkdir(exist_ok=True)
    for shot in results.get('screenshots', []):
        source = EVIDENCE / shot['path']
        assert source.is_file(), source
        shutil.copy2(source, DESTINATION / 'images' / source.name)
    (DESTINATION / '验收结果.json').write_text(json.dumps(results, ensure_ascii=False, indent=2) + '\n', encoding='utf-8', newline='\n')
    rows = []
    for case in results.get('cases', []):
        proofs = []
        for reference in case.get('evidence', []):
            shot = next(item for item in results['screenshots'] if item['id'] == reference)
            name = Path(shot['path']).name
            proofs.append(f'<figure><a href="images/{esc(name)}" target="_blank"><img loading="lazy" src="images/{esc(name)}" alt="{esc(shot["title"])}"></a><figcaption>{esc(shot["title"])}</figcaption></figure>')
        rows.append(f'<section id="{esc(case["id"])}"><div class="title"><h2>{esc(case["title"])}</h2><span>{esc(case["status"])}</span></div><p>{esc(case["note"])}</p><div class="proofs">{"".join(proofs)}</div></section>')
    repairs = ''.join(f'<li><b>{esc(item["id"])}</b> {esc(item["finding"])}<br><span>{esc(item["result"])}</span></li>' for item in results.get('repairs', []))
    limits = ''.join(f'<li>{esc(item)}</li>' for item in results.get('limitations', []))
    document = f'''<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>WCS · 真实前后端适配验收</title><style>
:root{{color-scheme:light;--ink:#17324f;--muted:#52667c;--line:#d4dfe9;--blue:#195bd7}}*{{box-sizing:border-box}}body{{margin:0;background:#f4f7fa;color:var(--ink);font:14px/1.75 'Segoe UI','Microsoft YaHei',sans-serif}}header{{background:white;border-bottom:1px solid var(--line);padding:32px max(24px,calc((100% - 1392px)/2))}}h1{{font-size:26px;margin:0 0 10px}}header p{{max-width:1100px;margin:8px 0}}.muted,figcaption{{color:var(--muted)}}main{{max-width:1440px;margin:auto;padding:24px}}section{{border:1px solid var(--line);background:#fff;margin-bottom:20px;padding:24px;scroll-margin-top:20px}}.title{{display:flex;justify-content:space-between;align-items:center;gap:16px}}h2{{font-size:19px;margin:0}}.title span{{font-size:12px;white-space:nowrap;border:1px solid var(--line);padding:3px 9px}}a{{color:var(--blue);text-decoration:none}}a:hover{{text-decoration:underline}}a:focus-visible{{outline:2px solid var(--blue);outline-offset:3px}}.proofs{{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px}}figure{{margin:12px 0 0;min-width:0}}img{{max-width:100%;border:1px solid var(--line)}}figcaption{{font-size:12px}}pre{{white-space:pre-wrap;overflow-wrap:anywhere;padding:18px;background:#f3f6fa;font:12px/1.6 ui-monospace,monospace}}li{{margin-bottom:14px}}@media(max-width:900px){{.proofs{{grid-template-columns:1fr}}h1{{font-size:22px}}section{{padding:16px}}}}
</style></head><body><header><h1>WCS · 真实前后端适配验收</h1><p>2026-10-27 实施 · 2026-10-28 交付复核 · 实施：GPT-6.1 Terra / xhigh（极高） · 规划与独立验收：主代理</p><p>{esc(results['overall'])}</p><p class="muted">正式前端5173与用户提供的ASP.NET Core后端5007联调，沿用正式认证和实际数据库；本页逐项标注真实数据、受控验收数据与未完成验证的边界。</p><a href="../design-gallery.html">设计图集</a> · <a href="../企业级审查对照.html">此前设计审查</a> · <a href="适配说明.md">适配说明</a> · <a href="package-check.json">交付包校验</a> · <a href="验收结果.json">原始记录</a></header><main>{''.join(rows)}<section><h2>独立验收发现与返修</h2><ol>{repairs}</ol></section><section><h2>构建与检查</h2><pre>{esc(json.dumps(results.get('validation',{}),ensure_ascii=False,indent=2))}</pre></section><section><h2>验证范围与保留问题</h2><ul>{limits}</ul></section></main></body></html>'''
    (DESTINATION / 'index.html').write_text(document, encoding='utf-8', newline='\n')
    print(f'Exported {len(results.get("cases", []))} case verdicts and {len(results.get("screenshots", []))} real integration evidence images.')


if __name__ == '__main__':
    main()
