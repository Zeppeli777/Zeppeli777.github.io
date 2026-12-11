<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink } from 'vue-router'
import { ZpBadge, ZpIcon, ZpPanel } from 'zeppeli-style'
import type { RenderedTrack } from '../../scripts/lib/schema'
import { getAlbumTitle, getChapterTitle } from '../data/tracks'

const props = defineProps<{
  track: RenderedTrack
  showAlbum?: boolean
}>()

const fm = computed(() => props.track.frontmatter)
const displayDate = computed(() => fm.value.updatedAt ?? fm.value.createdAt)
const isPrivateCard = computed(() => fm.value.visibility === 'private-card')
const showCoverThumb = computed(
  () => Boolean(fm.value.cover) || fm.value.layout === 'showcase',
)
</script>

<template>
  <ZpPanel>
    <article class="track-card">
      <RouterLink v-if="showCoverThumb" :to="track.routePath">
        <img
          class="track-card-cover"
          :src="track.coverUrl"
          :alt="track.coverAlt"
          loading="lazy"
        >
      </RouterLink>

      <div class="track-card-badges">
        <ZpBadge v-if="showAlbum" tone="gold" class="zp-badge-brown">
          {{ getAlbumTitle(fm.album) }}
        </ZpBadge>
        <ZpBadge tone="gold" class="zp-badge-checker">{{ getChapterTitle(fm.album, fm.chapter) }}</ZpBadge>
        <ZpBadge v-if="fm.authorType === 'agent'" tone="purple">
          Agent 述职 · {{ fm.authorName }}
        </ZpBadge>
        <ZpBadge v-else tone="green">
          {{ fm.authorName }}
        </ZpBadge>
        <ZpBadge v-if="isPrivateCard" tone="purple" class="zp-badge-ink">Private 名片</ZpBadge>
      </div>

      <h3 class="track-card-title">
        <RouterLink :to="track.routePath">{{ fm.title }}</RouterLink>
      </h3>

      <p class="track-card-summary">{{ fm.summary }}</p>

      <div v-if="fm.layout === 'sample' && fm.sourceUrl" class="track-card-tags">
        <a :href="fm.sourceUrl" target="_blank" rel="noopener noreferrer" class="tag-chip">
          <ZpIcon name="external" />&nbsp;外部原链
        </a>
        <RouterLink
          v-for="refTrack in track.relatedTrackRefs"
          :key="refTrack.routePath"
          :to="refTrack.routePath"
          class="tag-chip"
        >
          关联内容：{{ refTrack.title }}
        </RouterLink>
      </div>

      <div class="track-card-tags">
        <span v-for="tag in fm.tags" :key="tag" class="tag-chip">#{{ tag }}</span>
      </div>

      <footer class="track-card-footer">
        <span>{{ displayDate }} · {{ track.readingMinutes }} 分钟阅读</span>
        <RouterLink :to="track.routePath">阅读全文 →</RouterLink>
      </footer>
    </article>
  </ZpPanel>
</template>
