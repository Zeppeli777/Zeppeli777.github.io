import fs from 'node:fs'
import path from 'node:path'
import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vite'
import { ALBUMS } from './config/albums'

function readGeneratedRoutes(): string[] {
  const tracksPath = path.resolve(process.cwd(), 'src/generated/tracks.json')
  if (!fs.existsSync(tracksPath)) return []
  try {
    const raw = JSON.parse(fs.readFileSync(tracksPath, 'utf-8')) as Array<{ routePath: string }>
    return raw.map((item) => item.routePath)
  } catch {
    return []
  }
}

export default defineConfig({
  base: '/',
  plugins: [vue()],
  resolve: {
    alias: {
      '@': path.resolve(process.cwd(), 'src'),
      '@config': path.resolve(process.cwd(), 'config'),
    },
  },
  ssr: {
    noExternal: ['zeppeli-style', 'reka-ui'],
  },
  ssgOptions: {
    dirStyle: 'nested',
    formatting: 'minify',
    script: 'async',
    includedRoutes() {
      const albumRoutes = ALBUMS.map((album) => `/${album.id}/`)
      const trackRoutes = readGeneratedRoutes()
      return ['/', ...albumRoutes, ...trackRoutes, '/404']
    },
    onFinished() {
      const distDir = path.resolve(process.cwd(), 'dist')
      const nested404 = path.join(distDir, '404', 'index.html')
      const root404 = path.join(distDir, '404.html')
      if (fs.existsSync(nested404)) {
        fs.copyFileSync(nested404, root404)
      }
    },
  },
})
