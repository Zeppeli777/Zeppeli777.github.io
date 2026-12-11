<script setup lang="ts">
import { ZpBadge, ZpIcon, ZpPanel } from 'zeppeli-style'
import type { RenderedTrack } from '../../../scripts/lib/schema'

defineProps<{
  track: RenderedTrack
}>()
</script>

<template>
  <div>
    <ZpPanel background="grid" style="margin-bottom: 1.65rem">
      <div class="track-card-badges" style="margin-bottom: 0.75rem">
        <ZpBadge tone="purple" class="zp-badge-rust">采样箱 · Sample Crate</ZpBadge>
        <ZpBadge tone="gold" class="zp-badge-checker">轻量灵感卡片</ZpBadge>
      </div>

      <p style="margin: 0 0 1rem; font-size: 1.02rem; color: var(--zp-text-primary)">
        <strong>收藏理由：</strong>{{ track.frontmatter.summary }}
      </p>

      <div v-if="track.frontmatter.sourceUrl" class="cover-actions">
        <a
          :href="track.frontmatter.sourceUrl"
          target="_blank"
          rel="noopener noreferrer"
          class="zp-action"
        >
          前往原始出处 <ZpIcon name="external" />
        </a>
      </div>
    </ZpPanel>

    <figure v-if="track.frontmatter.cover" class="track-cover-figure">
      <img :src="track.coverUrl" :alt="track.coverAlt">
      <figcaption>{{ track.coverAlt }}</figcaption>
    </figure>

    <div class="track-prose" v-html="track.html" />
  </div>
</template>
