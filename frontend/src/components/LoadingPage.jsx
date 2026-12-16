import { useEffect, useState } from 'react'
import { api } from '../api.js'

// 로그인 직후 기사를 모으는 동안 보여 주는 광고 화면
// 2초마다 수집 상태를 확인하고, 수집이 끝나면(또는 안 돌고 있으면) 뉴스 메인으로 넘어감
export default function LoadingPage({ onDone }) {
  const [ad, setAd] = useState(null)
  const [imageFailed, setImageFailed] = useState(false)
  const [status, setStatus] = useState({ running: true, done: 0, total: 0, message: '수집 준비 중' })

  // 광고: 첫 번째 관심 태그 기준 (태그가 없으면 default)
  useEffect(() => {
    api('/api/ads/me').then(setAd).catch(() => setAd(null))
  }, [])

  // 수집 상태 확인
  useEffect(() => {
    let stopped = false
    async function check() {
      try {
        const s = await api('/api/crawl/status')
        if (stopped) return
        setStatus(s)
        if (!s.running) onDone()
      } catch {
        if (!stopped) onDone()
      }
    }
    check()
    const timer = setInterval(check, 2000)
    return () => {
      stopped = true
      clearInterval(timer)
    }
  }, [onDone])

  function skip() {
    // 메인 화면에서 같은 광고를 다시 띄우지 않도록 표시
    sessionStorage.setItem('crawlAdSkipped', '1')
    onDone()
  }

  const percent = status.total > 0 ? Math.min(100, Math.round((status.done / status.total) * 100)) : 0
  const showImage = ad && ad.image_url && ad.image_url.startsWith('/api/ad-files/') && !imageFailed

  return (
    <div className="loading-wrap">
      <section className="card loading-card">
        <div className="ad-box">
          {showImage ? (
            <img className="ad-image" src={ad.image_url} alt={ad.text} onError={() => setImageFailed(true)} />
          ) : (
            <p className="ad-text">{ad ? ad.text : '맞춤 뉴스 광고'}</p>
          )}
          <span className="ad-mark">광고</span>
        </div>

        <div className="loading-info">
          <div className="loading-row">
            <p className="loading-title">새 기사를 모으고 있어요</p>
            {status.total > 0 && <span className="loading-count">{status.done} / {status.total}</span>}
          </div>
          <div className={status.total > 0 ? 'progress' : 'progress indeterminate'}>
            <div className="progress-bar" style={status.total > 0 ? { width: percent + '%' } : undefined} />
          </div>
          <p className="loading-detail" role="status">{status.message}</p>
        </div>

        <div className="loading-skip">
          <button type="button" className="link-btn" onClick={skip}>기다리지 않고 기사 보기</button>
        </div>
      </section>
    </div>
  )
}
