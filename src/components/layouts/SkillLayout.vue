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
      <div class="track-card-badges" style="margin-bottom: 0.85rem">
        <ZpBadge tone="gold">装备名片 · Arsenal</ZpBadge>
        <ZpBadge v-if="track.frontmatter.visibility === 'private-card'" tone="purple" class="zp-badge-ink">
          Private · 仅公开名片与边界
        </ZpBadge>
        <ZpBadge v-else tone="green">Public · 开源可用</ZpBadge>
      </div>

      <p
        v-if="track.frontmatter.visibility === 'private-card'"
        style="margin: 0 0 0.85rem; color: var(--zp-text-secondary)"
      >
        该工具属于私有装备，本展厅仅公开用途说明、适用 Agent 与输入输出边界，不包含内部提示词或源码实现。
      </p>

      <div v-if="track.frontmatter.applicableAgents?.length" class="track-card-tags" style="margin-bottom: 0.85rem">
        <span class="album-code" style="margin-right: 0.35rem">适用 Agent：</span>
        <span v-for="agent in track.frontmatter.applicableAgents" :key="agent" class="tag-chip">
          {{ agent }}
        </span>
      </div>

      <div v-if="track.frontmatter.sourceUrl" class="cover-actions">
        <a
          :href="track.frontmatter.sourceUrl"
          target="_blank"
          rel="noopener noreferrer"
          class="zp-action zp-action-gold"
        >
          查看公开文档 / 仓库 <ZpIcon name="external" />
        </a>
      </div>
    </ZpPanel>

    <div class="track-prose" v-html="track.html" />
  </div>
</template>
