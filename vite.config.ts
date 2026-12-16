import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    // Convierte la web en una app instalable (PWA). El "service worker"
    // guarda una copia de la app en el dispositivo, así la mesa abre aunque
    // no haya internet. Las jugadas se guardan aparte (src/mesa/db.ts).
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg'],
      manifest: {
        name: 'WPS-Stats · Liga WPS',
        short_name: 'WPS-Stats',
        description: 'Estadísticas de la Liga de Waterpolo Superior',
        lang: 'es',
        theme_color: '#0b4f8a',
        background_color: '#f4f7fa',
        display: 'standalone',
        start_url: '/mesa',
        icons: [
          { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        navigateFallback: '/index.html',
        globPatterns: ['**/*.{js,css,html,svg,png}'],
      },
    }),
  ],
})
