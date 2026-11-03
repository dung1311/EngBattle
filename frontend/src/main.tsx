import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { ConfirmDialogProvider } from './components/ui/ConfirmDialogProvider'
import { AppErrorBoundary } from './components/ui/AppErrorBoundary'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppErrorBoundary>
      <ConfirmDialogProvider>
        <App />
      </ConfirmDialogProvider>
    </AppErrorBoundary>
  </StrictMode>,
)
