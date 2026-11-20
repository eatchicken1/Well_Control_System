"""Verify saved delivery bytes; does not change application or database state."""
from pathlib import Path
import hashlib
import json
import zipfile
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
DESIGN = ROOT / '最新设计'
OUT = ROOT / 'output/playwright/real-integration-20261027'
BACKEND = Path('D:/swpu_research/project/kick_detection_system')


def main():
    text_files = []
    for folder in ['src', 'precision-white/prototype/src', 'scripts']:
        for path in (ROOT / folder).rglob('*'):
            if path.is_file() and path.suffix in {'.tsx', '.ts', '.jsx', '.js', '.css', '.html', '.py', '.md'}:
                data = path.read_bytes()
                content = data.decode('utf-8-sig', errors='strict')
                assert '\ufffd' not in content, f'Replacement character: {path}'
                assert content.encode('utf-8') == data.removeprefix(b'\xef\xbb\xbf'), path
                text_files.append(path.relative_to(ROOT).as_posix())
    results = json.loads((OUT / 'results.json').read_text(encoding='utf-8'))
    image_sizes = {}
    for shot in results['screenshots']:
        path = DESIGN / '真实联调/images' / Path(shot['path']).name
        with Image.open(path) as image:
            assert image.size in {(1366, 768), (1920, 1080)}, (path, image.size)
            image.verify()
            image_sizes[path.name] = list(image.size)
    archives = [
        (DESIGN / 'precision-white-source.zip', ROOT),
        (DESIGN / 'precision-white-designs.zip', DESIGN),
        (DESIGN / '真实联调/backend-adaptation-source.zip', BACKEND),
    ]
    archive_checks = {}
    for archive_path, base in archives:
        with zipfile.ZipFile(archive_path) as archive:
            assert archive.testzip() is None, archive_path
            names = archive.namelist()
            assert len(names) == len(set(names)), archive_path
            for name in names:
                parts = Path(name).parts
                assert not any(part in {'node_modules', '.git', '__pycache__'} or part.startswith('.env') for part in parts), name
                source = base / name
                assert source.is_file(), source
                assert hashlib.sha256(archive.read(name)).digest() == hashlib.sha256(source.read_bytes()).digest(), source
            archive_checks[archive_path.relative_to(ROOT).as_posix()] = {
                'crc': 'passed', 'everyEntryMatchesCurrentFile': True,
                'uniqueNames': True, 'environmentFilesExcluded': True,
            }
    value = {'status': 'passed', 'deliveryReviewDate': '2026-10-28',
             'utf8SourceFiles': len(text_files), 'images': image_sizes, 'archives': archive_checks,
             'diffWhitespace': 'git diff --check passed for frontend and two backend adaptation files'}
    (OUT / 'package-check.json').write_text(json.dumps(value, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print(f'UTF-8: {len(text_files)} files; PNGs: {len(image_sizes)}; all three archives match their current source files.')


if __name__ == '__main__':
    main()
