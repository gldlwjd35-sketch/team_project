// 관심종목과 광고를 메인 화면에 연결합니다. (기사 수집 버튼·상태는 관리자 페이지에만 있음)
let currentUser = null;
let stockBusy = false;
let stockCount = 0;
let crawlWasRunning = sessionStorage.getItem('crawlAdSkipped') === '1';
// 로그인 광고 화면에서 '기다리지 않고 기사 보기'를 눌렀으면 이번 수집 광고는 다시 띄우지 않음
let crawlSkipped = sessionStorage.getItem('crawlAdSkipped') === '1';
sessionStorage.removeItem('crawlAdSkipped');
let crawlBusy = false;

function el(id) { return document.getElementById(id); }
function stockMessage(message) { el('stockMessage').textContent = message; }

async function loadStocks() {
  if (stockBusy) return;
  stockBusy = true;
  el('stockRefresh').disabled = true;
  stockMessage('관심 종목과 시세를 불러오는 중…');
  try {
    const rows = await requestApi('/api/my-stocks');
    stockCount = rows.length;
    el('stockCount').textContent = stockCount + '/5';
    el('stockList').innerHTML = '';
    for (const s of rows) {
      const li = document.createElement('li');
      const price = s.price;
      li.innerHTML = `<div><strong>${cleanText(s.stock_name)}</strong><small>${cleanText(s.stock_code)}</small></div><div class="stock-quote">${price ? `<strong>${Number(price.price).toLocaleString()}원</strong><small class="${price.change > 0 ? 'stock-up' : price.change < 0 ? 'stock-down' : ''}">${price.change > 0 ? '▲ ' : price.change < 0 ? '▼ ' : ''}${Math.abs(price.rate)}%</small>` : '<small>시세 없음</small>'}</div>`;
      const remove = document.createElement('button');
      remove.className = 'btn-gray'; remove.textContent = '×'; remove.setAttribute('aria-label', s.stock_name + ' 삭제');
      remove.onclick = () => removeStock(s.stock_code, remove);
      li.appendChild(remove); el('stockList').appendChild(li);
    }
    if (!rows.length) el('stockList').innerHTML = '<li class="sub-text">등록한 종목이 없습니다.</li>';
    el('stockSearch').hidden = stockCount >= 5;
    if (stockCount >= 5) el('stockResults').hidden = true;
    stockMessage(stockCount >= 5 ? '관심 종목은 최대 5개입니다.' : '');
  } catch (err) { stockMessage(err.message); }
  finally { stockBusy = false; el('stockRefresh').disabled = false; }
}
async function searchStocks(e) {
  e.preventDefault();
  const q = el('stockQuery').value.trim();
  if (!q) return;
  el('stockResults').hidden = true;
  stockMessage('검색 중…');
  try {
    const rows = await requestApi('/api/stocks/search?q=' + encodeURIComponent(q));
    el('stockSelect').replaceChildren();
    for (const row of rows) {
      const option = document.createElement('option');
      option.value = row.code; option.textContent = `${row.name} (${row.code}) ${row.group_name || ''}`;
      el('stockSelect').appendChild(option);
    }
    el('stockResults').hidden = !rows.length || stockCount >= 5;
    stockMessage(rows.length ? '' : '검색 결과가 없습니다.');
  } catch (err) { stockMessage(err.message); }
}
async function addStock() {
  const code = el('stockSelect').value;
  if (!code || stockCount >= 5 || stockBusy) return;
  el('stockAdd').disabled = true;
  try {
    await requestApi('/api/my-stocks', 'POST', {code});
    el('stockQuery').value = ''; el('stockResults').hidden = true;
    await loadStocks();
  } catch (err) { stockMessage(err.message); }
  finally { el('stockAdd').disabled = false; }
}
async function removeStock(code, button) {
  if (stockBusy) return;
  button.disabled = true;
  try { await requestApi('/api/my-stocks/' + encodeURIComponent(code), 'DELETE'); await loadStocks(); }
  catch (err) { stockMessage(err.message); }
  finally { button.disabled = false; }
}
async function loadAd() {
  try {
    const ad = await requestApi('/api/ads/me');
    for (const id of ['sideAdContent', 'crawlAdContent']) {
      const box = el(id); box.replaceChildren();
      // 서버가 제공하는 동일 출처 광고 파일만 이미지로 사용합니다.
      if (ad.image_url && ad.image_url.startsWith('/api/ad-files/')) {
        const img = document.createElement('img'); img.src = ad.image_url; img.alt = ad.text;
        img.onerror = () => { box.textContent = ad.text; }; box.appendChild(img);
      } else box.textContent = ad.text;
    }
    el('sideAd').hidden = false;
  } catch (err) { el('sideAd').hidden = true; }
}
async function checkCrawl() {
  if (crawlBusy) return;
  crawlBusy = true;
  try {
    const s = await requestApi('/api/crawl/status');
    if (s.running && !crawlWasRunning) crawlSkipped = false;
    el('crawlAd').hidden = !s.running || crawlSkipped;
    if (!s.running && crawlWasRunning) await refreshNews();
    crawlWasRunning = s.running;
  } catch (err) { /* 상태 확인 실패는 다음 확인 때 다시 시도 */ }
  finally { crawlBusy = false; }
}
// ---------- 별자리 오늘의 운세 ----------
// 선택 목록에는 한글 이름을 보여주고, 서버에는 option의 value(영어 코드, 예: aries)를 보냄
let mySign = null;          // 지금 저장된 내 별자리 {code, name, symbol, period}
let fortuneRequest = 0;     // 늦게 도착한 이전 응답은 무시하기 위한 번호

function fortuneMessage(message) { el('fortuneMessage').textContent = message; }

function openZodiacPicker(open) {
  el('zodiacPicker').hidden = !open;
  el('zodiacChange').textContent = open ? '취소' : '별자리 변경';
  el('zodiacChange').setAttribute('aria-expanded', open);
  if (open) el('zodiacSelect').value = mySign ? mySign.code : '';
}

async function loadZodiacSigns() {
  const signs = await requestApi('/api/zodiac/signs');
  const select = el('zodiacSelect');
  select.replaceChildren(new Option('별자리를 선택하세요', ''));
  for (const s of signs) select.appendChild(new Option(`${s.symbol} ${s.name} (${s.period})`, s.code));
}

async function loadFortune() {
  const myRequest = ++fortuneRequest;
  el('fortuneText').textContent = '';
  fortuneMessage('오늘의 운세를 불러오는 중… (처음 볼 때는 번역하느라 시간이 걸릴 수 있어요)');
  try {
    const data = await requestApi('/api/me/horoscope');
    if (myRequest !== fortuneRequest) return;
    mySign = data.sign;
    el('zodiacChange').hidden = !mySign;
    if (!mySign) {                       // 아직 별자리를 안 골랐으면 선택 목록부터 보여줌
      el('zodiacName').hidden = true;
      openZodiacPicker(true);
      fortuneMessage('');
      return;
    }
    el('zodiacName').innerHTML = `${cleanText(mySign.symbol)} ${cleanText(mySign.name)}<small>${cleanText(mySign.period)}</small>`;
    el('zodiacName').hidden = false;
    el('fortuneText').textContent = data.text;
    fortuneMessage(data.date + ' 기준 · 재미로 보는 운세예요.');
  } catch (err) {
    if (myRequest === fortuneRequest) fortuneMessage(err.message);
  }
}

async function saveZodiac() {
  const code = el('zodiacSelect').value;
  if (!code) return;
  el('zodiacSelect').disabled = true;
  try {
    mySign = await requestApi('/api/me/zodiac', 'PUT', {sign: code});
    openZodiacPicker(false);
    el('zodiacChange').hidden = false;
    await loadFortune();
  } catch (err) { fortuneMessage(err.message); }
  finally { el('zodiacSelect').disabled = false; }
}

async function setupFortune() {
  el('zodiacChange').onclick = () => openZodiacPicker(el('zodiacPicker').hidden);
  el('zodiacSelect').onchange = saveZodiac;
  try { await loadZodiacSigns(); }
  catch (err) { fortuneMessage(err.message); return; }
  loadFortune();
}

function setupExtras(me) {
  currentUser = me;
  el('stockRefresh').onclick = loadStocks;
  el('stockSearch').onsubmit = searchStocks;
  el('stockAdd').onclick = addStock;
  el('crawlSkip').onclick = () => { crawlSkipped = true; el('crawlAd').hidden = true; };
  loadStocks(); loadAd(); loadWeather(); setupFortune();
  checkCrawl();
  const timer = setInterval(checkCrawl, 5000);
  window.addEventListener('pagehide', () => clearInterval(timer), {once: true});
}
