// =======================================================
// 기사 상세보기 / 이전글·다음글 / 관련 뉴스 (같은 태그를 가진 기사)
// =======================================================

// URL 주소에서 ?id=숫자 값 가져오기
let params = new URLSearchParams(window.location.search);
let articleId = Number(params.get("id"));

let currentIndex = -1;
let article = null;
let newsList = [];
let scraps = [];
let fontSize = 16;
let saving = false;
// 1. 기사 본문 그리기
function drawDetail() {
  let detailBox = document.getElementById("detailBox");

  if (!article) {
    detailBox.innerHTML =
      "<h2>기사를 찾을 수 없습니다.</h2>" +
      '<p class="sub-text" style="margin: 12px 0;">잘못된 주소이거나 삭제된 기사입니다.</p>' +
      '<a href="index.html" class="btn-blue" style="display:inline-block;">목록으로 돌아가기</a>';
    return;
  }

  detailBox.innerHTML =
    '<div class="card-top">' +
    '  <div><span class="badge-cat">' + cleanText(article.category) + "</span>" + tagBadges(article.tags) + "</div>" +
    "  <span>" + cleanText(article.source) + " · " + cleanText(article.publishedAt) + "</span>" +
    "</div>" +
    '<h1 class="detail-title">' + cleanText(article.title) + "</h1>" +
    '<p class="sub-text">조회 ' + article.views + '</p>' + '<div id="aiSummary" hidden role="status"></div><div class="detail-content">' + cleanText(article.content) + "</div>" +
    '<div class="detail-buttons">' +
    '  <a href="index.html" class="btn-gray">← 목록으로</a>' +
    (safeUrl(article.url) ? '<a href="' + cleanText(safeUrl(article.url)) + '" target="_blank" rel="noopener noreferrer" class="btn-blue">원문 기사 보러가기 ↗</a>' : '') +
    '<button id="scrapButton" class="btn-blue" onclick="toggleScrap()">' + (scraps.includes(articleId) ? '★ 북마크 취소' : '☆ 북마크') + '</button>' +
    '<button class="btn-gray" onclick="changeFont(-2)">가-</button><button class="btn-gray" onclick="changeFont(2)">가+</button><button class="btn-gray" onclick="copyLink()">링크 복사</button>' +
    '<button id="summaryButton" class="btn-gray" onclick="summarize()">AI 3줄 요약 보기</button>' +
    "</div>";
  if (article.aiSummary) showSummary(article.aiSummary);
}

// 2. 이전 글 / 다음 글 버튼 그리기
function drawPrevNext() {
  let box = document.getElementById("prevNextBox");
  if (!article) return;

  let html = "";

  if (currentIndex > 0) {
    let prev = newsList[currentIndex - 1];
    html +=
      '<a href="detail.html?id=' + prev.id + '" class="prev-next-btn">' +
      '  <div class="sub-text">← 이전 글</div>' +
      "  <strong>" + cleanText(prev.title) + "</strong>" +
      "</a>";
  }

  if (currentIndex < newsList.length - 1) {
    let next = newsList[currentIndex + 1];
    html +=
      '<a href="detail.html?id=' + next.id + '" class="prev-next-btn">' +
      '  <div class="sub-text">다음 글 →</div>' +
      "  <strong>" + cleanText(next.title) + "</strong>" +
      "</a>";
  }

  box.innerHTML = html;
}

// 3. 같은 태그를 가진 관련 뉴스 그리기 (최대 3개, 겹치는 태그가 많은 순)
//    태그 이름은 화면에 보여주지 않고 고르는 데만 씀
function drawRelatedNews() {
  let relatedBox = document.getElementById("relatedBox");
  if (!article) return;

  let candidates = [];
  for (let i = 0; i < newsList.length; i++) {
    let item = newsList[i];
    if (item.id === article.id) continue;
    let shared = 0;
    for (let j = 0; j < item.tags.length; j++) {
      if (article.tags.includes(item.tags[j])) shared++;
    }
    if (shared > 0) candidates.push({ item: item, shared: shared });
  }
  candidates.sort(function (a, b) { return b.shared - a.shared; });   // 같으면 원래 순서(최신순) 유지

  let html = "";
  for (let i = 0; i < Math.min(3, candidates.length); i++) {
    let item = candidates[i].item;
    html +=
      '<a href="detail.html?id=' + item.id + '" class="related-card">' +
      '  <span class="badge-cat">' + cleanText(item.category) + "</span>" +
      "  <h3>" + cleanText(item.title) + "</h3>" +
      '  <p class="sub-text">' + cleanText(item.source) + " · " + cleanText(item.publishedAt) + "</p>" +
      "</a>";
  }
  relatedBox.innerHTML = html || '<p class="sub-text">관련 기사가 없습니다.</p>';
}

function changeFont(n) {
  fontSize = Math.max(12, Math.min(30, fontSize+n));
  document.querySelector('.detail-content').style.fontSize = fontSize + 'px';
}
async function copyLink() {
  try { await navigator.clipboard.writeText(location.href); document.getElementById('statusText').textContent = '링크를 복사했습니다.'; }
  catch { window.prompt('아래 링크를 복사하세요.', location.href); }
}
async function toggleScrap() {
  if (saving) return;
  saving = true;
  try {
    await requestApi('/api/me/scraps/' + articleId, scraps.includes(articleId) ? 'DELETE' : 'PUT');
    scraps = await requestApi('/api/me/scraps');
    document.getElementById('scrapButton').textContent = scraps.includes(articleId) ? '★ 북마크 취소' : '☆ 북마크';
  } catch (err) { showError(err); }
  finally { saving = false; }
}
function showSummary(text) {
  const box = document.getElementById('aiSummary');
  box.hidden = false;
  box.textContent = 'AI 3줄 요약\n' + text;
  document.getElementById('summaryButton').textContent = 'AI 요약 확인';
}
async function summarize() {
  const button = document.getElementById('summaryButton');
  if (article.aiSummary) { showSummary(article.aiSummary); return; }
  button.disabled = true;
  button.textContent = '요약하는 중…';
  try {
    const data = await requestApi('/api/articles/' + articleId + '/summary', 'POST');
    article.aiSummary = data.summary;
    showSummary(data.summary);
  } catch (err) { showError(err); button.textContent = 'AI 3줄 요약 다시 요청'; }
  finally { button.disabled = false; }
}
async function init() {
  try {
    await setupUser();
    if (!Number.isInteger(articleId) || articleId < 1) { drawDetail(); return; }
    [newsList, scraps] = await Promise.all([requestApi('/api/news'), requestApi('/api/me/scraps')]);
    newsList = newsList.filter(a => !a.isDemo);
    currentIndex = newsList.findIndex(a => a.id === articleId);
    if (currentIndex < 0) { drawDetail(); return; }
    article = await requestApi('/api/news/' + articleId);
    drawDetail(); drawPrevNext(); drawRelatedNews();
    backToMetro();   // [노선도] 노선도에서 왔으면 '목록으로'를 노선도로
  } catch (err) { showError(err); }
}
// [노선도] 노선도(metro.html)에서 기사를 열었으면 (주소에 from=metro)
// '목록으로' 버튼과 메뉴가 노선도로 돌아가게 바꿈. 노선도를 안 쓰면 이 함수는 아무 일도 안 함.
function backToMetro() {
  if (params.get("from") !== "metro") return;
  let links = document.querySelectorAll('a[href="index.html"]');
  for (let i = 0; i < links.length; i++) {
    links[i].href = "metro.html";
    if (links[i].textContent.includes("목록")) links[i].textContent = "← 노선도로 돌아가기";
  }
  // 이전·다음 글, 관련 뉴스로 넘어가도 계속 노선도로 돌아갈 수 있게
  let articleLinks = document.querySelectorAll('a[href^="detail.html?id="]');
  for (let i = 0; i < articleLinks.length; i++) {
    articleLinks[i].href = articleLinks[i].getAttribute("href") + "&from=metro";
  }
}

init();
