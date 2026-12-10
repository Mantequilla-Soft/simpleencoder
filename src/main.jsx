import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'

/* global __BUILD_ID__ */

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

// The build id in the URL gives every deploy a fresh worker, which drops the
// previous deploy's cache when it activates.
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(`/service-worker.js?v=${__BUILD_ID__}`).catch(() => {})
  })
}
