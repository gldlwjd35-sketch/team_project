# 변경 내역 (2026-12-11, 태그 방식으로 변경)

## 추천 방식
- 카테고리별 키워드 → **공통 태그 53개**로 변경 (`backend/tags_data.py`). 카테고리(정치·사회·경제·문화)는 RSS 기준으로 그대로 유지.
- 사용자는 관심 태그를 최대 5개 선택 → 그 태그가 붙은 기사를 추천.
- 기사 태그 붙이기: 비뉴스 코너 거르기 → 확인 단어 매칭 → 못 찾은 기사만 로컬 LLM(gemma3:1b) → 없으면 태그 없음.
  - 한 글자 약어(李, 北, 美 등)는 제목에서만 찾음. 기사당 태그 최대 3개.
  - Ollama가 꺼져 있으면 그 수집에서는 LLM을 건너뛰고 단어 매칭만 함.
- TF-IDF는 사용하지 않음.

## DB
- 새 테이블: `news_tags`, `article_tags`, `user_tags`. `articles.description`(RSS 요약) 추가, `articles.tag_code`는 NULL 허용(더 이상 사용 안 함).
- 기존 DB도 서버가 켜질 때 자동 변환. 태그 없는 기존 기사에는 단어 매칭으로 태그를 붙임.
- `tags` 테이블은 관심종목 업종 그룹으로만 사용.

## 수집기 (`backend/crawler.py`)
- 정치·사회·경제·문화 RSS (경향·한겨레·조선·동아·매경·세계·프레시안). 국민일보·뉴시스 제외.
- 본문은 언론사별 위치 → 공통 위치 순으로 찾고, 못 찾으면 RSS 요약을 본문으로 저장.

## API
- 추가: `GET /api/tags`, `GET/PUT /api/me/tags`
- 삭제: `/api/me/keywords`, `/api/tags/interests`, `/api/me/interest`, `/api/articles/feed`, `/api/articles/hot`, `GET /api/articles/{id}`
- 광고(`/api/ads/me`)는 첫 번째 관심 태그 기준. 태그가 없으면 `default`.
- 관심종목 등록 시 관심 업종을 자동으로 정하던 동작 삭제.

## 화면
- 출퇴근 핫이슈, 업종 맞춤 기사, 관심 업종 선택 삭제. 관심종목은 유지.
- **관심 태그** 블록을 관심종목 위에 따로 표시 (평소엔 고른 태그만, '태그 선택'을 누르면 53개 펼침. 하나도 안 골랐으면 처음부터 펼쳐짐).
- 목록·상세에서 태그와 글자 수(예상 읽기 시간 포함) 표시 삭제. 관련 뉴스는 같은 태그 기준으로 고르되 태그는 표시 안 함.
- React는 로그인·관리자 화면만 담당. 안 쓰는 컴포넌트 삭제.

## 기타
- `.env.example` 추가 (`LLM_MODEL=gemma3:1b`). `.env`의 `LLM_MODEL`도 gemma3:1b로 변경 (비밀번호 등 다른 값은 그대로).
- `tools/collect_rss.py`(태그 점검용 RSS 샘플), `tools/make_keywords.py` 추가.
- `tests/smoke_test.py`, `backend/ads/README.txt`, `README.md` 갱신.

## 로그인 광고 화면 되살림
- 로그인하면 다시 **기사 수집 중 광고 화면**(React `LoadingPage.jsx`)이 나옴. 광고는 첫 번째 관심 태그 기준, 2초마다 진행 상황을 확인하고 수집이 끝나면 메인으로 이동. '기다리지 않고 기사 보기'로 바로 넘어갈 수 있음.
- 로그인할 때마다 수집 시작 (30분 제한 삭제). `AUTO_CRAWL_ON_LOGIN` 기본값 1, 0으로 두면 광고 없이 바로 메인 화면.
