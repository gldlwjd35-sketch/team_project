// 뉴스 태그 기반 광고. 광고 요청과 화면 노출은 구분합니다.
const adSlots = new WeakMap();

function recordTrainingAd(ad, event) {
  if (!ad.token) return Promise.resolve();
  return requestApi('/api/ads/event', 'POST', {token: ad.token, event});
}

async function showTrainingAd(id, context = {}, force = false) {
  const box = document.getElementById(id);
  if (!box) return;
  const section = box.closest('section');
  const key = JSON.stringify(context);
  const old = adSlots.get(box);
  if (!force && old?.key === key) return;
  old?.observer?.disconnect();
  if (old?.onVisible) document.removeEventListener('visibilitychange', old.onVisible);
  const state = {key, observer: null, ad: null};
  adSlots.set(box, state);
  box.replaceChildren();
  if (section && id !== 'crawlAdContent') section.hidden = false;
  try {
    const query = new URLSearchParams(context);
    if (force && old?.ad?.ad_id) query.set('exclude', old.ad.ad_id);
    const ad = await requestApi('/api/ads/me?' + query);
    if (adSlots.get(box) !== state) return;
    state.ad = ad;
    if (!ad.image_url || !ad.image_url.startsWith('/api/ad-files/')) {
      box.textContent = ad.text || '훈련용 광고 없음';
      return;
    }
    const img = document.createElement('img');
    img.alt = ad.text;
    const button = document.createElement('button');
    button.type = 'button'; button.className = 'training-ad-button';
    button.setAttribute('aria-label', ad.text + ' (테스트 광고)');
    const note = document.createElement('p');
    note.className = 'sub-text training-ad-note';
    note.textContent = ad.tag_name + ' · 수익 없는 테스트 광고';
    const source = document.createElement('small');
    source.className = 'training-ad-source';
    source.textContent = ad.source + ' · ' + ad.license;
    button.appendChild(img);
    box.append(button, note, source);
    button.onclick = async () => {
      try {
        await recordTrainingAd(ad, 'click');
        if (adSlots.get(box) === state) note.textContent = '테스트 클릭 기록 완료 · 실제 광고 페이지로 이동하지 않습니다.';
      } catch { note.textContent = '클릭 기록 실패 · 다시 시도하세요.'; }
    };
    img.onload = () => {
      if (adSlots.get(box) !== state) return;
      let visible = false;
      const record = () => {
        if (!visible || document.hidden || adSlots.get(box) !== state) return;
        state.observer.disconnect();
        document.removeEventListener('visibilitychange', record);
        recordTrainingAd(ad, 'impression').catch(() => {});
      };
      state.onVisible = record;
      state.observer = new IntersectionObserver(entries => {
        visible = entries.some(entry => entry.isIntersecting && entry.intersectionRatio >= 0.5);
        record();
      }, {threshold: 0.5});
      document.addEventListener('visibilitychange', record);
      state.observer.observe(img);
    };
    img.onerror = () => { if (adSlots.get(box) === state) box.textContent = '광고 이미지를 불러오지 못했습니다.'; };
    if (section && id !== 'crawlAdContent') section.hidden = false;
    img.src = ad.image_url;
  } catch (err) {
    if (adSlots.get(box) === state) { box.textContent = '광고를 불러오지 못했습니다.'; state.key = null; }
  }
}
