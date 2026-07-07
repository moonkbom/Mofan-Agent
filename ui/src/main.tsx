import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { useStore } from './store'
import './index.css'

// 仅开发环境：暴露 store 便于在控制台调试状态联动
if (import.meta.env.DEV) {
  (window as unknown as Record<string, unknown>).__hudStore = useStore
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
