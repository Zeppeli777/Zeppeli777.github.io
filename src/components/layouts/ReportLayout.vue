<script setup lang="ts">
import { computed } from 'vue'
import { ZpBadge, ZpPanel, ZpTimeline } from 'zeppeli-style'
import type { RenderedTrack } from '../../../scripts/lib/schema'

const props = defineProps<{
  track: RenderedTrack
}>()

const reportSteps = computed(() => [
  { id: 'task', title: '原任务是什么', detail: '明确本次触发的背景目标与验收范围。', state: 'complete' as const },
  { id: 'work', title: '我做了什么', detail: '记录实际改动文件、结构设计与核心决策。', state: 'complete' as const },
  { id: 'verify', title: '怎么验证的', detail: '列出执行的命令、测试结果与实拍证据。', state: 'complete' as const },
  { id: 'remain', title: '还剩什么', detail: '诚实交代边界、遗留项或下一阶段接力点。', state: 'current' as const },
])
</script>

<template>
  <div>
    <ZpPanel background="grid" style="margin-bottom: 1.5rem">
      <div class="track-card-badges" style="margin-bottom: 0.85rem">
        <ZpBadge tone="purple">Agent: {{ track.frontmatter.authorName }}</ZpBadge>
        <ZpBadge tone="gold">审阅: {{ track.frontmatter.reviewer || '本人' }}</ZpBadge>
        <ZpBadge tone="gold" class="zp-badge-checker">四段式述职报告</ZpBadge>
      </div>
      <ZpTimeline label="Agent 述职结构" :items="reportSteps" />
    </ZpPanel>

    <figure v-if="track.frontmatter.cover" class="track-cover-figure">
      <img :src="track.coverUrl" :alt="track.coverAlt">
      <figcaption>{{ track.coverAlt }}</figcaption>
    </figure>

    <div class="track-prose" v-html="track.html" />
  </div>
</template>
