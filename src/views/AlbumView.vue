<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute, RouterLink } from 'vue-router'
import { ZpBadge, ZpButton, ZpEmptyState, ZpPanel, ZpTabs, ZpTextField } from 'zeppeli-style'
import type { AlbumId } from '../../config/albums'
import TrackCard from '../components/TrackCard.vue'
import { ALBUMS, getTracksByAlbum } from '../data/tracks'

const route = useRoute()

const album = computed(() => {
  const albumParam = String(route.params.album ?? '') as AlbumId
  return ALBUMS.find((item) => item.id === albumParam)
})

const albumTracks = computed(() => {
  if (!album.value) return []
  return getTracksByAlbum(album.value.id)
})

const activeChapter = ref('all')
const searchQuery = ref('')
const selectedTag = ref('')

watch(
  () => route.params.album,
  () => {
    activeChapter.value = 'all'
    searchQuery.value = ''
    selectedTag.value = ''
  },
)

const chapterTabs = computed(() => {
  if (!album.value) return []
  return [
    { value: 'all', label: `全部 (${albumTracks.value.length})` },
    ...album.value.chapters.map((ch) => {
      const count = albumTracks.value.filter((t) => t.frontmatter.chapter === ch.id).length
      return { value: ch.id, label: `${ch.title} (${count})` }
    }),
  ]
})

const availableTags = computed(() => {
  const tagSet = new Set<string>()
  for (const track of albumTracks.value) {
    for (const tag of track.frontmatter.tags) {
      tagSet.add(tag)
    }
  }
  return Array.from(tagSet).sort()
})

function filteredTracksForChapter(chapterId: string) {
  const q = searchQuery.value.trim().toLowerCase()
  return albumTracks.value.filter((track) => {
    if (chapterId !== 'all' && track.frontmatter.chapter !== chapterId) return false
    if (selectedTag.value && !track.frontmatter.tags.includes(selectedTag.value)) return false
    if (q) {
      const hay = `${track.frontmatter.title} ${track.frontmatter.summary} ${track.frontmatter.tags.join(' ')} ${track.frontmatter.authorName}`.toLowerCase()
      if (!hay.includes(q)) return false
    }
    return true
  })
}

function toggleTag(tag: string) {
  selectedTag.value = selectedTag.value === tag ? '' : tag
}

function resetFilters() {
  activeChapter.value = 'all'
  searchQuery.value = ''
  selectedTag.value = ''
}
</script>

<template>
  <main v-if="album">
    <nav class="breadcrumb" aria-label="面包屑">
      <RouterLink to="/">展厅首页</RouterLink>
      <span aria-hidden="true">/</span>
      <span>{{ album.title }} ({{ album.englishTitle }})</span>
    </nav>

    <section class="album-hero">
      <ZpPanel background="grid">
        <div class="album-hero-grid">
          <div class="vinyl-stage" data-spinning="true" :style="{ '--vinyl-accent': album.vinylLabelColor }">
            <div class="vinyl-disc" aria-hidden="true" />
            <div class="vinyl-sleeve">
              <img :src="album.defaultCover" :alt="`${album.title}专辑封套`">
            </div>
          </div>

          <div>
            <div class="album-meta-top">
              <span class="album-code">{{ album.trackNumber }}</span>
              <ZpBadge :tone="album.accentTone" :class="album.badgeClass">{{ album.role }}</ZpBadge>
              <span class="album-code">共 {{ albumTracks.length }} 首曲目</span>
            </div>
            <h1>{{ album.title }} · {{ album.englishTitle }}</h1>
            <p class="album-liner">{{ album.linerNotes }}</p>
          </div>
        </div>
      </ZpPanel>
    </section>

    <div class="album-filter-bar">
      <ZpTextField
        v-model="searchQuery"
        label="按标题、摘要或作者筛选"
        type="search"
        placeholder="输入关键词..."
      />

      <div v-if="availableTags.length > 0" class="filter-tag-row" aria-label="标签筛选">
        <span class="album-code">标签：</span>
        <button
          v-for="tag in availableTags"
          :key="tag"
          type="button"
          class="tag-chip tag-chip-btn"
          :aria-pressed="selectedTag === tag"
          @click="toggleTag(tag)"
        >
          #{{ tag }}
        </button>
      </div>
    </div>

    <ZpTabs v-model="activeChapter" :label="`${album.title}章节切换`" :items="chapterTabs">
      <template v-for="tab in chapterTabs" :key="tab.value" #[tab.value]>
        <div v-if="filteredTracksForChapter(tab.value).length > 0" class="track-grid">
          <TrackCard
            v-for="track in filteredTracksForChapter(tab.value)"
            :key="track.id"
            :track="track"
          />
        </div>

        <ZpEmptyState
          v-else
          title="这一轨暂时还没有收录曲目"
          :description="searchQuery || selectedTag ? '没有符合当前搜索或标签条件的曲目。' : '可通过全局 Skill 或 submit CLI 投递首篇草稿，审核后即可上架。'"
        >
          <ZpButton v-if="searchQuery || selectedTag || activeChapter !== 'all'" variant="outline" @click="resetFilters">
            清除筛选条件
          </ZpButton>
          <RouterLink v-else to="/" class="zp-action zp-action-secondary">返回展厅首页</RouterLink>
        </ZpEmptyState>
      </template>
    </ZpTabs>
  </main>

  <main v-else style="padding: 2.5rem 0">
    <ZpEmptyState title="未找到该专辑" description="请从首页「4+1」唱片架重新选择专辑。">
      <RouterLink to="/" class="zp-action">返回展厅首页</RouterLink>
    </ZpEmptyState>
  </main>
</template>
