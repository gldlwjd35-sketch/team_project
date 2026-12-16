# FastAPI 서버
# 실행: uvicorn main:app --host 0.0.0.0 --port 8000
import os
from pathlib import Path

from fastapi import FastAPI, Request, HTTPException
from fastapi.staticfiles import StaticFiles
from starlette.middleware.sessions import SessionMiddleware
from pydantic import BaseModel

from db import query_all, query_one, execute
from pymysql.err import IntegrityError
from auth import hash_password, check_password
from news import prepare_db, register_news
from horoscope import prepare_horoscope_db, register_horoscope
from weather import register_weather
import crawler
import stocks
from llm import summarize_article

app = FastAPI()

# 세션: 로그인한 사용자 id를 쿠키에 담아 기억함
app.add_middleware(SessionMiddleware, secret_key=os.getenv("SESSION_SECRET") or os.urandom(32).hex(), https_only=os.getenv("COOKIE_SECURE", "0") == "1")

# 광고 폴더: 여기에 파일을 넣으면 바로 /api/ad-files/파일이름 으로 볼 수 있음
ADS_DIR = Path(__file__).parent / "ads"
ADS_DIR.mkdir(exist_ok=True)
app.mount("/api/ad-files", StaticFiles(directory=ADS_DIR), name="ad-files")

AD_EXTENSIONS = ["png", "jpg", "jpeg", "gif", "webp"]
MAX_STOCKS = 5
# ---------- 요청 데이터 모양 ----------

class LoginData(BaseModel):
    username: str
    password: str


class StockData(BaseModel):
    code: str


class UserEditData(BaseModel):
    username: str
    password: str = ""
    is_admin: bool


# ---------- 로그인 확인 도우미 ----------

def get_login_user(request: Request):
    user_id = request.session.get("user_id")
    if not user_id:
        raise HTTPException(401, "로그인이 필요합니다.")
    user = query_one("SELECT * FROM users WHERE id = %s", (user_id,))
    if not user:
        request.session.clear()
        raise HTTPException(401, "로그인이 필요합니다.")
    return user


def get_admin_user(request: Request):
    user = get_login_user(request)
    if not user["is_admin"]:
        raise HTTPException(403, "관리자만 사용할 수 있습니다.")
    return user


def user_info(user):
    """화면에 보낼 사용자 정보 (비밀번호 제외)"""
    return {
        "id": user["id"],
        "username": user["username"],
        "is_admin": bool(user["is_admin"]),
    }


@app.on_event("startup")
def startup():
    prepare_db()
    prepare_horoscope_db()


register_news(app, get_login_user, get_admin_user)
register_horoscope(app, get_login_user)
register_weather(app, get_login_user)


def validate_account(username, password, require_password=True):
    username = username.strip()
    if not username or len(username) > 50:
        raise HTTPException(400, "아이디는 1~50자로 입력하세요.")
    if (require_password or password) and (len(password) < 8 or len(password) > 128 or not password.strip()):
        raise HTTPException(400, "비밀번호는 8~128자로 입력하세요.")
    return username


# ---------- 회원가입 / 로그인 ----------

@app.post("/api/signup")
def signup(data: LoginData):
    username = validate_account(data.username, data.password)
    try:
        execute("INSERT INTO users (username, password) VALUES (%s, %s)", (username, hash_password(data.password)))
    except IntegrityError:
        raise HTTPException(400, "이미 있는 아이디입니다.")
    return {"ok": True}


@app.post("/api/login")
def login(data: LoginData, request: Request):
    user = query_one("SELECT * FROM users WHERE username = %s", (data.username.strip(),))
    if not user or len(data.password) > 128 or not check_password(data.password, user["password"]):
        raise HTTPException(401, "아이디 또는 비밀번호가 맞지 않습니다.")
    request.session.clear()
    request.session["user_id"] = user["id"]
    # 로그인하면 기사 수집 시작 (화면은 그동안 광고를 보여 줌). 이미 돌고 있으면 새로 시작하지 않음
    if os.getenv("AUTO_CRAWL_ON_LOGIN", "1") == "1":
        crawler.start_crawl()
    return user_info(user)


@app.post("/api/logout")
def logout(request: Request):
    request.session.clear()
    return {"ok": True}


@app.get("/api/me")
def me(request: Request):
    return user_info(get_login_user(request))


# ---------- 기사 수집 ----------

@app.post("/api/crawl/start")
def crawl_start(request: Request):
    get_admin_user(request)
    started = crawler.start_crawl()
    return {"started": started}


@app.get("/api/crawl/status")
def crawl_status(request: Request):
    get_login_user(request)
    return crawler.status


# ---------- 기사 요약 ----------

@app.post("/api/articles/{article_id}/summary")
def article_summary(article_id: int, request: Request):
    """요약 버튼: 이미 만든 요약이 있으면 그대로, 없으면 LLM으로 만들어 저장"""
    get_login_user(request)
    article = query_one("SELECT title, body, summary FROM articles WHERE id = %s AND is_demo = 0", (article_id,))
    if not article:
        raise HTTPException(404, "기사를 찾을 수 없습니다.")
    if article["summary"]:
        return {"summary": article["summary"]}
    try:
        summary = summarize_article(article["title"], article["body"])
    except Exception as e:
        print("요약 실패:", e)
        raise HTTPException(500, "요약을 만들지 못했습니다. Ollama가 켜져 있는지 확인하세요.")
    execute("UPDATE articles SET summary = %s WHERE id = %s", (summary, article_id))
    return {"summary": summary}


# ---------- 관심종목 ----------

@app.get("/api/stocks/search")
def stock_search(q: str, request: Request):
    get_login_user(request)
    if not q.strip():
        return []
    result = stocks.search_stocks(q)
    if result is None:
        raise HTTPException(500, "종목 목록 파일이 없습니다. make_stock_csv.py를 먼저 실행하세요.")
    return result


@app.get("/api/my-stocks")
def my_stocks(request: Request):
    """내 관심종목 + 현재가 (화면에서 새로고침할 때마다 다시 조회)"""
    user = get_login_user(request)
    rows = query_all(
        "SELECT s.stock_code, s.stock_name, s.tag_code, t.name AS tag_name "
        "FROM user_stocks s LEFT JOIN tags t ON s.tag_code = t.code "
        "WHERE s.user_id = %s ORDER BY s.id",
        (user["id"],),
    )
    for row in rows:
        row["price"] = stocks.get_price(row["stock_code"])
    return rows


@app.post("/api/my-stocks")
def add_stock(data: StockData, request: Request):
    user = get_login_user(request)
    count = query_one("SELECT COUNT(*) AS n FROM user_stocks WHERE user_id = %s", (user["id"],))["n"]
    if count >= MAX_STOCKS:
        raise HTTPException(400, f"관심종목은 {MAX_STOCKS}개까지 등록할 수 있습니다.")

    stock = stocks.find_stock(data.code)
    if not stock:
        raise HTTPException(404, "종목을 찾을 수 없습니다.")
    if query_one(
        "SELECT id FROM user_stocks WHERE user_id = %s AND stock_code = %s",
        (user["id"], data.code),
    ):
        raise HTTPException(400, "이미 등록한 종목입니다.")

    execute(
        "INSERT INTO user_stocks (user_id, stock_code, stock_name, tag_code) VALUES (%s, %s, %s, %s)",
        (user["id"], stock["code"], stock["name"], stock["group_code"]),
    )
    return {"ok": True}


@app.delete("/api/my-stocks/{code}")
def delete_stock(code: str, request: Request):
    user = get_login_user(request)
    execute("DELETE FROM user_stocks WHERE user_id = %s AND stock_code = %s", (user["id"], code))
    return {"ok": True}


# ---------- 광고 ----------

@app.get("/api/ads/me")
def my_ad(request: Request):
    """내 첫 번째 관심 태그 광고. ads 폴더에 '태그코드.png' 같은 이미지가 있으면 이미지, 없으면 글자"""
    user = get_login_user(request)
    tag = query_one(
        "SELECT nt.code, nt.name FROM user_tags ut JOIN news_tags nt ON nt.id = ut.tag_id "
        "WHERE ut.user_id = %s AND nt.is_active = 1 ORDER BY ut.created_at, nt.sort_order LIMIT 1",
        (user["id"],),
    )
    if not tag:  # 관심 태그를 아직 안 골랐으면 기본 광고
        tag = {"code": "default", "name": "맞춤 뉴스"}

    image_url = None
    for ext in AD_EXTENSIONS:
        file = ADS_DIR / f"{tag['code']}.{ext}"
        if file.exists():
            image_url = f"/api/ad-files/{file.name}?v={int(file.stat().st_mtime)}"
            break

    return {"tag_code": tag["code"], "tag_name": tag["name"], "image_url": image_url,
            "text": f"{tag['name']} 광고"}


# ---------- 관리자 ----------

@app.get("/api/admin/users")
def admin_users(request: Request):
    get_admin_user(request)
    return query_all(
        "SELECT id, username, is_admin, created_at FROM users ORDER BY id"
    )


@app.post("/api/admin/users")
def admin_add_user(data: UserEditData, request: Request):
    get_admin_user(request)
    username = validate_account(data.username, data.password)
    try:
        execute("INSERT INTO users (username, password, is_admin) VALUES (%s, %s, %s)",
                (username, hash_password(data.password), int(data.is_admin)))
    except IntegrityError:
        raise HTTPException(400, "이미 있는 아이디입니다.")
    return {"ok": True}


@app.put("/api/admin/users/{user_id}")
def admin_edit_user(user_id: int, data: UserEditData, request: Request):
    admin = get_admin_user(request)
    username = validate_account(data.username, data.password, False)
    if admin["id"] == user_id and not data.is_admin:
        raise HTTPException(400, "자기 자신의 관리자 권한은 해제할 수 없습니다.")
    if not query_one("SELECT id FROM users WHERE id=%s", (user_id,)):
        raise HTTPException(404, "사용자가 없습니다.")
    try:
        if data.password:
            execute("UPDATE users SET username=%s,password=%s,is_admin=%s WHERE id=%s", (username,hash_password(data.password),int(data.is_admin),user_id))
        else:
            execute("UPDATE users SET username=%s,is_admin=%s WHERE id=%s", (username,int(data.is_admin),user_id))
    except IntegrityError:
        raise HTTPException(400, "이미 있는 아이디입니다.")
    return {"ok": True}


@app.delete("/api/admin/users/{user_id}")
def admin_delete_user(user_id: int, request: Request):
    admin = get_admin_user(request)
    if admin["id"] == user_id:
        raise HTTPException(400, "지금 로그인한 계정은 삭제할 수 없습니다.")
    execute("DELETE FROM users WHERE id = %s", (user_id,))
    return {"ok": True}
