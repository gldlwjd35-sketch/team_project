# 퍼스널 리포트 / MyNews — 팀 통합본

FastAPI + MariaDB + React(로그인/관리자) + HTML/JS(메인/상세) 구조입니다.

**추천 방식: 공통 태그 53개**
- 카테고리(정치·사회·경제·문화)는 기사를 가져온 RSS로 정해집니다.
- 태그는 카테고리와 상관없이 기사를 주제별로 나눈 것입니다 (`backend/tags_data.py`).
- 사용자는 관심 태그를 최대 5개 고르고, 그 태그가 붙은 기사를 추천받습니다.
- 태그는 추천 계산에만 쓰고 목록·상세 화면에는 표시하지 않습니다.
- 기사 태그 붙이는 순서: 뉴스가 아닌 코너 거르기(`non_news.py`) → 확인 단어 매칭 → 못 찾은 기사만 로컬 LLM(gemma3:1b) → 그래도 없으면 태그 없음.

## 1. 최초 실행 (Windows / VS Code PowerShell)

Docker Desktop을 켜고 압축을 풀어 `docker-compose.yml`이 있는 폴더를 VS Code로 엽니다. 터미널에서 실행:

```powershell
# 최초 실행만: 기존 .env가 있다면 덮어쓰지 않음
if (!(Test-Path .env)) {
    Copy-Item .env.example .env
    $secret = [guid]::NewGuid().ToString('N') + [guid]::NewGuid().ToString('N')
    (Get-Content .env) -replace '^SESSION_SECRET=.*', "SESSION_SECRET=$secret" | Set-Content .env
}
docker compose up -d --build
```

브라우저: http://localhost:8081 / Swagger: http://localhost:8081/docs

| 아이디 | 비밀번호 | 권한 |
|---|---|---|
| admin | admin1234 | 관리자 |
| user1 | user1234 | 일반 |

`.env.example`을 복사해서 `.env`를 만듭니다 (이미 있으면 그대로 사용). 새 DB에서만 위 계정이 생성됩니다. 기존 DB 계정과 데이터는 유지하며 비밀번호는 시작 시 해시로 전환합니다. **기존 프로젝트에서 사용하던 DB를 연결할 경우 기존 .env와 Docker Compose 프로젝트 이름/볼륨을 그대로 사용하세요.** 변경 전 DB 백업 권장. 기존 비밀번호와 .env의 DB 설정이 다르면 접속 오류가 발생합니다.

기본 실행은 MariaDB, FastAPI, nginx 3개만 시작합니다. 로그인/관리자/메인/스크랩/관심 태그는 Ollama 없이 사용할 수 있습니다. 샘플 기사는 넣지 않으며, 처음에는 **기사 수집 시작**으로 실제 기사를 모으세요.

## 2. 동작 확인

1. `user1` 로그인 → 왼쪽 **관심 태그**(관심 종목 위)에서 태그 최대 5개 선택 → 맞춤 추천(10개), 검색/정렬/카테고리/카드·게시판형 확인.
2. 기사 상세 → 스크랩 → 목록의 스크랩함 → 새로고침/재로그인 후 유지 확인.
3. 일반 사용자는 관리자 메뉴가 없고, `/api/admin/users` 직접 호출도 403. 비로그인은 401.
4. 로그아웃 → `admin` 로그인 → 관리자 → 회원 추가/수정/비밀번호 재설정/삭제, 기사 카테고리 수정·삭제 확인.
5. Swagger에서 로그인 API 호출 후 동일 브라우저 세션으로 API 테스트.

자동 API 점검: 서버 실행 후 프로젝트 루트에서 `python tests/smoke_test.py` (기본 테스트 계정이 있는 새 개발 DB에서 권장). 테스트 회원을 임시로 생성 후 제거합니다. 기사 상세 조회수는 1 증가할 수 있습니다.

## 3. 본인 담당 핵심 파일

| 파일 | 담당 기능 |
|---|---|
| `frontend/src/App.jsx` | 로그인 상태 확인, 팀원 화면 이동 |
| `frontend/src/components/LoginPage.jsx` | 로그인 / 회원가입 |
| `frontend/src/components/AdminPage.jsx` | 회원 CRUD, 기사 관리, DB 통계 |
| `backend/main.py` | 로그인, 세션, 권한 및 기존 API |
| `backend/auth.py` | PBKDF2-SHA256 비밀번호 해시 검증 |
| `backend/news.py` | 뉴스 API, 관심 태그, 스크랩, DB 자동 확장, 태그 목록 DB 반영 |
| `backend/tags_data.py` | 공통 태그 53개 (영어 코드, 이름, 설명, 확인 단어) |
| `backend/tagger.py` | 기사 태그 붙이기 (단어 매칭 → LLM) |
| `backend/non_news.py` | 뉴스가 아닌 코너 거르기 |
| `backend/crawler.py` | 4개 카테고리 RSS 수집 |
| `tools/collect_rss.py` | 태그 점검용 RSS 샘플 수집 (파트당 100개) |
| `backend/db.py` | MariaDB 연결 및 SQL 실행 (원본 유지) |
| `db/init.sql` | 초기 테이블과 테스트 계정 |
| `frontend/public/news/` | 팀원 메인/상세 HTML·CSS·JS 및 common.js |

## 4. 팀원 2번 백엔드 연동 규약

`frontend/public/news/common.js`의 `API_BASE_URL`은 빈 문자열(동일 출처 nginx 프록시)입니다. 이 구조에서는 CORS 설정 없이 쿠키가 전달됩니다. 별도 서버로 분리할 경우 프록시 또는 세션/CORS 구성이 필요합니다. 기존 경제뉴스 수집기는 유지했으며 신규 수집기는 `articles` 테이블에 저장하거나 합의된 API 형식에 맞추면 됩니다.

| API | 기능 |
|---|---|
| POST `/api/signup`, `/api/login`, `/api/logout` | 계정·세션 |
| GET `/api/me` | 로그인 사용자 정보 |
| GET `/api/news` | 뉴스 목록 |
| GET `/api/news/{id}` | 상세 및 조회수 증가 |
| GET `/api/tags` | 고를 수 있는 태그 목록 |
| GET/PUT `/api/me/tags` | 내 관심 태그 (최대 5개, PUT body: `{"tags":["거시경제","선거"]}`) |
| GET `/api/me/scraps` | 스크랩 기사 ID 배열 |
| PUT/DELETE `/api/me/scraps/{id}` | 스크랩 추가/제거 |
| GET/POST `/api/admin/users` | 회원 목록/추가 |
| PUT/DELETE `/api/admin/users/{id}` | 회원 수정/삭제 |
| GET `/api/admin/stats`, `/api/admin/articles` | 통계, 기사 목록 |
| PUT/DELETE `/api/admin/articles/{id}` | 기사 분류 변경(`{"category":"정치"}`)/삭제 |

뉴스 목록 JSON 예시: `{"id":1,"title":"제목","summary":"요약","category":"경제","source":"동아일보","publishedAt":"2026-12-11 09:30:00","views":0,"tags":["거시경제"],"url":"https://example.com","isDemo":false}`. 상세는 `content` 추가.

DB 테이블: `news_tags`(태그 53개, 서버 시작 때 `tags_data.py` 내용으로 자동 반영), `article_tags`(기사별 태그, 최대 3개, 단어/LLM 구분), `user_tags`(사용자 관심 태그). `tags` 테이블은 관심종목 업종 그룹으로만 남았습니다. 기존 DB를 써도 서버가 켜질 때 새 테이블·컬럼을 자동으로 추가하고, 태그 없는 기존 기사에는 단어 매칭으로 태그를 붙입니다.

태그나 확인 단어를 고치려면 `backend/tags_data.py`를 수정하고 backend를 다시 시작하세요 (`docker compose restart backend`).

## 5. 기사 수집 · LLM 태그 분류 · AI 요약

```powershell
docker compose --profile llm up -d --build
docker compose exec ollama ollama pull gemma3:1b
docker compose run --rm backend python make_stock_csv.py
```

GPU 환경은 위 첫 줄 대신 `docker compose -f docker-compose.yml -f docker-compose.gpu.yml --profile llm up -d --build` 사용. Windows Ollama와 Docker Ollama 동시 실행 시 VRAM 부족 가능. 관리자 페이지 또는 메인 왼쪽의 **기사 수집 시작**을 누르면 정치·사회·경제·문화 RSS(경향·한겨레·조선·동아·매경·세계·프레시안)를 수집합니다. Ollama가 꺼져 있어도 수집은 되고, 이 경우 단어 매칭으로만 태그를 붙입니다. 관심 종목은 `make_stock_csv.py`로 종목 파일을 만든 뒤 사용합니다. 출퇴근 핫이슈 기능은 삭제했습니다.

## 6. 운영 및 보안 주의

- `docker compose logs -f backend` 오류 확인 / `docker compose down` 종료 / `docker compose up -d --build` 변경 반영.
- `docker compose down -v`는 DB를 삭제하므로 사용하지 마세요.
- `.env.example`은 개발용 설정 예시입니다. 실서비스 공개 전 DB 비밀번호/기본 계정/세션 키 교체, HTTPS 및 `COOKIE_SECURE=1`, 로그인 요청 제한 및 추가 보안 검토 필요. .env는 Git에서 제외되어 있습니다.
- 관리자 API는 매 요청 DB에서 권한 확인; 비밀번호 원문 및 해시는 사용자 목록 API에 반환하지 않음. 자기 계정 삭제/관리자 권한 해제 금지. 사용자 삭제 시 관심 태그/스크랩/관심종목도 삭제됩니다.
- 이 버전의 원래 `portfolio/`는 기존 프로젝트의 설명과 스크린샷이며 통합본의 최신 화면은 아닙니다.
