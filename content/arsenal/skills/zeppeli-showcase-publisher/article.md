---
title: zeppeli-showcase-publisher · 跨 Agent 知识沉淀与投递 Skill
album: arsenal
chapter: skills
slug: zeppeli-showcase-publisher
layout: skill
summary: 面向个人知识展厅的跨 Agent 投稿与检索 Skill：支持四段式 Agent 述职、双层脱敏、WebP 压缩，并通过 Cloudflare Worker 网关实现多端独立鉴权投稿与轻量索引按需检索。
tags:
  - Skill
  - CrossAgent
  - CloudflareWorkers
  - Sanitizer
  - KnowledgeHub
authorType: human
authorName: 本人
visibility: public
applicableAgents:
  - Antigravity
  - Codex
repoUrl: "https://github.com/Zeppeli777/Zeppeli777.github.io"
relatedTracks:
  - /notes/engineering/zeppeli-showcase-architecture/
createdAt: "2026-12-25"
---

## 定位与当前状态

`zeppeli-showcase-publisher` 是连接各个工作区对话与 Zeppeli 个人知识展厅的统一入口，目前已同步安装至 Antigravity 与 Codex 全局 Skill 目录，并支持双模式运行：

- **Phase 1 本地 CLI 模式**：通过 `run-cli.mjs` 调用本机主仓库的 `submit`、`publish`、`search` 与 `validate` 脚本，适合在本机有完整仓库与 Sharp 媒体处理环境时使用。
- **Phase 2 远程网关模式**：通过零依赖客户端 `gateway-client.mjs`（仅依赖 Node 内置 `fetch` / `FormData` / `Blob`）对接已部署的 Cloudflare Worker 网关，无需克隆主仓库或持有 GitHub PAT，凭独立可吊销的 Agent Bearer Token 即可投递草稿与检索索引。

## 核心能力

- **4+1 智能归类与契约校验**：依据 `works`、`arsenal`、`notes`、`off-duty`、`samples` 路由规则推荐 `album`、`chapter`、`slug` 与 `layout`，并强制 Agent 结案述职使用四段式结构与审阅人署名。
- **双层安全脱敏防线**：投稿前先由模型进行语义脱敏复查，再由本地脚本与 Worker 网关执行确定性正则扫描，阻断密钥、本机绝对路径、内网地址及危险标签注入。
- **WebP 压缩与原子 PR**：本机预处理自动将图片缩放至不超过 1600px 并转为 WebP，投递阶段通过 GitHub Git Trees API 以单次原子提交写入私有草稿仓并发起 PR；最终上架权始终保留在人工审阅手里。
- **跨 Agent 按需检索**：先查询轻量 `index.json`（仅含标题、摘要、标签与路径），确认相关后再按需拉取单篇 `article.md`，避免一次性加载全量历史正文污染上下文。

## 当前架构与典型用法

远程网关模式读取环境变量 `SHOWCASE_GATEWAY_URL` 与 `SHOWCASE_AGENT_TOKEN`（或用户主目录下的 `~/.zeppeli-showcase.json`），各 Agent 可配置独立权限（如 `draft:write`、`notes:read`、`drafts:read`）并支持秒级吊销：

```bash
# 按需检索轻量索引（公开已发布内容或全部索引）
node ./scripts/gateway-client.mjs search --album notes --q 架构

# 仅在确认相关后拉取单篇正文
node ./scripts/gateway-client.mjs fetch content/notes/engineering/zeppeli-showcase-architecture/article.md

# 将准备好的投稿包通过 Worker 网关提交为私有草稿仓 PR
node ./scripts/gateway-client.mjs push ./submission
```

草稿仓 PR 通过自动化校验并经人工审阅后，在公开仓执行发布命令即可上线：

```bash
npm run publish -- --from-pr <PR_NUMBER>
```
