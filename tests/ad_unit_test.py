"""Docker 없이 광고 매칭/라우트/수집 검증. backend 의존성과 httpx 필요."""
import sys
import tempfile
import unittest
from pathlib import Path
from types import ModuleType
from urllib.parse import urlencode
from unittest.mock import patch
from fastapi import FastAPI, HTTPException, Request
from fastapi.testclient import TestClient
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'backend'))
# 외부 DB 대신 이벤트를 메모리에 저장. 실제 MariaDB SQL 검증은 ad_smoke_test에서 수행.
db = ModuleType('db')
events = {}
article = {'category':'문화', 'keywords':'["영화"]', 'tag_code':'media_entertainment', 'tag_name':'미디어·엔터·광고', 'title':'독립영화 상영 소식'}


def query_one(sql, params=()):
    if 'FROM articles' in sql:
        return article if params == (1,) else None
    if 'FROM user_keywords' in sql:
        return None
    raise AssertionError(sql)


def execute(sql, params=()):
    if sql.lstrip().startswith('CREATE'):
        return
    assert 'INSERT INTO ad_events' in sql
    id, user, ad, category, placement, clicked = params
    previous = events.get(id)
    events[id] = {'ad_id': ad, 'category': category, 'clicked': max(clicked, previous['clicked'] if previous else 0)}


def query_all(sql, params=()):
    key = 'ad_id' if 'GROUP BY ad_id' in sql else 'category'
    result = {}
    for e in events.values():
        row = result.setdefault(e[key], {key:e[key], 'impressions':0, 'clicks':0})
        row['impressions'] += 1
        row['clicks'] += e['clicked']
    return list(result.values())


db.query_one, db.query_all, db.execute = query_one, query_all, execute
with patch.dict(sys.modules, {'db':db}):
    import ad_service as ads
import import_ads


def user(request: Request):
    if 'x-user' not in request.headers:
        raise HTTPException(401)
    return {'id': int(request.headers['x-user']), 'interest_tag': 'finance'}


def admin(request: Request):
    u = user(request)
    if u['id'] != 9:
        raise HTTPException(403)
    return u


class AdsTest(unittest.TestCase):
    def setUp(self):
        events.clear()
        app = FastAPI()
        ads.register_ads(app, user, admin)
        self.client = TestClient(app)
        self.h = {'x-user':'1'}
        self.admin = {'x-user':'9'}

    def get(self, **query):
        res = self.client.get('/api/ads/me?' + urlencode(query), headers=self.h)
        self.assertEqual(res.status_code, 200, res.text)
        return res.json()

    def test_catalog(self):
        rows = ads.catalog()
        self.assertEqual(len(rows), 20)
        for cat in ads.CATEGORIES:
            self.assertEqual(sum(a['category'] == cat for a in rows), 5)
        for a in rows:
            with Image.open(ads.ADS_DIR / a['file']) as img:
                self.assertEqual(img.size, (500, 500))

    def test_matching(self):
        for cat in ads.CATEGORIES:
            self.assertEqual(self.get(category=cat)['category'], cat)
        for keyword, expected in [('영화','culture_01'), ('보이스피싱','society_04'), ('투표','politics_02'), ('반도체','economy_01')]:
            self.assertEqual(self.get(keywords=keyword)['ad_id'], expected)
        self.assertEqual(self.get()['ad_id'], 'economy_02')
        self.assertEqual(self.get(article_id=1, placement='detail')['ad_id'], 'culture_01')
        first = self.get(category='culture')['ad_id']
        self.assertNotEqual(self.get(category='culture', exclude=first)['ad_id'], first)
        self.assertEqual(self.client.get('/api/ads/me?article_id=999', headers=self.h).status_code, 404)
        self.assertEqual(self.client.get('/api/ads/me?category=bad', headers=self.h).status_code, 400)

    def test_events(self):
        self.assertEqual(self.client.get('/api/ads/me').status_code, 401)
        self.assertEqual(self.client.get('/api/admin/ads/stats', headers=self.h).status_code, 403)
        self.assertEqual(self.client.get('/api/admin/ads', headers=self.admin).status_code, 200)
        a = self.get(category='culture')
        for event in ('impression','impression','click','click'):
            self.assertEqual(self.client.post('/api/ads/event', headers=self.h, json={'token':a['token'],'event':event}).status_code, 200)
        self.assertEqual(self.client.post('/api/ads/event', headers={'x-user':'2'}, json={'token':a['token'],'event':'click'}).status_code, 403)
        self.assertEqual(self.client.post('/api/ads/event', headers=self.h, json={'token':'bad','event':'click'}).status_code, 400)
        stats = self.client.get('/api/admin/ads/stats', headers=self.admin).json()
        culture = next(a for a in stats if a['category']=='culture')
        self.assertEqual((culture['impressions'], culture['clicks'], culture['ctr'], culture['revenue'], culture['simulated_revenue']), (1,1,100,0,101))

    def test_import(self):
        with tempfile.TemporaryDirectory() as tmp:
            dest = Path(tmp)
            src = dest / 'original.jpg'
            Image.new('RGB',(700,300),'blue').save(src)
            row = {'id':'example','category':'사회','title':'sample','tags':'안전,복지','local_file':src.name,'source':'test','license':'test'}
            saved = {}
            with patch.object(import_ads, 'ADS_DIR', dest):
                self.assertTrue(import_ads.register(row, dest, saved))
                self.assertFalse(import_ads.register(row, dest, saved))
            with Image.open(dest / saved['import_example']['file']) as img:
                self.assertEqual(img.size,(500,500))


if __name__ == '__main__':
    unittest.main(verbosity=2)
