import { useEffect, useRef, useState } from 'react'
import { api } from '../api.js'

// 기존 React 경제뉴스 화면에서도 동일한 노출/클릭 기록 사용
export default function TrainingAdImage({ ad, className }) {
  const ref = useRef(null)
  const [clicked, setClicked] = useState(false)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    setClicked(false)
    setFailed(false)
    const img = ref.current
    if (!ad?.token || !img) return
    let recorded = false
    const record = () => {
      if (recorded || !img.complete || !img.naturalWidth || document.hidden) return
      const r = img.getBoundingClientRect()
      const visibleWidth = Math.max(0, Math.min(r.right, innerWidth) - Math.max(r.left, 0))
      const visibleHeight = Math.max(0, Math.min(r.bottom, innerHeight) - Math.max(r.top, 0))
      if (!r.width || !r.height || visibleWidth * visibleHeight < r.width * r.height * 0.5) return
      recorded = true
      api('/api/ads/event', {method:'POST', body:{token:ad.token,event:'impression'}}).catch(() => {})
    }
    const observer = new IntersectionObserver(record, {threshold:0.5})
    observer.observe(img)
    img.addEventListener('load', record)
    document.addEventListener('visibilitychange', record)
    return () => { observer.disconnect(); img.removeEventListener('load', record); document.removeEventListener('visibilitychange', record) }
  }, [ad?.token])
  if (!ad?.image_url || failed) return <p>{ad?.text || '훈련용 광고'}</p>
  async function click() {
    try { await api('/api/ads/event', {method:'POST',body:{token:ad.token,event:'click'}}); setClicked(true) } catch { }
  }
  return <><button type="button" style={{border:0,background:'none',padding:0,cursor:'pointer',maxWidth:'100%'}} onClick={click}><img ref={ref} src={ad.image_url} alt={ad.text} className={className} onError={() => setFailed(true)} /></button><small style={{display:'block'}}>{clicked ? '테스트 클릭 기록 완료' : `${ad.tag_name} · 수익 없는 예시 광고`}</small><small style={{display:'block',fontSize:11}}>{ad.source} · {ad.license}</small></>
}
