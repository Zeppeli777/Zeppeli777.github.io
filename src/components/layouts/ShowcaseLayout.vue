<script setup lang="ts">
import { ZpBadge, ZpIcon, ZpPanel } from 'zeppeli-style'
import type { RenderedTrack } from '../../../scripts/lib/schema'

defineProps<{
  track: RenderedTrack
}>()
</script>

<template>
  <div>
    <figure class="track-cover-figure">
      <img :src="track.coverUrl" :alt="track.coverAlt">
      <figcaption>{{ track.coverAlt }}</figcaption>
    </figure>

    <ZpPanel
      v-if="track.frontmatter.demoUrl || track.frontmatter.repoUrl || track.frontmatter.sourceUrl"
      background="grid"
      style="margin-bottom: 1.65rem"
    >
      <div class="track-card-badges" style="margin-bottom: 0.75rem">
        <ZpBadge tone="green">Showcase 作品展示</ZpBadge>
      </div>
      <div class="cover-actions">
        <a
          v-if="track.frontmatter.demoUrl || track.frontmatter.sourceUrl"
          :href="track.frontmatter.demoUrl || track.frontmatter.sourceUrl"
          target="_blank"
          rel="noopener noreferrer"
          class="zp-action"
        >
          打开在线演示 <ZpIcon name="external" />
        </a>
        <a
          v-if="track.frontmatter.repoUrl"
          :href="track.frontmatter.repoUrl"
          target="_blank"
          rel="noopener noreferrer"
          class="zp-action zp-action-secondary"
        >
          查看源码仓库 <ZpIcon name="external" />
        </a>
      </div>
    </ZpPanel>

    <div class="track-prose" v-html="track.html" />
  </div>
</template>
