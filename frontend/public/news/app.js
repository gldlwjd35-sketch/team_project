// =======================================================
// 메인화면 / 게시판 / 관심 태그 추천(최대 5개 -> 10개) / 검색(10개)
// 기사 태그는 추천 계산에만 쓰고 화면에는 보여주지 않습니다.
// =======================================================

let newsList = [];
let tagList = [];        // 고를 수 있는 전체 태그 (서버의 news_tags)
let myTags = [];         // 내가 고른 관심 태그 이름 (최대 5개)
let scraps = [];
let onlyScraps = false;
let tableMode = false;
let saving = false;

let showOnlyRecommended = false;      // '맞춤 추천 (10개)' 메뉴 여부
let currentCategory = "전체";
let searchWord = "";
let currentPage = 1;

const MAX_TAGS = 5;                   // 최대 선택 가능 태그 수
const RECOMMEND_LIMIT = 10;           // 추천·검색 시 보여줄 최대 기사 수
const PAGE_SIZE = 10;                // 한 페이지당 기사 수

// 기사 제목·요약에 검색어가 있는지 확인
function hasWord(article, word) {
  let w = word.toLowerCase();
  if (article.title.toLowerCase().indexOf(w) !== -1) return true;
  if ((article.summary || "").toLowerCase().indexOf(w) !== -1) return true;
  return false;
}

// 기사 태그가 내 관심 태그와 몇 개 겹치는지 계산
function countMatch(article) {
  let count = 0;
  for (let i = 0; i < myTags.length; i++) {
    if (article.tags.includes(myTags[i])) count++;
  }
  return count;
}

// 조건에 맞는 뉴스 골라내고 정렬하기 (맞춤 추천·검색은 최대 10개)
function getFilteredNews() {
  let result = [];
  for (let i = 0; i < newsList.length; i++) {
    let a = newsList[i];
    if (onlyScraps && !scraps.includes(a.id)) continue;
    if (showOnlyRecommended && countMatch(a) === 0) continue;
    if (currentCategory !== "전체" && a.category !== currentCategory) continue;
    if (searchWord !== "" && !hasWord(a, searchWord)) continue;
    result.push(a);
  }

  result.sort(function (a, b) {
    let mode = document.getElementById('sortMode').value;
    let diff = mode === 'match' ? countMatch(b) - countMatch(a) : mode === 'views' ? b.views - a.views : 0;
    if (diff !== 0) return diff;
    return b.publishedAt.localeCompare(a.publishedAt) || b.id - a.id;
  });

  // 맞춤 추천 메뉴이거나 키워드 검색 중이면 최대 10개까지만 추천
  if (showOnlyRecommended || searchWord !== "") {
    return result.slice(0, RECOMMEND_LIMIT);
  }
  return result;
}

// 1. 관심 태그 그리기 (위: 고른 태그, 펼치면: 전체 태그 버튼)
function makeTagButton(name) {
  let btn = document.createElement("button");
  btn.type = "button";
  btn.className = myTags.includes(name) ? "keyword-btn selected" : "keyword-btn";
  btn.setAttribute("aria-pressed", myTags.includes(name));
  btn.textContent = name;
  btn.onclick = function () { clickTag(name); };
  return btn;
}

function drawTags() {
  document.getElementById("tagCount").textContent = myTags.length + "/" + MAX_TAGS;

  let myBox = document.getElementById("myTagBox");
  myBox.innerHTML = "";
  if (myTags.length === 0) {
    myBox.innerHTML = '<span class="sub-text">아직 고른 태그가 없습니다. \'태그 선택\'을 눌러 골라주세요.</span>';
  }
  for (let i = 0; i < myTags.length; i++) myBox.appendChild(makeTagButton(myTags[i]));

  let box = document.getElementById("tagBox");
  box.innerHTML = "";
  for (let i = 0; i < tagList.length; i++) box.appendChild(makeTagButton(tagList[i].name));
}

function openTagPicker(open) {
  document.getElementById("tagPicker").hidden = !open;
  document.getElementById("myTagBox").hidden = open;
  document.getElementById("tagToggle").textContent = open ? "접기" : "태그 선택";
  document.getElementById("tagToggle").setAttribute("aria-expanded", open);
}

// 2. 뉴스 게시판 목록 그리기
function drawNewsList(list) {
  let board = document.getElementById("newsList");
  if (list.length === 0) {
    let text = showOnlyRecommended && myTags.length === 0
      ? "왼쪽 '관심 태그'에서 태그를 고르면 맞춤 기사를 추천해 드려요."
      : "표시할 뉴스가 없습니다. 실제 기사가 수집되면 표시됩니다.";
    board.innerHTML = '<div class="empty-box">' + text + '</div>';
    return;
  }

  let start = (currentPage - 1) * PAGE_SIZE;
  let end = Math.min(start + PAGE_SIZE, list.length);
  let html = "";
  if (tableMode) {
    html = '<div class="table-scroll"><table class="news-table"><thead><tr><th>번호</th><th>분류</th><th>제목</th><th>언론사</th><th>조회</th><th>작성일</th><th>북마크</th></tr></thead><tbody>';
    for (let i = start; i < end; i++) {
      let a = list[i];
      html += `<tr><td>${a.id}</td><td>${cleanText(a.category)}</td><td><a href="detail.html?id=${a.id}">${cleanText(a.title)}</a>${isAdmin && a.tags.length ? '<div class="tag-line">' + tagBadges(a.tags) + '</div>' : ''}</td><td>${cleanText(a.source)}</td><td>${a.views}</td><td>${cleanText(a.publishedAt)}</td><td>${scrapButton(a.id)}</td></tr>`;
    }
    board.innerHTML = html + '</tbody></table></div>';
    return;
  }

  for (let i = start; i < end; i++) {
    let a = list[i];
    html += `
      <article class="news-card">
        <div class="card-top">
          <div><span class="badge-cat">${cleanText(a.category)}</span>${tagBadges(a.tags)}</div>
          <span>${cleanText(a.source)} · ${cleanText(a.publishedAt)}</span>
        </div>
        <a href="detail.html?id=${a.id}" class="news-title">${cleanText(a.title)}</a>
        <p class="news-summary">${cleanText(a.summary)}</p>
        <div class="card-top"><span>조회 ${a.views}</span>${scrapButton(a.id)}</div>
      </article>`;
  }
  board.innerHTML = html;
}

// 3. 페이지 버튼 그리기
function drawPagination(totalCount) {
  let pageBox = document.getElementById("pageBox");
  let totalPages = Math.ceil(totalCount / PAGE_SIZE);
  if (totalPages <= 1) { pageBox.textContent = totalCount ? "1 / 1 페이지" : "0 / 0 페이지"; return; }

  let html = `<button class="page-btn" ${currentPage === 1 ? "disabled" : ""} onclick="movePage(1)">« 처음</button><button type="button" class="page-btn" ${currentPage === 1 ? "disabled" : ""} onclick="movePage(${currentPage - 1})">이전</button>`;
  for (let p = Math.max(1, currentPage - 3); p <= Math.min(totalPages, currentPage + 3); p++) {
    html += `<button type="button" class="page-btn ${p === currentPage ? "active" : ""}" onclick="movePage(${p})">${p}</button>`;
  }
  html += `<button type="button" class="page-btn" ${currentPage === totalPages ? "disabled" : ""} onclick="movePage(${currentPage + 1})">다음</button>`;
  html += `<button class="page-btn" ${currentPage === totalPages ? "disabled" : ""} onclick="movePage(${totalPages})">끝 »</button><span class="sub-text">${currentPage} / ${totalPages} 페이지</span>`;
  pageBox.innerHTML = html;
}

function drawAll() {
  drawTags();
  drawStats();
  let filtered = getFilteredNews();
  let totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  if (currentPage > totalPages) currentPage = 1;
  drawNewsList(filtered);
  drawPagination(filtered.length);
}

// 4. 클릭 동작들
async function saveTags(next) {
  if (saving) return;
  saving = true;
  try {
    myTags = await requestApi('/api/me/tags', 'PUT', {tags: next});
    document.getElementById("tagMessage").textContent = "";
    currentPage = 1;
    drawAll();
    loadAd();   // 광고는 첫 번째 관심 태그 기준
  } catch (err) { showError(err); }
  finally { saving = false; }
}
function clickTag(name) {
  if (myTags.includes(name)) saveTags(myTags.filter(t => t !== name));
  else if (myTags.length < MAX_TAGS) saveTags([...myTags, name]);
  else document.getElementById("tagMessage").textContent = "관심 태그는 최대 5개입니다. 다른 태그를 먼저 해제하세요.";
}
function scrapButton(id) {
  return `<button class="scrap-btn ${scraps.includes(id) ? 'saved' : ''}" onclick="toggleScrap(${id})">${scraps.includes(id) ? '★ 북마크 취소' : '☆ 북마크'}</button>`;
}
async function toggleScrap(id) {
  if (saving) return;
  saving = true;
  try {
    await requestApi('/api/me/scraps/' + id, scraps.includes(id) ? 'DELETE' : 'PUT');
    scraps = await requestApi('/api/me/scraps');
    drawAll();
  } catch (err) { showError(err); }
  finally { saving = false; }
}
function drawStats() {
  const matched = newsList.filter(a => countMatch(a) > 0);
  const pick = matched.sort((a,b) => countMatch(b)-countMatch(a) || b.publishedAt.localeCompare(a.publishedAt))[0];
  const box = document.getElementById('todayPick');
  box.hidden = !pick;
  if (pick) box.innerHTML = `<h2>오늘의 맞춤 픽</h2><a class="news-title" href="detail.html?id=${pick.id}">${cleanText(pick.title)}</a><p>${cleanText(pick.summary)}</p>`;
}

// 출퇴근 핫이슈: 최근 기사 중 금방 읽을 수 있는 짧은 기사 5개 (글자 수는 보여주지 않음)
function commuteText() {
  const hour = new Date().getHours();
  if (hour >= 6 && hour < 9) return ['출근길 핫이슈', '출근 시간이에요. 이동하면서 금방 읽을 수 있는 기사 5개'];
  if (hour >= 18 && hour < 21) return ['퇴근길 핫이슈', '퇴근 시간이에요. 이동하면서 금방 읽을 수 있는 기사 5개'];
  return ['출퇴근 핫이슈', '출퇴근 시간(6~9시, 18~21시)에 읽기 좋은 짧은 기사 5개'];
}
async function loadCommute() {
  const box = document.getElementById('commuteBox');
  try {
    const rows = await requestApi('/api/commute-news');
    box.hidden = !rows.length;
    const [title, sub] = commuteText();
    document.getElementById('commuteTitle').textContent = title;
    document.getElementById('commuteSub').textContent = sub;
    document.getElementById('commuteList').innerHTML = rows.map(a =>
      `<li><a class="commute-item" href="detail.html?id=${a.id}"><span class="commute-name">${cleanText(a.title)}</span>` +
      `<span class="commute-src">${cleanText(a.source)}</span></a></li>`).join('');
  } catch (err) { box.hidden = true; }
}
function toggleCommute() {
  const list = document.getElementById('commuteList');
  list.hidden = !list.hidden;
  document.getElementById('commuteToggle').textContent = list.hidden ? '펼치기' : '접기';
  document.getElementById('commuteToggle').setAttribute('aria-expanded', !list.hidden);
}

function changeCategory(category, clickedBtn) {
  currentCategory = category;
  currentPage = 1;
  let btns = document.querySelectorAll(".cat-btn");
  for (let i = 0; i < btns.length; i++) btns[i].classList.remove("active");
  clickedBtn.classList.add("active");
  drawAll();
}

function movePage(page) {
  currentPage = page;
  drawAll();
  window.scrollTo(0, 0);
}

function changeMenu(onlyRecommend, e) {
  if (e) e.preventDefault();
  showOnlyRecommended = onlyRecommend;
  onlyScraps = false;
  document.getElementById("menuScraps").classList.remove("active");
  currentPage = 1;
  document.getElementById("menuAll").classList.toggle("active", !onlyRecommend);
  document.getElementById("menuRecommend").classList.toggle("active", onlyRecommend);
  drawAll();
}

document.getElementById("searchBtn").onclick = function () {
  searchWord = document.getElementById("searchInput").value.trim();
  currentPage = 1;
  drawAll();
};

document.getElementById("searchResetBtn").onclick = function () {
  searchWord = "";
  document.getElementById("searchInput").value = "";
  currentPage = 1;
  drawAll();
};

document.getElementById("tagReset").onclick = () => saveTags([]);
document.getElementById("tagToggle").onclick = () => openTagPicker(document.getElementById("tagPicker").hidden);
document.getElementById("tagDone").onclick = () => openTagPicker(false);
document.getElementById("menuAll").onclick = e => changeMenu(false, e);
document.getElementById("menuRecommend").onclick = e => changeMenu(true, e);
document.getElementById('menuScraps').onclick = e => {
  e.preventDefault(); onlyScraps = true; showOnlyRecommended = false; currentPage = 1;
  document.getElementById('menuAll').classList.remove('active');
  document.getElementById('menuRecommend').classList.remove('active');
  document.getElementById('menuScraps').classList.add('active'); drawAll();
};
document.getElementById('commuteToggle').onclick = toggleCommute;
document.getElementById('sortMode').onchange = () => { currentPage = 1; drawAll(); };
document.getElementById('viewToggle').onclick = () => {
  tableMode = !tableMode;
  document.getElementById('viewToggle').textContent = tableMode ? '카드형' : '게시판형'; drawAll();
};
document.getElementById('mobileMenu').onclick = () => {
  const open = document.getElementById('mainMenu').classList.toggle('open');
  document.getElementById('mobileMenu').setAttribute('aria-expanded', open);
};
document.getElementById('searchInput').onkeydown = e => { if (e.key === 'Enter') document.getElementById('searchBtn').click(); };
async function refreshNews() {
  [newsList, tagList, myTags, scraps] = await Promise.all([requestApi('/api/news'), requestApi('/api/tags'), requestApi('/api/me/tags'), requestApi('/api/me/scraps')]);
  newsList = newsList.filter(a => !a.isDemo);
  drawAll();
  loadCommute();   // 새 기사가 들어오면 출퇴근 핫이슈도 다시 고름
}
async function init() {
  try {
    const me = await setupUser();
    setupExtras(me);
    await refreshNews();
    // 처음 들어오면 맞춤 추천 게시판으로 보여줌. 관심 태그가 없으면 추천할 게 없으니 전체 뉴스 + 태그 선택 펼침
    if (myTags.length > 0) changeMenu(true);
    else openTagPicker(true);
  } catch (err) { showError(err); }
}
init();
