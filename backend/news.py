# 메인 화면(공통 태그 맞춤 뉴스)에서 사용하는 DB와 API
from fastapi import HTTPException, Request
from pydantic import BaseModel

from db import query_all, query_one, execute
from auth import hash_password
from tags_data import TAGS
from tagger import tag_untagged_articles

CATEGORIES = ['정치', '사회', '경제', '문화']
MAX_USER_TAGS = 5
NEWS_LIMIT = 1000   # 목록에 한 번에 보낼 최신 기사 수
SOURCE_NAMES = {'donga': '동아일보', 'mk': '매일경제'}   # 예전 수집기가 영어로 저장한 언론사 이름


def prepare_db():
    """기존 DB 볼륨을 지우지 않고 필요한 컬럼과 테이블만 추가"""
    execute('ALTER TABLE users MODIFY password VARCHAR(255) NOT NULL')
    execute("ALTER TABLE articles ADD COLUMN IF NOT EXISTS category VARCHAR(20) NOT NULL DEFAULT '경제'")
    execute('ALTER TABLE articles ADD COLUMN IF NOT EXISTS keywords TEXT NULL')
    execute('ALTER TABLE articles ADD COLUMN IF NOT EXISTS views INT NOT NULL DEFAULT 0')
    execute('ALTER TABLE articles ADD COLUMN IF NOT EXISTS is_demo TINYINT(1) NOT NULL DEFAULT 0')
    execute('ALTER TABLE articles ADD COLUMN IF NOT EXISTS description TEXT NULL')
    execute('ALTER TABLE articles MODIFY source VARCHAR(100) NOT NULL')
    execute('ALTER TABLE articles MODIFY tag_code VARCHAR(40) NULL')   # 예전 업종 태그는 더 이상 쓰지 않음
    execute('CREATE TABLE IF NOT EXISTS user_scraps (user_id INT NOT NULL, article_id INT NOT NULL, PRIMARY KEY(user_id, article_id), FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE, FOREIGN KEY (article_id) REFERENCES articles(id) ON DELETE CASCADE)')
    execute('CREATE TABLE IF NOT EXISTS project_settings (name VARCHAR(80) PRIMARY KEY)')

    # 공통 태그
    execute('''CREATE TABLE IF NOT EXISTS news_tags (
        id INT AUTO_INCREMENT PRIMARY KEY,
        code VARCHAR(40) NOT NULL UNIQUE,
        name VARCHAR(50) NOT NULL,
        description VARCHAR(200) NULL,
        words TEXT NULL,
        sort_order INT NOT NULL DEFAULT 0,
        is_active TINYINT(1) NOT NULL DEFAULT 1)''')
    execute('''CREATE TABLE IF NOT EXISTS article_tags (
        article_id INT NOT NULL,
        tag_id INT NOT NULL,
        source VARCHAR(10) NOT NULL DEFAULT 'word',
        score FLOAT NOT NULL DEFAULT 0,
        PRIMARY KEY (article_id, tag_id),
        INDEX idx_article_tags_tag (tag_id),
        FOREIGN KEY (article_id) REFERENCES articles(id) ON DELETE CASCADE,
        FOREIGN KEY (tag_id) REFERENCES news_tags(id) ON DELETE CASCADE)''')
    execute('''CREATE TABLE IF NOT EXISTS user_tags (
        user_id INT NOT NULL,
        tag_id INT NOT NULL,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (user_id, tag_id),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (tag_id) REFERENCES news_tags(id) ON DELETE CASCADE)''')
    sync_tags()

    for user in query_all('SELECT id, password FROM users'):
        if not user['password'].startswith('pbkdf2_sha256$'):
            execute('UPDATE users SET password=%s WHERE id=%s', (hash_password(user['password']), user['id']))
    # 샘플 기사만 제거. 연결된 스크랩은 외래키 ON DELETE CASCADE로 삭제됩니다.
    execute('DELETE FROM articles WHERE is_demo=1')
    tag_untagged_articles()


def sync_tags():
    """tags_data.py의 태그 목록을 DB에 반영 (목록에서 뺀 태그는 숨김 처리)"""
    codes = []
    for order, (code, name, description, words) in enumerate(TAGS, 1):
        codes.append(code)
        execute(
            'INSERT INTO news_tags (code, name, description, words, sort_order, is_active) VALUES (%s,%s,%s,%s,%s,1) '
            'ON DUPLICATE KEY UPDATE name=VALUES(name), description=VALUES(description), words=VALUES(words), '
            'sort_order=VALUES(sort_order), is_active=1',
            (code, name, description, ','.join(words), order),
        )
    marks = ','.join(['%s'] * len(codes))
    execute(f'UPDATE news_tags SET is_active=0 WHERE code NOT IN ({marks})', tuple(codes))


def article_info(a):
    """화면에 보낼 기사 정보. tags는 맞춤 추천 계산에만 쓰고 화면에는 표시하지 않음"""
    return {
        'id': a['id'],
        'title': a['title'],
        'summary': a['description'] or a['preview'],
        'category': a['category'],
        'source': SOURCE_NAMES.get(a['source'], a['source']),
        'publishedAt': str(a['published_at']),
        'views': a['views'],
        'tags': a['tags'].split('|') if a['tags'] else [],
        'url': a['url'],
        'isDemo': bool(a['is_demo']),
    }


SELECT_ARTICLES = '''
    SELECT a.id, a.title, a.description, LEFT(a.body, 160) AS preview, a.category, a.source,
           a.published_at, a.views, a.url, a.is_demo,
           GROUP_CONCAT(nt.name ORDER BY nt.sort_order SEPARATOR '|') AS tags
    FROM articles a
    LEFT JOIN article_tags at ON at.article_id = a.id
    LEFT JOIN news_tags nt ON nt.id = at.tag_id AND nt.is_active = 1
'''


class TagsData(BaseModel):
    tags: list[str]


class CategoryData(BaseModel):
    category: str


def get_user_tags(user_id):
    rows = query_all(
        'SELECT nt.name FROM user_tags ut JOIN news_tags nt ON nt.id = ut.tag_id '
        'WHERE ut.user_id = %s AND nt.is_active = 1 ORDER BY ut.created_at, nt.sort_order',
        (user_id,),
    )
    return [r['name'] for r in rows]


def register_news(app, get_login_user, get_admin_user):
    @app.get('/api/news')
    def news_list(request: Request):
        get_login_user(request)
        rows = query_all(SELECT_ARTICLES + 'WHERE a.is_demo=0 GROUP BY a.id '
                         'ORDER BY a.published_at DESC, a.id DESC LIMIT %s', (NEWS_LIMIT,))
        return [article_info(a) for a in rows]

    @app.get('/api/commute-news')
    def commute_news(request: Request):
        """출퇴근 핫이슈: 최근 24시간 기사 중 본문이 짧아 금방 읽는 기사 5개
        (본문 200자 미만은 사진·알림 기사일 수 있어서 뺌. 글자 수는 화면에 보내지 않음)
        본문을 못 긁어와서 RSS 요약을 본문 대신 저장한 기사는 실제로 짧은 기사가 아니므로 뺌"""
        get_login_user(request)
        real_body = 'is_demo=0 AND body_length >= 200 AND (description IS NULL OR body <> description)'
        rows = query_all(
            'SELECT id, title, source, category FROM articles '
            f'WHERE {real_body} AND published_at >= NOW() - INTERVAL 1 DAY '
            'ORDER BY body_length ASC LIMIT 5')
        if not rows:   # 최근 24시간 기사가 없으면 최신 50개 중에서 고름
            rows = query_all(
                'SELECT * FROM (SELECT id, title, source, category, body_length FROM articles '
                f'WHERE {real_body} ORDER BY published_at DESC LIMIT 50) recent '
                'ORDER BY body_length ASC LIMIT 5')
        return [{'id': r['id'], 'title': r['title'], 'category': r['category'],
                 'source': SOURCE_NAMES.get(r['source'], r['source'])} for r in rows]

    @app.get('/api/news/{article_id}')
    def news_detail(article_id: int, request: Request):
        get_login_user(request)
        a = query_one(SELECT_ARTICLES + 'WHERE a.id=%s AND a.is_demo=0 GROUP BY a.id', (article_id,))
        if not a:
            raise HTTPException(404, '기사를 찾을 수 없습니다.')
        extra = query_one('SELECT body, summary FROM articles WHERE id=%s', (article_id,))
        execute('UPDATE articles SET views=views+1 WHERE id=%s', (article_id,))
        result = article_info(a)
        result['views'] += 1
        result['content'] = extra['body']
        result['aiSummary'] = extra['summary']
        return result

    # ---------- 공통 태그 ----------

    @app.get('/api/tags')
    def tag_list(request: Request):
        """사용자가 고를 수 있는 태그 목록"""
        get_login_user(request)
        return query_all('SELECT id, code, name, description FROM news_tags WHERE is_active=1 ORDER BY sort_order')

    @app.get('/api/me/tags')
    def my_tags(request: Request):
        user = get_login_user(request)
        return get_user_tags(user['id'])

    @app.put('/api/me/tags')
    def set_my_tags(data: TagsData, request: Request):
        """내 관심 태그 저장 (최대 5개, 태그 목록에 있는 이름만)"""
        user = get_login_user(request)
        names = list(dict.fromkeys(n.strip() for n in data.tags if n.strip()))
        if len(names) > MAX_USER_TAGS:
            raise HTTPException(400, f'관심 태그는 최대 {MAX_USER_TAGS}개입니다.')
        ids = []
        for name in names:
            row = query_one('SELECT id FROM news_tags WHERE name=%s AND is_active=1', (name,))
            if not row:
                raise HTTPException(400, f'없는 태그입니다: {name}')
            ids.append(row['id'])
        execute('DELETE FROM user_tags WHERE user_id=%s', (user['id'],))
        for tag_id in ids:
            execute('INSERT INTO user_tags (user_id, tag_id) VALUES (%s, %s)', (user['id'], tag_id))
        return get_user_tags(user['id'])

    # ---------- 스크랩 ----------

    @app.get('/api/me/scraps')
    def scraps(request: Request):
        user = get_login_user(request)
        return [a['article_id'] for a in query_all('SELECT article_id FROM user_scraps WHERE user_id=%s', (user['id'],))]

    @app.put('/api/me/scraps/{article_id}')
    def add_scrap(article_id: int, request: Request):
        user = get_login_user(request)
        if not query_one('SELECT id FROM articles WHERE id=%s AND is_demo=0', (article_id,)):
            raise HTTPException(404, '기사를 찾을 수 없습니다.')
        execute('INSERT IGNORE INTO user_scraps (user_id,article_id) VALUES (%s,%s)', (user['id'], article_id))
        return {'ok': True}

    @app.delete('/api/me/scraps/{article_id}')
    def delete_scrap(article_id: int, request: Request):
        user = get_login_user(request)
        execute('DELETE FROM user_scraps WHERE user_id=%s AND article_id=%s', (user['id'], article_id))
        return {'ok': True}

    # ---------- 관리자 ----------

    @app.get('/api/admin/stats')
    def stats(request: Request):
        get_admin_user(request)
        return {
            'users': query_one('SELECT COUNT(*) AS n FROM users')['n'],
            'articles': query_one('SELECT COUNT(*) AS n FROM articles')['n'],
            'user_scraps': query_one('SELECT COUNT(*) AS n FROM user_scraps')['n'],
            'tag_users': query_one('SELECT COUNT(DISTINCT user_id) AS n FROM user_tags')['n'],
            'untagged': query_one('SELECT COUNT(*) AS n FROM articles a WHERE NOT EXISTS '
                                  '(SELECT 1 FROM article_tags t WHERE t.article_id=a.id)')['n'],
            'demo': query_one('SELECT COUNT(*) AS n FROM articles WHERE is_demo=1')['n'],
        }

    @app.get('/api/admin/articles')
    def admin_articles(request: Request):
        get_admin_user(request)
        rows = query_all(SELECT_ARTICLES + 'WHERE a.is_demo=0 GROUP BY a.id ORDER BY a.id DESC LIMIT %s', (NEWS_LIMIT,))
        return [article_info(a) for a in rows]

    @app.put('/api/admin/articles/{article_id}')
    def edit_article(article_id: int, data: CategoryData, request: Request):
        get_admin_user(request)
        if data.category not in CATEGORIES:
            raise HTTPException(400, '카테고리를 확인하세요.')
        if not query_one('SELECT id FROM articles WHERE id=%s AND is_demo=0', (article_id,)):
            raise HTTPException(404, '기사를 찾을 수 없습니다.')
        execute('UPDATE articles SET category=%s WHERE id=%s', (data.category, article_id))
        return {'ok': True}

    @app.delete('/api/admin/articles/{article_id}')
    def delete_article(article_id: int, request: Request):
        get_admin_user(request)
        execute('DELETE FROM articles WHERE id=%s', (article_id,))
        return {'ok': True}
