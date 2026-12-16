"""실제 Docker 서버 실행 후 테스트: python tests/smoke_test.py"""
import json
import os
import time
from urllib.request import build_opener, HTTPCookieProcessor, Request
from urllib.error import HTTPError
from http.cookiejar import CookieJar

BASE = os.getenv('TEST_URL', 'http://localhost:8081')


def client():
    return build_opener(HTTPCookieProcessor(CookieJar()))


def call(c, path, method='GET', body=None, status=200):
    req = Request(BASE+path, method=method, data=json.dumps(body).encode() if body is not None else None, headers={'Content-Type':'application/json'})
    try:
        with c.open(req, timeout=15) as r:
            code, data = r.status, json.load(r)
    except HTTPError as e:
        code, data = e.code, json.load(e)
    assert code == status, (path, code, data)
    return data


def run():
    admin, user = client(), client()
    name = 'test_' + str(time.time_ns())
    uid = None
    call(user,'/api/news',status=401)
    call(user,'/api/admin/users',status=401)
    call(admin,'/api/login','POST',{'username':'admin','password':os.getenv('TEST_ADMIN_PASSWORD','admin1234')})
    try:
        call(user,'/api/signup','POST',{'username':name,'password':'test1234'})
        call(user,'/api/login','POST',{'username':name,'password':'wrong1234'},401)
        me = call(user,'/api/login','POST',{'username':name,'password':'test1234'})
        uid = me['id']
        assert not me['is_admin']
        call(user,'/api/admin/users',status=403)
        users = call(admin,'/api/admin/users')
        assert all('password' not in u for u in users)
        # 관심 태그: 전체 목록 → 2개 저장 → 6개는 거절 → 없는 태그도 거절
        tags = [t['name'] for t in call(user,'/api/tags')]
        assert len(tags) == 53, len(tags)
        assert call(user,'/api/me/tags') == []
        assert call(user,'/api/ads/me')['tag_code'] == 'default'
        assert call(user,'/api/me/tags','PUT',{'tags':tags[:2]}) == tags[:2]
        call(user,'/api/me/tags','PUT',{'tags':tags[:6]},400)
        call(user,'/api/me/tags','PUT',{'tags':['없는태그']},400)
        assert call(user,'/api/ads/me')['tag_name'] == tags[0]
        articles = call(user,'/api/news')
        assert all(not a['isDemo'] for a in articles)
        assert all(isinstance(a['tags'], list) and 'keywords' not in a for a in articles)
        assert call(admin,'/api/admin/stats')['demo'] == 0
        assert isinstance(call(user,'/api/my-stocks'),list)
        for path in ['/api/tags/interests','/api/articles/feed','/api/articles/hot']:  # 지운 API
            call(user,path,status=404)
        assert 'running' in call(user,'/api/crawl/status')
        call(user,'/api/crawl/start','POST',status=403)
        if articles:
            aid = articles[0]['id']
            detail = call(user,'/api/news/'+str(aid))
            assert detail['views'] >= articles[0]['views']+1
            call(user,'/api/me/scraps/'+str(aid),'PUT')
            assert aid in call(user,'/api/me/scraps')
            call(user,'/api/logout','POST')
            call(user,'/api/me',status=401)
            call(user,'/api/login','POST',{'username':name,'password':'test1234'})
            assert call(user,'/api/me/tags') == tags[:2]
            assert aid in call(user,'/api/me/scraps')
            call(user,'/api/me/scraps/'+str(aid),'DELETE')
            assert aid not in call(user,'/api/me/scraps')
        call(admin,'/api/admin/users/'+str(uid),'PUT',{'username':name,'password':'reset1234','is_admin':False})
        call(user,'/api/logout','POST')
        call(user,'/api/login','POST',{'username':name,'password':'reset1234'})
        call(admin,'/api/admin/stats')
        print('PASS: 로그인, 권한, 사용자 관리, 관심 태그, 광고, 스크랩(기사 존재 시)')
    finally:
        if uid is None:
            uid = next((u['id'] for u in call(admin,'/api/admin/users') if u['username']==name),None)
        if uid is not None:
            call(admin,'/api/admin/users/'+str(uid),'DELETE')


if __name__ == '__main__':
    run()
