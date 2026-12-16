# 뉴스가 아닌 코너(운세, 포토, 알림, 칼럼, 쇼핑 특가 등)를 걸러내는 함수
# 제목 단어 목록은 관리자가 계속 추가할 수 있게 위쪽에 모아두었습니다.

# 제목에 이 글자가 들어가면 비뉴스 코너로 봄
TITLE_WORDS = [
    "운세", "[포토]", "[사진]", "[화보]", "[알림]", "알립니다", "궂긴", "[인사]",
    "[리빙포인트]", "[일사일언]", "[카페 2030]", "[편집자 레터]", "[북카페]", "[한줄읽기]",
    "[매일매일", "[스피킹", "[두근두근", "[퍼즐]", "[바둑]", "[오늘의 영어]",
    "[우리 아기가 태어났어요]", "[주요경제지표]", "[오늘의 날씨]",
]

# 쇼핑성 기사: 이 단어와 가격 표시가 같이 있으면 비뉴스로 봄
SHOPPING_WORDS = ["특가", "초특가", "할인가", "최저가"]

MIN_BODY_LENGTH = 200   # 본문이 이보다 짧으면 사진·알림 기사로 봄 (본문을 가져온 경우만)


def is_non_news(title, body=None):
    """비뉴스 코너면 그 이유를, 뉴스면 None을 돌려줌"""
    title = title or ""

    for word in TITLE_WORDS:
        if word in title:
            return f"제목 단어: {word}"

    if any(word in title for word in SHOPPING_WORDS) and "원" in title:
        return "쇼핑 특가"

    # [150화] 처럼 연재물 표시
    if "화]" in title and title.startswith("["):
        return "연재물"

    if body is not None and len(body.strip()) < MIN_BODY_LENGTH:
        return "본문이 너무 짧음"

    return None
