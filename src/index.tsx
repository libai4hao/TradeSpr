import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { ErrorBoundary, type FallbackProps } from 'react-error-boundary'
import App from './App'
import { SITE_TITLE } from '@/config/site'
import './index.css'

document.title = SITE_TITLE

const basename = new URL(import.meta.env.BASE_URL, window.location.origin).pathname

function ErrorFallback({ error }: FallbackProps) {
  console.error('[app] render error', error)
  return (
    <div style={{ padding: 24, fontFamily: 'monospace' }}>
      <h2>页面出错了</h2>
      <p>请刷新页面重试。如果问题持续出现，请联系站点维护者。</p>
      {import.meta.env.DEV && error instanceof Error && (
        <pre style={{ whiteSpace: 'pre-wrap' }}>{error.stack}</pre>
      )}
    </div>
  )
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary FallbackComponent={ErrorFallback}>
      <BrowserRouter basename={basename}>
        <App />
      </BrowserRouter>
    </ErrorBoundary>
  </StrictMode>
)