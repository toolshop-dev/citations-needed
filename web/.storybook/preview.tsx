import type { Preview } from '@storybook/react-vite'
import '../src/index.css'
import { TooltipProvider } from '@/components/ui/tooltip'

// Same font request as index.html, added here so the app entry stays untouched.
const FONT_HREF =
  'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&family=Newsreader:opsz,wght@6..72,400;6..72,600&family=Source+Serif+4:opsz,wght@8..60,600&display=swap'

function loadFonts() {
  if (document.querySelector('link[data-storybook-fonts]')) return
  const link = document.createElement('link')
  link.rel = 'stylesheet'
  link.href = FONT_HREF
  link.dataset.storybookFonts = 'true'
  document.head.appendChild(link)
}

// The preview ships no favicon, so the browser's automatic /favicon.ico request
// would log a 404. An empty data icon stops that request.
function suppressFavicon() {
  if (document.querySelector('link[data-storybook-icon]')) return
  const link = document.createElement('link')
  link.rel = 'icon'
  link.href = 'data:,'
  link.dataset.storybookIcon = 'true'
  document.head.appendChild(link)
}

loadFonts()
suppressFavicon()

// The phone390 viewport: a Phone story runs at 390 px, so Tailwind's md: rules give the phone layout.
const preview: Preview = {
  parameters: {
    viewport: {
      options: {
        phone390: { name: 'Phone 390', styles: { width: '390px', height: '844px' }, type: 'mobile' },
      },
    },
  },
  decorators: [
    (Story) => (
      <TooltipProvider>
        <Story />
      </TooltipProvider>
    ),
  ],
}

export default preview
