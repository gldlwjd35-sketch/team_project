import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// 개발할 때(npm run dev) /api 요청을 FastAPI(8000번)로 넘겨줌
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: { '/api': 'http://localhost:8000', '/docs': 'http://localhost:8000', '/openapi.json': 'http://localhost:8000' },
  },
})
