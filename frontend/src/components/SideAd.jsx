import { useEffect, useState } from 'react'
import { api } from '../api.js'
import TrainingAdImage from './TrainingAdImage.jsx'

// 홈 화면 관심종목 아래 광고: 내 관심 업종 광고
// backend/ads 폴더에 태그 코드와 같은 이름의 이미지(예: semiconductor.png)가 있으면 이미지, 없으면 글자
export default function SideAd({ interestCode }) {
  const [ad, setAd] = useState(null)

  useEffect(() => {
    api('/api/ads/me?placement=legacy')
      .then(setAd)
      .catch(() => setAd(null))
  }, [interestCode]) // 관심 업종이 바뀌면 광고도 다시 불러옴

  if (!ad) return null

  return (
    <div className="side-ad card">
      <TrainingAdImage key={ad.token} ad={ad} className="side-ad-image" />
      <span className="ad-mark">예시 광고</span>
    </div>
  )
}
