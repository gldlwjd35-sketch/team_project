# 기사에 공통 태그 붙이기
# 1단계: 태그별 확인 단어가 제목·요약에 있으면 바로 붙임 (빠르고 무료)
# 2단계: 하나도 안 붙은 기사만 로컬 LLM에게 번호로 고르게 함
# 그래도 없으면 태그 없이 저장 (맞춤 추천에는 안 나오고, 카테고리 목록에는 나옴)
from db import query_all, execute
from llm import classify_tags

MAX_TAGS = 3   # 기사 하나에 붙일 최대 태그 수


def load_tags():
    """사용 중인 태그 목록 (id, name, description, words)"""
    rows = query_all("SELECT id, name, description, words FROM news_tags WHERE is_active = 1 ORDER BY sort_order")
    for row in rows:
        row["word_list"] = [w for w in (row["words"] or "").split(",") if w]
    return rows


def match_by_words(title, description, tags):
    """확인 단어가 몇 개 들어 있는지 세서, 많이 맞은 태그부터 최대 3개"""
    title = title or ""
    text = title + " " + (description or "")
    scored = []
    for tag in tags:
        hits = 0
        for word in tag["word_list"]:
            # 한 글자 단어(李, 北 등)는 제목에서만 찾음
            target = title if len(word) == 1 else text
            if word in target:
                hits += 1
        if hits:
            scored.append((hits, tag))
    scored.sort(key=lambda x: -x[0])
    return [(tag["id"], "word", hits) for hits, tag in scored[:MAX_TAGS]]


class Tagger:
    """수집 한 번 동안 쓰는 태거. LLM이 한 번 실패하면 그 수집에서는 LLM을 더 부르지 않음"""

    def __init__(self, use_llm=True):
        self.tags = load_tags()
        self.use_llm = use_llm

    def find_tags(self, title, description):
        found = match_by_words(title, description, self.tags)
        if found or not self.use_llm:
            return found
        try:
            numbers = classify_tags(title, description, self.tags, MAX_TAGS)
        except Exception as e:
            print("LLM 태그 분류를 쓸 수 없어 이번 수집에서는 단어 매칭만 합니다:", e)
            self.use_llm = False
            return []
        return [(self.tags[n - 1]["id"], "llm", 0) for n in numbers]


def save_tags(article_id, found):
    for tag_id, source, score in found:
        execute(
            "INSERT IGNORE INTO article_tags (article_id, tag_id, source, score) VALUES (%s, %s, %s, %s)",
            (article_id, tag_id, source, score),
        )


def tag_untagged_articles():
    """태그가 하나도 없는 기사에 단어 매칭으로만 태그 붙이기 (서버 시작 때 실행, LLM 없이 빠르게)"""
    tagger = Tagger(use_llm=False)
    rows = query_all(
        "SELECT a.id, a.title, COALESCE(a.description, LEFT(a.body, 300)) AS text FROM articles a "
        "WHERE a.is_demo = 0 AND NOT EXISTS (SELECT 1 FROM article_tags t WHERE t.article_id = a.id)"
    )
    count = 0
    for row in rows:
        found = tagger.find_tags(row["title"], row["text"])
        if found:
            save_tags(row["id"], found)
            count += 1
    if rows:
        print(f"태그 없는 기사 {len(rows)}개 중 {count}개에 태그를 붙였습니다.")
