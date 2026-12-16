import { useEffect, useState } from 'react'
import { api } from '../api.js'
import StockPanel from './StockPanel.jsx'
import SideAd from './SideAd.jsx'
import CommutePanel from './CommutePanel.jsx'
import ArticleList from './ArticleList.jsx'
import ArticleDetail from './ArticleDetail.jsx'

// 오늘 날짜를 "12월 10일 수요일" 모양으로
function today() {
  const d = new Date()
  const days = ['일', '월', '화', '수', '목', '금', '토']
  return `${d.getMonth() + 1}월 ${d.getDate()}일 ${days[d.getDay()]}요일`
}

// 홈 화면: 왼쪽 관심종목과 광고, 오른쪽 맞춤 기사
export default function HomePage({ user, setUser, showCommute, onChangeInterest }) {
  const [articles, setArticles] = useState([])
  const [message, setMessage] = useState('')
  const [selectedId, setSelectedId] = useState(null) // 상세보기로 연 기사 id

  function loadFeed() {
    api('/api/articles/feed')
      .then((list) => {
        setArticles(list)
        setMessage(list.length === 0 ? '아직 보여드릴 기사가 없어요. 다시 로그인하면 새 기사를 모아요.' : '')
      })
      .catch((err) => setMessage(err.message))
  }

  // 관심 업종이 바뀌면 기사 목록도 다시 불러오기
  useEffect(loadFeed, [user.interest_tag && user.interest_tag.code])

  return (
    <main className="home">
      <div className="side">
        <StockPanel user={user} setUser={setUser} onChangeInterest={onChangeInterest} />
        <SideAd interestCode={user.interest_tag && user.interest_tag.code} />
      </div>

      <section className="feed">
        {showCommute && <CommutePanel onOpen={setSelectedId} />}

        <div className="feed-head">
          <div>
            <p className="eyebrow">{today()}</p>
            <h2>오늘의 맞춤 기사</h2>
            <p className="feed-guide">
              {user.interest_tag
                ? `${user.interest_tag.name} 업종과 시황 기사를 최신순으로 모았어요`
                : '관심 업종을 고르면 그 업종 기사를 모아드려요'}
            </p>
          </div>
          {articles.length > 0 && <span className="feed-count num">{articles.length}건</span>}
        </div>

        {message && <p className="message">{message}</p>}
        {articles.length > 0 && <ArticleList articles={articles} onOpen={setSelectedId} />}
      </section>

      {selectedId && <ArticleDetail id={selectedId} onClose={() => setSelectedId(null)} />}
    </main>
  )
}
