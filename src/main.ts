import { ViteSSG } from 'vite-ssg'
import { getAlbum } from '../config/albums'
import App from './App.vue'
import { getTrackByParams } from './data/tracks'
import { routes } from './router'
import './styles/showcase.css'

export const createApp = ViteSSG(
  App,
  {
    routes,
    scrollBehavior(to, _from, savedPosition) {
      if (savedPosition) return savedPosition
      if (to.hash) return { el: to.hash, behavior: 'smooth' }
      return { top: 0 }
    },
  },
  ({ router, isClient }) => {
    if (!isClient) return
    router.afterEach((to) => {
      if (to.name === 'track') {
        const track = getTrackByParams(
          String(to.params.album ?? ''),
          String(to.params.chapter ?? ''),
          String(to.params.slug ?? ''),
        )
        document.title = track
          ? `${track.frontmatter.title} · Zeppeli Showcase`
          : 'Zeppeli Showcase'
        return
      }
      if (to.name === 'album') {
        const album = getAlbum(String(to.params.album ?? ''))
        document.title = album
          ? `${album.title} (${album.englishTitle}) · Zeppeli Showcase`
          : 'Zeppeli Showcase'
        return
      }
      document.title = (to.meta?.title as string) || 'Zeppeli Showcase · 个人知识展厅'
    })
  },
)
