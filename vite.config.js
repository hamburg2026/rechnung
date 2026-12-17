import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

// Relativer Pfad: funktioniert unabhängig von Groß-/Kleinschreibung des Repository-Namens
const base = process.env.GITHUB_PAGES === 'true' ? './' : '/'

const stand = process.env.APP_VERSION || new Date().toLocaleString('de-DE', { timeZone: 'Europe/Berlin', dateStyle: 'short', timeStyle: 'short' })

export default defineConfig({
  base,
  define: { __VERSION__: JSON.stringify(stand) },
  worker: { format: 'es' },
  plugins: [
    react(),
    VitePWA({
      registerType: 'prompt',
      injectRegister: false,
      includeAssets: ['icons/icon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'Rechnungsablage',
        short_name: 'Rechnungen',
        description: 'Rechnungen erkennen, benennen und ablegen – nur auf deinen Geräten',
        theme_color: '#1a6b3c',
        background_color: '#f0fdf4',
        display: 'standalone',
        orientation: 'any',
        start_url: base,
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' },
          { src: 'icons/icon.svg', sizes: 'any', type: 'image/svg+xml' },
        ],
      },
      workbox: {
        // Texterkennung (ocr/) und PDF-Schriften (pdfjs/) gleich mitspeichern, damit alles
        // auch offline funktioniert – ohne vorher einmal online einen Scan gelesen zu haben
        globPatterns: ['**/*.{js,mjs,css,html,ico,png,svg,webmanifest}', 'ocr/*.gz', 'pdfjs/standard_fonts/*'],
        maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
        navigateFallback: 'index.html',
        cleanupOutdatedCaches: true,
        // Texterkennung und PDF-Schriften beim ersten Gebrauch zwischenspeichern (danach offline)
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.pathname.includes('/ocr/') || url.pathname.includes('/pdfjs/'),
            handler: 'CacheFirst',
            options: { cacheName: 'bibliotheken', expiration: { maxEntries: 200, maxAgeSeconds: 60 * 60 * 24 * 365 } },
          },
        ],
      },
    }),
  ],
})
