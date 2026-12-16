"""실제 Docker 서비스 대상으로 광고 통합 테스트. 실행: python tests/ad_smoke_test.py"""
import os
import struct
import time
from smoke_test import client, call, BASE


def run():
    admin, user, other = client(), client(), client()
    names = ['ad_test_' + str(time.time_ns()), 'ad_other_' + str(time.time_ns())]
    ids = []
    call(user, '/api/ads/me', status=401)
    call(admin, '/api/login', 'POST', {'username':'admin', 'password':os.getenv('TEST_ADMIN_PASSWORD','admin1234')})
    try:
        for c, name in zip((user, other), names):
            body = {'username':name, 'password':'test1234'}
            call(c, '/api/signup', 'POST', body)
            ids.append(call(c, '/api/login', 'POST', body)['id'])
        call(user, '/api/admin/ads/stats', status=403)
        before = {r['category']:r for r in call(admin, '/api/admin/ads/stats')}
        for cat in ('politics','society','culture','economy'):
            ad = call(user, '/api/ads/me?category=' + cat)
            assert ad['category'] == cat and ad['is_test'] and ad['revenue'] == 0
            with user.open(BASE + ad['image_url'], timeout=10) as r:
                png = r.read(24)
                assert png[:8] == b'\x89PNG\r\n\x1a\n' and struct.unpack('>II', png[16:24]) == (500,500)
            for event in ('impression','impression','click','click'):
                call(user, '/api/ads/event', 'POST', {'token':ad['token'], 'event':event})
            call(other, '/api/ads/event', 'POST', {'token':ad['token'],'event':'click'}, 403)
        after = {r['category']:r for r in call(admin, '/api/admin/ads/stats')}
        for cat in before:
            assert after[cat]['impressions'] >= before[cat]['impressions'] + 1
            assert after[cat]['clicks'] >= before[cat]['clicks'] + 1
            assert after[cat]['revenue'] == 0
        call(user, '/api/ads/event', 'POST', {'token':'wrong','event':'click'}, 400)
        call(user, '/api/ads/me?category=wrong', status=400)
        articles = call(user, '/api/news')
        if articles:
            a = articles[0]
            ad = call(user, '/api/ads/me?article_id=' + str(a['id']) + '&placement=detail')
            assert ad['tag_name'] == a['category']
        print('광고 통합 테스트 통과')
    finally:
        for uid in ids:
            call(admin, '/api/admin/users/' + str(uid), 'DELETE')


if __name__ == '__main__':
    run()
