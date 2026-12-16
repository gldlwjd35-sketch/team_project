# MyNews 태그 기반 테스트 광고 업데이트

기준: `personal_report-main2.zip`. 기존 로그인/회원/기사/주식/스크랩/수집 기능을 유지하고 광고 기능을 확장했습니다.

## 1. 설치 (Windows / VS Code PowerShell)

- **패치 ZIP**: 기존 프로젝트 루트(docker-compose.yml가 있는 폴더)에 압축을 풀고 동일 파일을 덮어씁니다. 기존 `.env`, DB 볼륨, Compose 프로젝트 이름은 그대로 유지하세요.
- **통합 ZIP**: 원본 프로젝트에 변경 파일을 합친 버전입니다. 원본 `.env`도 그대로 포함되어 있으므로 외부 공유나 GitHub 업로드 전에 반드시 제외하세요. 기존 DB를 그대로 쓰려면 기존 프로젝트 루트에서 패치를 적용하는 편이 안전합니다.

Docker Desktop을 실행하고 루트에서 다음을 실행합니다.

```powershell
docker compose up -d --build
docker compose ps
```

웹: http://localhost:8081 / Swagger: http://localhost:8081/docs

`ad_events` 테이블은 backend 시작 시 `CREATE TABLE IF NOT EXISTS`로 생성됩니다. **`docker compose down -v`는 사용하지 마세요.** 기존 데이터를 지울 필요가 없습니다. `db/init.sql`의 신규 정의는 새 DB에만 적용됩니다.

## 2. 광고 선택 순서

- 뉴스 상세: DB의 `articles.category`, `articles.tag_code`, `articles.keywords`, 제목 및 `tags.name`을 사용합니다. 카테고리 내에서 정확한 업종 코드에 5점, 키워드 일치에 1점씩 부여하고 최고점 동점 중 랜덤 선택합니다.
- 메인: 명시적으로 선택한 카테고리 우선 → 검색어 (검색 중) 또는 관심 키워드 → 기존 관심 업종 → 전체 랜덤. 카테고리가 전체일 때만 키워드로 카테고리를 추론합니다. 명시적인 검색어가 없고 매칭할 키워드도 없으면 기존 관심 업종을 사용합니다.
- 기사 수집 중 광고: 같은 문맥을 사용하되 별도 광고 노출 토큰을 발행합니다.
- 기존 React 경제 화면: 기존 관심 업종 코드 기반 선택을 유지합니다. 기존 `backend/ads/semiconductor.png` 등 업종 직접 파일도 사용할 수 있습니다.
- 다른 광고 보기: 같은 카테고리 내에서 현재 광고를 제외한 후 최고점 후보 중 선택합니다. 해당 카테고리의 광고가 한 개뿐이면 같은 광고가 나올 수 있습니다.

기존 24개 업종 태그와 기사 분류 모델을 변경하지 않았습니다. 기존 수집기에서 신규 경제 기사의 카테고리는 기본값인 경제입니다. 다른 기사 분류는 기존 관리자 기사 관리에서 변경 가능합니다. 광고 선택은 실제 기사 카테고리를 존중하며 기사 자체를 재분류하지 않습니다.

`backend/ads/catalog.json`에 기본 이미지 20개(정치/사회/문화/경제 각 5개), 세부 태그 및 출처 정보가 있습니다. 500×500 PNG입니다. `catalog*.json`을 매 요청 읽으므로 목록/이미지 등록 후 재시작은 필요 없습니다. 카테고리와 태그는 필요에 따라 수정하세요.

## 3. API

로그인 쿠키가 필요합니다. Swagger에서 먼저 `/api/login`에 로그인하거나 동일 브라우저의 웹 로그인을 이용하세요.

| 메서드 | 주소 | 설명 |
|---|---|---|
| GET | `/api/ads/me?category=문화&keywords=영화` | 문화 중 영화 관련 광고 |
| GET | `/api/ads/me?keywords=금리` | 키워드 기반 광고 |
| GET | `/api/ads/me?article_id=1&placement=detail` | 해당 기사 태그 기반 광고 (실제 존재하는 기사 ID 사용) |
| POST | `/api/ads/event` | `{"token":"광고 응답의 token", "event":"impression"}` 또는 `click` |
| GET | `/api/admin/ads` | 관리자 광고 목록 및 개별 통계 |
| GET | `/api/admin/ads/stats` | 관리자 카테고리별 통계 |

이미지 응답의 `image_url`은 `/api/ad-files/...` 경로로 반환됩니다. HTML 및 React에서 같은 출처로 로드합니다.

## 4. 수익 없는 훈련용 광고 추가 수집 (선택)

기본 20개는 네트워크 호출 없이 작동합니다. 실제 광고 네트워크 연결, 광고주 결제, 외부 클릭 추적은 없습니다. 공공누리·KOBACO 등에서 **복제·변경(리사이즈)·웹 표시가 허용된 개별 이미지**만 수집할 수 있습니다. 공공데이터 CSV에 썸네일 주소가 있다고 해서 자동으로 재배포가 허용되는 것은 아닙니다. 실제 이용 조건을 확인해야 합니다. 무단 크롤링 및 접근 제한 우회는 구현하지 않았습니다.

`backend/ads/import_example.csv`를 복사해서 `backend/ads/import_list.csv`를 만들고 다음 필드를 채웁니다.

- `id`: 고유 영문 ID (영문, 숫자, `_`, `-`)
- `category`: 정치, 사회, 문화, 경제 중 하나 (영문도 가능)
- `title`: 광고 제목
- `tags`: 쉼표로 구분된 태그 (CSV에서는 큰따옴표로 감싸기)
- `image_url`: 허가된 HTTPS 직접 이미지 URL, 또는 `local_file`: CSV 파일 기준 상대 경로. 둘 중 하나만 입력
- `source`, `license`: 원본 출처(가능하면 출처 링크 포함)와 실제 이용허락 조건

동일한 형식의 JSON 배열도 지원합니다. 샘플 CSV는 기존 생성 이미지를 복제하는 안전한 실행 예시입니다. 실제 외부 URL을 설정하면 HTTP 다운로드를 실행합니다. 리디렉션은 허용하지 않으며 10MB를 초과하는 다운로드는 중단합니다. Placehold.co 같은 샘플 이미지 서비스도 이용 조건을 확인한 직접 이미지 주소를 등록할 수 있습니다.

```powershell
# 샘플 실행(선택; 기존 영화 광고 복제 1개 추가)
docker compose exec backend python import_ads.py ads/import_example.csv --confirm-rights
# 실제 승인된 목록 수집
docker compose exec backend python import_ads.py ads/import_list.csv --confirm-rights
```

수집기는 이미지 비율을 유지하고 여백을 넣어 500×500 PNG로 저장합니다. 기존 ID는 건너뛰므로 반복 실행 가능하며 신규 데이터는 `catalog_imported.json`에 저장됩니다. 자동으로 카테고리 광고 목록에 반영됩니다. CSV 작성 및 수집 실행은 관리자/개발자가 직접 해야 합니다. 광고 폴더는 정적 파일로 공개되므로 비밀 토큰이나 비공개 URL을 넣지 마세요. 외부 사이트별 API 인증 및 대량 크롤링은 포함하지 않습니다.

## 5. 관리자 통계

관리자 로그인 → 관리자 → 훈련용 광고 통계 → 광고 통계 새로고침.

- 이미지 로드 및 화면 50% 이상 표시 시 노출 기록 (탭이 보이는 상태)
- 테스트 클릭: 실제 광고 사이트로 이동하지 않고 DB에 기록. 클릭은 노출도 의미하므로 선행 노출 이벤트가 없더라도 노출 1회를 기록합니다.
- 광고 표시 토큰 1개당 최대 노출 1회, 클릭 1회. 토큰은 사용자에 묶이고 24시간 동안 유효합니다. 새 광고 요청은 새 토큰을 발행합니다.
- CTR = 클릭 / 노출 × 100, 실제 수익 = 0원
- 가상 수익 = 노출 × 1원 + 클릭 × 100원 (예시 단가이며 실제 수익 아님)
- DB 테이블: `ad_events`. 광고 이미지/태그 메타데이터는 JSON 카탈로그에 관리합니다.

이 통계는 학습용 구현이며 실제 광고 시스템 수준의 부정 클릭 방지나 과금 검증은 제공하지 않습니다. 관리자 썸네일 미리보기는 노출 통계에 포함되지 않습니다.

## 6. 테스트

```powershell
# 실제 Docker 서비스가 실행 중일 때
python tests/ad_smoke_test.py
# 기존 기능 테스트
python tests/smoke_test.py
```

로컬 작업 환경에서는 Python/JS/JSX 문법, 20개 이미지 크기, 광고 매칭 및 FastAPI 라우트(모의 DB), 로컬 이미지 등록을 검증했습니다. `python tests/ad_unit_test.py`로 초기 기본 카탈로그 기준 단위 테스트 4개를 실행할 수 있습니다(httpx 필요). Docker/MariaDB 실제 기동과 React 전체 빌드(오프라인 npm 캐시 부족), 브라우저 렌더링 및 외부 HTTP 수집은 이 환경에서 실행 검증하지 못했으므로 위 테스트를 실행해 확인하세요.
