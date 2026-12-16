# RSS 기사 모으기 (태그 정하기용)
#
# 파트(정치·경제·사회·문화)마다 100개씩 뽑습니다.
#   1) 파트 안에서 기사가 가장 적은 언론사부터 차례로
#   2) 한 언론사에서는 최대 30개까지
#   3) 100개가 차면 그 파트는 멈춤
# 뉴스가 아닌 코너(운세, 포토, 쇼핑 특가 등)는 non_news.py로 먼저 걸러냅니다.
#
# 실행: python tools/collect_rss.py   (backend/non_news.py를 같이 사용합니다)
# 필요한 라이브러리: pip install requests beautifulsoup4 lxml pandas

import os
import sys
from datetime import datetime

import requests
import pandas as pd
from bs4 import BeautifulSoup

# backend 폴더의 non_news.py를 불러옴 (서버 수집기와 같은 규칙)
sys.path.append(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "backend"))
# non_news.py가 없어도 실행은 되게 함 (이 경우 비뉴스 코너를 거르지 않음)
try:
    from non_news import is_non_news
except ImportError:
    print("※ non_news.py가 없어서 비뉴스 코너를 거르지 않고 진행합니다.")

    def is_non_news(title, body=None):
        return None

ALL_FILE = "rss_articles.csv"   # 지금까지 모은 전체 기사 (실행할 때마다 쌓임)
SAMPLE_FILE = "rss_400.csv"     # 파트별 100개씩 뽑은 기사
PER_PART = 100                  # 파트별로 뽑을 개수
PER_SOURCE = 30                 # 한 언론사에서 뽑을 최대 개수

HEADERS = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120.0 Safari/537.36"}

# 파트별 RSS 주소 (국민일보·뉴시스는 제외)
# 같은 언론사의 RSS가 여러 개면 합쳐서 한 언론사로 셉니다.
FEEDS = [
    # 정치
    {"part": "정치", "source": "경향신문", "url": "https://www.khan.co.kr/rss/rssdata/politic_news.xml"},
    {"part": "정치", "source": "한겨레",   "url": "https://www.hani.co.kr/rss/politics/"},
    {"part": "정치", "source": "조선일보", "url": "https://www.chosun.com/arc/outboundfeeds/rss/category/politics/?outputType=xml"},
    {"part": "정치", "source": "동아일보", "url": "https://rss.donga.com/politics.xml"},

    # 경제
    {"part": "경제", "source": "경향신문", "url": "https://www.khan.co.kr/rss/rssdata/economy_news.xml"},
    {"part": "경제", "source": "한겨레",   "url": "https://www.hani.co.kr/rss/economy/"},
    {"part": "경제", "source": "조선일보", "url": "https://www.chosun.com/arc/outboundfeeds/rss/category/economy/?outputType=xml"},
    {"part": "경제", "source": "동아일보", "url": "https://rss.donga.com/economy.xml"},
    {"part": "경제", "source": "매일경제", "url": "https://www.mk.co.kr/rss/30100041/"},

    # 사회
    {"part": "사회", "source": "경향신문", "url": "https://www.khan.co.kr/rss/rssdata/society_news.xml"},
    {"part": "사회", "source": "한겨레",   "url": "https://www.hani.co.kr/rss/society/"},
    {"part": "사회", "source": "조선일보", "url": "https://www.chosun.com/arc/outboundfeeds/rss/category/national/?outputType=xml"},
    {"part": "사회", "source": "동아일보", "url": "https://rss.donga.com/national.xml"},

    # 문화 (언론사 4곳 x 30개로는 100개가 안 돼서 동아일보 도서와 프레시안을 추가)
    {"part": "문화", "source": "경향신문", "url": "https://www.khan.co.kr/rss/rssdata/culture_news.xml"},
    {"part": "문화", "source": "조선일보", "url": "https://www.chosun.com/arc/outboundfeeds/rss/category/culture-life/?outputType=xml"},
    {"part": "문화", "source": "세계일보", "url": "http://www.segye.com/Articles/RSSList/segye_culture.xml"},
    {"part": "문화", "source": "동아일보", "url": "https://rss.donga.com/show.xml"},
    {"part": "문화", "source": "동아일보", "url": "https://rss.donga.com/book.xml"},
    {"part": "문화", "source": "프레시안", "url": "https://www.pressian.com/api/v3/site/rss/section/69"},
]


def read_feed(feed):
    """RSS 하나를 읽어서 기사 목록(딕셔너리 리스트)으로 돌려줌"""
    r = requests.get(feed["url"], headers=HEADERS, timeout=15)
    r.raise_for_status()
    soup = BeautifulSoup(r.content, "xml")

    rows = []
    for item in soup.find_all("item"):
        title = item.find("title")
        link = item.find("link")
        desc = item.find("description")
        pub = item.find("pubDate")
        if not title or not link:
            continue

        # 요약에 HTML 태그가 섞여 있는 경우가 있어서 글자만 남김
        desc_text = ""
        if desc:
            desc_text = BeautifulSoup(desc.get_text(), "html.parser").get_text(" ", strip=True)

        rows.append({
            "part": feed["part"],
            "source": feed["source"],
            "title": title.get_text(strip=True),
            "description": desc_text[:300],
            "link": link.get_text(strip=True),
            "pub_date": pub.get_text(strip=True) if pub else "",
            "collected_at": datetime.now().strftime("%Y-%m-%d %H:%M"),
        })
    return rows


def pick_part(df, part):
    """한 파트에서 기사가 적은 언론사부터 최대 30개씩, 100개가 될 때까지 뽑기"""
    part_df = df[df["part"] == part]
    if part_df.empty:
        print(f"  {part}: 기사가 하나도 없습니다 (RSS가 모두 실패했을 수 있어요)")
        return []

    # 언론사별 기사 수가 적은 순서
    counts = part_df.groupby("source").size().sort_values()

    picked = []
    for source, count in counts.items():
        if len(picked) >= PER_PART:
            break
        need = min(PER_SOURCE, PER_PART - len(picked))
        articles = part_df[part_df["source"] == source].sort_values("collected_at", ascending=False)
        picked += articles.head(need).to_dict("records")
        print(f"  {part} {source}: 가진 기사 {count}개 → {min(need, count)}개 뽑음 (누적 {len(picked)})")
    return picked


# 1) RSS 읽기
all_rows = []
for feed in FEEDS:
    try:
        rows = read_feed(feed)
        print(f"성공  {feed['part']}  {feed['source']}  {len(rows)}개")
        all_rows += rows
    except Exception as e:
        print(f"실패  {feed['part']}  {feed['source']}  {feed['url']}  ({type(e).__name__})")

df = pd.DataFrame(all_rows)

# 2) 예전에 모은 파일과 합치기 (국민일보·뉴시스 기사는 빼기)
if os.path.exists(ALL_FILE):
    old_df = pd.read_csv(ALL_FILE, encoding="utf-8-sig")
    df = pd.concat([old_df, df], ignore_index=True)
if df.empty:
    print("모은 기사가 없습니다. 인터넷 연결과 RSS 주소를 확인하세요.")
    raise SystemExit(0)
df = df[~df["source"].isin(["국민일보", "뉴시스"])]

# 3) 중복 제거 (같은 링크, 같은 제목)
df = df.drop_duplicates(subset=["link"]).drop_duplicates(subset=["part", "title"])
df.to_csv(ALL_FILE, index=False, encoding="utf-8-sig")
print()
print(f"전체 저장: {ALL_FILE} ({len(df)}개)")

# 4) 뉴스가 아닌 코너 빼기
df["non_news"] = df["title"].apply(is_non_news)
print(f"비뉴스 코너 제외: {df['non_news'].notna().sum()}개")
news = df[df["non_news"].isna()].drop(columns="non_news")

# 5) 파트별 100개 뽑기
print()
sample = []
for part in ["정치", "경제", "사회", "문화"]:
    picked = pick_part(news, part)
    sample += picked
    if len(picked) < PER_PART:
        print(f"  ※ {part}: {len(picked)}개만 뽑았습니다. (100개보다 적어도 그대로 저장합니다)")

sample_df = pd.DataFrame(sample, columns=df.columns.drop("non_news", errors="ignore"))
sample_df.to_csv(SAMPLE_FILE, index=False, encoding="utf-8-sig")
print()
print(f"샘플 저장: {SAMPLE_FILE} ({len(sample_df)}개)")
if not sample_df.empty:
    print(sample_df.groupby(["part", "source"]).size().to_string())
