# Audit Inventory

- Source root: `D:\swpu_research\project\Well_Control_System`
- Files scanned: 1577

## Language Mix

- Python: 10

## Dependency Manifests


## Route Candidates


## Source Candidates

- `scripts/export-curve-fill-review.py:27` Header/Cookie: `</style></head><body><header><h1>WCS · 最新点固定底部，满窗后滚动</h1><p>2026-10-28 · 实施：GPT-6.1 Terra / xhigh（极高） · 规划与独立验收：主代理</p><p>{esc(result['overall'])}</p><p>同一井、同一模式、同一会话，以首个有效源测点为锚点。最新点始终在泳道底部；未满窗时最旧点在顶部，按已有实际时间跨度铺开；满窗后按固定时长整体上移。顶部保留最新测点，悬浮只读该`
- `scripts/export-enterprise-audit.py:55` Header/Cookie: `<header><h1>WCS · 全页面设计审查与独立验收</h1><p>2026-10-27 · 审查与验收：主代理 · 实施：GPT-6.1 Terra / xhigh（极高）</p><p>{escape(results.get('overall', '待独立验收'))}</p><p>本轮改前证据 {len(before)} 张。页面结论、业务状态和截图均分别核对；保留合理设计，优先修正会误导判断与操作的问题。后端不可达，合成场景验收不能替代正式数据、权限、现场启停和写`
- `scripts/export-real-integration.py:40` Header/Cookie: `</style></head><body><header><h1>WCS · 真实前后端适配验收</h1><p>2026-10-27 实施 · 2026-10-28 交付复核 · 实施：GPT-6.1 Terra / xhigh（极高） · 规划与独立验收：主代理</p><p>{esc(results['overall'])}</p><p class="muted">正式前端5173与用户提供的ASP.NET Core后端5007联调，沿用正式认证和实际数据库；本页逐项标注真`
- `scripts/finalize-enterprise-audit.py:35` Header/Cookie: `('hover-header-regression', '监测/回放×明暗：09:20浮窗压力22.12MPa，顶部仍22.3MPa、09:30；事件浮窗L3及简介，顶部仍最新L2。8张悬浮截图头部文本均前后一致。'),`
- `scripts/finalize-enterprise-audit.py:119` Header/Cookie: `if 'hoverKeepsHeader' in row:`
- `scripts/finalize-enterprise-audit.py:120` Header/Cookie: `assert row['hoverKeepsHeader']`

## Sink Candidates

### Archive (9)
- `scripts/check-curve-fill-delivery.py:5` `import zipfile`
- `scripts/check-curve-fill-delivery.py:44` `with zipfile.ZipFile(archive_path) as archive:`
- `scripts/check-real-delivery.py:5` `import zipfile`
- `scripts/check-real-delivery.py:39` `with zipfile.ZipFile(archive_path) as archive:`
- `scripts/export-designs.py:10` `import zipfile`
- `scripts/export-designs.py:151` `with zipfile.ZipFile(DESIGN / "precision-white-designs.zip", "w", zipfile.ZIP_DEFLATED) as archive:`
- `scripts/export-designs.py:155` `with zipfile.ZipFile(DESIGN / "precision-white-source.zip", "w", zipfile.ZIP_DEFLATED) as archive:`
- `scripts/finalize-real-integration.py:9` `import zipfile`
- `scripts/finalize-real-integration.py:111` `with zipfile.ZipFile(DEST / 'backend-adaptation-source.zip', 'w', zipfile.ZIP_DEFLATED) as archive:`

### Command (2)
- `scripts/export-curve-fill-review.py:20` `assert (DESIGN / shot['path']).is_file(), shot['path']`
- `scripts/export-enterprise-audit.py:44` `assert (DESIGN / previous).is_file() and (DESIGN / current).is_file()`

### File (18)
- `output/playwright/single-well/verify_release.py:11` `with Image.open(design / path) as image:`
- `output/playwright/single-well/verify_release.py:21` `with Image.open(design / check['src']) as image:`
- `scripts/check-curve-fill-delivery.py:31` `with Image.open(path) as image:`
- `scripts/check-curve-fill-delivery.py:44` `with zipfile.ZipFile(archive_path) as archive:`
- `scripts/check-real-delivery.py:23` `text_files.append(path.relative_to(ROOT).as_posix())`
- `scripts/check-real-delivery.py:28` `with Image.open(path) as image:`
- `scripts/check-real-delivery.py:39` `with zipfile.ZipFile(archive_path) as archive:`
- `scripts/check-real-delivery.py:57` `print(f'UTF-8: {len(text_files)} files; PNGs: {len(image_sizes)}; all three archives match their current source files.')`
- `scripts/export-designs.py:151` `with zipfile.ZipFile(DESIGN / "precision-white-designs.zip", "w", zipfile.ZIP_DEFLATED) as archive:`
- `scripts/export-designs.py:155` `with zipfile.ZipFile(DESIGN / "precision-white-source.zip", "w", zipfile.ZIP_DEFLATED) as archive:`
- `scripts/export-designs.py:158` `if (file.is_file() and not any(part in {"__pycache__", "node_modules", ".git"} for part in file.parts)`
- `scripts/export-designs.py:159` `and not file.name.startswith(".env")):`
- `scripts/export-designs.py:160` `archive.write(file, file.relative_to(ROOT).as_posix())`
- `scripts/finalize-enterprise-audit.py:101` `responsive='工程关联1366/1024/900 independent browser checks passed; proof views also include1280×720',`
- `scripts/finalize-enterprise-audit.py:115` `im = Image.open(DESIGN / row['src']).convert('RGB')`
- `scripts/finalize-real-integration.py:62` `assert file.is_file(), file`
- `scripts/finalize-real-integration.py:63` `shots.append({'id': shot, 'title': title, 'path': file.relative_to(OUT).as_posix()})`
- `scripts/finalize-real-integration.py:111` `with zipfile.ZipFile(DEST / 'backend-adaptation-source.zip', 'w', zipfile.ZIP_DEFLATED) as archive:`
