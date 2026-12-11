# Zeppeli Showcase Gateway (Cloudflare Worker)

Phase 2（V1.1）极薄 API 网关，将 GitHub Fine-grained PAT 收敛在 Cloudflare Worker 服务端，为多端/多 Agent 分配独立可吊销的 Bearer Token：

- `POST /drafts`（需要 `draft:write`）：接收 `multipart/form-data`（`article` + `assets/*`），校验 Frontmatter、四段式述职结构、正则安全边界与图片匹配，通过 GitHub Git Trees API 发起单次原子提交 + PR 至私有草稿仓。
- `GET /notes`（需要 `notes:read`）：按 `album` / `chapter` / `tag` / `q` 检索轻量索引；仅持有 `drafts:read` 的 Agent 才可查询草稿条目。
- `GET /notes/content?path=...`（需要 `notes:read`，读取 `drafts/...` 需额外 `drafts:read`）：按需拉取单篇 `article.md` 原文。

## 部署与 Secret 配置步骤

1. 登录 Cloudflare 并安装依赖：
   ```bash
   cd gateway
   npm install
   npx wrangler login
   ```
2. 为每个接入的 Agent 签发独立凭证（如 Codex、Antigravity 等）：
   ```bash
   npm run mint-token -- --id codex --name Codex --scopes draft:write,notes:read
   ```
3. 写入 Worker Secrets（明文 PAT 与 Token 哈希仅保存在 Cloudflare Secrets）：
   ```bash
   npx wrangler secret put GITHUB_DRAFT_PAT
   npx wrangler secret put AGENT_TOKENS_JSON
   # 若公开仓 Zeppeli777/Zeppeli777.github.io 仍为 Private，可再配置只读 Token：
   # npx wrangler secret put GITHUB_PUBLIC_READ_TOKEN
   ```
4. 部署 Worker 并验证健康检查：
   ```bash
   npm run deploy
   curl https://zeppeli-showcase-gateway.<your-subdomain>.workers.dev/health
   ```

如需吊销某个 Agent 的凭证，只需将该条记录的 `"enabled": false` 更新到 `AGENT_TOKENS_JSON` 并重新执行 `npx wrangler secret put AGENT_TOKENS_JSON` 即可秒级生效。
