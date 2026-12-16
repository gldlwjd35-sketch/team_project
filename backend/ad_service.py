"""훈련용 광고: 기사 태그/키워드와 카테고리 기반 매칭."""
import json
import os
import random
import re
import uuid
from pathlib import Path
from urllib.parse import quote
from fastapi import HTTPException, Request
from pydantic import BaseModel
from itsdangerous import URLSafeTimedSerializer, BadSignature
from db import query_all, query_one, execute

ADS_DIR = Path(__file__).parent / 'ads'
CATEGORIES = {'politics': '정치', 'society': '사회', 'culture': '문화', 'economy': '경제'}
EXTENSIONS = {'.png', '.jpg', '.jpeg', '.gif', '.webp'}
SIGNER = URLSafeTimedSerializer(os.getenv('SESSION_SECRET') or uuid.uuid4().hex, salt='training-ads')
CATEGORY_WORDS = {
    'politics': ['정치', '국회', '선거', '투표', '정당', '정책', '입법', '외교', 'politics'],
    'society': ['사회', '복지', '교육', '안전', '봉사', '기부', '환경', '보이스피싱', '취업', 'society'],
    'culture': ['문화', '공연', '전시', '영화', '음악', '축제', '예술', 'K-컬처', '공예', 'culture'],
    'economy': ['경제', '금리', '주식', '투자', '금융', '반도체', 'AI', '창업', '산업', '소상공인', 'economy'],
}


def prepare_ads():
    execute('''CREATE TABLE IF NOT EXISTS ad_events (
        event_id CHAR(32) PRIMARY KEY, user_id INT NULL,
        ad_id VARCHAR(100) NOT NULL, category VARCHAR(20) NOT NULL,
        placement VARCHAR(20) NOT NULL, clicked TINYINT(1) NOT NULL DEFAULT 0,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        INDEX(category), INDEX(ad_id),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
    )''')


def normalize(value):
    return str(value or '').strip().lower().lstrip('#').strip()


def category_code(value):
    return next((k for k, v in CATEGORIES.items() if normalize(value) in (k, normalize(v))), None)


def words(value):
    if isinstance(value, str):
        try:
            parsed = json.loads(value)
            value = parsed if isinstance(parsed, list) else value.split(',')
        except (ValueError, TypeError):
            value = value.split(',')
    return [normalize(x) for x in (value or []) if normalize(x)] if isinstance(value, list) else []


def matches(word, text):
    if not word or not text:
        return False
    # AI 같은 영문 단어가 다른 영단어의 일부로 매칭되지 않도록 함
    if word.isascii():
        return bool(re.search(r'(?<![a-z0-9])' + re.escape(word) + r'(?![a-z0-9])', text))
    return word in text


def catalog():
    # JSON 등록 정보는 매번 읽어 외부 수집 파일을 재시작 없이 반영
    result = []
    for manifest in sorted(ADS_DIR.glob('catalog*.json')):
        try:
            rows = json.loads(manifest.read_text(encoding='utf-8'))
        except (OSError, ValueError):
            continue
        if not isinstance(rows, list):
            continue
        for row in rows:
            if not isinstance(row, dict):
                continue
            try:
                file = (ADS_DIR / row['file']).resolve()
                ad_id = row['id']
                cat = category_code(row['category'])
                if not file.is_relative_to(ADS_DIR.resolve()) or not file.is_file() or file.suffix.lower() not in EXTENSIONS:
                    continue
                if not cat or not isinstance(ad_id, str) or not re.fullmatch(r'[a-zA-Z0-9_-]{1,100}', ad_id):
                    continue
                if not all(isinstance(row.get(k), str) and row[k].strip() for k in ('title', 'license', 'source')) or not isinstance(row.get('tags'), list):
                    continue
                result.append(dict(row, category=cat, image_url='/api/ad-files/' + quote(file.relative_to(ADS_DIR.resolve()).as_posix())))
            except (KeyError, TypeError, ValueError, OSError):
                continue
    return list({row['id']: row for row in result}.values())


def choose_ad(rows, category=None, keywords=None, tag_code=None, exclude=None, prefer_tag=True):
    """명시 카테고리 > 키워드 카테고리 추론 > 기존 업종 > 전체 랜덤."""
    terms = words(keywords)
    tag = normalize(tag_code)
    selected = category_code(category)
    if not selected and terms:
        scores = {}
        for cat, aliases in CATEGORY_WORDS.items():
            extra = [w for row in rows if row['category'] == cat for w in words(row.get('tags'))]
            known = set(map(normalize, aliases)) | set(extra)
            scores[cat] = sum(any(matches(w, t) for w in known) for t in terms)
        high = max(scores.values(), default=0)
        if high:
            selected = random.choice([cat for cat, score in scores.items() if score == high])
    if not selected and tag:
        selected = category_code(tag) or 'economy'
    candidates = [r for r in rows if not selected or r['category'] == selected]
    if not candidates:
        return None, selected
    # 정확한 태그 코드와 키워드 일치 개수로 점수 계산, 동점은 랜덤
    def score(row):
        tags = words(row.get('tags'))
        return 5 * int(prefer_tag and bool(tag) and tag in tags) + sum(any(matches(t, k) or matches(k, t) for k in tags) for t in terms)
    alternatives = [r for r in candidates if r['id'] != exclude]
    candidates = alternatives or candidates
    highest = max(map(score, candidates))
    best = [r for r in candidates if score(r) == highest]
    return random.choice(best), selected


class AdEvent(BaseModel):
    token: str
    event: str


def register_ads(app, get_login_user, get_admin_user):
    @app.get('/api/ads/me')
    def my_ad(request: Request, category: str = '', keywords: str = '', article_id: int = 0,
              placement: str = 'side', exclude: str = ''):
        user = get_login_user(request)
        if placement not in ('side', 'crawl', 'detail', 'legacy'):
            raise HTTPException(400, '광고 위치가 올바르지 않습니다.')
        if len(keywords) > 1000:
            raise HTTPException(400, '키워드가 너무 깁니다.')
        if category and category not in ('전체', 'all') and not category_code(category):
            raise HTTPException(400, '광고 카테고리를 확인하세요.')
        tag = None
        terms = words(keywords)
        if article_id:
            article = query_one('SELECT a.category,a.keywords,a.tag_code,a.title,t.name AS tag_name FROM articles a JOIN tags t ON a.tag_code=t.code WHERE a.id=%s AND a.is_demo=0', (article_id,))
            if not article:
                raise HTTPException(404, '기사를 찾을 수 없습니다.')
            category = article['category']
            tag = article['tag_code']
            terms = words(article['keywords']) + [article['tag_name'], article['title']]
        else:
            tag = user.get('interest_tag')
            if placement == 'legacy' and tag and not category_code(category):
                category = 'economy'
            if not terms and not category_code(category):
                saved = query_one('SELECT keywords FROM user_keywords WHERE user_id=%s', (user['id'],))
                terms = words(saved['keywords']) if saved else []
        # 기존 업종별 직접 이미지도 보존 (해당 업종이 문맥과 맞을 때만)
        rows = catalog()
        if tag and re.fullmatch(r'[a-z0-9_]+', tag) and (placement == 'legacy' or not terms or article_id):
            for ext in sorted(EXTENSIONS):
                file = ADS_DIR / (tag + ext)
                if file.is_file():
                    rows.append({'id': 'legacy_' + tag, 'category': 'economy', 'tags': [tag], 'title': tag + ' 광고', 'image_url': '/api/ad-files/' + quote(file.name), 'source': '기존 프로젝트 이미지', 'license': '관리자 등록'})
                    break
        row, selected = choose_ad(rows, category, terms, tag, exclude, prefer_tag=bool(article_id or not terms or placement == 'legacy'))
        if not row:
            return {'tag_code': tag, 'tag_name': CATEGORIES.get(selected, '광고'), 'image_url': None, 'text': '훈련용 광고 없음', 'is_test': True, 'revenue': 0}
        token = SIGNER.dumps({'id': uuid.uuid4().hex, 'user': user['id'], 'ad': row['id'], 'category': row['category'], 'placement': placement})
        return {'ad_id': row['id'], 'category': row['category'], 'tag_code': tag or row['category'],
                'tag_name': CATEGORIES[row['category']], 'text': row['title'], 'image_url': row['image_url'],
                'source': row['source'], 'license': row['license'], 'token': token, 'is_test': True, 'revenue': 0}

    @app.post('/api/ads/event')
    def ad_event(data: AdEvent, request: Request):
        user = get_login_user(request)
        if data.event not in ('impression', 'click') or len(data.token) > 2000:
            raise HTTPException(400, '광고 이벤트를 확인하세요.')
        try:
            item = SIGNER.loads(data.token, max_age=86400)
        except BadSignature:
            raise HTTPException(400, '광고 토큰이 만료되었거나 잘못되었습니다.')
        if item['user'] != user['id']:
            raise HTTPException(403, '다른 사용자의 광고입니다.')
        # 같은 표시 토큰은 새로고침 전까지 최대 노출 1회, 클릭 1회만 기록
        execute('''INSERT INTO ad_events(event_id,user_id,ad_id,category,placement,clicked)
                   VALUES (%s,%s,%s,%s,%s,%s)
                   ON DUPLICATE KEY UPDATE clicked=GREATEST(clicked,VALUES(clicked))''',
                (item['id'], user['id'], item['ad'], item['category'], item['placement'], int(data.event == 'click')))
        return {'ok': True, 'revenue': 0}

    @app.get('/api/admin/ads/stats')
    def ad_stats(request: Request):
        get_admin_user(request)
        stats = query_all('SELECT category, COUNT(*) AS impressions, SUM(clicked) AS clicks FROM ad_events GROUP BY category')
        by_category = {r['category']: r for r in stats}
        rows = catalog()
        result = []
        for code, name in CATEGORIES.items():
            r = by_category.get(code, {})
            imp, clicks = int(r.get('impressions', 0)), int(r.get('clicks', 0))
            result.append({'category': code, 'name': name, 'ads': sum(a['category'] == code for a in rows),
                           'impressions': imp, 'clicks': clicks, 'ctr': round(100 * clicks / imp, 2) if imp else 0, 'revenue': 0,
                           'simulated_revenue': imp + 100 * clicks})
        return result

    @app.get('/api/admin/ads')
    def ad_list(request: Request):
        get_admin_user(request)
        metrics = {r['ad_id']: r for r in query_all('SELECT ad_id, COUNT(*) AS impressions, SUM(clicked) AS clicks FROM ad_events GROUP BY ad_id')}
        rows = catalog()
        for row in rows:
            r = metrics.get(row['id'], {})
            row['impressions'] = int(r.get('impressions', 0))
            row['clicks'] = int(r.get('clicks', 0))
        return rows
