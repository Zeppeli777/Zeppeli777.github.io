<script setup lang="ts">
import { RouterLink } from 'vue-router'
import { ZpBadge, ZpPanel } from 'zeppeli-style'
import type { AlbumMeta } from '../../config/albums'

defineProps<{
  album: AlbumMeta
  trackCount: number
  spinning?: boolean
}>()
</script>

<template>
  <RouterLink
    :to="`/${album.id}/`"
    class="album-card"
    :class="{ 'album-card-crate': album.group === 'crate' }"
  >
    <ZpPanel :background="album.group === 'crate' ? 'leather' : 'paper'">
      <div class="album-card-inner">
        <div
          class="vinyl-stage"
          :data-spinning="spinning ? 'true' : undefined"
          :style="{ '--vinyl-accent': album.vinylLabelColor }"
        >
          <div class="vinyl-disc" aria-hidden="true" />
          <div class="vinyl-sleeve">
            <img :src="album.defaultCover" :alt="`${album.title}分区封面`" loading="lazy">
          </div>
        </div>

        <div>
          <div class="album-meta-top">
            <span class="album-code">{{ album.trackNumber }}</span>
            <ZpBadge :tone="album.accentTone" :class="album.badgeClass">{{ album.role }}</ZpBadge>
            <span class="album-code">{{ trackCount }} 篇内容</span>
          </div>

          <h3 class="album-title">
            {{ album.title }}
            <span>{{ album.englishTitle }}</span>
          </h3>

          <p class="album-liner">{{ album.linerNotes }}</p>

          <div class="album-chapters">
            <span v-for="chapter in album.chapters" :key="chapter.id" class="chapter-pill">
              {{ chapter.title }}
            </span>
          </div>
        </div>
      </div>
    </ZpPanel>
  </RouterLink>
</template>
