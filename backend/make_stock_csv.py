# 종목 목록 CSV 만들기
# FinanceDataReader에서 종목코드, 종목명, 업종(Industry)을 받아와서
# industry_group_map.csv로 업종을 우리 업종 태그(22개)로 바꾼 뒤 data/stocks.csv에 저장합니다.
# 실행할 때마다 stocks.csv를 새로 덮어씁니다. 시간이 걸리니 필요할 때만 실행하세요.
#
# 실행 방법 (프로젝트 폴더에서):
#   docker compose run --rm backend python make_stock_csv.py
from datetime import date, timedelta
from pathlib import Path

import pandas as pd
import FinanceDataReader as fdr

DATA_DIR = Path(__file__).parent / "data"
MAP_FILE = DATA_DIR / "industry_group_map.csv"
OUT_FILE = DATA_DIR / "stocks.csv"
DESC_CACHE_URL = "https://raw.githubusercontent.com/FinanceData/fdr_krx_data_cache/refs/heads/master/data/listing/desc/{}.csv"


def load_krx_desc():
    """KRX 전체 종목(업종 포함) 목록.
    FinanceDataReader는 KRX 최신 거래일 날짜의 캐시 CSV를 찾는데, 그 날짜 파일이 아직
    올라오지 않았으면 404가 남. 그럴 때는 최근 날짜 캐시로 거슬러 올라가며 받음."""
    try:
        return fdr.StockListing("KRX-DESC")
    except Exception as e:
        print("   FinanceDataReader 실패:", e, "→ 최근 날짜 캐시에서 찾는 중...")
    for days_ago in range(0, 31):
        day = (date.today() - timedelta(days=days_ago)).isoformat()
        try:
            df = pd.read_csv(DESC_CACHE_URL.format(day), dtype={"Code": str})
            print("   사용한 캐시 날짜:", day)
            return df.drop(columns=[c for c in df.columns if str(c).startswith("Unnamed:")])
        except Exception:
            continue
    print("오류: 최근 30일 안에 받을 수 있는 종목 목록이 없습니다.")
    raise SystemExit(1)


print("1. KRX 종목 목록 받는 중... (시간이 조금 걸립니다)")
df = load_krx_desc()
print("   받은 종목 수:", len(df))

# 주의: KRX-DESC의 Sector 칸은 업종이 아니라 코스닥 소속부(우량기업부 등)이고 코스피는 비어 있음.
#       실제 업종 이름은 Industry 칸에 있음.
if "Industry" not in df.columns:
    print("오류: 받은 데이터에 Industry 컬럼이 없습니다. 컬럼 목록:", list(df.columns))
    raise SystemExit(1)

df = df[["Code", "Name", "Industry"]].dropna(subset=["Code", "Name"])
df["Industry"] = df["Industry"].fillna("").astype(str).str.strip()

print("2. 업종을 업종 태그로 바꾸는 중...")
group_map = pd.read_csv(MAP_FILE)
group_map["industry"] = group_map["industry"].astype(str).str.strip()
group_map = group_map.drop_duplicates(subset=["industry"])
df = df.merge(group_map, left_on="Industry", right_on="industry", how="left")

# 업종이 없는 종목(ETF, 스팩 등)과 매핑표에 없는 업종은 기타로
not_found = df[df["group_code"].isna() & (df["Industry"] != "")]["Industry"].unique()
df["group_code"] = df["group_code"].fillna("etc")
df["group_name"] = df["group_name"].fillna("기타")

# 우선주(예: 삼성전자우 005935, CJ4우 00104K)는 업종이 비어 있어서 보통주(005930)의 업종을 그대로 씀
common = df[df["group_code"] != "etc"].drop_duplicates(subset=["Code"]).set_index("Code")
is_pref = (df["group_code"] == "etc") & (df["Code"].str[-1] != "0")  # 5·7·9, 신형은 K·L·M
common_code = df["Code"].str[:5] + "0"
has_common = is_pref & common_code.isin(common.index)
df.loc[has_common, "group_code"] = common_code[has_common].map(common["group_code"])
df.loc[has_common, "group_name"] = common_code[has_common].map(common["group_name"])
print(f"   우선주 {int(has_common.sum())}개는 보통주 업종으로 채움")

result = df[["Code", "Name", "group_code", "group_name"]]
result.columns = ["code", "name", "group_code", "group_name"]
result = result.drop_duplicates(subset=["code"])
result.to_csv(OUT_FILE, index=False, encoding="utf-8-sig")

print("3. 저장 완료:", OUT_FILE, f"({len(result)}개 종목)")
print(result["group_name"].value_counts().to_string())
if len(not_found) > 0:
    print(f"   매핑표에 없어서 '기타'로 넣은 업종 {len(not_found)}개:")
    for name in not_found:
        print("   -", name)
