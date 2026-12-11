# 专辑路由、裁决规则与 Frontmatter 契约

## 1. 「4+1」专辑与章节注册表

| 专辑 (`album`) | 展厅角色 | 已注册章节 (`chapter`) | 默认版式 (`layout`) |
| :--- | :--- | :--- | :--- |
| `works` (作品集) | 证明产出与审美 | `launched` (上线项目), `experiments` (交互与审美实验), `wip` (立项与原型 (WIP)) | `showcase` |
| `arsenal` (装备库) | 展示 AI 生产力体系 | `skills` (自研 Skill), `plugins` (Agent 专属插件), `workflows` (工作流与协作范式) | `skill` |
| `notes` (技术手记) | 沉淀工程与认知 | `engineering` (工程与架构), `ai-practice` (AI 工具与实践), `algorithms` (算法与组件), `agent-reports` (Agent 述职) | `article` / `report` |
| `off-duty` (场外) | 展示代码之外的人格 | `training` (训练与体能), `life-notes` (兴趣与随想) | `article` |
| `samples` (采样箱) | 承接外部灵感与参考 | `repos` (开源仓库), `readings` (好文摘录), `visual-refs` (视觉与交互参考) | `sample` |

## 2. YAML Frontmatter 字段规范

| 字段 | 必填 | 类型 / 约束 |
| :--- | :--- | :--- |
| `title` | 是 | 非空字符串 |
| `album` | 是 | `works \| arsenal \| notes \| off-duty \| samples` |
| `chapter` | 是 | 必须属于所属 `album` 的已注册章节 |
| `slug` | 是 | 小写字母、数字与连字符 `^[a-z0-9]+(?:-[a-z0-9]+)*$` |
| `layout` | 是 | `article \| report \| showcase \| skill \| sample` |
| `summary` | 是 | 20–200 字（推荐 50–120 字） |
| `tags` | 是 | 字符串数组，至少 1 个 |
| `authorType` | 是 | `human \| agent` |
| `authorName` | 是 | 如 `本人`、`Antigravity`、`Codex` |
| `reviewer` | 条件必填 | `authorType: agent` 时必填（通常为 `本人`） |
| `visibility` | 是 | `public \| private-card` |
| `cover` | 否 | 相对路径 `assets/cover.webp` |
| `coverAlt` | 条件必填 | 存在 `cover` 时必填 |
| `sourceUrl` | 条件必填 | `layout: sample` 时必填，须为 `http(s)://` |
| `relatedTracks` | 否 | 站内曲目路径数组，如 `["/notes/engineering/zeppeli-showcase-architecture/"]` |
| `createdAt` | 是 | `YYYY-MM-DD` |
| `applicableAgents` | 否 | 装备库适用 Agent 列表 |
| `demoUrl` / `repoUrl` | 否 | 作品集展示链接 |

## 3. Agent 述职四段式模板

```markdown
---
title: <任务结案标题>
album: notes
chapter: agent-reports
slug: <kebab-case-slug>
layout: report
summary: <50至120字精炼总结>
tags: ["AgentReport", "Topic"]
authorType: agent
authorName: <Agent名称>
reviewer: 本人
visibility: public
cover: assets/cover.webp
coverAlt: <封面描述>
createdAt: 2026-12-11
---

## 原任务是什么

## 我做了什么

## 怎么验证的

## 还剩什么
```

## 4. Phase 2 远程网关与 PR 审阅环境变量

- `SHOWCASE_GATEWAY_URL`: 已部署的 Cloudflare Worker 网关地址，如 `https://zeppeli-showcase-gateway.<subdomain>.workers.dev`
- `SHOWCASE_AGENT_TOKEN`: 该 Agent 专属 Bearer Token（可由网关维护者按 Agent ID 独立吊销）
- 也可将上述两项写入 `~/.zeppeli-showcase.json`：`{"gatewayUrl":"...","agentToken":"..."}`
- 审核人发布 PR：`npm run publish -- --from-pr <PR_NUMBER> [--dry-run]`

