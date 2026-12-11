import type { ReactNode } from 'react'

// Renders a story in a 390 px box. Tailwind's md: rules follow the viewport, so a Phone story
// also sets the phone390 viewport (see .storybook/preview.tsx) to get the narrow layout itself.
export const phoneWidth = (Story: () => ReactNode) => (
  <div style={{ width: 390 }}>
    <Story />
  </div>
)

export const phonePreview = { viewport: { defaultViewport: 'phone390' } }
