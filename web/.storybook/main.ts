import type { StorybookConfig } from '@storybook/react-vite'

const config: StorybookConfig = {
  stories: ['../src/**/*.stories.@(ts|tsx)'],
  addons: ['@storybook/addon-a11y'],
  framework: '@storybook/react-vite',
  // The app's dev shell (web/vite.config.ts) sends every page without a WorkOS session to /login. Storybook
  // serves its own pages and has no session, so that plugin is removed here.
  viteFinal: async (config) => ({
    ...config,
    plugins: (config.plugins ?? []).filter((plugin) => !(plugin && 'name' in plugin && plugin.name === 'dev-shell-auth')),
  }),
}

export default config
