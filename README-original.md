# 퍼스널 리포트 — 개인 맞춤 경제뉴스 (데모)

## 폴더 구조

```
news-project/
├─ docker-compose.yml      컨테이너 4개 (db, ollama, backend, frontend)
├─ .env                    비밀번호, Ollama 주소, 모델 이름
├─ db/init.sql             테이블 만들기 + 태그 24개 + 테스트 사용자
├─ backend/                FastAPI
│  ├─ main.py              API 주소들 (로그인, 기사, 관심종목, 광고, 관리자)
│  ├─ crawler.py           동아일보·매일경제 수집 (BeautifulSoup → 실패 시 LLM)
│  ├─ llm.py               EXAONE 호출 (태그 분류, 요약, 본문 찾기)
│  ├─ stocks.py            종목 검색, 네이버 실시간 시세
│  ├─ make_stock_csv.py    종목 목록 CSV 만들기 (따로 실행)
│  ├─ data/                industry_group_map.csv, stocks.csv
│  └─ ads/                 광고 이미지 넣는 폴더
└─ frontend/               React
   └─ src/components/      화면 조각들
```

## 처음 실행하기 (Windows PowerShell)

**0. 준비**

- Docker Desktop을 켭니다.
- 작업 표시줄 오른쪽 아래의 Ollama 아이콘을 우클릭해서 **Quit Ollama**를 누릅니다.
  GPU 메모리가 3GB라서 Windows의 Ollama와 Docker의 Ollama가 동시에 켜져 있으면 메모리가 부족합니다.

**1. 컨테이너 띄우기** (프로젝트 폴더에서)

```powershell
docker compose up -d --build
```

**2. EXAONE 모델 받기** (처음 한 번만)

```powershell
docker compose exec ollama ollama pull exaone3.5:2.4b
```

**3. 종목 목록 CSV 만들기** (처음 한 번, 이후 종목을 새로 반영하고 싶을 때만)

```powershell
docker compose run --rm backend python make_stock_csv.py
```

실행할 때마다 `backend/data/stocks.csv`를 새로 덮어씁니다. 서버를 다시 켤 필요는 없습니다.

**4. 접속**

브라우저에서 http://localhost:8081

| 아이디 | 비밀번호 | 권한 |
|---|---|---|
| admin | admin1234 | 관리자 |
| user1 | user1234 | 일반 |

로그인하면 광고 화면이 나오고, 그동안 새 기사를 모읍니다. 처음에는 기사 20개 정도를 분석하느라 몇 분 걸릴 수 있습니다.

## 자주 쓰는 명령어

```powershell
docker compose logs -f backend     # 서버 로그 보기 (수집·분류 과정이 보임)
docker compose exec ollama ollama ps   # 모델이 GPU에서 도는지 확인 (100% GPU면 정상)
docker compose down                # 끄기
docker compose down -v             # 끄고 DB까지 지우기 (init.sql이 다시 실행됨)
```

## 광고 이미지 넣기

`backend/ads/` 폴더에 태그 영어 코드와 같은 이름으로 이미지를 넣으면 바로 나옵니다.
예: `semiconductor.png`. 파일 이름 목록은 `backend/ads/README.txt`에 있습니다.

## 설정 바꾸기

- 언론사별로 한 번에 가져오는 새 기사 수: `backend/crawler.py`의 `MAX_NEW_PER_SOURCE`
- 관심종목 최대 개수: `backend/main.py`의 `MAX_STOCKS`
- 색과 글꼴: `frontend/src/styles.css` 맨 위

코드를 고친 뒤에는 `docker compose up -d --build`로 다시 빌드합니다.

## 문제가 생기면

**`could not select device driver "nvidia"` 오류**
Docker에서 GPU를 못 쓰는 상태입니다. 두 가지 방법이 있습니다.

1. `docker-compose.yml`의 ollama 아래 `deploy:` 부분 6줄을 지우면 CPU로 돌아갑니다 (느림).
2. Windows의 Ollama 앱을 쓰려면: `.env`의 `OLLAMA_URL`을 `http://host.docker.internal:11434`로 바꾸고,
   Windows 터미널에서 `ollama pull exaone3.5:2.4b`를 실행한 뒤 Ollama 앱을 켜둡니다.

**기사 본문이 안 들어옴**
언론사 페이지 구조가 바뀌면 `crawler.py`의 `SOURCES`에 있는 `body_class`를 고칩니다.
그 전까지는 LLM이 대신 본문을 찾지만 느리고 정확도가 떨어집니다.

**종목 검색이 안 됨**
3번(`make_stock_csv.py`)을 실행했는지 확인합니다.
"# personal_report" 
