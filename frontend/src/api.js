// 서버에 요청 보내는 함수 하나로 통일
// 사용 예: api('/api/login', { method: 'POST', body: { username, password } })
export async function api(path, options = {}) {
  const res = await fetch(path, {
    method: options.method || 'GET',
    credentials: 'include', // 세션 쿠키 같이 보내기
    headers: { 'Content-Type': 'application/json' },
    body: options.body ? JSON.stringify(options.body) : undefined,
  })
  let data = null
  try {
    data = await res.json()
  } catch {
    data = null
  }
  if (!res.ok) {
    throw new Error((data && data.detail) || '요청에 실패했습니다.')
  }
  return data
}

// 날짜를 "12월 9일 08:30" 모양으로
export function formatDate(text) {
  const d = new Date(text)
  const hh = String(d.getHours()).padStart(2, '0')
  const mm = String(d.getMinutes()).padStart(2, '0')
  return `${d.getMonth() + 1}월 ${d.getDate()}일 ${hh}:${mm}`
}

export const SOURCE_NAMES = { donga: '동아일보', mk: '매일경제' }
