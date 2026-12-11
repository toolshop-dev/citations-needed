import type { ReactNode } from 'react'

// Renders a story at phone width (390 px), so a Phone variant shows the narrow layout.
export const phoneWidth = (Story: () => ReactNode) => (
  <div style={{ width: 390 }}>
    <Story />
  </div>
)
