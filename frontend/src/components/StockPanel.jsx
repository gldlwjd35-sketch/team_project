import { useEffect, useState } from 'react'
import { api } from '../api.js'

// 관심종목: 검색 → 목록(토글)에서 선택 → 등록 버튼. 최대 5개
export default function StockPanel({ user, setUser, onChangeInterest }) {
  const [myStocks, setMyStocks] = useState([])
  const [keyword, setKeyword] = useState('')
  const [results, setResults] = useState([])
  const [selected, setSelected] = useState('')
  const [message, setMessage] = useState('')
  const [loading, setLoading] = useState(false)

  // 내 관심종목과 현재가 불러오기 (새로고침 버튼을 누를 때마다)
  async function loadMyStocks() {
    setLoading(true)
    try {
      setMyStocks(await api('/api/my-stocks'))
    } catch (err) {
      setMessage(err.message)
    }
    setLoading(false)
  }

  useEffect(() => {
    loadMyStocks()
  }, [])

  async function search(e) {
    e.preventDefault()
    setMessage('')
    if (!keyword.trim()) return
    try {
      const list = await api('/api/stocks/search?q=' + encodeURIComponent(keyword))
      setResults(list)
      setSelected(list.length > 0 ? list[0].code : '')
      if (list.length === 0) setMessage('검색 결과가 없어요. 종목명이나 종목코드를 확인하세요.')
    } catch (err) {
      setMessage(err.message)
    }
  }

  async function register() {
    setMessage('')
    try {
      const me = await api('/api/my-stocks', { method: 'POST', body: { code: selected } })
      setUser(me)
      setResults([])
      setKeyword('')
      loadMyStocks()
    } catch (err) {
      setMessage(err.message)
    }
  }

  async function remove(code) {
    await api('/api/my-stocks/' + code, { method: 'DELETE' })
    loadMyStocks()
  }

  return (
    <aside className="stock-panel card">
      <div className="panel-head">
        <h2>
          관심종목<span className="panel-count num">{myStocks.length}/5</span>
        </h2>
        <button type="button" className="btn ghost small" onClick={loadMyStocks} disabled={loading}>
          {loading ? '불러오는 중' : '새로고침'}
        </button>
      </div>

      <p className="interest">
        <span>
          관심 업종<strong>{user.interest_tag ? user.interest_tag.name : '아직 없음'}</strong>
        </span>
        <button type="button" className="btn ghost small" onClick={onChangeInterest}>
          변경
        </button>
      </p>

      <ul className="stock-list">
        {myStocks.map((s) => (
          <li key={s.stock_code} className="stock-row">
            <div>
              <span className="stock-name">{s.stock_name}</span>
              <span className="stock-code">{s.stock_code}</span>
            </div>
            <div className="stock-right">
              {s.price ? (
                <span className="stock-quote">
                  <span className="stock-price num">{s.price.price.toLocaleString()}</span>
                  <span className={'change num ' + (s.price.change > 0 ? 'up' : s.price.change < 0 ? 'down' : 'same')}>
                    {s.price.change > 0 ? '▲ ' : s.price.change < 0 ? '▼ ' : ''}
                    {Math.abs(s.price.rate)}%
                  </span>
                </span>
              ) : (
                <span className="stock-code">시세 없음</span>
              )}
              <button type="button" className="remove" onClick={() => remove(s.stock_code)} aria-label={s.stock_name + ' 삭제'}>
                ×
              </button>
            </div>
          </li>
        ))}
        {myStocks.length === 0 && <li className="empty">등록한 종목이 없어요</li>}
      </ul>

      {myStocks.length < 5 ? (
        <form onSubmit={search} className="stock-search">
          <input
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            placeholder="종목명 또는 코드"
            aria-label="종목 검색"
          />
          <button type="submit" className="btn outline">
            검색
          </button>
        </form>
      ) : (
        <p className="side-note">관심종목은 5개까지 등록할 수 있어요</p>
      )}

      {results.length > 0 && (
        <div className="stock-pick">
          <select value={selected} onChange={(e) => setSelected(e.target.value)} aria-label="검색 결과">
            {results.map((r) => (
              <option key={r.code} value={r.code}>
                {r.name} ({r.code}) {r.group_name}
              </option>
            ))}
          </select>
          <button type="button" className="btn primary" onClick={register}>
            등록
          </button>
        </div>
      )}

      {message && <p className="message">{message}</p>}
    </aside>
  )
}
