import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { TooltipProvider } from '@/components/ui/tooltip'
import { DesignSystemPage } from '@/pages/DesignSystemPage'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <TooltipProvider>
      <DesignSystemPage />
    </TooltipProvider>
  </StrictMode>,
)
