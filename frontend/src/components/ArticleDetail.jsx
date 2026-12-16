import { useEffect, useState } from 'react'
import { api, formatDate, SOURCE_NAMES } from '../api.js'
import TrainingAdImage from './TrainingAdImage.jsx'

// 기사 상세보기 (요약 버튼을 누르면 LLM 요약)
export default function ArticleDetail({ id, onClose }) {
  const [article, setArticle] = useState(null)
  const [ad, setAd] = useState(null)
  const [summary, setSummary] = useState('')
  const [summaryLoading, setSummaryLoading] = useState(false)
  const [message, setMessage] = useState('')

  useEffect(() => {
    let active = true
    setAd(null)
    api('/api/ads/me?placement=detail&article_id=' + id).then(a => { if (active) setAd(a) }).catch(() => {})
    api('/api/articles/' + id)
      .then((a) => {
        setArticle(a)
        setSummary(a.summary || '')
      })
      .catch((err) => setMessage(err.message))
    return () => { active = false }
  }, [id])

  async function makeSummary() {
    setSummaryLoading(true)
    setMessage('')
    try {
      const data = await api('/api/articles/' + id + '/summary', { method: 'POST' })
      setSummary(data.summary)
    } catch (err) {
      setMessage(err.message)
    }
    setSummaryLoading(false)
  }

  return (
    <div className="overlay" onClick={onClose}>
      <article className="detail" onClick={(e) => e.stopPropagation()}>
        <button type="button" className="btn ghost close" onClick={onClose}>
          닫기
        </button>

        {!article && <p>{message || '불러오는 중…'}</p>}

        {article && (
          <>
            <span className={'tag tag-' + article.tag_code}>{article.tag_name}</span>
            <h2 className="detail-title">{article.title}</h2>
            <p className="article-meta">
              {SOURCE_NAMES[article.source] || article.source}
              <span className="meta-sep">·</span>
              {formatDate(article.published_at)}
              <span className="meta-sep">·</span>
              {article.body_length.toLocaleString()}자
            </p>

            <div className="summary-box">
              {summary ? (
                <p className="summary-text">
                  <span className="summary-label">AI 3줄 요약</span>
                  {summary}
                </p>
              ) : (
                <button type="button" className="btn primary" onClick={makeSummary} disabled={summaryLoading}>
                  {summaryLoading ? '요약하는 중…' : '3줄 요약 보기'}
                </button>
              )}
              {message && <p className="message">{message}</p>}
            </div>

            <div className="detail-body">{article.body}</div>
            {ad && <div className="side-ad card" style={{maxWidth:380,margin:"20px auto"}}><TrainingAdImage key={ad.token} ad={ad} className="side-ad-image" /></div>}

            <a href={article.url} target="_blank" rel="noreferrer" className="origin-link">
              원문 기사 보기
            </a>
          </>
        )}
      </article>
    </div>
  )
}
