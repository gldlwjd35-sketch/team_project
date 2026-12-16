# LLM 관련 함수 모음
# 노트북에서 쓴 OpenAI 라이브러리를 그대로 쓰고, 주소만 Ollama로 바꿨습니다.
import os
import json
from openai import OpenAI

OLLAMA_URL = os.getenv("OLLAMA_URL", "http://localhost:11434")
LLM_MODEL = os.getenv("LLM_MODEL", "gemma3:1b")

client = OpenAI(
    base_url=OLLAMA_URL + "/v1",
    api_key="ollama",  # Ollama는 키가 필요 없지만 빈칸이면 오류가 나서 아무 글자나 넣음
    timeout=180,
    max_retries=1,  # Ollama가 꺼져 있을 때 오래 기다리지 않게
)


def ask_json(system_prompt, user_text, max_tokens=None, timeout=180):
    """LLM에게 JSON으로만 답하게 하고, 딕셔너리로 바꿔서 돌려줌"""
    response = client.with_options(timeout=timeout).chat.completions.create(
        model=LLM_MODEL,
        messages=[
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_text},
        ],
        response_format={"type": "json_object"},
        temperature=0,
        max_tokens=max_tokens,
    )
    return json.loads(response.choices[0].message.content)


def classify_tags(title, description, tags, max_tags=3):
    """단어 매칭으로 태그를 못 찾은 기사만 LLM에게 번호로 고르게 함
    tags: [{"name": "거시경제", "description": "금리·물가·..."}, ...]
    돌려주는 값: 고른 번호 리스트 (1부터 시작). 맞는 게 없으면 []
    LLM에 연결할 수 없으면 오류를 그대로 올려서, 부른 쪽이 LLM 사용을 멈추게 함
    """
    tag_lines = "\n".join(f"{i}. {t['name']} ({t['description']})" for i, t in enumerate(tags, 1))
    system_prompt = f"""
당신은 뉴스 분류 전문가입니다.
기사 제목과 요약을 읽고, 아래 목록에서 기사 내용에 맞는 번호를 최대 {max_tags}개 고르세요.

{tag_lines}

규칙:
1. 반드시 위 목록의 번호만 쓰세요.
2. 맞는 것이 없으면 빈 목록으로 답하세요.
3. 반드시 다음 JSON 형식으로만 답하세요: {{"tags": [번호, 번호]}}
"""
    user_text = f"제목: {title}\n요약: {(description or '')[:500]}"
    data = ask_json(system_prompt, user_text, max_tokens=40, timeout=60)

    numbers = []
    for value in data.get("tags", []) if isinstance(data, dict) else []:
        try:
            n = int(value)
        except (TypeError, ValueError):
            continue
        if 1 <= n <= len(tags) and n not in numbers:  # 목록에 없는 번호는 버림
            numbers.append(n)
    return numbers[:max_tags]


def summarize_article(title, body):
    """기사를 3문장으로 요약"""
    response = client.chat.completions.create(
        model=LLM_MODEL,
        messages=[
            {
                "role": "system",
                "content": "당신은 뉴스 기사 요약 전문가입니다. "
                "기사에서 확인할 수 있는 사실만 한국어 3문장으로 요약하세요. "
                "숫자는 기사에 나온 그대로 쓰세요.",
            },
            {"role": "user", "content": f"제목: {title}\n\n본문: {body[:3000]}"},
        ],
        temperature=0,
    )
    return response.choices[0].message.content.strip()


def translate_to_korean(text, sign_name=""):
    """영어 운세를 자연스러운 한국어로 번역 (운세 기능에서만 사용)
    sign_name: 한글 별자리 이름 (예: 사수자리). 영어 별자리 이름을 이 이름으로 옮기게 함
    """
    # 작은 모델(gemma3:1b)은 지시를 system에만 두면 영어로 고쳐 쓰는 경우가 있어서
    # 지시문을 user 메시지에 넣고 '영어: / 한국어:' 형식으로 물어봄
    sign_rule = f" 별자리 이름은 '{sign_name}'로 쓰세요." if sign_name else ""
    prompt = (f"다음 영어 별자리 운세를 자연스러운 한국어 존댓말로 번역하세요.{sign_rule} "
              f"설명 없이 번역문만 쓰세요.\n\n영어:\n{text[:2000]}\n\n한국어:")
    for temperature in (0, 0.3):   # 한국어가 아니면 한 번 더 시도
        response = client.with_options(timeout=120).chat.completions.create(
            model=LLM_MODEL,
            messages=[
                {"role": "system", "content": "당신은 영한 번역가입니다. 항상 한국어로만 답합니다."},
                {"role": "user", "content": prompt},
            ],
            temperature=temperature,
        )
        result = (response.choices[0].message.content or "").strip()
        if is_korean(result):
            return result
    raise ValueError("한국어 번역을 받지 못했습니다.")


def is_korean(text):
    """글자 중 한글이 절반 이상이면 한국어로 봄"""
    korean = sum('가' <= ch <= '힣' for ch in text)
    letters = sum(ch.isalpha() for ch in text)
    return letters > 0 and korean / letters >= 0.5


def llm_crawling(page_text):
    """정해둔 class로 본문을 못 찾았을 때 LLM에게 본문을 찾게 함 (노트북의 llm_crawling)"""
    system_prompt = """
당신은 뉴스 웹페이지 분석 전문가입니다.
페이지 글에서 메인 기사의 본문만 찾아서 돌려주세요.

규칙:
1. 메뉴, 광고, 추천 기사, 저작권 문구는 빼세요.
2. 페이지에서 확인할 수 있는 글만 쓰세요.
3. 본문을 찾을 수 없으면 null로 돌려주세요.
4. 반드시 다음 JSON 형식으로만 답하세요: {"body": "본문"}
"""
    try:
        data = ask_json(system_prompt, page_text[:4000])
        return data.get("body")
    except Exception as e:
        print("LLM 본문 추출 실패:", e)
        return None
