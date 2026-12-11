# Zeppeli Showcase · 个人知识展厅

以 GitHub Pages 静态站点为公开展厅、以私有草稿仓（`Zeppeli777/zeppeli-showcase-drafts`）与轻量索引 `index.json` 为记忆层、以 Cloudflare Worker 网关与全局 Skill 为多端/多 Agent 统一入口的个人知识沉淀与展示系统。前端风格基于 [Zeppeli-Style](https://github.com/Zeppeli777/Zeppeli-Style)。

线上展厅：https://zeppeli777.github.io/

## 信息架构（「4+1」专辑模型）

- `works`（作品集）：上线项目 / 交互与审美实验 / 立项与原型 (WIP)
- `arsenal`（装备库）：自研 Skill / Agent 专属插件 / 工作流与协作范式
- `notes`（技术手记）：工程与架构 / AI 工具与实践 / 算法与组件 / Agent 述职
- `off-duty`（场外）：训练与体能 / 兴趣与随想
- `samples`（采样箱）：开源仓库 / 好文摘录 / 视觉与交互参考

## 常用命令

```bash
npm install
npm run validate        # 校验 Frontmatter、图片与双层脱敏规则
npm run build:content   # 编译 Markdown、生成 tracks.json 与 public/index.json
npm run dev             # 启动本地开发服务器
npm run build           # 全量校验 + 类型检查 + vite-ssg 静态预渲染
npm run preview         # 本地预览 dist/
npm test                # 运行 Vitest 自动化测试
```

## 投稿、审核发布与跨 Agent 检索

```bash
# 1. 预处理投稿包（图片转 WebP + 正则脱敏 + Frontmatter 校验）
npm run submit -- prepare <submissionDir>

# 2. 投递至本地模拟草稿仓、私有草稿仓 PR 或 Phase 2 Cloudflare Worker 网关
npm run submit -- push <submissionDir> --local-draft-dir .drafts-local
npm run submit -- push <submissionDir> --repo Zeppeli777/zeppeli-showcase-drafts
npm run submit -- push <submissionDir> --gateway https://<worker>.workers.dev

# 3. 人工审阅通过后，直接从草稿仓 PR 或本地目录发布至 content/ 并刷新公开索引
npm run publish -- --from-pr <PR_NUMBER> [--dry-run]
npm run publish -- <approvedTrackDir>

# 4. 跨 Agent 按需检索轻量索引（支持本地 index.json 或远程 Worker 网关，绝不一次性拉全量正文）
npm run search:index -- --album notes --q 架构
npm run search:index -- --fetch content/notes/engineering/zeppeli-showcase-architecture/article.md

# 5. 安装全局 Skill 至 Antigravity 与 Codex
npm run install:skills
```

## Phase 2 Cloudflare Worker 网关 (`gateway/`)

`gateway/` 目录提供极薄 API 网关（`POST /drafts` + `GET /notes` + `GET /notes/content`），将 GitHub 写权限收敛在 Worker 服务端，并为每个 Agent 签发可独立吊销的 SHA-256 Bearer Token。部署与 Secret 配置见 [gateway/README.md](gateway/README.md)。
