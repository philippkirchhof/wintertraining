import { defineConfig, minimal2023Preset } from '@vite-pwa/assets-generator/config'

// Erzeugt die App-Icons aus public/icon.svg: npx pwa-assets-generator
export default defineConfig({
  preset: {
    ...minimal2023Preset,
    apple: { sizes: [180], padding: 0 },
    maskable: { sizes: [512], padding: 0 },
  },
  images: ['public/icon.svg'],
})
