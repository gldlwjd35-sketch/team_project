-- 처음 DB 컨테이너가 만들어질 때 한 번만 실행됩니다.
-- 다시 실행하려면: docker compose down -v 후 docker compose up
-- 이미 쓰던 DB는 지우지 않아도 됩니다. 서버가 켜질 때(news.py prepare_db) 새 테이블과 컬럼을 자동으로 추가합니다.

SET NAMES utf8mb4;

-- 관심종목 업종 그룹 (업종 22개 + 시황 + 기타 = 24개). 기사 태그와는 별개입니다.
CREATE TABLE tags (
    code      VARCHAR(40)  PRIMARY KEY,           -- 영어 코드
    name      VARCHAR(50)  NOT NULL,              -- 화면에 보이는 한글 이름
    category  VARCHAR(20)  NOT NULL DEFAULT 'economy'
);

-- 사용자
CREATE TABLE users (
    id            INT AUTO_INCREMENT PRIMARY KEY,
    username      VARCHAR(50)  NOT NULL UNIQUE,
    password      VARCHAR(255) NOT NULL,
    is_admin      TINYINT(1)   NOT NULL DEFAULT 0,  -- 1이면 관리자
    zodiac        VARCHAR(20)  NULL,                -- 내 별자리 (영어 코드, 예: aries)
    created_at    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 기사
CREATE TABLE articles (
    id            INT AUTO_INCREMENT PRIMARY KEY,
    source        VARCHAR(100) NOT NULL,            -- 언론사 이름
    title         VARCHAR(300) NOT NULL,
    url           VARCHAR(500) NOT NULL UNIQUE,     -- 같은 기사 중복 저장 방지
    description   TEXT         NULL,                -- RSS 요약
    body          MEDIUMTEXT   NOT NULL,
    body_length   INT          NOT NULL,
    tag_code      VARCHAR(40)  NULL,                -- 예전 업종 태그 (지금은 사용 안 함)
    summary       TEXT         NULL,                -- 상세보기에서 요약 버튼을 누르면 저장
    published_at  DATETIME     NOT NULL,
    created_at    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    category      VARCHAR(20)  NOT NULL DEFAULT '경제',   -- 정치, 사회, 경제, 문화 (수집한 RSS 기준)
    keywords      TEXT NULL,
    views         INT NOT NULL DEFAULT 0,
    is_demo       TINYINT(1) NOT NULL DEFAULT 0
);

-- 기사 공통 태그 (53개). 내용은 backend/tags_data.py에서 서버 시작 때 자동으로 채움
CREATE TABLE news_tags (
    id           INT AUTO_INCREMENT PRIMARY KEY,
    code         VARCHAR(40)  NOT NULL UNIQUE,      -- 영어 코드 (광고 파일 이름에도 사용)
    name         VARCHAR(50)  NOT NULL,             -- 화면에 보이는 이름
    description  VARCHAR(200) NULL,                 -- LLM이 태그를 고를 때 참고하는 설명
    words        TEXT         NULL,                 -- 확인 단어 (쉼표로 구분)
    sort_order   INT          NOT NULL DEFAULT 0,
    is_active    TINYINT(1)   NOT NULL DEFAULT 1
);

-- 기사에 붙은 태그 (기사 하나에 최대 3개)
CREATE TABLE article_tags (
    article_id  INT NOT NULL,
    tag_id      INT NOT NULL,
    source      VARCHAR(10) NOT NULL DEFAULT 'word',  -- word: 단어 매칭, llm: 로컬 LLM
    score       FLOAT NOT NULL DEFAULT 0,             -- 맞은 단어 수
    PRIMARY KEY (article_id, tag_id),
    INDEX idx_article_tags_tag (tag_id),
    FOREIGN KEY (article_id) REFERENCES articles(id) ON DELETE CASCADE,
    FOREIGN KEY (tag_id) REFERENCES news_tags(id) ON DELETE CASCADE
);

-- 사용자가 고른 관심 태그 (최대 5개)
CREATE TABLE user_tags (
    user_id     INT NOT NULL,
    tag_id      INT NOT NULL,
    created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, tag_id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (tag_id) REFERENCES news_tags(id) ON DELETE CASCADE
);

-- 스크랩
CREATE TABLE user_scraps (
    user_id INT NOT NULL,
    article_id INT NOT NULL,
    PRIMARY KEY (user_id, article_id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (article_id) REFERENCES articles(id) ON DELETE CASCADE
);
CREATE TABLE project_settings (name VARCHAR(80) PRIMARY KEY);

-- 별자리 오늘의 운세 (번역한 운세를 별자리·날짜별로 저장해서 같은 날 다시 번역하지 않음)
CREATE TABLE horoscopes (
    sign         VARCHAR(20) NOT NULL,              -- 영어 코드 (예: aries)
    fortune_date DATE        NOT NULL,              -- 한국 날짜
    text_en      TEXT        NOT NULL,              -- 운세 API 원문
    text_ko      TEXT        NOT NULL,              -- LLM 번역
    created_at   DATETIME    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (sign, fortune_date)
);

-- 관심종목 (사용자당 최대 5개)
CREATE TABLE user_stocks (
    id          INT AUTO_INCREMENT PRIMARY KEY,
    user_id     INT          NOT NULL,
    stock_code  VARCHAR(10)  NOT NULL,
    stock_name  VARCHAR(100) NOT NULL,
    tag_code    VARCHAR(40)  NOT NULL,              -- 종목의 업종 그룹
    created_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (user_id, stock_code),
    FOREIGN KEY (user_id)  REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (tag_code) REFERENCES tags(code)
);

INSERT INTO tags (code, name, category) VALUES
('automobile', '자동차·부품', 'economy'),
('battery_electric', '2차전지·전기장비', 'economy'),
('bio_healthcare', '제약·바이오·의료기기', 'economy'),
('business_service', '사업서비스·지주회사', 'economy'),
('chemical', '화학·플라스틱', 'economy'),
('construction_realestate', '건설·건자재·부동산', 'economy'),
('education', '교육', 'economy'),
('electronics', '전자·IT하드웨어', 'economy'),
('energy_environment', '에너지·유틸리티·환경', 'economy'),
('finance', '금융', 'economy'),
('food_beverage', '음식료·농수산', 'economy'),
('machinery', '기계·정밀기기', 'economy'),
('media_entertainment', '미디어·엔터·광고', 'economy'),
('paper_wood_consumer', '종이·목재·생활용품', 'economy'),
('retail_wholesale', '유통·도소매', 'economy'),
('semiconductor', '반도체', 'economy'),
('ship_aero_defense', '조선·항공·방산', 'economy'),
('software_telecom', '소프트웨어·IT서비스·통신', 'economy'),
('steel_metal', '철강·금속', 'economy'),
('textile_fashion', '섬유·의류·패션', 'economy'),
('transport_logistics', '운송·물류', 'economy'),
('travel_leisure', '여행·레저·숙박', 'economy'),
('market_overview', '시황', 'economy'),
('etc', '기타', 'economy');

-- 테스트용 사용자 (관리자 1명, 일반 1명)
INSERT INTO users (username, password, is_admin) VALUES
('admin', 'pbkdf2_sha256$294c953d030389e3a80f27967693c06f$a183b30656a1e2db306f24f0b41b1448d459947bfce89442d7df44877b1de757', 1),
('user1', 'pbkdf2_sha256$3f88ade0de5b2110d275d63ea8bdf83e$67d6af1493ce802e563d7d2bafa5b148e2c986e29a609d99e7587f8eaf0e5ef1', 0);
