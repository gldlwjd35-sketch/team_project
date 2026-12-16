import { formatDate, SOURCE_NAMES } from '../api.js'

// 기사 목록 (태그, 제목, 앞부분, 언론사·시간)
export default function ArticleList({ articles, onOpen }) {
  return (
    <ul className="article-list card">
      {articles.map((a) => (
        <li key={a.id}>
          <button type="button" className="article-item" onClick={() => onOpen(a.id)}>
            <span className="article-top">
              <span className={'tag tag-' + a.tag_code}>{a.tag_name}</span>
              <span className="article-meta">
                {SOURCE_NAMES[a.source] || a.source}
                <span className="meta-sep">·</span>
                {formatDate(a.published_at)}
              </span>
            </span>
            <span className="article-title">{a.title}</span>
            <span className="article-preview">{a.preview}…</span>
          </button>
        </li>
      ))}
    </ul>
  )
}
