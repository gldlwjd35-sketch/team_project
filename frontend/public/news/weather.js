// 오늘·내일 날씨 사이드바
// 날씨 아이콘은 이미지 파일 없이 SVG로 직접 그림 (맑음/구름조금/흐림/안개/이슬비/비/눈/뇌우, 낮·밤)

const ICON_COLORS = {sun: '#f59e0b', moon: '#facc15', cloud: '#e2e8f0', cloudLine: '#94a3b8',
  darkCloud: '#94a3b8', darkLine: '#64748b', rain: '#3b82f6', snow: '#60a5fa', bolt: '#facc15'};

function sunSvg(cx, cy, r) {
  let rays = '';
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4;
    const x1 = cx + Math.cos(a) * (r + 4), y1 = cy + Math.sin(a) * (r + 4);
    const x2 = cx + Math.cos(a) * (r + 9), y2 = cy + Math.sin(a) * (r + 9);
    rays += `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${ICON_COLORS.sun}" stroke-width="3" stroke-linecap="round"/>`;
  }
  return rays + `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${ICON_COLORS.sun}"/>`;
}

function moonSvg(cx, cy, r) {
  // 큰 원에서 오른쪽 위 원을 빼서 초승달 모양
  return `<path d="M${cx + r * 0.3} ${cy - r} A${r} ${r} 0 1 0 ${cx + r} ${cy + r * 0.3} A${r * 0.8} ${r * 0.8} 0 0 1 ${cx + r * 0.3} ${cy - r}Z" fill="${ICON_COLORS.moon}"/>`;
}

function cloudSvg(dx, dy, dark) {
  const fill = dark ? ICON_COLORS.darkCloud : ICON_COLORS.cloud;
  const line = dark ? ICON_COLORS.darkLine : ICON_COLORS.cloudLine;
  return `<path transform="translate(${dx} ${dy})" d="M18 44h28a9 9 0 0 0 1-18 13 13 0 0 0-25-3 10.5 10.5 0 0 0-4 21z" fill="${fill}" stroke="${line}" stroke-width="2" stroke-linejoin="round"/>`;
}

function dropsSvg(short) {
  let s = '';
  for (const x of [22, 32, 42]) {
    s += short
      ? `<line x1="${x}" y1="50" x2="${x - 1}" y2="54" stroke="${ICON_COLORS.rain}" stroke-width="2.5" stroke-linecap="round"/>`
      : `<line x1="${x}" y1="49" x2="${x - 3}" y2="58" stroke="${ICON_COLORS.rain}" stroke-width="3" stroke-linecap="round"/>`;
  }
  return s;
}

function snowSvg() {
  let s = '';
  for (const [x, y] of [[22, 52], [32, 57], [42, 52]]) {
    s += `<g stroke="${ICON_COLORS.snow}" stroke-width="2" stroke-linecap="round">` +
      `<line x1="${x - 3}" y1="${y}" x2="${x + 3}" y2="${y}"/><line x1="${x}" y1="${y - 3}" x2="${x}" y2="${y + 3}"/>` +
      `<line x1="${x - 2}" y1="${y - 2}" x2="${x + 2}" y2="${y + 2}"/><line x1="${x - 2}" y1="${y + 2}" x2="${x + 2}" y2="${y - 2}"/></g>`;
  }
  return s;
}

// 날씨 종류(kind)와 낮/밤에 맞는 아이콘 SVG 문자열
function weatherIcon(kind, isDay, label) {
  const sky = (cx, cy, r) => isDay ? sunSvg(cx, cy, r) : moonSvg(cx, cy, r);
  let body;
  switch (kind) {
    case 'clear': body = sky(32, 32, 12); break;
    case 'partly': body = sky(23, 22, 9) + cloudSvg(4, 4, false); break;
    case 'cloudy': body = cloudSvg(-6, -8, false) + cloudSvg(2, 2, false); break;
    case 'fog': body = cloudSvg(0, -8, false) +
      [44, 50, 56].map((y, i) => `<line x1="${14 + i * 3}" y1="${y}" x2="${50 - i * 3}" y2="${y}" stroke="${ICON_COLORS.cloudLine}" stroke-width="3" stroke-linecap="round"/>`).join(''); break;
    case 'drizzle': body = cloudSvg(0, -6, false) + dropsSvg(true); break;
    case 'rain': body = cloudSvg(0, -6, true) + dropsSvg(false); break;
    case 'snow': body = cloudSvg(0, -8, false) + snowSvg(); break;
    case 'thunder': body = cloudSvg(0, -8, true) +
      `<polygon points="34,38 25,52 31,52 27,62 40,46 33,46 37,38" fill="${ICON_COLORS.bolt}" stroke="#ca8a04" stroke-width="1" stroke-linejoin="round"/>`; break;
    default: body = cloudSvg(0, 0, false);
  }
  return `<svg class="weather-icon" viewBox="0 0 64 64" role="img" aria-label="${cleanText(label)}"><title>${cleanText(label)}</title>${body}</svg>`;
}

// 앞으로 몇 시간의 기온 꺾은선 그래프 + 그 밑에 날씨 아이콘·시각
// SVG 가로 칸을 아이콘 줄(같은 칸 수의 grid)과 똑같이 나눠서 점과 아이콘이 위아래로 맞게 함
function hourlyChart(hours) {
  const W = 260, H = 70, TOP = 20, BOTTOM = 10;
  const n = hours.length;
  const temps = hours.map(h => h.temp);
  let lo = Math.min(...temps), hi = Math.max(...temps);
  if (hi - lo < 4) { const mid = (hi + lo) / 2; lo = mid - 2; hi = mid + 2; }   // 1~2도 차이가 과장돼 보이지 않게
  const x = i => (i + 0.5) * W / n;
  const y = t => TOP + (hi - t) / (hi - lo) * (H - TOP - BOTTOM);
  const points = hours.map((h, i) => `${x(i).toFixed(1)},${y(h.temp).toFixed(1)}`).join(' ');

  let svg = `<svg class="weather-line" viewBox="0 0 ${W} ${H}" role="img" aria-label="앞으로 ${n}시간 기온: ` +
    hours.map(h => `${h.hour}시 ${h.temp}도`).join(', ') + `">`;
  svg += `<line x1="0" y1="${H - 1}" x2="${W}" y2="${H - 1}" stroke="#e2e8f0" stroke-width="1"/>`;
  svg += `<polyline points="${points}" fill="none" stroke="#2563eb" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`;
  hours.forEach((h, i) => {
    const cx = x(i).toFixed(1), cy = y(h.temp).toFixed(1);
    svg += `<g class="weather-point"><title>${h.hour}시 · ${h.temp}° · ${cleanText(h.label)}</title>` +
      `<circle cx="${cx}" cy="${cy}" r="14" fill="transparent"/>` +              // 마우스를 올리기 쉬운 넓은 영역
      `<circle cx="${cx}" cy="${cy}" r="4" fill="#2563eb" stroke="#fff" stroke-width="2"/>` +
      `<text x="${cx}" y="${(cy - 9).toFixed(1)}" text-anchor="middle">${h.temp}°</text></g>`;
  });
  svg += '</svg>';

  const icons = `<ul class="weather-icons" style="grid-template-columns:repeat(${n},1fr)">` +
    hours.map(h => `<li title="${h.hour}시 · ${cleanText(h.label)}">${weatherIcon(h.kind, h.is_day, h.label)}<span>${h.hour}시</span></li>`).join('') +
    '</ul>';
  return svg + icons;
}

async function loadWeather() {
  const msg = document.getElementById('weatherMessage');
  msg.textContent = '날씨를 불러오는 중…';
  try {
    const w = await requestApi('/api/weather');
    document.getElementById('weatherCity').textContent = w.city;
    const now = w.now;
    document.getElementById('weatherNow').innerHTML = now
      ? weatherIcon(now.kind, now.is_day, now.label) +
        `<strong>${now.temp}°</strong><span class="weather-now-desc">${cleanText(now.label)}</span>` +
        `<span class="weather-hour">지금 · ${now.hour}시</span>`
      : '';
    document.getElementById('weatherChart').innerHTML = w.next.length ? hourlyChart(w.next) : '';
    const t = w.tomorrow;
    document.getElementById('weatherTomorrowDate').textContent = t.date;
    document.getElementById('weatherTomorrow').innerHTML =
      weatherIcon(t.kind, t.is_day, t.label) +
      `<div><strong>${t.min}° / ${t.max}°</strong><span class="weather-desc">${cleanText(t.label)}` +
      `${t.rain_chance != null ? ' · 강수확률 ' + t.rain_chance + '%' : ''}</span></div>`;
    msg.textContent = '';
  } catch (err) { msg.textContent = err.message; }
}
