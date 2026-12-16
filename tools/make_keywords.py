# 태그 후보 만들기 (공공데이터포털: 한국언론진흥재단_뉴스빅데이터_고빈도사용명사)
#
# 파트별로 "월별 고빈도 명사" 데이터를 모아서
#   - 여러 달에 걸쳐 꾸준히 나온 단어일수록 위로
#   - 같은 달 수면 전체 빈도가 높은 단어가 위로
# 정렬한 뒤 keywords_candidates.csv로 저장합니다.
# 결과는 "후보"입니다. 팀이 보고 인물 이름 등을 지운 뒤 태그로 확정하세요.
#
# 데이터 받는 방법 (파트마다 둘 중 하나)
#   1) CSV 파일: 공공데이터포털에서 "고빈도사용명사"로 검색 → 파일 다운로드 → data 폴더에 저장
#   2) API: 같은 페이지에서 "오픈API 활용신청" → 승인 후 상세 페이지에 나오는 요청 주소를 아래에 붙여넣기
#      인증키는 코드에 쓰지 말고 환경변수 DATA_GO_KR_KEY에 넣으세요.
#
# 실행: python make_keywords.py
# 필요한 라이브러리: pip install pandas requests

import os
import requests
import pandas as pd

OUT_FILE = "keywords_candidates.csv"
TOP_N = 150   # 파트별로 몇 개까지 후보로 뽑을지 (검토하며 100개로 줄이면 됨)

# 파트별 데이터 위치: "csv" 또는 "api" 중 하나만 채우면 됩니다.
SOURCES = {
    "경제": {"csv": "data/고빈도사용명사_경제면.csv", "api": ""},
    "사회": {"csv": "data/고빈도사용명사_사회면.csv", "api": ""},
    "정치": {"csv": "data/고빈도사용명사_정치면.csv", "api": ""},
    "문화": {"csv": "data/고빈도사용명사_문화면.csv", "api": ""},
}

# 뉴스에 늘 나오지만 태그로 쓸 수 없는 넓은 단어 (검토하며 추가하세요)
STOPWORDS = set("""
정부 국민 대통령 오늘 올해 내년 지난해 이날 관계자 기자 사진 서울 한국 국내 전국 지역 사회 경제 정치 문화
문제 상황 결과 계획 이번 이후 경우 대상 기준 기간 시작 발표 진행 추진 예정 확인 관련 대해 위해 통해
사업 지원 운영 개최 참여 마련 강화 확대 사람 생각 이상 최근 당시 시간 세계 미국 중국 일본 기업 시장
""".split())


def read_csv(path):
    """공공데이터 CSV는 보통 cp949(엑셀 한글) 인코딩이라 두 가지로 시도"""
    for enc in ("utf-8-sig", "cp949"):
        try:
            return pd.read_csv(path, encoding=enc)
        except UnicodeDecodeError:
            continue
    raise ValueError(f"인코딩을 알 수 없습니다: {path}")


def read_api(url):
    """공공데이터포털 오픈API에서 모든 페이지를 받아 표로 합침"""
    key = os.environ.get("DATA_GO_KR_KEY", "")
    if not key:
        raise ValueError("환경변수 DATA_GO_KR_KEY에 인증키를 넣어주세요.")

    rows = []
    page = 1
    while True:
        r = requests.get(url, params={"page": page, "perPage": 1000, "serviceKey": key}, timeout=30)
        r.raise_for_status()
        data = r.json()
        rows += data.get("data", [])
        if len(rows) >= data.get("totalCount", 0) or not data.get("data"):
            break
        page += 1
    return pd.DataFrame(rows)


def find_column(df, names):
    """컬럼 이름이 조금 달라도 찾을 수 있게 (예: '키워드', '키워드 ')"""
    for col in df.columns:
        clean = str(col).strip()
        if any(name in clean for name in names):
            return col
    return None


def make_candidates(part, df):
    kw_col = find_column(df, ["키워드", "명사"])
    freq_col = find_column(df, ["빈도"])
    month_col = find_column(df, ["년월", "연월", "월", "일자", "기간"])
    if kw_col is None or freq_col is None:
        raise ValueError(f"{part}: 키워드/빈도 컬럼을 찾지 못했습니다. 컬럼 목록: {list(df.columns)}")

    print(f"  사용한 컬럼 - 키워드: {kw_col}, 빈도: {freq_col}, 월: {month_col or '없음'}")

    df = df.copy()
    df["keyword"] = df[kw_col].astype(str).str.strip()
    df["freq"] = pd.to_numeric(df[freq_col].astype(str).str.replace(",", ""), errors="coerce").fillna(0)
    df["month"] = df[month_col].astype(str) if month_col else "전체"

    # 한 글자 단어와 넓은 단어 빼기
    df = df[(df["keyword"].str.len() >= 2) & (~df["keyword"].isin(STOPWORDS))]

    result = df.groupby("keyword").agg(
        months=("month", "nunique"),   # 몇 달에 걸쳐 나왔는지 (클수록 꾸준한 주제)
        total_freq=("freq", "sum"),    # 전체 빈도
    ).reset_index()

    result["part"] = part
    result["month_count"] = df["month"].nunique()
    result = result.sort_values(["months", "total_freq"], ascending=False).head(TOP_N)
    result["rank"] = range(1, len(result) + 1)
    return result[["part", "rank", "keyword", "months", "month_count", "total_freq"]]


all_results = []
for part, src in SOURCES.items():
    print(f"[{part}]")
    try:
        if src["api"]:
            df = read_api(src["api"])
        elif src["csv"] and os.path.exists(src["csv"]):
            df = read_csv(src["csv"])
        else:
            print("  데이터 없음 - 건너뜀 (CSV 경로나 API 주소를 확인하세요)")
            continue
        print(f"  {len(df)}줄 읽음")
        all_results.append(make_candidates(part, df))
    except Exception as e:
        print(f"  실패: {e}")

if all_results:
    out = pd.concat(all_results, ignore_index=True)
    out.to_csv(OUT_FILE, index=False, encoding="utf-8-sig")
    print()
    print(f"저장 완료: {OUT_FILE}")
    print(out.groupby("part").size().to_string())
else:
    print("만든 후보가 없습니다.")
