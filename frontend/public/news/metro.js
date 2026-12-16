// =======================================================
// 🚇 MyNews 노선도 (3번 담당: 메인화면)
//
//  컨셉: "내 관심사가 노선이 되는 출근길 뉴스 지도"
//   - 맞춤 순환선(초록 고리) : 내 관심 태그와 가장 잘 맞는 기사들
//   - 1~5호선                : 내가 고른 관심 태그 하나 = 노선 하나
//   - ⇄ 환승역               : 내 관심 태그 여러 개에 걸친 기사
//   - 🔥 핫이슈선            : 조회수가 높은 기사
//   - 맞춤 경로 찾기         : 이동 시간 안에 읽을 기사 경로를 안내
//
//  다른 팀원 파일은 고치지 않고 함수만 빌려 씀
//   - common.js : requestApi, cleanText, setupUser, showError
//   - extras.js : setupExtras(종목·광고·운세·수집 광고), loadAd
//   - weather.js: 날씨 (extras.js가 불러줌)
//  extras.js가 기사 수집이 끝나면 refreshNews()를 부르므로, 이 이름은 바꾸지 마세요.
// =======================================================


// ---------- 1. 설정값 ----------
const MAX_LINES = 5;            // 노선(관심 태그) 최대 개수
// ※ 출퇴근길에 한눈에 보이는 게 제일 중요!
//    역이 많아지면 지도가 커지고 → 화면에 맞추느라 글자가 작아져요.
//    역 개수를 늘리기 전에 꼭 글자 크기(화면에서 18px 이상)를 확인하세요.
const LOOP_MAX = 6;             // 맞춤 순환선 역 개수
const SPOKE_SIDE = 2;           // 왼쪽·오른쪽으로 뻗는 호선의 역 개수
const SPOKE_TOP = 1;            // 위로 뻗는 호선의 역 개수 (위아래로 길어지면 글자가 작아져서 1개)
const HOT_MAX = 5;              // 핫이슈선 역 개수

// 노선 색 (실제 지하철처럼 노선마다 한 색)
const LOOP_COLOR = "#00a84d";   // 맞춤 순환선
const HOT_COLOR = "#d6336c";    // 핫이슈선
const SEARCH_COLOR = "#374151"; // 검색선
const TIMETABLE_SIZE = 10;      // 시간표 한 페이지 기사 수 (팀 목록과 같은 10개)
const LINE_COLORS = ["#0052a4", "#ef7c1c", "#00a5de", "#996cac", "#a17800"];

// 노선도 그림 크기와 순환선 위치 (SVG 좌표)
const MAP_W = 1200;
const MAP_H = 860;
// 화면이 가로로 넓으니까 노선도도 가로로 넓고 위아래는 짧게
const LOOP = { x: 340, y: 260, w: 700, h: 260, r: 90 };
const HOT_Y = LOOP.y + LOOP.h + 130;   // 핫이슈선 높이 (순환선 아래)
const LABEL_CHARS = 9;                 // 역 이름 한 줄 글자 수 (2줄까지, 단어 단위로)
const LABEL_PX = 24;                   // 역 이름 기본 글자 크기 (가−/가+ 버튼으로 0.8~1.2배)

// 이동 모드
const MODES = {
  work:  { icon: "☀️", name: "출근", from: "우리집", to: "회사", minutes: 20 },
  home:  { icon: "🌙", name: "퇴근", from: "회사", to: "우리집", minutes: 15 },
  break: { icon: "☕", name: "틈새", from: "지금 여기", to: "다음 일정", minutes: 5 }
};


// ---------- 2. 화면 상태를 기억하는 변수 ----------
let newsList = [];       // 전체 기사
let tagList = [];        // 고를 수 있는 전체 태그
let myTags = [];         // 내가 고른 관심 태그 (= 내 노선)
let scraps = [];         // 북마크한 기사 id

let mapData = null;      // 노선도 계산 결과 (역 위치, 노선 모양)
let focusLine = "";      // 강조해서 볼 노선 ("" = 전체)
let mode = "work";       // 이동 모드
let route = null;        // 맞춤 경로 { ids: [...], step: 0 }
let pickerTags = [];     // 노선 편집 창에서 고르는 중인 태그
let view = { x: 0, y: 0, w: MAP_W, h: MAP_H };   // 지금 보이는 지도 범위 (확대·이동)
let searchWord = "";     // 역 검색 키워드 ("" = 검색 안 함 → 아래 노선은 핫이슈선)
let timetableKey = "";   // 시간표를 보고 있는 노선 ("" = 닫힘)
let timetablePage = 1;   // 시간표 페이지
let fontScale = 1;       // 글자 크기 배율 (가−/가+)


// ---------- 3. 작은 도우미 함수 ----------

// 기사 태그 중 내 관심 태그와 겹치는 개수
function countMatch(article) {
  let count = 0;
  for (let i = 0; i < myTags.length; i++) {
    if (article.tags.includes(myTags[i])) count = count + 1;
  }
  return count;
}

// 읽는 시간 (요약 길이로 대충 계산: 1~3분)
function readMinutes(article) {
  let length = (article.summary || "").length;
  return Math.min(3, Math.max(1, Math.round(length / 90)));
}

// "2026-12-15 07:30:00" → "3시간 전"
function timeAgo(publishedAt) {
  let minutes = Math.floor((new Date() - new Date(publishedAt.replace(" ", "T"))) / 60000);
  if (isNaN(minutes)) return publishedAt;
  if (minutes < 60) return Math.max(1, minutes) + "분 전";
  if (minutes < 60 * 24) return Math.floor(minutes / 60) + "시간 전";
  return Math.floor(minutes / (60 * 24)) + "일 전";
}

// 6시간 안에 나온 기사면 NEW
function isNew(article) {
  let hours = (new Date() - new Date(article.publishedAt.replace(" ", "T"))) / 3600000;
  return hours >= 0 && hours < 6;
}

// 역 이름: 제목 앞부분만
function shortName(title, length) {
  if (title.length > length) return title.slice(0, length) + "…";
  return title;
}

// 역 이름 = 제목의 핵심 문구 (잘린 "…" 없이 단어 단위로 한 줄 9글자, 최대 2줄)
//  "[단독] 원·달러 환율 1400원 재돌파… 수입 물가 비상" → ["원·달러 환율", "1400원 재돌파"]
//  2줄에 안 들어가는 뒤쪽 단어는 빼고 보여 줌 (전체 제목은 역 카드에서)
function labelLines(title) {
  let head = title.replace(/^\[[^\]]*\]\s*/, "");          // 앞의 [단독] [속보] 같은 말머리 빼기
  head = head.split("…")[0].split("...")[0].trim();      // "…" 앞부분이 핵심
  let words = head.split(" ");
  let lines = [];
  let current = "";
  for (let i = 0; i < words.length; i++) {
    let next = current === "" ? words[i] : current + " " + words[i];
    if (next.length <= LABEL_CHARS || current === "") {
      current = next;
    } else {
      lines.push(current);
      current = words[i];
      if (lines.length === 2) break;
    }
  }
  if (current !== "" && lines.length < 2) lines.push(current);
  // 띄어쓰기 없이 아주 긴 한 단어만 잘라 줌
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].length > LABEL_CHARS + 3) lines[i] = lines[i].slice(0, LABEL_CHARS + 2);
  }
  return lines;
}

// 지금 역 이름 글자 크기 / 줄 간격
function labelPx() {
  return LABEL_PX * fontScale;
}
function lineGap() {
  return labelPx() * 1.2;
}

// 여러 줄 글자 만들기 (SVG는 줄바꿈이 없어서 tspan으로 한 줄씩)
//  y = 첫 줄 위치, anchor = 정렬 (start / middle / end)
function textLines(className, lines, x, y, anchor) {
  let html = '<text class="' + className + '" x="' + x + '" y="' + y + '" text-anchor="' + anchor + '">';
  for (let i = 0; i < lines.length; i++) {
    html += '<tspan x="' + x + '" dy="' + (i === 0 ? 0 : lineGap()) + '">' + cleanText(lines[i]) + "</tspan>";
  }
  return html + "</text>";
}

// 오늘 날짜 "2026-12-16"
function todayKey() {
  let d = new Date();
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}

// 브라우저 저장소 읽기 / 쓰기 (막힌 브라우저에서도 오류 없이)
function loadSaved(key, fallback) {
  try {
    let value = JSON.parse(localStorage.getItem(key));
    if (value === null || value === undefined) return fallback;
    return value;
  } catch (err) {
    return fallback;
  }
}

function save(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (err) {
    // 저장이 안 되면 그냥 넘어감
  }
}

// 오늘 읽은 기사 id 목록 (러닝형·경로 진행에 같이 씀)
function readToday() {
  let log = loadSaved("readLog", {});
  return log[todayKey()] || [];
}

function markRead(id) {
  let log = loadSaved("readLog", {});
  let key = todayKey();
  if (!log[key]) log[key] = [];
  if (!log[key].includes(id)) log[key].push(id);
  save("readLog", log);
}

function findArticle(id) {
  for (let i = 0; i < newsList.length; i++) {
    if (newsList[i].id === id) return newsList[i];
  }
  return null;
}

// 지금 시간에 맞는 모드
// 통과한(안 보고 싶은) 기사 id 목록 — 브라우저에 계속 저장
function skipList() {
  return loadSaved("metroSkip", []);
}

// 오늘 탄 열차 정보 { no: 몇 번째 열차, passed: 앞 열차들에 나왔던 기사 id }
function trainInfo() {
  return loadSaved("metroTrain_" + todayKey(), { no: 1, passed: [] });
}

// 노선도에 올릴 수 있는 기사 = 전체 - 통과한 기사 - 앞 열차에 나왔던 기사
function mapNews() {
  let skip = skipList();
  let passed = trainInfo().passed;
  return newsList.filter(function (a) {
    return !skip.includes(a.id) && !passed.includes(a.id);
  });
}

// 기사 키워드 검색 (제목·요약·태그·카테고리에서 찾기)
function searchNews(word) {
  let w = word.toLowerCase();
  let skip = skipList();
  return newsList.filter(function (a) {
    if (skip.includes(a.id)) return false;
    let text = (a.title + " " + a.summary + " " + a.category + " " + a.tags.join(" ")).toLowerCase();
    return text.includes(w);
  }).sort(function (a, b) {
    return b.publishedAt.localeCompare(a.publishedAt);
  });
}

function modeForNow() {
  let hour = new Date().getHours();
  if (hour >= 5 && hour < 10) return "work";
  if (hour >= 16 && hour < 21) return "home";
  return "break";
}


// ---------- 4. 노선도 계산하기 (어떤 기사를 어느 노선, 어느 자리에 둘지) ----------

// 순환선(둥근 사각형) 모양의 SVG 경로
function loopPath() {
  let x = LOOP.x, y = LOOP.y, w = LOOP.w, h = LOOP.h, r = LOOP.r;
  return "M" + (x + r) + " " + y +
    " H" + (x + w - r) + " A" + r + " " + r + " 0 0 1 " + (x + w) + " " + (y + r) +
    " V" + (y + h - r) + " A" + r + " " + r + " 0 0 1 " + (x + w - r) + " " + (y + h) +
    " H" + (x + r) + " A" + r + " " + r + " 0 0 1 " + x + " " + (y + h - r) +
    " V" + (y + r) + " A" + r + " " + r + " 0 0 1 " + (x + r) + " " + y + " Z";
}

// 순환선 위에 역 n개를 같은 간격으로 놓을 자리 계산
// (브라우저의 getPointAtLength: "길 위 몇 % 지점의 좌표"를 알려줌)
function loopSlots(n) {
  let svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  let path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("d", loopPath());
  svg.appendChild(path);
  svg.style.position = "absolute";
  svg.style.width = "0";
  svg.style.height = "0";
  document.body.appendChild(svg);

  let total = path.getTotalLength();
  let slots = [];
  for (let i = 0; i < n; i++) {
    let p = path.getPointAtLength((total * (i + 0.5)) / n);
    slots.push({ x: p.x, y: p.y, used: false });
  }
  document.body.removeChild(svg);
  return slots;
}

// 호선마다 순환선에서 뻗어 나가고 싶은 자리 (왼쪽, 오른쪽, 위 가운데, 위 왼쪽, 위 오른쪽)
//  아래쪽은 핫이슈선 자리라서 비워 둠
function preferredPoint(k) {
  let points = [
    { x: LOOP.x, y: LOOP.y + LOOP.h / 2 },
    { x: LOOP.x + LOOP.w, y: LOOP.y + LOOP.h / 2 },
    { x: LOOP.x + LOOP.w / 2, y: LOOP.y },
    { x: LOOP.x + 110, y: LOOP.y },
    { x: LOOP.x + LOOP.w - 110, y: LOOP.y }
  ];
  return points[k % points.length];
}

function distance(a, b) {
  return Math.sqrt((a.x - b.x) * (a.x - b.x) + (a.y - b.y) * (a.y - b.y));
}

function buildMap() {
  let lines = [];
  let loopIds = [];

  // (1) 순환선 기사 고르기
  //     먼저 노선마다 대표 기사 1개씩 (그래야 모든 호선이 순환선과 환승됨)
  let sorted = mapNews().sort(function (a, b) {
    if (countMatch(a) !== countMatch(b)) return countMatch(b) - countMatch(a);
    return b.publishedAt.localeCompare(a.publishedAt);
  });

  let anchors = [];   // anchors[k] = k호선이 순환선과 만나는 기사 id
  for (let k = 0; k < myTags.length; k++) {
    anchors.push(null);
    for (let i = 0; i < sorted.length; i++) {
      if (sorted[i].tags.includes(myTags[k]) && !loopIds.includes(sorted[i].id)) {
        anchors[k] = sorted[i].id;
        loopIds.push(sorted[i].id);
        break;
      }
    }
  }
  //     그다음 내 태그 2개 이상에 걸친 기사(진짜 환승역)
  //     (태그 1개짜리 기사는 순환선이 아니라 그 호선 바깥쪽 역으로 감)
  for (let i = 0; i < sorted.length && loopIds.length < LOOP_MAX; i++) {
    let a = sorted[i];
    if (!loopIds.includes(a.id) && countMatch(a) >= 2) loopIds.push(a.id);
  }
  //     관심 태그가 없으면 최신 기사로 순환선을 채움
  if (myTags.length === 0) {
    for (let i = 0; i < sorted.length && loopIds.length < 8; i++) {
      if (!loopIds.includes(sorted[i].id)) loopIds.push(sorted[i].id);
    }
  }

  // (2) 순환선 위 자리 정하기
  //     호선 대표 기사는 그 호선이 뻗어 나갈 자리에 딱 맞춰 놓고,
  //     나머지 역은 이미 놓인 역과 가장 먼 자리에 하나씩 (그래야 고르게 퍼짐)
  let position = {};   // position[기사 id] = {x, y}
  let placed = [];
  for (let k = 0; k < anchors.length; k++) {
    placed.push(preferredPoint(k));      // 기사 없는 노선 자리도 비워 둠 (점선 노선이 붙을 자리)
    if (anchors[k] === null) continue;
    position[anchors[k]] = preferredPoint(k);
  }
  let candidates = loopSlots(24);
  for (let i = 0; i < loopIds.length; i++) {
    if (position[loopIds[i]]) continue;
    let best = null, bestDistance = -1;
    for (let c = 0; c < candidates.length; c++) {
      let nearest = 99999;
      for (let u = 0; u < placed.length; u++) nearest = Math.min(nearest, distance(candidates[c], placed[u]));
      if (nearest > bestDistance) { bestDistance = nearest; best = candidates[c]; }
    }
    position[loopIds[i]] = { x: best.x, y: best.y };
    placed.push(best);
  }
  // 순환선 역을 한 바퀴 도는 순서로 정렬 (왼쪽 → 위 → 오른쪽 → 아래, 경로 안내용)
  let cx = LOOP.x + LOOP.w / 2, cy = LOOP.y + LOOP.h / 2;
  let loopOrder = loopIds.slice().sort(function (a, b) {
    return Math.atan2(position[a].y - cy, position[a].x - cx) - Math.atan2(position[b].y - cy, position[b].x - cx);
  });

  lines.push({ key: "loop", name: "맞춤 순환선", badge: "순", color: LOOP_COLOR, ids: loopOrder, path: loopPath() });

  // (3) 1~5호선: 순환선의 대표 역에서 바깥으로 뻗어 나가는 선
  let used = loopIds.slice();
  for (let k = 0; k < myTags.length; k++) {
    if (anchors[k] === null) {
      // 이 태그 기사가 아직 없으면: 짧은 점선 노선 + "아직 기사 없음" (내가 고른 태그가 사라진 것처럼 보이지 않게)
      let stub = spokePoints(preferredPoint(k), 0, k);
      lines.push({
        key: "line" + k, name: myTags[k], badge: String(k + 1), color: LINE_COLORS[k],
        ids: [], path: stub.path, end: stub.end, labelSide: stub.labelSide, empty: true
      });
      continue;
    }
    let start = position[anchors[k]];
    let ids = [anchors[k]];
    let max = k < 2 ? SPOKE_SIDE : SPOKE_TOP;   // 0·1번 노선은 옆으로, 나머지는 위로 뻗음
    for (let i = 0; i < sorted.length && ids.length <= max; i++) {
      let a = sorted[i];
      if (a.tags.includes(myTags[k]) && !used.includes(a.id)) {
        ids.push(a.id);
        used.push(a.id);
      }
    }
    let points = spokePoints(start, ids.length - 1, k);
    for (let i = 1; i < ids.length; i++) position[ids[i]] = points.stations[i - 1];

    lines.push({
      key: "line" + k, name: myTags[k], badge: String(k + 1), color: LINE_COLORS[k],
      ids: ids, path: points.path, end: points.end, labelSide: points.labelSide
    });
  }

  // (4) 맨 아래 가로선: 평소엔 핫이슈선(조회수 높은 기사), 검색 중이면 검색선(검색 결과)
  let hot;
  if (searchWord) {
    hot = searchNews(searchWord).slice(0, HOT_MAX);
  } else {
    let skip = skipList();
    hot = newsList.filter(function (a) { return !skip.includes(a.id); })
      .sort(function (a, b) { return b.views - a.views; }).slice(0, HOT_MAX);
  }
  let hotIds = [];
  let hotPos = {};
  let hotLeft = LOOP.x - 120;              // 핫이슈선 시작·끝 (지도 폭에 맞춤)
  let hotRight = LOOP.x + LOOP.w + 120;
  let gap = (hotRight - hotLeft) / Math.max(1, hot.length - 1);
  for (let i = 0; i < hot.length; i++) {
    hotIds.push(hot[i].id);
    hotPos[hot[i].id] = { x: hotLeft + gap * i, y: HOT_Y };
  }
  lines.push({
    key: "hot", ids: hotIds,
    name: searchWord ? "'" + searchWord + "' 검색선" : "핫이슈선",
    badge: searchWord ? "🔍" : "🔥",
    color: searchWord ? SEARCH_COLOR : HOT_COLOR,
    path: "M " + (hotLeft - 60) + " " + HOT_Y + " H " + (hotRight + 60), positions: hotPos
  });

  // 순환선 선로를 촘촘한 점 360개로 (경로 점선이 선로를 따라 돌게 할 때 씀)
  let track = loopSlots(360);
  return { lines: lines, position: position, loopIds: loopIds, track: track };
}

// 호선 하나의 모양: 순환선에서 바깥쪽으로 곧게 2역 → 45도 꺾여서 나머지 역
function spokePoints(start, count, k) {
  let cx = LOOP.x + LOOP.w / 2;
  let cy = LOOP.y + LOOP.h / 2;
  let dx = 0, dy = 0;

  // 순환선의 어느 쪽에 붙어 있는지 보고 바깥 방향 정하기
  if (Math.abs(start.x - cx) / LOOP.w > Math.abs(start.y - cy) / LOOP.h) {
    dx = start.x > cx ? 1 : -1;
  } else {
    dy = start.y > cy ? 1 : -1;
  }
  // 꺾이는 방향: 가운데에서 멀어지는 쪽으로
  let bx = dx, by = dy;
  if (dx !== 0) by = start.y < cy ? -1 : 1;
  if (dy !== 0) bx = start.x < cx ? -1 : 1;

  let step = dx !== 0 ? 125 : 105;        // 역 사이 거리
  if (dx !== 0) step = step * Math.max(1, fontScale);   // 글자를 키우면 옆으로 뻗은 역 간격도 넓게
  let stations = [];
  let x = start.x, y = start.y;
  let path = "M " + x.toFixed(1) + " " + y.toFixed(1);
  for (let i = 0; i < count; i++) {
    if (i < 2) {
      x = x + dx * step;
      y = y + dy * step;
    } else {
      x = x + bx * step * 0.71;
      y = y + by * step * 0.71;
    }
    stations.push({ x: x, y: y });
    path += " L " + x.toFixed(1) + " " + y.toFixed(1);
  }
  // 종점 뒤에 노선 번호표 자리 (역 이름과 겹치지 않게 조금 더 멀리)
  let ex = count >= 3 ? bx : dx;
  let ey = count >= 3 ? by : dy;
  let gapEnd = count === 0 ? 80 : 60;
  let end = { x: x + ex * gapEnd, y: y + ey * gapEnd, dx: ex, dy: ey };
  path += " L " + end.x.toFixed(1) + " " + end.y.toFixed(1);
  return { stations: stations, path: path, end: end, labelSide: dx !== 0 ? "horizontal" : "vertical" };
}


// ---------- 5. 노선도 그리기 ----------

// 기사 하나가 지나가는 노선들
function linesOf(id) {
  let result = [];
  for (let i = 0; i < mapData.lines.length; i++) {
    if (mapData.lines[i].ids.includes(id)) result.push(mapData.lines[i]);
  }
  return result;
}

function stationPos(line, id) {
  if (line.positions) return line.positions[id];
  return mapData.position[id];
}

function drawMap() {
  let svg = document.getElementById("metroMap");
  let read = readToday();
  let routeIds = route ? route.ids : [];
  let html = "";

  // (1) 배경: 한강처럼 보이는 물줄기 (장식)
  let ry = LOOP.y + LOOP.h + 50;
  html += '<path class="metro-river" d="M ' + (LOOP.x - 500) + " " + (ry + 10) + " C " + (LOOP.x - 200) + " " + (ry - 30) + ", " +
    (LOOP.x + 100) + " " + (ry + 40) + ", " + (LOOP.x + 300) + " " + ry + " S " + (LOOP.x + 700) + " " + (ry - 20) + ", " + (LOOP.x + LOOP.w + 500) + " " + (ry + 5) + '" />';

  // (2) 노선 선 (흐리게 할 노선은 dim)
  for (let i = 0; i < mapData.lines.length; i++) {
    let line = mapData.lines[i];
    if (!line.path) continue;
    let dim = focusLine && focusLine !== line.key ? " dim" : "";
    let empty = line.empty ? " empty" : "";   // 기사가 없는 노선은 점선
    html += '<path class="metro-line' + dim + empty + '" d="' + line.path + '" stroke="' + line.color + '" />';
  }

  // (3) 맞춤 경로 (선로를 따라 움직이는 점선)
  if (route && route.ids.length > 1) {
    html += '<path class="metro-route" d="' + routePathD() + '" />';
  }

  // (4) 노선 이름표 (종점)
  for (let i = 0; i < mapData.lines.length; i++) {
    let line = mapData.lines[i];
    let dim = focusLine && focusLine !== line.key ? " dim" : "";
    if (line.end) {
      html += '<g class="metro-terminal' + dim + '" onclick="setFocus(\'' + line.key + '\')" transform="translate(' + line.end.x.toFixed(1) + " " + line.end.y.toFixed(1) + ')">';
      html += '<circle r="18" fill="' + line.color + '" />';
      html += '<text class="metro-terminal-no" y="6">' + line.badge + "</text>";
      // 노선 이름: 번호 동그라미 위에 (아래로 뻗은 노선이면 아래에)
      let name = "#" + cleanText(shortName(line.name, 9));
      if (line.end.dy > 0) html += '<text class="metro-terminal-name" y="' + (24 + labelPx()) + '">' + name + "</text>";
      else {
        // 옆으로 뻗은 노선은 이름을 바깥쪽으로 조금 밀기 (순환선에 닿지 않게)
        let nx = line.end.dx * labelPx() * 1.5;
        html += '<text class="metro-terminal-name" x="' + nx + '" y="-28">' + name + "</text>";
        if (line.empty) html += '<text class="metro-terminal-empty" x="' + nx + '" y="' + (-34 - labelPx()) + '">아직 기사 없음</text>';
      }
      html += "</g>";
    }
  }
  html += '<text class="metro-loop-name" x="' + (LOOP.x + LOOP.w / 2) + '" y="' + (LOOP.y + LOOP.h / 2 - 4) + '">맞춤 순환선</text>';
  html += '<text class="metro-loop-sub" x="' + (LOOP.x + LOOP.w / 2) + '" y="' + (LOOP.y + LOOP.h / 2 + 24) + '">' +
    (myTags.length ? "내 관심 태그 " + myTags.length + "개 · " + trainInfo().no + "번째 열차" : "관심 태그를 고르면 내 노선이 생겨요") + "</text>";
  let bottom = mapData.lines[mapData.lines.length - 1];
  html += '<text class="metro-hot-name" x="' + (LOOP.x - 190) + '" y="' + (HOT_Y + 7) + '" text-anchor="end" fill="' + bottom.color + '" onclick="setFocus(\'hot\')">' +
    bottom.badge + " " + cleanText(searchWord ? "검색선" : "핫이슈선") + "</text>";
  if (searchWord && bottom.ids.length === 0) {
    html += '<text class="metro-label" x="' + (LOOP.x + LOOP.w / 2) + '" y="' + (HOT_Y - 20) + '" text-anchor="middle">검색 결과가 없어요</text>';
  }

  // (5) 역 (한 기사는 한 번만 그림. 여러 노선이면 환승역)
  let drawn = [];
  for (let i = 0; i < mapData.lines.length; i++) {
    let line = mapData.lines[i];
    for (let j = 0; j < line.ids.length; j++) {
      let id = line.ids[j];
      let key = line.key === "hot" ? "hot-" + id : String(id);
      if (drawn.includes(key)) continue;
      drawn.push(key);
      html += stationMarkup(line, id, read, routeIds);
    }
  }

  svg.innerHTML = html;
  svg.setAttribute("viewBox", view.x + " " + view.y + " " + view.w + " " + view.h);
  svg.style.setProperty("--label-size", labelPx() + "px");   // metro.css 에서 역 이름 크기로 씀
}

// 역 하나 그리기
function stationMarkup(line, id, read, routeIds) {
  let a = findArticle(id);
  if (!a) return "";
  let p = stationPos(line, id);
  if (!p) return "";

  let onLines = line.key === "hot" ? [line] : linesOf(id).filter(function (l) { return l.key !== "hot"; });
  let transfer = onLines.length >= 2 || countMatch(a) >= 2;
  let dim = focusLine && !onLines.some(function (l) { return l.key === focusLine; }) ? " dim" : "";
  let isRead = read.includes(id);
  let routeNo = routeIds.indexOf(id);
  // 핫이슈선에도 같은 기사가 있으면, 경로 표시는 원래 노선 쪽 역에만
  if (line.key === "hot" && mapData.position[id]) routeNo = -1;
  let current = route && routeNo !== -1 && routeNo === route.step;

  let html = '<g class="metro-station' + dim + (isRead ? " read" : "") + '" onclick="openStation(' + id + ')" transform="translate(' + p.x.toFixed(1) + " " + p.y.toFixed(1) + ')">';
  html += "<title>" + cleanText(a.title) + "</title>";

  // 경로에 들어간 역: 빛나는 원 + 역 안에 순서 번호 (이름을 안 가리게)
  if (routeNo !== -1) {
    html += '<circle class="metro-route-glow" r="26" />';
    if (transfer) html += '<rect class="metro-route-stop" x="-20" y="-14" width="40" height="28" rx="14" />';
    else html += '<circle class="metro-route-stop" r="14" />';
    html += '<text class="metro-route-no" y="5">' + (isRead ? "✓" : routeNo + 1) + "</text>";
  } else if (transfer) {
    html += '<rect class="metro-transfer" x="-20" y="-13" width="40" height="26" rx="13" />';
    html += '<text class="metro-transfer-mark" y="5">⇄</text>';
  } else {
    let fill = isRead ? line.color : "#fff";
    html += '<circle r="11" fill="' + fill + '" stroke="' + line.color + '" stroke-width="5" />';
  }

  // 열차: 경로에서 지금 읽을 역
  if (current) html += '<text class="metro-train" y="-30">🚇</text>';

  // 역 이름
  html += labelMarkup(line, id, a);
  html += "</g>";
  return html;
}

// 역 이름 위치 (2줄짜리 큰 글씨, 글자 크기에 맞춰 띄움)
//  순환선: 순환선 안쪽 / 가로선: 위·아래 번갈아 / 세로선: 옆
function labelMarkup(line, id, a) {
  let lines = labelLines(a.title);
  let p = stationPos(line, id);
  let f = labelPx();
  let extra = (lines.length - 1) * lineGap();   // 2줄이면 한 줄만큼 더
  let above = -20 - extra;                      // 역 위에 쓸 때 첫 줄 위치
  let below = 20 + f * 0.85;                    // 역 아래에 쓸 때 첫 줄 위치
  let side = f * 0.35 - extra / 2;              // 역 옆에 쓸 때 (가운데 맞춤)

  if (line.key === "loop") {
    let cx = LOOP.x + LOOP.w / 2, cy = LOOP.y + LOOP.h / 2;
    let dx = p.x - cx, dy = p.y - cy;
    if (Math.abs(dx) / LOOP.w > Math.abs(dy) / LOOP.h) {
      // 왼쪽·오른쪽 변: 순환선 안쪽에 (바깥은 호선이 지나감)
      if (dx > 0) return textLines("metro-label", lines, -26, side, "end");
      return textLines("metro-label", lines, 26, side, "start");
    }
    // 위 변: 아래(안쪽)에 / 아래 변: 위(안쪽)에
    if (dy < 0) return textLines("metro-label", lines, 0, below + 4, "middle");
    return textLines("metro-label", lines, 0, above - 4, "middle");
  }
  if (line.labelSide === "vertical") {
    // 순환선 왼쪽 부분에서 올라간 노선은 이름을 왼쪽에 (옆 노선과 안 겹치게)
    if (p.x < LOOP.x + LOOP.w / 3) return textLines("metro-label", lines, -24, side, "end");
    return textLines("metro-label", lines, 24, side, "start");
  }
  // 가로선: 위·아래 번갈아
  //  (호선은 종점 쪽 역 이름이 아래로 가게 → 위에 있는 노선 이름과 안 겹침)
  let index = line.ids.indexOf(id);
  let up = line.key === "hot" ? index % 2 === 0 : index % 2 === 1;
  if (up) return textLines("metro-label", lines, 0, above, "middle");
  return textLines("metro-label", lines, 0, below, "middle");
}


// ---------- 6. 노선 목록 (위쪽 번호 줄) ----------
function drawLegend() {
  let html = "";
  html += '<button type="button" class="metro-chip' + (focusLine === "" ? " on" : "") + '" onclick="setFocus(\'\')">전체 보기</button>';
  for (let i = 0; i < mapData.lines.length; i++) {
    let line = mapData.lines[i];
    let on = focusLine === line.key ? " on" : "";
    html += '<button type="button" class="metro-chip' + on + '" onclick="setFocus(\'' + line.key + '\')">';
    html += '<span class="metro-chip-badge" style="background:' + line.color + '">' + line.badge + "</span>";
    html += cleanText(line.key.indexOf("line") === 0 ? "#" + line.name : line.name);
    html += ' <small>' + line.ids.length + "</small></button>";
  }
  document.getElementById("legendBox").innerHTML = html;
}

// 노선 하나를 누르면: 그 노선만 진하게 + 그 노선 쪽으로 확대 (글자가 크게 보임)
//  + 옆에 그 노선의 전체 시간표(기사 목록)를 열어 줌
function setFocus(key) {
  focusLine = key;
  fitView(key);
  drawLegend();
  drawMap();
  if (key) openTimetable(key);
  else closeTimetable();
}


// ---------- 7. 역을 누르면 나오는 카드 ----------
function openStation(id) {
  let a = findArticle(id);
  if (!a) return;
  let onLines = linesOf(id);
  let card = document.getElementById("stationCard");

  let badges = "";
  for (let i = 0; i < onLines.length; i++) {
    badges += '<span class="metro-chip-badge" style="background:' + onLines[i].color + '" title="' + cleanText(onLines[i].name) + '">' + onLines[i].badge + "</span>";
  }
  let shared = [];
  for (let i = 0; i < a.tags.length; i++) {
    if (myTags.includes(a.tags[i])) shared.push("#" + a.tags[i]);
  }
  let saved = scraps.includes(id);

  let html = "";
  html += '<button type="button" class="metro-card-close" onclick="closeStation()" title="닫기">✕</button>';
  html += '<div class="metro-card-lines">' + badges + '<span class="sub-text">' + cleanText(a.category) + "</span>";
  if (isNew(a)) html += '<span class="metro-new-badge">NEW</span>';
  html += "</div>";
  html += "<h3>" + cleanText(a.title) + "</h3>";
  html += '<p class="metro-card-summary">' + cleanText(a.summary) + "</p>";
  if (shared.length >= 2) html += '<p class="metro-card-transfer">⇄ 환승역 · 내 노선 ' + cleanText(shared.join(" ")) + "</p>";
  else if (shared.length === 1) html += '<p class="metro-card-transfer one">내 노선 ' + cleanText(shared[0]) + "</p>";
  html += '<p class="sub-text">' + cleanText(a.source) + " · " + timeAgo(a.publishedAt) + " · 약 " + readMinutes(a) + "분 · 조회 " + a.views + "</p>";
  html += '<div class="metro-card-buttons">';
  html += '<button type="button" class="btn-blue" onclick="readArticle(' + id + ')">기사 보기</button>';
  html += '<button type="button" class="btn-gray" onclick="toggleScrap(' + id + ')">' + (saved ? "★ 나중에 읽기 취소" : "☆ 나중에 읽기") + "</button>";
  html += "</div>";
  html += '<button type="button" class="metro-skip-btn" onclick="skipStation(' + id + ')">🚫 이 역 통과 — 관심 없는 기사라 다른 기사로 바꾸기</button>';

  card.innerHTML = html;
  card.hidden = false;
}

function closeStation() {
  document.getElementById("stationCard").hidden = true;
}

// 기사 보기: 읽은 기록 남기고, 경로 중이면 다음 역으로 진행
function readArticle(id) {
  markRead(id);
  if (route) {
    let index = route.ids.indexOf(id);
    if (index !== -1 && index >= route.step) {
      route.step = index + 1;
      saveRoute();
    }
  }
  location.href = "detail.html?id=" + id + "&from=metro";
}

async function toggleScrap(id) {
  try {
    if (scraps.includes(id)) {
      await requestApi("/api/me/scraps/" + id, "DELETE");
    } else {
      await requestApi("/api/me/scraps/" + id, "PUT");
    }
    scraps = await requestApi("/api/me/scraps");
    openStation(id);
  } catch (err) {
    showError(err);
  }
}


// ---------- 8. 맞춤 경로 찾기 ----------

function drawModes() {
  let html = "";
  let names = ["work", "home", "break"];
  for (let i = 0; i < names.length; i++) {
    let m = MODES[names[i]];
    let on = mode === names[i] ? " on" : "";
    html += '<button type="button" class="metro-mode' + on + '" onclick="changeMode(\'' + names[i] + '\')">' + m.icon + " " + m.name + "</button>";
  }
  document.getElementById("modeBox").innerHTML = html;
}

function changeMode(name) {
  mode = name;
  let trip = loadSaved("metroTrip_" + mode, null);
  document.getElementById("tripFrom").value = trip ? trip.from : MODES[mode].from;
  document.getElementById("tripTo").value = trip ? trip.to : MODES[mode].to;
  document.getElementById("tripMinutes").value = String(trip ? trip.minutes : MODES[mode].minutes);
  route = loadSaved(routeKey(), null);
  drawModes();
  drawRoute();
  drawMap();
}

function routeKey() {
  return "metroRoute_" + todayKey() + "_" + mode;
}

function saveRoute() {
  save(routeKey(), route);
}

// 모드에 따라 기사 점수 매기기
function routeScore(a) {
  let score = countMatch(a) * 10;
  let hours = (new Date() - new Date(a.publishedAt.replace(" ", "T"))) / 3600000;
  if (mode === "work" && hours < 12) score += 4;          // 출근: 밤사이·아침 새 기사
  if (mode === "home") score += Math.min(6, a.views / 5); // 퇴근: 오늘 많이 본 기사
  if (mode === "break") score += 4 - readMinutes(a);      // 틈새: 짧은 기사
  return score;
}

function findRoute() {
  let minutes = Number(document.getElementById("tripMinutes").value);
  save("metroTrip_" + mode, {
    from: document.getElementById("tripFrom").value,
    to: document.getElementById("tripTo").value,
    minutes: minutes
  });

  // 지도에 있는 역 중에서 고르기 (오늘 이미 읽은 기사는 빼기)
  let read = readToday();
  let candidates = [];
  for (let i = 0; i < mapData.lines.length; i++) {
    let ids = mapData.lines[i].ids;
    for (let j = 0; j < ids.length; j++) {
      if (!candidates.includes(ids[j]) && !read.includes(ids[j])) candidates.push(ids[j]);
    }
  }
  candidates.sort(function (a, b) {
    return routeScore(findArticle(b)) - routeScore(findArticle(a));
  });

  // 이동 시간을 넘지 않게 담기
  let chosen = [];
  let total = 0;
  for (let i = 0; i < candidates.length; i++) {
    let m = readMinutes(findArticle(candidates[i]));
    if (total + m > minutes) continue;
    chosen.push(candidates[i]);
    total += m;
  }

  route = { ids: orderAlongTracks(chosen), step: 0 };
  saveRoute();
  focusLine = "";
  drawLegend();
  drawRoute();
  drawMap();
}

// 고른 역들을 선로를 따라가는 순서로 정렬
//  순환선을 한 바퀴 돌다가, 호선이 갈라지는 역에서 그 호선으로 나갔다가 돌아오고,
//  마지막에 핫이슈선을 탐
function orderAlongTracks(chosen) {
  let result = [];
  let loop = mapData.lines[0];

  for (let i = 0; i < loop.ids.length; i++) {
    let stop = loop.ids[i];
    if (chosen.includes(stop)) result.push(stop);

    // 이 역에서 갈라지는 호선의 바깥쪽 역들
    for (let k = 1; k < mapData.lines.length; k++) {
      let line = mapData.lines[k];
      if (line.key === "hot" || line.ids[0] !== stop) continue;
      for (let j = 1; j < line.ids.length; j++) {
        if (chosen.includes(line.ids[j]) && !result.includes(line.ids[j])) result.push(line.ids[j]);
      }
    }
  }
  // 핫이슈선
  let hot = mapData.lines[mapData.lines.length - 1];
  for (let j = 0; j < hot.ids.length; j++) {
    if (chosen.includes(hot.ids[j]) && !result.includes(hot.ids[j])) result.push(hot.ids[j]);
  }
  // 혹시 빠진 역이 있으면 맨 뒤에
  for (let i = 0; i < chosen.length; i++) {
    if (!result.includes(chosen[i])) result.push(chosen[i]);
  }
  return result;
}

// 어느 호선의 바깥쪽 역인지 (순환선 역이면 null)
function spokeOf(id) {
  for (let k = 1; k < mapData.lines.length; k++) {
    let line = mapData.lines[k];
    if (line.key !== "hot" && line.ids.indexOf(id) > 0) return line;
  }
  return null;
}

// 순환선 위의 한 지점에서 가장 가까운 선로 점 번호
function trackIndex(p) {
  let best = 0;
  for (let i = 1; i < mapData.track.length; i++) {
    if (distance(mapData.track[i], p) < distance(mapData.track[best], p)) best = i;
  }
  return best;
}

// 순환선 역 A → 역 B 를 선로를 따라 (시계 방향으로) 가는 선
function alongLoop(fromId, toId) {
  let track = mapData.track;
  let a = trackIndex(mapData.position[fromId]);
  let b = trackIndex(mapData.position[toId]);
  let d = "";
  for (let i = (a + 1) % track.length; i !== b; i = (i + 1) % track.length) {
    d += " L " + track[i].x.toFixed(1) + " " + track[i].y.toFixed(1);
  }
  let end = mapData.position[toId];
  return d + " L " + end.x.toFixed(1) + " " + end.y.toFixed(1);
}

// 경로 그림: 실제 선로를 따라 그리기
//  순환선끼리는 순환선을 따라 돌고, 호선은 갈라지는 역까지 갔다가 나갔다 들어옴
function routePathD() {
  let d = "";
  let at = null;            // 지금 서 있는 역 (순환선 역이면 순환선 따라가기에 씀)
  let prevSpoke = null;
  let onHot = false;
  let hotLine = mapData.lines[mapData.lines.length - 1];
  let onLoop = function (id) { return mapData.loopIds.includes(id); };

  for (let i = 0; i < route.ids.length; i++) {
    let id = route.ids[i];
    let isHotOnly = !mapData.position[id] && hotLine.positions[id];
    let p = isHotOnly ? hotLine.positions[id] : mapData.position[id];
    if (!p) continue;
    let spoke = spokeOf(id);

    // (1) 호선에서 나올 때: 갈라졌던 역(순환선)으로 돌아가기
    if (prevSpoke && spoke !== prevSpoke) {
      let junctionId = prevSpoke.ids[0];
      let j = mapData.position[junctionId];
      d += " L " + j.x.toFixed(1) + " " + j.y.toFixed(1);
      at = junctionId;
    }
    // (2) 새 호선으로 들어갈 때: 순환선을 따라 갈라지는 역까지 먼저 가기
    if (spoke && spoke !== prevSpoke && at && onLoop(at) && at !== spoke.ids[0]) {
      d += alongLoop(at, spoke.ids[0]);
      at = spoke.ids[0];
    }

    if (isHotOnly) {
      // 핫이슈선은 따로 떨어진 선이라 새로 시작
      d += (onHot ? " L " : " M ") + p.x.toFixed(1) + " " + p.y.toFixed(1);
      onHot = true;
    } else if (d === "") {
      d = "M " + p.x.toFixed(1) + " " + p.y.toFixed(1);
    } else if (onLoop(id) && at && onLoop(at)) {
      d += alongLoop(at, id);            // 순환선 따라 돌기
    } else {
      d += " L " + p.x.toFixed(1) + " " + p.y.toFixed(1);
    }
    at = id;
    prevSpoke = spoke;
  }
  return d;
}

// 기사가 처음 나오는 노선 (경로 안내에 노선 표시용)
function mainLine(id) {
  for (let i = 0; i < mapData.lines.length; i++) {
    if (mapData.lines[i].ids.includes(id)) return mapData.lines[i];
  }
  return mapData.lines[0];
}

function drawRoute() {
  // 🧭 버튼에 경로 진행 상황 (서랍이 닫혀 있어도 보이게)
  let btn = document.getElementById("panelBtn");
  if (route && route.ids.length > 0) btn.textContent = "🧭 경로 " + Math.min(route.step, route.ids.length) + "/" + route.ids.length + " · 날씨";
  else btn.textContent = "🧭 경로·날씨";

  let box = document.getElementById("routeCard");
  if (!route) {
    box.innerHTML = '<p class="sub-text">이동 시간을 고르고 <b>맞춤 경로 찾기</b>를 누르면, 내 관심 노선을 따라 그 시간 안에 읽을 기사 경로를 안내해 드려요.</p>';
    return;
  }
  if (route.ids.length === 0) {
    box.innerHTML = '<p class="sub-text">오늘 이 시간에 읽을 새 기사가 없어요. 이동 시간을 늘려 보세요.</p>';
    return;
  }

  let total = 0;
  let transfers = 0;
  let html = "";
  let prevLine = null;

  // 경로 요약
  for (let i = 0; i < route.ids.length; i++) {
    let a = findArticle(route.ids[i]);
    if (a) total += readMinutes(a);
    let line = mainLine(route.ids[i]);
    if (prevLine && prevLine.key !== line.key) transfers += 1;
    prevLine = line;
  }
  let done = Math.min(route.step, route.ids.length);
  let percent = Math.round((done / route.ids.length) * 100);

  html += '<div class="metro-route-head">';
  html += "<strong>약 " + total + "분</strong>";
  html += '<span class="sub-text">' + route.ids.length + "개 역 · 환승 " + transfers + "회</span>";
  html += "</div>";
  html += '<div class="metro-progress"><div style="width:' + percent + '%"></div></div>';

  // 출발
  html += '<ol class="metro-steps">';
  html += '<li class="metro-step-end"><span class="metro-trip-dot start"></span>' + cleanText(document.getElementById("tripFrom").value || "출발") + "</li>";

  prevLine = null;
  for (let i = 0; i < route.ids.length; i++) {
    let a = findArticle(route.ids[i]);
    if (!a) continue;
    let line = mainLine(route.ids[i]);
    if (prevLine && prevLine.key !== line.key) {
      html += '<li class="metro-step-transfer">⇄ ' + cleanText(prevLine.name) + " → " + cleanText(line.name) + " 환승</li>";
    }
    prevLine = line;

    let state = i < route.step ? " done" : (i === route.step ? " now" : "");
    html += '<li class="metro-step' + state + '" onclick="openStation(' + a.id + ')">';
    html += '<span class="metro-chip-badge" style="background:' + line.color + '">' + (i < route.step ? "✓" : line.badge) + "</span>";
    html += '<span class="metro-step-title">' + cleanText(a.title) + "</span>";
    html += '<span class="sub-text">' + readMinutes(a) + "분</span>";
    html += "</li>";
  }
  html += '<li class="metro-step-end"><span class="metro-trip-dot end"></span>' + cleanText(document.getElementById("tripTo").value || "도착") + "</li>";
  html += "</ol>";

  // 버튼
  if (route.step >= route.ids.length) {
    html += '<p class="metro-arrive">🎉 도착! 오늘 ' + MODES[mode].name + "길 브리핑 완료</p>";
    html += '<button type="button" class="btn-gray metro-wide" onclick="findRoute()">새 경로 찾기</button>';
  } else {
    let next = findArticle(route.ids[route.step]);
    let label = route.step === 0 ? "▶ 출발 — 첫 기사 읽기" : "▶ 다음 역 — " + shortName(next.title, 12);
    html += '<button type="button" class="btn-blue metro-wide" onclick="readArticle(' + next.id + ')">' + cleanText(label) + "</button>";
  }
  box.innerHTML = html;
}


// ---------- 9. 내 노선 편집 (관심 태그 최대 5개) ----------
function openPicker() {
  pickerTags = myTags.slice();
  document.getElementById("linePicker").hidden = false;
  drawPicker();
}

function closePicker() {
  document.getElementById("linePicker").hidden = true;
}

function drawPicker() {
  document.getElementById("pickerCount").textContent = pickerTags.length + " / " + MAX_LINES;

  // 고른 태그 = 노선 미리보기
  let chosen = "";
  for (let i = 0; i < MAX_LINES; i++) {
    if (i < pickerTags.length) {
      chosen += '<span class="metro-picker-line" style="border-color:' + LINE_COLORS[i] + '"><b style="background:' + LINE_COLORS[i] + '">' + (i + 1) + "</b>#" + cleanText(pickerTags[i]) + "</span>";
    } else {
      chosen += '<span class="metro-picker-line empty"><b>' + (i + 1) + "</b>빈 노선</span>";
    }
  }
  document.getElementById("pickerChosen").innerHTML = chosen;

  // 전체 태그 버튼
  let box = document.getElementById("pickerTags");
  box.innerHTML = "";
  for (let i = 0; i < tagList.length; i++) {
    let name = tagList[i].name;
    let btn = document.createElement("button");
    btn.type = "button";
    btn.className = pickerTags.includes(name) ? "metro-tag on" : "metro-tag";
    btn.textContent = name;
    btn.title = tagList[i].description || name;
    btn.onclick = function () {
      clickPickerTag(name);
    };
    box.appendChild(btn);
  }
}

function clickPickerTag(name) {
  let message = document.getElementById("pickerMessage");
  message.textContent = "";
  if (pickerTags.includes(name)) {
    pickerTags = pickerTags.filter(function (t) { return t !== name; });
  } else if (pickerTags.length >= MAX_LINES) {
    message.textContent = "노선은 최대 5개예요. 다른 태그를 먼저 빼 주세요.";
    return;
  } else {
    pickerTags.push(name);
  }
  drawPicker();
}

async function savePicker() {
  try {
    myTags = await requestApi("/api/me/tags", "PUT", { tags: pickerTags });
    closePicker();
    route = null;
    saveRoute();
    redrawAll();
    loadAd();   // 광고는 첫 번째 관심 태그 기준 (extras.js)
  } catch (err) {
    document.getElementById("pickerMessage").textContent = err.message;
  }
}


// ---------- 10. 지도 확대 · 축소 · 끌어서 이동 ----------
function zoom(rate) {
  let cx = view.x + view.w / 2;
  let cy = view.y + view.h / 2;
  let ratio = view.h / view.w;
  view.w = Math.min(MAP_W * 1.4, Math.max(MAP_W * 0.3, view.w * rate));
  view.h = view.w * ratio;
  view.x = cx - view.w / 2;
  view.y = cy - view.h / 2;
  drawMap();
}

// 지도가 화면에 꽉 차게 보이는 범위 계산
//  lineKey 를 주면 그 노선만 꽉 차게 (노선 확대)
function fitView(lineKey) {
  let xs = [], ys = [];
  for (let i = 0; i < mapData.lines.length; i++) {
    let line = mapData.lines[i];
    if (lineKey && line.key !== lineKey) continue;
    for (let j = 0; j < line.ids.length; j++) {
      let p = stationPos(line, line.ids[j]);
      if (p) { xs.push(p.x); ys.push(p.y); }
    }
    if (line.end) { xs.push(line.end.x); ys.push(line.end.y - 40); }
  }
  if (!lineKey || lineKey === "loop") {
    xs.push(LOOP.x, LOOP.x + LOOP.w);
    ys.push(LOOP.y, LOOP.y + LOOP.h);
  }
  if (xs.length === 0) { xs.push(LOOP.x, LOOP.x + LOOP.w); ys.push(LOOP.y, LOOP.y + LOOP.h); }

  let padX = 110 * fontScale, padY = 85 * fontScale;   // 역 이름이 잘리지 않을 여유
  let minX = Math.min.apply(null, xs) - padX, maxX = Math.max.apply(null, xs) + padX;
  let minY = Math.min.apply(null, ys) - padY, maxY = Math.max.apply(null, ys) + padY;

  // 노선 하나만 볼 때 너무 크게 확대되지 않게 최소 크기
  let w = Math.max(maxX - minX, 1000), h = Math.max(maxY - minY, 650);
  let cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
  view = { x: cx - w / 2, y: cy - h / 2, w: w, h: h };

  // 노선 하나를 볼 때는 왼쪽에 시간표(400px)가 열리니까, 노선을 오른쪽 빈 곳에 보이게 옮김
  let box = document.getElementById("metroMap").getBoundingClientRect();
  if (lineKey && box.width > 800) {
    let panel = 400;
    w = w * box.width / (box.width - panel);            // 남은 폭에 다 들어가게 조금 넓게
    if (w / h < box.width / box.height) w = h * box.width / box.height;   // 화면 비율 맞추기
    else h = w * box.height / box.width;
    let shift = (panel / 2) * (w / box.width);           // 시간표 폭의 절반만큼 왼쪽으로
    view = { x: cx - w / 2 - shift, y: cy - h / 2, w: w, h: h };
  }
}

function resetZoom() {
  fitView();
  drawMap();
}

function setupDrag() {
  let svg = document.getElementById("metroMap");
  let dragging = false;
  let moved = false;
  let last = null;

  svg.addEventListener("pointerdown", function (e) {
    dragging = true;
    moved = false;
    last = { x: e.clientX, y: e.clientY };
  });
  svg.addEventListener("pointermove", function (e) {
    if (!dragging) return;
    let rect = svg.getBoundingClientRect();
    let scale = view.w / rect.width;           // 화면 1px = 지도 몇 칸
    let dx = (e.clientX - last.x) * scale;
    let dy = (e.clientY - last.y) * scale;
    if (Math.abs(e.clientX - last.x) + Math.abs(e.clientY - last.y) > 2) moved = true;
    view.x -= dx;
    view.y -= dy;
    last = { x: e.clientX, y: e.clientY };
    svg.setAttribute("viewBox", view.x + " " + view.y + " " + view.w + " " + view.h);
  });
  window.addEventListener("pointerup", function () {
    dragging = false;
  });
  // 끌다가 놓았을 때 역 클릭으로 잘못 열리지 않게
  svg.addEventListener("click", function (e) {
    if (moved) {
      e.stopPropagation();
      e.preventDefault();
    }
  }, true);
}


// ---------- 11. 전체 다시 그리기 ----------
function redrawAll() {
  let empty = document.getElementById("mapEmpty");
  if (newsList.length === 0) {
    empty.hidden = false;
    empty.innerHTML = "<strong>아직 운행할 기사가 없어요</strong><p>관리자 페이지에서 기사 수집을 시작하면 노선도가 그려져요.</p>";
    document.getElementById("metroMap").innerHTML = "";
    document.getElementById("legendBox").innerHTML = "";
    return;
  }
  empty.hidden = true;
  mapData = buildMap();
  fitView(focusLine);
  drawLegend();
  drawMap();
  drawRoute();
  drawToolbar();
  if (timetableKey) drawTimetable();
}


// ---------- 12. 버튼과 함수 연결 ----------
document.getElementById("routeBtn").onclick = findRoute;
document.getElementById("editLinesBtn").onclick = openPicker;
document.getElementById("pickerCancel").onclick = closePicker;
document.getElementById("pickerSave").onclick = savePicker;
document.getElementById("zoomIn").onclick = function () { zoom(0.8); };
document.getElementById("zoomOut").onclick = function () { zoom(1.25); };
document.getElementById("zoomReset").onclick = resetZoom;
document.getElementById("searchForm").onsubmit = function (e) {
  e.preventDefault();   // 폼 제출로 페이지가 새로고침되지 않게
  startSearch();
};
document.getElementById("searchClear").onclick = clearSearch;
document.getElementById("nextTrainBtn").onclick = nextTrain;
document.getElementById("firstTrainBtn").onclick = firstTrain;
document.getElementById("unskipBtn").onclick = undoSkip;
document.getElementById("fontUp").onclick = function () { changeFont(0.1); };
document.getElementById("fontDown").onclick = function () { changeFont(-0.1); };
document.getElementById("panelBtn").onclick = togglePanel;
document.getElementById("panelClose").onclick = closePanel;
document.addEventListener("keydown", function (e) {
  if (e.key === "Escape") {
    closeStation();
    closePicker();
    closeTimetable();
    closePanel();
  }
});


// ---------- 14. 🚫 역 통과하기 (마음에 안 드는 기사 빼기) ----------
function skipStation(id) {
  let skip = skipList();
  if (!skip.includes(id)) skip.push(id);
  save("metroSkip", skip);

  // 경로에 있던 기사면 경로에서도 빼기
  if (route) {
    let index = route.ids.indexOf(id);
    if (index !== -1) {
      route.ids.splice(index, 1);
      if (index < route.step) route.step = route.step - 1;
      saveRoute();
    }
  }
  closeStation();
  redrawAll();   // 빈자리에 같은 노선의 다음 기사가 들어옴
  showToolbarMessage("역을 통과했어요. 같은 노선의 다음 기사로 바꿨어요.");
}

// 통과한 기사 전부 되돌리기
function undoSkip() {
  save("metroSkip", []);
  redrawAll();
  showToolbarMessage("통과했던 역을 모두 되돌렸어요.");
}


// ---------- 15. 🚇 다음 열차 (지금 지도에 나온 기사 말고 그다음 기사들로) ----------

// 지금 지도에 있는 내 노선 기사 id (핫이슈선·검색선은 빼고)
function mapArticleIds() {
  let ids = [];
  for (let i = 0; i < mapData.lines.length; i++) {
    let line = mapData.lines[i];
    if (line.key === "hot") continue;
    for (let j = 0; j < line.ids.length; j++) {
      if (!ids.includes(line.ids[j])) ids.push(line.ids[j]);
    }
  }
  return ids;
}

// 다음 열차에 태울 수 있는 기사 수 (지도에 없고, 내 태그와 맞는 기사)
function remainingCount() {
  let onMap = mapArticleIds();
  let count = 0;
  let pool = mapNews();
  for (let i = 0; i < pool.length; i++) {
    if (onMap.includes(pool[i].id)) continue;
    if (myTags.length > 0 && countMatch(pool[i]) === 0) continue;
    count = count + 1;
  }
  return count;
}

function nextTrain() {
  if (remainingCount() === 0) {
    showToolbarMessage("마지막 열차예요. 내 노선 기사는 다 봤어요! (첫차로 돌아가려면 ⏮ 첫차)");
    return;
  }
  let train = trainInfo();
  train.no = train.no + 1;
  train.passed = train.passed.concat(mapArticleIds());
  save("metroTrain_" + todayKey(), train);

  route = null;          // 기사들이 바뀌었으니 경로도 다시 찾기
  saveRoute();
  closeStation();
  redrawAll();
  showToolbarMessage(train.no + "번째 열차가 도착했어요. 새 기사들로 바꿨어요.");
}

function firstTrain() {
  save("metroTrain_" + todayKey(), { no: 1, passed: [] });
  route = null;
  saveRoute();
  closeStation();
  redrawAll();
  showToolbarMessage("첫차로 돌아왔어요.");
}

// 위쪽 도구 줄 (열차 번호, 남은 기사 수, 통과 취소 버튼)
function drawToolbar() {
  let train = trainInfo();
  let left = remainingCount();
  document.getElementById("trainInfo").innerHTML =
    "<b>" + train.no + "번째 열차</b> · 다음 열차에 기사 " + left + "개 대기 중";
  document.getElementById("nextTrainBtn").disabled = left === 0;
  document.getElementById("firstTrainBtn").hidden = train.no === 1;

  let skipCount = skipList().length;
  let unskip = document.getElementById("unskipBtn");
  unskip.hidden = skipCount === 0;
  unskip.textContent = "↩ 통과 취소 (" + skipCount + ")";
}

// 도구 줄 아래에 잠깐 알림 문구
function showToolbarMessage(text) {
  let box = document.getElementById("toolbarMessage");
  box.textContent = text;
  box.hidden = false;
  clearTimeout(box.timer);
  box.timer = setTimeout(function () { box.hidden = true; }, 3500);
}


// ---------- 16. 🔍 역 검색 (키워드로 기사 찾기 → 아래 노선이 검색선으로 바뀜) ----------
function startSearch() {
  let word = document.getElementById("searchInput").value.trim();
  if (word === "") {
    clearSearch();
    return;
  }
  searchWord = word;
  document.getElementById("searchClear").hidden = false;
  closeStation();
  redrawAll();
  setFocus("hot");   // 검색선을 확대 + 검색 결과 전체를 시간표로
}

function clearSearch() {
  searchWord = "";
  document.getElementById("searchInput").value = "";
  document.getElementById("searchClear").hidden = true;
  focusLine = "";
  closeTimetable();
  redrawAll();
}


// ---------- 17. 📋 노선 전체 시간표 (그 노선 기사 전부, 10개씩 페이지) ----------

// 노선별 전체 기사 목록
function timetableList(key) {
  let skip = skipList();
  let all = newsList.filter(function (a) { return !skip.includes(a.id); });

  if (key === "hot") {
    if (searchWord) return searchNews(searchWord);
    return all.sort(function (a, b) { return b.views - a.views; });
  }
  if (key === "loop") {
    // 내 태그와 1개라도 맞는 기사 전부 (많이 맞는 순 → 최신순)
    let list = myTags.length ? all.filter(function (a) { return countMatch(a) > 0; }) : all;
    return list.sort(function (a, b) {
      if (countMatch(a) !== countMatch(b)) return countMatch(b) - countMatch(a);
      return b.publishedAt.localeCompare(a.publishedAt);
    });
  }
  // 1~5호선: 그 태그가 붙은 기사 전부 (최신순)
  let tag = findLine(key).name;
  return all.filter(function (a) { return a.tags.includes(tag); })
    .sort(function (a, b) { return b.publishedAt.localeCompare(a.publishedAt); });
}

function findLine(key) {
  for (let i = 0; i < mapData.lines.length; i++) {
    if (mapData.lines[i].key === key) return mapData.lines[i];
  }
  return null;
}

// 지도 위에 지금 나와 있는 기사인지
function isOnMap(id) {
  if (mapData.position[id]) return true;
  let bottom = mapData.lines[mapData.lines.length - 1];
  return bottom.ids.includes(id);
}

function openTimetable(key) {
  if (!findLine(key)) return;
  timetableKey = key;
  timetablePage = 1;
  drawTimetable();
}

function closeTimetable() {
  timetableKey = "";
  document.getElementById("timetable").hidden = true;
}

function moveTimetablePage(page) {
  timetablePage = page;
  drawTimetable();
  document.getElementById("timetable").scrollTop = 0;
}

function drawTimetable() {
  let line = findLine(timetableKey);
  if (!line) { closeTimetable(); return; }
  let list = timetableList(timetableKey);
  let read = readToday();

  let totalPages = Math.max(1, Math.ceil(list.length / TIMETABLE_SIZE));
  if (timetablePage > totalPages) timetablePage = 1;
  let start = (timetablePage - 1) * TIMETABLE_SIZE;
  let end = Math.min(start + TIMETABLE_SIZE, list.length);

  // (1) 제목
  let title = line.key.indexOf("line") === 0 ? "#" + line.name : line.name;
  let html = '<div class="metro-tt-head">';
  html += '<span class="metro-chip-badge" style="background:' + line.color + '">' + line.badge + "</span>";
  html += "<div><strong>" + cleanText(title) + " 시간표</strong>";
  html += '<p class="sub-text">전체 ' + list.length + "개 · 🚉 = 지금 지도에 있는 역</p></div>";
  html += '<button type="button" class="metro-card-close" onclick="setFocus(\'\')" title="닫기">✕</button>';
  html += "</div>";

  // (2) 기사 목록
  if (list.length === 0) {
    let emptyText = "이 노선에 기사가 없어요.";
    if (searchWord && line.key === "hot") emptyText = "검색 결과가 없어요. 다른 키워드로 찾아보세요.";
    else if (line.empty) emptyText = "아직 이 태그의 기사가 없어요. 기사가 모이면 노선에 역이 생겨요. (관리자 페이지에서 기사 수집)";
    html += '<p class="metro-tt-empty">' + emptyText + "</p>";
  }
  html += '<ol class="metro-tt-list">';
  for (let i = start; i < end; i++) {
    let a = list[i];
    let state = read.includes(a.id) ? " read" : "";
    html += '<li class="metro-tt-item' + state + '" onclick="openStation(' + a.id + ')">';
    html += '<span class="metro-tt-no" style="border-color:' + line.color + '">' + (read.includes(a.id) ? "✓" : i + 1) + "</span>";
    html += '<div class="metro-tt-body">';
    html += '<span class="metro-tt-title">' + (isOnMap(a.id) ? "🚉 " : "") + cleanText(a.title) + "</span>";
    html += '<span class="sub-text">' + cleanText(a.source) + " · " + timeAgo(a.publishedAt) + " · 약 " + readMinutes(a) + "분 · 조회 " + a.views + "</span>";
    html += "</div></li>";
  }
  html += "</ol>";

  // (3) 페이지 버튼 (팀 목록 화면과 같은 방식: 10개씩)
  if (totalPages > 1) {
    html += '<div class="metro-tt-pages">';
    html += '<button type="button" ' + (timetablePage === 1 ? "disabled" : "") + ' onclick="moveTimetablePage(' + (timetablePage - 1) + ')">이전</button>';
    for (let p = Math.max(1, timetablePage - 2); p <= Math.min(totalPages, timetablePage + 2); p++) {
      html += '<button type="button" class="' + (p === timetablePage ? "on" : "") + '" onclick="moveTimetablePage(' + p + ')">' + p + "</button>";
    }
    html += '<button type="button" ' + (timetablePage === totalPages ? "disabled" : "") + ' onclick="moveTimetablePage(' + (timetablePage + 1) + ')">다음</button>';
    html += "</div>";
  }

  let box = document.getElementById("timetable");
  box.innerHTML = html;
  box.hidden = false;
}


// ---------- 18. 가− / 가+ 글자 크기 (브라우저에 기억) ----------
function changeFont(step) {
  fontScale = Math.round((fontScale + step) * 10) / 10;
  fontScale = Math.min(1.2, Math.max(0.8, fontScale));   // 120%보다 크면 순환선 안쪽 이름끼리 붙어서 120%까지
  save("metroFont", fontScale);
  redrawAll();          // 글자가 커지면 역 간격·여유 공간도 다시 계산
  showToolbarMessage("글자 크기 " + Math.round(fontScale * 100) + "%");
}


// ---------- 19. 🧭 왼쪽 서랍 (경로·날씨·운세·종목) ----------
function openPanel() {
  document.getElementById("sidePanel").classList.add("open");
}
function closePanel() {
  document.getElementById("sidePanel").classList.remove("open");
}
function togglePanel() {
  document.getElementById("sidePanel").classList.toggle("open");
}


// ---------- 13. 서버에서 데이터 불러오기 ----------
// extras.js(2번)가 기사 수집이 끝나면 이 함수를 다시 불러요. 이름을 바꾸지 마세요.
async function refreshNews() {
  newsList = await requestApi("/api/news");
  tagList = await requestApi("/api/tags");
  myTags = await requestApi("/api/me/tags");
  scraps = await requestApi("/api/me/scraps");
  redrawAll();
}

async function init() {
  // 노선도에 오면 "목록 보기 중" 표시를 지움 (그래야 다음에 목록 주소로 와도 노선도가 메인)
  try { sessionStorage.removeItem("listView"); } catch (e) {}
  try {
    let me = await setupUser();   // 로그인 확인 (common.js)
    setupExtras(me);              // 종목·광고·날씨·운세·수집 광고 (extras.js)
    setupDrag();
    fontScale = loadSaved("metroFont", 1);
    await refreshNews();

    // 지금 시간에 맞는 모드로 시작 (그 모드에서 찾은 경로가 있으면 이어서)
    changeMode(modeForNow());

    // 관심 태그를 아직 안 골랐으면 노선 만들기 창부터 (로그인 → 태그 5개 고르기)
    if (myTags.length === 0) openPicker();
  } catch (err) {
    showError(err);
  }
}

init();
