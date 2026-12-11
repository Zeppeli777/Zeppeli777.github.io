import type { RouteRecordRaw } from 'vue-router'
import { ALBUMS } from '../config/albums'
import AlbumView from './views/AlbumView.vue'
import HomeView from './views/HomeView.vue'
import NotFoundView from './views/NotFoundView.vue'
import TrackView from './views/TrackView.vue'

export const routes: RouteRecordRaw[] = [
  {
    path: '/',
    name: 'home',
    component: HomeView,
    meta: { title: 'Zeppeli Showcase · 个人知识展厅' },
  },
  {
    path: `/:album(${ALBUMS.map((a) => a.id).join('|')})/`,
    name: 'album',
    component: AlbumView,
  },
  {
    path: `/:album(${ALBUMS.map((a) => a.id).join('|')})`,
    redirect: (to) => `/${String(to.params.album)}/`,
  },
  {
    path: `/:album(${ALBUMS.map((a) => a.id).join('|')})/:chapter/:slug/`,
    name: 'track',
    component: TrackView,
  },
  {
    path: `/:album(${ALBUMS.map((a) => a.id).join('|')})/:chapter/:slug`,
    redirect: (to) => `/${String(to.params.album)}/${String(to.params.chapter)}/${String(to.params.slug)}/`,
  },
  {
    path: '/404',
    name: 'not-found',
    component: NotFoundView,
    meta: { title: '404 · Zeppeli Showcase' },
  },
  {
    path: '/:pathMatch(.*)*',
    name: 'catch-all',
    component: NotFoundView,
    meta: { title: '404 · Zeppeli Showcase' },
  },
]
