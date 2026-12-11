<script setup lang="ts">
import { RouterLink } from 'vue-router'
import { ZpEmptyState } from 'zeppeli-style'
</script>

<template>
  <main style="padding: 3rem 0">
    <ZpEmptyState
      title="404 · 未找到对应唱片或曲目"
      description="这条路径尚未收录公开曲目，请回到展厅首页重新挑一张专辑。"
    >
      <RouterLink to="/" class="zp-action">回到展厅首页</RouterLink>
    </ZpEmptyState>
  </main>
</template>
