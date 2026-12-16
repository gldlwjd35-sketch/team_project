import { useEffect, useState } from 'react'
import { api } from '../api.js'

// 출퇴근 핫이슈: 짧게 읽을 수 있는 기사 5개
// 시간 제한 없이 항상 열 수 있고, 지금이 출근/퇴근 시간인지만 알려줌
function timeLabel() {
  const hour = new Date().getHours()
  if (hour >= 6 && hour < 9) return '출근길에 읽기 좋은 짧은 기사예요'
  if (hour >= 18 && hour < 21) return '퇴근길에 읽기 좋은 짧은 기사예요'
  return '출퇴근 시간(6~9시, 18~21시)이 아니지만 미리 볼 수 있어요'
}

export default function CommutePanel({ onOpen }) {
  const [list, setList] = useState([])
  const [message, setMessage] = useState('')

  useEffect(() => {
    api('/api/articles/hot')
      .then((rows) => {
        setList(rows)
        if (rows.length === 0) setMessage('아직 모인 기사가 없어요.')
      })
      .catch((err) => setMessage(err.message))
  }, [])

  return (
    <div className="commute">
      <div className="commute-head">
        <h2 className="commute-title">출퇴근 핫이슈</h2>
        <p className="commute-sub">{timeLabel()}</p>
      </div>
      {message && <p className="message">{message}</p>}
      <ol className="commute-list">
        {list.map((a) => (
          <li key={a.id}>
            <button type="button" className="commute-item" onClick={() => onOpen(a.id)}>
              <span className="commute-name">{a.title}</span>
              <span className="commute-len num">{a.body_length.toLocaleString()}자</span>
            </button>
          </li>
        ))}
      </ol>
    </div>
  )
}
