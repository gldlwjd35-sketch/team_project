import { useEffect, useState } from 'react'
import { api } from './api.js'
import LoginPage from './components/LoginPage.jsx'
import Header from './components/Header.jsx'
import AdminPage from './components/AdminPage.jsx'
import LoadingPage from './components/LoadingPage.jsx'

// [노선도] 로그인하면 처음 보이는 화면 = 지하철 노선도 (3번 메인화면)
// 목록형 화면으로 되돌리려면 '/news/index.html' 로 바꾸면 됩니다.
const NEWS_HOME = '/news/metro.html'

function goNews() {
  window.location.replace(NEWS_HOME)
}

// React는 로그인 화면, 수집 중 광고 화면, 관리자 화면만 담당합니다.
// 뉴스 메인·상세 화면은 public/news 폴더의 HTML/JS가 담당합니다.
export default function App() {
  const [user, setUser] = useState(null)
  const [page, setPage] = useState('checking') // checking, login, loading, admin

  // 처음 열 때 이미 로그인되어 있는지 확인
  useEffect(() => {
    api('/api/me')
      .then((me) => {
        const target = new URLSearchParams(window.location.search).get('page')
        if (target === 'admin' && me.is_admin) {
          setUser(me)
          setPage('admin')
        } else {
          window.location.replace(NEWS_HOME)
        }
      })
      .catch(() => setPage('login'))
  }, [])

  // 로그인 성공 → 기사 모으는 동안 광고 화면 → 뉴스 메인 화면
  function handleLogin() {
    setPage('loading')
  }

  async function handleLogout() {
    await api('/api/logout', { method: 'POST' })
    window.location.replace('/')
  }

  if (page === 'checking') return null
  if (page === 'login') return <LoginPage onLogin={handleLogin} />
  if (page === 'loading') return <LoadingPage onDone={goNews} />

  return (
    <div className="app">
      <Header user={user} onGoHome={() => window.location.assign(NEWS_HOME)} onLogout={handleLogout} />
      <AdminPage me={user} />
    </div>
  )
}
