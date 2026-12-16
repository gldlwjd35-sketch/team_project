import { useEffect, useState } from 'react'
import { api } from '../api.js'
import TrainingAdImage from './TrainingAdImage.jsx'

// 기사를 수집하는 동안 광고를 보여주는 화면
export default function LoadingAd({ onDone }) {
  const [ad, setAd] = useState(null)
  const [status, setStatus] = useState(null)

  useEffect(() => {
    api('/api/ads/me?placement=crawl').then(setAd).catch(() => setAd(null))

    // 2초마다 수집 상황 확인, 끝나면 홈으로
    const timer = setInterval(async () => {
      try {
        const s = await api('/api/crawl/status')
        setStatus(s)
        if (!s.running) {
          clearInterval(timer)
          onDone()
        }
      } catch {
        clearInterval(timer)
        onDone()
      }
    }, 2000)
    return () => clearInterval(timer)
  }, [])

  const hasTotal = status && status.total > 0
  const percent = hasTotal ? Math.round((status.done / status.total) * 100) : 0

  return (
    <div className="loading-wrap">
      <div className="loading-card card">
      <div className="ad-box">
        <TrainingAdImage key={ad?.token} ad={ad} className="ad-image" />
        <span className="ad-mark">예시 광고</span>
      </div>

      <div className="loading-info">
        <div className="loading-row">
          <p className="loading-title">새 기사를 모으고 있어요</p>
          {hasTotal && (
            <span className="loading-count num">
              {status.done} / {status.total}
            </span>
          )}
        </div>
        <div
          className={'progress' + (hasTotal ? '' : ' indeterminate')}
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={hasTotal ? percent : undefined}
        >
          <div className="progress-bar" style={hasTotal ? { width: percent + '%' } : undefined}></div>
        </div>
        {status && <p className="loading-detail">{status.message}</p>}
        <div className="loading-skip">
          <button type="button" className="link-btn" onClick={onDone}>
            기다리지 않고 기사 보기
          </button>
        </div>
      </div>
      </div>
    </div>
  )
}
