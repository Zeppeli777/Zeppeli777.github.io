<script setup lang="ts">
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ZpNav, ZpSteelBall } from 'zeppeli-style'

const route = useRoute()
const router = useRouter()

const navLinks = [
  { href: '/', label: '首页', icon: 'home' },
  { href: '/works/', label: '作品集', icon: 'flag' },
  { href: '/arsenal/', label: '装备库', icon: 'grid' },
  { href: '/notes/', label: '技术手记', icon: 'journal' },
  { href: '/off-duty/', label: '场外', icon: 'horseshoe' },
  { href: '/samples/', label: '采样箱', icon: 'search' },
] as const

const currentNav = computed(() => {
  if (route.path === '/') return '/'
  const first = route.path.split('/').filter(Boolean)[0]
  return first ? `/${first}/` : '/'
})

function handleNavClick(event: MouseEvent) {
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) {
    return
  }
  const target = (event.target as HTMLElement | null)?.closest('a')
  if (!target) return
  const href = target.getAttribute('href')
  if (!href || href.startsWith('http') || href.startsWith('#')) return
  event.preventDefault()
  router.push(href)
}
</script>

<template>
  <div class="site-nav-wrap" @click="handleNavClick">
    <div class="site">
      <ZpNav :links="navLinks" :current="currentNav" sticky label="展厅主导航">
        <template #brand>
          <a class="brand" href="/">
            <ZpSteelBall :size="30" label="Zeppeli Showcase" />
            <span>Zeppeli Showcase</span>
          </a>
        </template>
      </ZpNav>
    </div>
  </div>

  <div class="site">
    <slot />

    <footer class="site-footer">
      <div>
        <strong>Zeppeli Showcase</strong> · 个人知识展厅（三层分离 · 4+1 专辑体系）
      </div>
      <div class="site-footer-links">
        <a href="/index.json" target="_blank" rel="noopener noreferrer">index.json 轻量索引</a>
        <a href="https://github.com/Zeppeli777/Zeppeli-Style" target="_blank" rel="noopener noreferrer">
          Zeppeli-Style 设计语言
        </a>
      </div>
    </footer>
  </div>
</template>
