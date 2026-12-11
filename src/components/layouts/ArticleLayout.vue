<script setup lang="ts">
import type { RenderedTrack } from '../../../scripts/lib/schema'

defineProps<{
  track: RenderedTrack
}>()
</script>

<template>
  <div>
    <figure v-if="track.frontmatter.cover" class="track-cover-figure">
      <img :src="track.coverUrl" :alt="track.coverAlt">
      <figcaption>{{ track.coverAlt }}</figcaption>
    </figure>

    <div class="track-prose" v-html="track.html" />
  </div>
</template>
