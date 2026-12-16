# 종목 검색 (stocks.csv)과 현재가 조회 (네이버 금융 API)
from pathlib import Path

import requests
import pandas as pd

STOCK_FILE = Path(__file__).parent / "data" / "stocks.csv"
NAVER_PRICE_URL = "https://polling.finance.naver.com/api/realtime?query=SERVICE_ITEM:{code}"
HEADERS = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120.0 Safari/537.36"}

# CSV는 한 번 읽어두고, 파일이 새로 바뀌었을 때만 다시 읽음
_cache = {"mtime": None, "df": None}


def load_stocks():
    if not STOCK_FILE.exists():
        return None
    mtime = STOCK_FILE.stat().st_mtime
    if _cache["mtime"] != mtime:
        _cache["df"] = pd.read_csv(STOCK_FILE, dtype={"code": str}, encoding="utf-8-sig")
        _cache["mtime"] = mtime
    return _cache["df"]


def search_stocks(keyword, limit=20):
    """종목명이나 종목코드로 검색"""
    df = load_stocks()
    if df is None:
        return None
    keyword = keyword.strip()
    if not keyword:
        return []
    found = df[df["name"].str.contains(keyword, case=False, regex=False) | df["code"].str.startswith(keyword)]
    # 정확히 일치 → 검색어로 시작 → 이름이 짧은 순 ("삼성"만 쳐도 삼성전자가 위로)
    found = found.assign(
        _exact=(found["name"] != keyword),
        _starts=~found["name"].str.startswith(keyword),
        _len=found["name"].str.len(),
    ).sort_values(["_exact", "_starts", "_len", "name"])
    return found.drop(columns=["_exact", "_starts", "_len"]).head(limit).to_dict("records")


def find_stock(code):
    """종목코드로 종목 하나 찾기"""
    df = load_stocks()
    if df is None:
        return None
    found = df[df["code"] == code]
    if found.empty:
        return None
    return found.iloc[0].to_dict()


def get_price(code):
    """네이버 금융 실시간 시세. 실패하면 None"""
    try:
        r = requests.get(NAVER_PRICE_URL.format(code=code), headers=HEADERS, timeout=5)
        data = r.json()["result"]["areas"][0]["datas"][0]
        now = data["nv"]       # 현재가
        before = data["sv"]    # 전일가
        change = now - before
        rate = round(change / before * 100, 2) if before else 0
        return {"price": now, "change": change, "rate": rate, "market": data.get("ms")}
    except Exception as e:
        print("시세 조회 실패:", code, e)
        return None
