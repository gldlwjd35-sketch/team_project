"""허가된 이미지 목록(CSV/JSON)을 읽어 500x500 광고로 등록하는 관리 도구."""
import argparse
import csv
import io
import json
import re
from pathlib import Path
from urllib.parse import urlparse
import requests
from PIL import Image, ImageOps

ADS_DIR = Path(__file__).parent / 'ads'
CATEGORIES = {'정치':'politics', '사회':'society', '문화':'culture', '경제':'economy',
              'politics':'politics', 'society':'society', 'culture':'culture', 'economy':'economy'}
LIMIT = 10 * 1024 * 1024
Image.MAX_IMAGE_PIXELS = 25_000_000


def download(url):
    # 관리자가 직접 실행하는 도구입니다. 등록 권한과 URL을 먼저 검토하세요.
    if urlparse(url).scheme != 'https':
        raise ValueError('HTTPS 이미지 URL만 지원합니다.')
    with requests.get(url, timeout=(5, 20), stream=True, allow_redirects=False) as response:
        response.raise_for_status()
        if response.status_code != 200:
            raise ValueError('리디렉션 없는 직접 이미지 URL을 사용하세요.')
        data = bytearray()
        for chunk in response.iter_content(65536):
            data.extend(chunk)
            if len(data) > LIMIT:
                raise ValueError('10MB 초과 이미지입니다.')
        return bytes(data)


def import_rows(path):
    if path.suffix.lower() == '.json':
        return json.loads(path.read_text(encoding='utf-8-sig'))
    with path.open(encoding='utf-8-sig', newline='') as f:
        return list(csv.DictReader(f))


def register(row, base, saved):
    ad_id = str(row.get('id', '')).strip()
    category = CATEGORIES.get(str(row.get('category', '')).strip())
    if not re.fullmatch(r'[a-zA-Z0-9_-]{1,80}', ad_id) or not category:
        raise ValueError('id는 영문/숫자/밑줄/하이픈, category는 4개 분류 중 하나입니다.')
    ad_id = 'import_' + ad_id
    title = str(row.get('title', '')).strip()
    source = str(row.get('source', '')).strip()
    license_text = str(row.get('license', '')).strip()
    if not title or not source or not license_text:
        raise ValueError('title, source, license는 필수입니다.')
    if ad_id in saved:
        print('중복 건너뜀:', ad_id)
        return False
    image_url = str(row.get('image_url', '')).strip()
    local_file = str(row.get('local_file', '')).strip()
    if bool(image_url) == bool(local_file):
        raise ValueError('image_url 또는 local_file 중 하나만 입력하세요.')
    if image_url:
        data = download(image_url)
    else:
        file = base / local_file
        if file.stat().st_size > LIMIT:
            raise ValueError('10MB 초과 이미지입니다.')
        data = file.read_bytes()
    with Image.open(io.BytesIO(data)) as original:
        if original.width * original.height > Image.MAX_IMAGE_PIXELS:
            raise ValueError('이미지 해상도가 너무 큽니다.')
        image = ImageOps.exif_transpose(original).convert('RGB')
        image = ImageOps.pad(image, (500, 500), method=Image.Resampling.LANCZOS, color='white')
        relative = f'{category}/{ad_id}.png'
        dest = ADS_DIR / relative
        dest.parent.mkdir(parents=True, exist_ok=True)
        image.save(dest, format='PNG')
    tags = row.get('tags', '')
    if not isinstance(tags, list):
        tags = [x.strip() for x in str(tags).split(',') if x.strip()]
    saved[ad_id] = {'id': ad_id, 'category': category, 'title': title, 'tags': tags,
                    'file': relative, 'source': source, 'license': license_text, 'original_url': image_url}
    print('등록 완료:', ad_id)
    return True


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('manifest', type=Path)
    parser.add_argument('--confirm-rights', action='store_true', help='복제·변경·웹 표시 권한을 확인했음을 표시')
    args = parser.parse_args()
    if not args.confirm_rights:
        parser.error('이미지 이용 조건을 확인한 후 --confirm-rights를 추가하세요.')
    catalog = ADS_DIR / 'catalog_imported.json'
    saved = {a['id']:a for a in json.loads(catalog.read_text(encoding='utf-8'))} if catalog.exists() else {}
    failed = 0
    added = 0
    for row in import_rows(args.manifest):
        try:
            if register(row, args.manifest.parent, saved):
                added += 1
                temp = catalog.with_suffix('.tmp')
                temp.write_text(json.dumps(list(saved.values()), ensure_ascii=False, indent=2)+'\n', encoding='utf-8')
                temp.replace(catalog)
        except Exception as exc:
            failed += 1
            print('등록 실패:', row.get('id', '?'), exc)
    print(f'신규 {added}개, 실패 {failed}개, 누적 {len(saved)}개')
    return int(failed > 0)


if __name__ == '__main__':
    raise SystemExit(main())
