<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink } from 'vue-router'
import { ZpBadge, ZpIcon, ZpSteelBall3D } from 'zeppeli-style'
import AlbumVinylCard from '../components/AlbumVinylCard.vue'
import TrackCard from '../components/TrackCard.vue'
import { ALBUMS, getLatestTracks, getTracksByAlbum } from '../data/tracks'

const primaryAlbums = computed(() => ALBUMS.filter((a) => a.group === 'primary'))
const crateAlbums = computed(() => ALBUMS.filter((a) => a.group === 'crate'))
const latestTracks = computed(() => getLatestTracks(6))
</script>

<template>
  <main>
    <section class="cover">
      <div class="cover-copy">
        <div class="cover-kicker">
          <ZpBadge tone="gold">GOLDEN SPIN · 个人知识展厅</ZpBadge>
          <i class="checks" aria-hidden="true" />
        </div>
        <h1>Knowledge<br><em>Showcase</em></h1>
        <p>
          以音乐专辑与黑胶封套为序：原始笔记留在本地，跨 Agent 共享轻量索引，经过人工审阅的成品按「4+1」专辑上架展厅。
        </p>
        <div class="cover-actions">
          <RouterLink to="/notes/" class="zp-action">
            进入技术手记 <ZpIcon name="arrow" />
          </RouterLink>
          <RouterLink to="/samples/" class="zp-action zp-action-secondary">
            翻看采样箱 <ZpIcon name="grid" />
          </RouterLink>
        </div>
      </div>

      <div class="plate">
        <svg viewBox="0 0 324 200" class="spiral" aria-hidden="true">
          <path d="M200 0v200m0-76h124m-76 0v76m0-47h76" opacity=".55" />
          <path d="M0 200A200 200 0 0 1 200 0a124 124 0 0 1 124 124 76 76 0 0 1-76 76 47 47 0 0 1-47-47 29 29 0 0 1 29-29" />
        </svg>
        <ZpSteelBall3D :size="360" label="Zeppeli 展厅立体铁球" />
        <span class="rotation-hint" aria-hidden="true">拖动旋转 · 点按掷出回旋</span>
      </div>
    </section>

    <section aria-labelledby="albums-heading">
      <div class="section-head">
        <h2 id="albums-heading">「4+1」专辑唱片架</h2>
        <p>悬停或聚焦封套，唱盘滑出旋转；点开专辑按章节浏览曲目</p>
      </div>

      <div class="album-grid">
        <AlbumVinylCard
          v-for="album in primaryAlbums"
          :key="album.id"
          :album="album"
          :track-count="getTracksByAlbum(album.id).length"
        />
      </div>

      <div class="album-crate-wrap">
        <AlbumVinylCard
          v-for="crate in crateAlbums"
          :key="crate.id"
          :album="crate"
          :track-count="getTracksByAlbum(crate.id).length"
        />
      </div>
    </section>

    <section v-if="latestTracks.length > 0" aria-labelledby="latest-heading">
      <div class="section-head">
        <h2 id="latest-heading">近期上架曲目</h2>
        <p>所有曲目均经脱敏校验与 WebP 媒体预处理</p>
      </div>

      <div class="track-grid">
        <TrackCard
          v-for="track in latestTracks"
          :key="track.id"
          :track="track"
          show-album
        />
      </div>
    </section>
  </main>
</template>
