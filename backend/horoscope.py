# 별자리 오늘의 운세
# - 화면에서는 한글 이름으로 고르고, 운세 API에는 아래 표의 영어 코드로 보냄
# - 사용자가 고른 별자리는 users.zodiac에 영어 코드로 저장
# - 운세 API는 영어로 답하므로 LLM은 번역에만 사용
# - 번역한 운세는 별자리·날짜별로 DB(horoscopes)에 저장해서 같은 날에는 다시 번역하지 않음
import threading
from datetime import datetime, timedelta, timezone

import requests
from fastapi import HTTPException, Request
from pydantic import BaseModel

from db import query_one, execute
from llm import translate_to_korean

HOROSCOPE_URL = "https://freehoroscopeapi.com/api/v1/get-horoscope/daily"
KST = timezone(timedelta(hours=9))

# (영어 코드, 한글 이름, 기호, 기간)
ZODIAC_SIGNS = [
    ("aries", "양자리", "♈", "3.21 ~ 4.19"),
    ("taurus", "황소자리", "♉", "4.20 ~ 5.20"),
    ("gemini", "쌍둥이자리", "♊", "5.21 ~ 6.21"),
    ("cancer", "게자리", "♋", "6.22 ~ 7.22"),
    ("leo", "사자자리", "♌", "7.23 ~ 8.22"),
    ("virgo", "처녀자리", "♍", "8.23 ~ 9.22"),
    ("libra", "천칭자리", "♎", "9.23 ~ 10.22"),
    ("scorpio", "전갈자리", "♏", "10.23 ~ 11.22"),
    ("sagittarius", "사수자리", "♐", "11.23 ~ 12.21"),
    ("capricorn", "염소자리", "♑", "12.22 ~ 1.19"),
    ("aquarius", "물병자리", "♒", "1.20 ~ 2.18"),
    ("pisces", "물고기자리", "♓", "2.19 ~ 3.20"),
]
SIGN_INFO = {code: {"code": code, "name": name, "symbol": symbol, "period": period}
             for code, name, symbol, period in ZODIAC_SIGNS}

# 같은 별자리를 여러 사람이 동시에 열어도 번역은 한 번만 하도록 잠금
translate_lock = threading.Lock()


class ZodiacData(BaseModel):
    sign: str   # 영어 코드 (화면의 선택 목록 value)


def prepare_horoscope_db():
    execute("ALTER TABLE users ADD COLUMN IF NOT EXISTS zodiac VARCHAR(20) NULL")
    execute('''CREATE TABLE IF NOT EXISTS horoscopes (
        sign        VARCHAR(20) NOT NULL,
        fortune_date DATE       NOT NULL,
        text_en     TEXT        NOT NULL,
        text_ko     TEXT        NOT NULL,
        created_at  DATETIME    NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (sign, fortune_date))''')


def fetch_horoscope(sign):
    """운세 API에서 오늘 운세(영어)를 가져옴"""
    r = requests.get(HOROSCOPE_URL, params={"sign": sign}, headers={"User-Agent": "Mozilla/5.0"}, timeout=15)
    r.raise_for_status()
    text = (r.json().get("data") or {}).get("horoscope", "").strip()
    if not text:
        raise ValueError("운세 API 응답에 운세가 없습니다.")
    return text


def get_today_horoscope(sign):
    """오늘(한국 날짜) 운세. 저장된 번역이 있으면 그대로, 없으면 가져와서 번역 후 저장"""
    today = datetime.now(KST).date()
    saved = query_one("SELECT text_ko FROM horoscopes WHERE sign=%s AND fortune_date=%s", (sign, today))
    if saved:
        return saved["text_ko"]
    with translate_lock:
        saved = query_one("SELECT text_ko FROM horoscopes WHERE sign=%s AND fortune_date=%s", (sign, today))
        if saved:   # 기다리는 동안 다른 요청이 이미 번역해 둔 경우
            return saved["text_ko"]
        try:
            text_en = fetch_horoscope(sign)
        except Exception as e:
            print("운세 API 실패:", e)
            raise HTTPException(502, "운세를 불러오지 못했습니다. 잠시 후 다시 시도하세요.")
        try:
            text_ko = translate_to_korean(text_en, SIGN_INFO[sign]["name"])
        except Exception as e:
            print("운세 번역 실패:", e)
            raise HTTPException(503, "운세를 번역하지 못했습니다. Ollama가 켜져 있는지 확인하세요.")
        execute("INSERT INTO horoscopes (sign, fortune_date, text_en, text_ko) VALUES (%s,%s,%s,%s) "
                "ON DUPLICATE KEY UPDATE text_en=VALUES(text_en), text_ko=VALUES(text_ko)",
                (sign, today, text_en, text_ko))
        return text_ko


def register_horoscope(app, get_login_user):
    @app.get("/api/zodiac/signs")
    def zodiac_signs(request: Request):
        """선택 목록에 보여줄 별자리 (한글 이름 + 영어 코드)"""
        get_login_user(request)
        return [SIGN_INFO[code] for code, *_ in ZODIAC_SIGNS]

    @app.put("/api/me/zodiac")
    def set_my_zodiac(data: ZodiacData, request: Request):
        user = get_login_user(request)
        if data.sign not in SIGN_INFO:
            raise HTTPException(400, "없는 별자리입니다.")
        execute("UPDATE users SET zodiac=%s WHERE id=%s", (data.sign, user["id"]))
        return SIGN_INFO[data.sign]

    @app.get("/api/me/horoscope")
    def my_horoscope(request: Request):
        """내 별자리의 오늘 운세. 별자리를 아직 안 골랐으면 sign이 null"""
        user = get_login_user(request)
        sign = user.get("zodiac")
        if sign not in SIGN_INFO:
            return {"sign": None}
        return {"sign": SIGN_INFO[sign], "date": str(datetime.now(KST).date()),
                "text": get_today_horoscope(sign)}
