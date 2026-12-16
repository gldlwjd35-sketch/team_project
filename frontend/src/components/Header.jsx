// 관리자 화면 위쪽 메뉴
export default function Header({ user, onGoHome, onLogout }) {
  return (
    <div className="topbar">
      <header className="header">
        <button type="button" className="logo logo-btn" onClick={onGoHome}>
          <span className="logo-mark" aria-hidden="true">P</span>
          퍼스널 리포트
        </button>

        <nav className="header-menu">
          <button type="button" className="btn outline" onClick={onGoHome}>
            뉴스 화면
          </button>
          <span className="divider" aria-hidden="true"></span>
          <span className="user-chip">
            <span className="avatar" aria-hidden="true">{user.username.slice(0, 1).toUpperCase()}</span>
            <span className="user-name">{user.username}</span>
          </span>
          <button type="button" className="btn ghost" onClick={onLogout}>
            로그아웃
          </button>
        </nav>
      </header>
    </div>
  )
}
