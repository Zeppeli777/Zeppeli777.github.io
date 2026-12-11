---
name: zeppeli-showcase-publisher
description: >-
  Draft, classify, sanitize, compress media, and submit knowledge tracks (engineering notes,
  four-section Agent reports, portfolio works, skill cards, and external samples) to the
  Zeppeli personal knowledge showcase, or retrieve existing experience on demand via the
  lightweight index.json without loading full history into context. Use whenever the user asks
  to archive session takeaways, submit an Agent debrief/report, save a useful link/repo to
  Samples, or search past project notes/reports.
---

# Zeppeli Showcase Publisher

以「4+1」音乐专辑模型与三层分离架构沉淀知识：本地原料留在会话中，跨 Agent 只读轻量 `index.json`，Agent 仅拥有草稿投递权，绝不直接改写或推送公开站点主分支。

## 一、投稿与归档工作流

### 1. 起草与格式化（Draft & Format）
- 从当前会话提取经验，或整理用户口述/本地 Markdown 笔记。
- **Agent 述职强制规则**：当整理 Agent 结案报告时，必须设置：
  - `album: notes`, `chapter: agent-reports`, `layout: report`
  - `authorType: agent`, `authorName: <当前 Agent 名称>`, `reviewer: 本人`
  - 正文必须严格包含以下四个二级标题：
    1. `## 原任务是什么`
    2. `## 我做了什么`
    3. `## 怎么验证的`
    4. `## 还剩什么`
- **安全渲染边界**：正文只允许标准 Markdown（标题、列表、表格、围栏代码块、引用、链接、图片），严禁原生 `<script>` / `<iframe>` / 内联 `on*=` 事件 / `javascript:` 协议 / MDX `import`/`export`。

### 2. 智能归类裁决（Classification）
按照 [routing-and-schema.md](./references/routing-and-schema.md) 的「4+1」专辑表与 4 条裁决规则推荐元数据，并在提交前向用户确认 `album`、`chapter`、`slug`、`tags` 与 `summary`（50–120 字）：
1. **成品 vs 踩坑**：项目全貌/视觉审美 → `works`；单一技术难点/排查过程 → `notes`（通过 `relatedTracks` 互链）。
2. **工具本体 vs 开发复盘**：Skill/插件功能名片 → `arsenal`（私有工具设 `visibility: private-card`，严禁包含源码）；开发调优踩坑 → `notes`。
3. **本人创作 vs Agent 述职**：Agent 结案报告固定入 `notes/agent-reports`。
4. **外部素材**：未经深度消化的外链/仓库/设计参考一律先入 `samples`，说明 2–3 句收藏理由并可选关联 `relatedTracks`。

### 3. 语义脱敏校验（第二层防线，人工+模型复查）
在组装投稿包后、调用脚本前，逐项自检：
- 是否包含未公开的业务名称、真实客户/同学姓名、私有仓库内部实现细节？
- 是否残留本机用户路径、内网域名/IP、测试账号或真实 API Key / Token？
- 若属于 `visibility: private-card` 的私有 Skill，是否已移除源码、内部提示词和私密脚本？

### 4. 标准投稿包打包与 CLI 投递（支持 Phase 1 本地 CLI 与 Phase 2 远程网关）
在临时目录（不要污染业务项目仓库）按如下结构写入投稿包：
```text
submission/
├── article.md
└── assets/              # 可选；封面与正文截图先放入此处
    ├── cover.png        # 本机有主仓库时自动压缩转为 cover.webp
    └── result-01.png
```

根据当前机器环境二选一投递：

- **模式 A（Phase 2 远程 Cloudflare Worker 网关，无需本地克隆仓库）**：
  配置环境变量 `SHOWCASE_GATEWAY_URL` 与 `SHOWCASE_AGENT_TOKEN`（或 `~/.zeppeli-showcase.json`），直接运行零依赖客户端：
  - `node ./scripts/gateway-client.mjs push <submissionDir> [--overwrite]`
  （若本机恰好有主仓库，也可先运行 `node ./scripts/run-cli.mjs submit prepare <submissionDir>` 完成 WebP 压缩后再 `push`）

- **模式 B（Phase 1 本机主仓库 CLI）**：
  - 预处理（转 WebP ≤1600px、正则脱敏扫描、Zod Schema 校验）：
    `node ./scripts/run-cli.mjs submit prepare <submissionDir>`
  - 投递草稿（自动优先走 `SHOWCASE_GATEWAY_URL`，否则走 `DRAFT_REPO`+`DRAFT_GITHUB_PAT` 原子 PR 或 `--local-draft-dir .drafts-local`）：
    `node ./scripts/run-cli.mjs submit push <submissionDir>`

### 5. 人工审阅与上线（仅限本人在公开仓执行）
审核私有草稿仓 PR 无误后，在 `Zeppeli777.github.io` 仓库执行：
`npm run publish -- --from-pr <PR_NUMBER>`

## 二、跨 Agent 按需检索工作流（Retrieve on Demand）

**严禁一次性加载全量历史文章。** 需要查找过往踩坑、架构设计或 Agent 述职时：
1. 先查询轻量索引（仅返回标题、摘要、标签与 `contentPath`）：
   - 远程网关模式：`node ./scripts/gateway-client.mjs search --q <关键词> [--album notes] [--tag <标签>]`
   - 本地仓库模式：`node ./scripts/run-cli.mjs search:index --q <关键词> [--album notes] [--tag <标签>]`
2. 根据摘要判断是否相关；**仅当用户或当前任务明确需要某篇详情时**，才按 `contentPath` 拉取对应 `article.md` 原文：
   - 远程网关模式：`node ./scripts/gateway-client.mjs fetch <contentPath>`
   - 本地仓库模式：`node ./scripts/run-cli.mjs search:index --fetch <contentPath>`
