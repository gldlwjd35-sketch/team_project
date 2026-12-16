# DB 연결과 쿼리 실행을 도와주는 함수 모음
import os
import pymysql


def get_conn():
    return pymysql.connect(
        host=os.getenv("DB_HOST", "localhost"),
        port=int(os.getenv("DB_PORT", "3306")),
        user=os.getenv("DB_USER", "news"),
        password=os.getenv("DB_PASSWORD", "news1234"),
        database=os.getenv("DB_NAME", "newsdb"),
        charset="utf8mb4",
        cursorclass=pymysql.cursors.DictCursor,  # 결과를 딕셔너리로 받기
        autocommit=True,
    )


def query_all(sql, params=()):
    """SELECT 결과 여러 줄을 리스트로 돌려줌"""
    conn = get_conn()
    try:
        with conn.cursor() as cur:
            cur.execute(sql, params)
            return list(cur.fetchall())  # 결과가 없으면 PyMySQL이 ()를 돌려줘서 list로 맞춤
    finally:
        conn.close()


def query_one(sql, params=()):
    """SELECT 결과 한 줄만 돌려줌 (없으면 None)"""
    conn = get_conn()
    try:
        with conn.cursor() as cur:
            cur.execute(sql, params)
            return cur.fetchone()
    finally:
        conn.close()


def execute(sql, params=()):
    """INSERT / UPDATE / DELETE 실행. INSERT면 새 id를 돌려줌"""
    conn = get_conn()
    try:
        with conn.cursor() as cur:
            cur.execute(sql, params)
            return cur.lastrowid
    finally:
        conn.close()
