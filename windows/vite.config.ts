import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig(({ mode }) => ({
  plugins: [react()],
  // The web demo is served from https://<user>.github.io/quickbar-horizon/
  base: mode === 'demo' ? './' : '/',
  // Demo build swaps the Rust backend for the in-browser simulator (src/demo.ts).
  define: mode === 'demo' ? { 'import.meta.env.VITE_DEMO': JSON.stringify('1') } : {},
  clearScreen: false,
  server: {
    host: '127.0.0.1',
    port: 1420,
    strictPort: true,
  },
}))
