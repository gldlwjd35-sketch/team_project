import { useEffect, useState } from 'react'
import { api } from '../api.js'

// 관심 업종 고르기: 로그인 후 관심 업종이 없으면 처음에 보여주고, 홈에서 '변경'을 눌러도 열림
// 시황·기타는 서버가 목록에서 빼고 보내므로 여기서는 고를 수 없음
export default function InterestPicker({ user, onPicked, onCancel }) {
  const [tags, setTags] = useState([])
  const [selected, setSelected] = useState(user.interest_tag ? user.interest_tag.code : '')
  const [message, setMessage] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    api('/api/tags/interests')
      .then(setTags)
      .catch((err) => setMessage(err.message))
  }, [])

  async function save(e) {
    e.preventDefault()
    if (!selected) {
      setMessage('관심 업종을 하나 골라주세요.')
      return
    }
    setSaving(true)
    setMessage('')
    try {
      const me = await api('/api/me/interest', { method: 'PUT', body: { tag_code: selected } })
      onPicked(me)
    } catch (err) {
      setMessage(err.message)
      setSaving(false)
    }
  }

  return (
    <div className="picker-wrap">
      <form className="interest-box card" onSubmit={save}>
        <h1 className="interest-title">{user.username}님, 어떤 업종이 궁금하세요?</h1>
        <p className="login-sub">고른 업종의 기사와 시황 기사를 모아드려요. 나중에 바꿀 수 있어요.</p>

        <div className="interest-grid" role="radiogroup" aria-label="관심 업종">
          {tags.map((t) => (
            <button
              type="button"
              key={t.code}
              role="radio"
              aria-checked={selected === t.code}
              className={'interest-chip' + (selected === t.code ? ' on' : '')}
              onClick={() => setSelected(t.code)}
            >
              {t.name}
            </button>
          ))}
        </div>

        {message && <p className="message">{message}</p>}

        <div className="interest-actions">
          {onCancel && (
            <button type="button" className="btn ghost" onClick={onCancel}>
              취소
            </button>
          )}
          <button type="submit" className="btn primary" disabled={saving || !selected}>
            {saving ? '저장 중' : '이 업종으로 시작하기'}
          </button>
        </div>
      </form>
    </div>
  )
}
