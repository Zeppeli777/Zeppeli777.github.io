<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import {
  ZpBadge,
  ZpButton,
  ZpDrawer,
  ZpEmptyState,
  ZpPanel,
  ZpProgress,
  ZpSidebar,
} from 'zeppeli-style'
import ArticleLayout from '../components/layouts/ArticleLayout.vue'
import ReportLayout from '../components/layouts/ReportLayout.vue'
import SampleLayout from '../components/layouts/SampleLayout.vue'
import ShowcaseLayout from '../components/layouts/ShowcaseLayout.vue'
import SkillLayout from '../components/layouts/SkillLayout.vue'
import {
  getAlbumTitle,
  getAllBidirectionalLinks,
  getChapterTitle,
  getTrackByParams,
} from '../data/tracks'

const route = useRoute()
const track = computed(() =>
  getTrackByParams(
    String(route.params.album ?? ''),
    String(route.params.chapter ?? ''),
    String(route.params.slug ?? ''),
  ),
)

const activeHeading = ref('')
const tocOpen = ref(false)
const readingProgress = ref(0)
const contentContainer = ref<HTMLElement>()

const sidebarItems = computed(() => {
  if (!track.value) return []
  return track.value.toc.map((item) => ({
    value: item.id,
    label: item.level === 3 ? `· ${item.text}` : item.text,
    href: `#${item.id}`,
  }))
})

const layoutComponent = computed(() => {
  switch (track.value?.frontmatter.layout) {
    case 'report':
      return ReportLayout
    case 'showcase':
      return ShowcaseLayout
    case 'skill':
      return SkillLayout
    case 'sample':
      return SampleLayout
    default:
      return ArticleLayout
  }
})

const links = computed(() =>
  track.value ? getAllBidirectionalLinks(track.value) : { outgoing: [], incoming: [] },
)

const hasRelated = computed(
  () => links.value.outgoing.length > 0 || links.value.incoming.length > 0,
)

function jumpToHeading(id: string) {
  activeHeading.value = id
  tocOpen.value = false
  const el = document.getElementById(id)
  if (el) {
    el.scrollIntoView({ behavior: 'smooth', block: 'start' })
    el.focus({ preventScroll: true })
  }
}

function updateScrollProgress() {
  const el = contentContainer.value
  if (!el) return
  const rect = el.getBoundingClientRect()
  const total = Math.max(1, el.offsetHeight - window.innerHeight * 0.6)
  const passed = Math.max(0, -rect.top + 120)
  readingProgress.value = Math.min(100, Math.max(0, Math.round((passed / total) * 100)))

  const items = track.value?.toc ?? []
  let currentId = items[0]?.id ?? ''
  for (const item of items) {
    const headingEl = document.getElementById(item.id)
    if (headingEl && headingEl.getBoundingClientRect().top <= 140) {
      currentId = item.id
    }
  }
  if (currentId) activeHeading.value = currentId
}

async function handleProseClick(event: MouseEvent) {
  const button = (event.target as HTMLElement | null)?.closest<HTMLButtonElement>(
    'button[data-copy-code="true"]',
  )
  if (!button) return
  const code = button.getAttribute('data-code') ?? ''
  const block = button.closest('.zp-code-block')
  const feedback = block?.querySelector<HTMLElement>('.zp-copy-feedback')
  try {
    await navigator.clipboard.writeText(code)
    if (feedback) feedback.textContent = '已复制代码'
  } catch {
    if (feedback) feedback.textContent = '复制受限，请手动选择复制'
  }
  if (feedback) {
    window.setTimeout(() => {
      feedback.textContent = ''
    }, 2600)
  }
}

watch(
  () => track.value?.id,
  () => {
    activeHeading.value = track.value?.toc[0]?.id ?? ''
    readingProgress.value = 0
  },
  { immediate: true },
)

onMounted(() => {
  updateScrollProgress()
  window.addEventListener('scroll', updateScrollProgress, { passive: true })
})

onBeforeUnmount(() => {
  window.removeEventListener('scroll', updateScrollProgress)
})
</script>

<template>
  <main v-if="track" class="track-page" @click="handleProseClick">
    <nav class="breadcrumb" aria-label="面包屑">
      <RouterLink to="/">展厅首页</RouterLink>
      <span aria-hidden="true">/</span>
      <RouterLink :to="`/${track.frontmatter.album}/`">
        {{ getAlbumTitle(track.frontmatter.album) }}
      </RouterLink>
      <span aria-hidden="true">/</span>
      <span>{{ getChapterTitle(track.frontmatter.album, track.frontmatter.chapter) }}</span>
    </nav>

    <header class="track-header">
      <div class="track-card-badges">
        <ZpBadge tone="gold" class="zp-badge-brown">{{ getAlbumTitle(track.frontmatter.album) }}</ZpBadge>
        <ZpBadge tone="gold" class="zp-badge-checker">
          {{ getChapterTitle(track.frontmatter.album, track.frontmatter.chapter) }}
        </ZpBadge>
        <ZpBadge v-if="track.frontmatter.authorType === 'agent'" tone="purple">
          Agent: {{ track.frontmatter.authorName }}
        </ZpBadge>
        <ZpBadge v-else tone="green">
          作者: {{ track.frontmatter.authorName }}
        </ZpBadge>
        <ZpBadge v-if="track.frontmatter.reviewer" tone="gold">
          审阅: {{ track.frontmatter.reviewer }}
        </ZpBadge>
        <ZpBadge v-if="track.frontmatter.visibility === 'private-card'" tone="purple" class="zp-badge-ink">
          Private 名片
        </ZpBadge>
      </div>

      <h1>{{ track.frontmatter.title }}</h1>
      <p class="track-summary-lead">{{ track.frontmatter.summary }}</p>

      <div class="track-meta-row">
        <span>发布于 {{ track.frontmatter.createdAt }}</span>
        <span v-if="track.frontmatter.updatedAt">更新于 {{ track.frontmatter.updatedAt }}</span>
        <span>预计阅读 {{ track.readingMinutes }} 分钟</span>
      </div>

      <div class="track-card-tags" style="margin-top: 0.75rem">
        <span v-for="tag in track.frontmatter.tags" :key="tag" class="tag-chip">#{{ tag }}</span>
      </div>
    </header>

    <div v-if="sidebarItems.length > 0" class="track-toc-mobile">
      <ZpDrawer v-model:open="tocOpen" title="曲目目录">
        <template #trigger>
          <ZpButton variant="outline">展开曲目目录 ({{ sidebarItems.length }})</ZpButton>
        </template>
        <div class="zp-menu">
          <a
            v-for="item in sidebarItems"
            :key="item.value"
            :href="item.href"
            @click.prevent="jumpToHeading(item.value)"
          >
            {{ item.label }}
          </a>
        </div>
      </ZpDrawer>
    </div>

    <div class="track-shell">
      <article ref="contentContainer" class="track-main">
        <component :is="layoutComponent" :track="track" />

        <section v-if="hasRelated" class="related-section" aria-labelledby="related-heading">
          <h2 id="related-heading">关联曲目与互相引用</h2>
          <div class="related-grid">
            <ZpPanel v-for="refItem in links.outgoing" :key="`out-${refItem.routePath}`">
              <div class="track-card-badges" style="margin-bottom: 0.45rem">
                <ZpBadge tone="green">关联引用</ZpBadge>
                <span class="album-code">{{ getAlbumTitle(refItem.album) }}</span>
              </div>
              <h3 class="track-card-title">
                <RouterLink :to="refItem.routePath">{{ refItem.title }}</RouterLink>
              </h3>
              <p class="track-card-summary" style="margin-top: 0.35rem">{{ refItem.summary }}</p>
            </ZpPanel>

            <ZpPanel v-for="backItem in links.incoming" :key="`in-${backItem.routePath}`" background="grid">
              <div class="track-card-badges" style="margin-bottom: 0.45rem">
                <ZpBadge tone="purple" class="zp-badge-rust">被此曲目借鉴 / 引用</ZpBadge>
                <span class="album-code">{{ getAlbumTitle(backItem.album) }}</span>
              </div>
              <h3 class="track-card-title">
                <RouterLink :to="backItem.routePath">{{ backItem.title }}</RouterLink>
              </h3>
              <p class="track-card-summary" style="margin-top: 0.35rem">{{ backItem.summary }}</p>
            </ZpPanel>
          </div>
        </section>
      </article>

      <aside class="track-aside" aria-label="阅读辅助栏">
        <ZpPanel>
          <ZpProgress label="阅读进度" :value="readingProgress" />
        </ZpPanel>

        <ZpPanel v-if="sidebarItems.length > 0">
          <ZpSidebar
            v-model="activeHeading"
            label="本篇目录"
            :items="sidebarItems"
          />
        </ZpPanel>
      </aside>
    </div>
  </main>

  <main v-else style="padding: 2.5rem 0">
    <ZpEmptyState title="未找到该曲目" description="该曲目可能尚未发布或路径已变更。">
      <RouterLink to="/" class="zp-action">返回展厅首页</RouterLink>
    </ZpEmptyState>
  </main>
</template>
