"""Verify current source bytes, image files and archive entries without mutations."""
from pathlib import Path
import hashlib
import json
import zipfile
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
DESIGN = ROOT / '最新设计'
OUT = ROOT / 'output/playwright/chart-fill-20261028'


def main():
    source_count = 0
    for folder in ['src', 'precision-white/prototype/src', 'precision-white/prototype/tests', 'scripts']:
        for path in (ROOT / folder).rglob('*'):
            if path.is_file() and path.suffix in {'.ts', '.tsx', '.js', '.jsx', '.mjs', '.css', '.py', '.html', '.md'}:
                raw = path.read_bytes().removeprefix(b'\xef\xbb\xbf')
                value = raw.decode('utf-8', errors='strict')
                assert value.encode('utf-8') == raw and '\ufffd' not in value, path
                source_count += 1
    release = json.loads((DESIGN / 'release.json').read_text(encoding='utf-8'))
    manifest = json.loads((DESIGN / 'manifest.json').read_text(encoding='utf-8'))
    assert release['version'] == '2026-10-28.2', release['version']
    assert len(manifest) == 52 and release['screenshots'] == 114
    image_count = 0
    for folder in ['images', '曲线推进证据']:
        for path in (DESIGN / folder).rglob('*.png'):
            if folder == 'images' and 'fill-' not in path.name:
                continue
            with Image.open(path) as image:
                assert image.size == (1366, 768), (path, image.size)
                image.verify()
            image_count += 1
    for group in ['images', 'curveFillEvidence']:
        for name, expected in release[group].items():
            assert hashlib.sha256((DESIGN / name).read_bytes()).hexdigest() == expected, name
    archive_records = {}
    for archive_path, base in [
        (DESIGN / 'precision-white-source.zip', ROOT),
        (DESIGN / 'precision-white-designs.zip', DESIGN),
        (DESIGN / '真实联调/backend-adaptation-source.zip', Path('D:/swpu_research/project/kick_detection_system')),
    ]:
        with zipfile.ZipFile(archive_path) as archive:
            names = archive.namelist()
            assert len(names) == len(set(names)) and archive.testzip() is None
            for name in names:
                assert not any(part in {'.git', 'node_modules', '__pycache__'} or part.startswith('.env') for part in Path(name).parts), name
                path = base / name
                assert path.is_file() and archive.read(name) == path.read_bytes(), path
            archive_records[archive_path.name] = {'entries': len(names), 'crc': 'passed', 'everyEntryMatchesCurrentFile': True, 'environmentFilesExcluded': True}
    result = {'date': '2026-10-28', 'status': 'passed', 'utf8SourceFiles': source_count,
              'checkedCurrentPNGs': image_count, 'pageStates': len(manifest), 'galleryImages': release['screenshots'], 'archives': archive_records}
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / 'package-check.json').write_text(json.dumps(result, ensure_ascii=False, indent=2) + '\n', encoding='utf-8', newline='\n')
    print(json.dumps(result, ensure_ascii=False))


if __name__ == '__main__':
    main()
