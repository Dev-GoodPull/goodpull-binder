import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
// Tipografías de la marca GoodPull, incluidas en la app (sin depender de Google)
import '@fontsource/anton/latin-400.css'
import '@fontsource/archivo/latin-400.css'
import '@fontsource/archivo/latin-600.css'
import '@fontsource/archivo/latin-800.css'
import '@fontsource/dm-mono/latin-400.css'
import '@fontsource/dm-mono/latin-500.css'
import './index.css'
import { initMonitoring } from './lib/monitoring.js'
import { applyTheme } from './lib/theme.js'

applyTheme()
import App from './App.jsx'
import CrashGuard from './components/CrashGuard.jsx'

initMonitoring()

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <CrashGuard>
      <App />
    </CrashGuard>
  </StrictMode>,
)
