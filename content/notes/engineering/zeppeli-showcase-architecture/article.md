---
title: 个人知识展厅的三层分离架构与 Zeppeli 视觉体系落地
album: notes
chapter: engineering
slug: zeppeli-showcase-architecture
layout: article
summary: 本文记录个人知识展厅「原料、索引、展厅」三层分离架构，以及基于 Zeppeli-Style 搭建纯静态黑胶专辑展示站点的核心设计决策。
tags:
  - Architecture
  - ZeppeliStyle
  - SSG
  - KnowledgeHub
authorType: human
authorName: 本人
visibility: public
createdAt: "2026-12-11"
---

## 为什么要做三层分离

日常工程实践中，未整理笔记、课程片段与多 Agent 对话分散在不同终端与工作区里。如果把所有历史记忆一次性塞进对话上下文，不仅会造成严重的 Token 噪声，也会让跨设备协作变得笨重。

因此，展厅在设计之初确立了三条克制边界：

1. **原料留在本地**：过程性聊天记录与草稿碎片不直接进入公开站点历史。
2. **跨 Agent 共享极轻量索引**：根目录只维护 `index.json`，仅包含标题、摘要、标签与路径，绝不内嵌全文。
3. **公开展厅只收成品**：公开仓通过 GitHub Actions 预渲染为纯静态页面，每一首曲目都经过脱敏扫描与人工审阅。

> 先收敛数据边界，再谈展示质感。让 Agent 拥有低摩擦的草稿投递权，而把最终上架权稳稳留在人工审阅手里。

## 信息架构：4+1 黑胶专辑隐喻

全站采用自顶向下的音乐专辑隐喻：**专辑（领域）→ 章节（专辑内分组）→ 曲目（单篇内容）**。

| 专辑 | 路由标识 | 展厅角色 | 典型内容形态 |
| :--- | :--- | :--- | :--- |
| 作品集 | `works` | 证明产出与审美 | 视觉优先展示页、Demo 与设计思路 |
| 装备库 | `arsenal` | 展示 AI 生产力体系 | 公开或 `Private` 名片，绝不泄露私有源码 |
| 技术手记 | `notes` | 沉淀工程与认知 | 工程复盘与四段式 Agent 述职 |
| 场外 | `off-duty` | 展示代码之外的人格 | 训练记录、里程碑与随想 |
| 采样箱 | `samples` | 承接外部灵感与参考 | 原链 + 2 至 3 句理由 + 关联曲目 |

## Frontmatter 契约与安全渲染边界

投稿端只需声明逻辑归属（`album`、`chapter`、`slug`），由构建脚本自动映射到 `/{album}/{chapter}/{slug}/` 静态路径。

```ts
export function normalizeTrackPath(rawPath: string): string {
  const trimmed = rawPath.trim().replace(/\\/g, '/')
  const withLeading = trimmed.startsWith('/') ? trimmed : `/${trimmed}`
  return withLeading.endsWith('/') ? withLeading : `${withLeading}/`
}
```

在渲染层，`markdown-it` 强制关闭 `html: false`，并在提交与构建两处执行确定性正则扫描，拦截密钥、内网 IP、本机用户路径以及原生 `<script>` / MDX 注入，确保公开站点始终处于安全、安静、可读的静态边界之内。
