# climbing-bff

岩伴 2.0 的 Go 后端 BFF，负责：

- `POST /api/llm/chat`：代理 OpenAI 兼容模型请求，**LLM API Key 只保存在服务端环境变量**
- `POST /api/search`：联网搜索代理，默认适配博查 Bocha Web Search，预留 SearchProvider 接口
- `POST /api/link/extract`：解析小红书/抖音等公开链接，失败时返回 `needsPaste` 让用户粘贴文案
- `GET  /api/feed/v2-videos?date=YYYY-MM-DD`：每日 V2 攀岩视频推荐，B 站公开搜索 + 兜底搜索入口

## 本地运行

```bash
cd server
cp .env.example .env   # 或直接 export 环境变量
go test ./...
go run ./cmd/server
```

默认监听 `:8080`。本地没有搜索 Key 时可用 `SEARCH_PROVIDER=mock` 跑通链路：

```bash
SEARCH_PROVIDER=mock go run ./cmd/server
```

## 环境变量

| 变量 | 说明 |
|---|---|
| `PORT` | 监听端口，默认 8080 |
| `CORS_ORIGINS` | 允许的 H5 Origin，多个用逗号分隔；生产改成 GitHub Pages / 静态站点域名 |
| `SEARCH_PROVIDER` | `bocha` 或 `mock` |
| `SEARCH_API_KEY` | 博查 API Key（只放服务端） |
| `SEARCH_BASE_URL` | 博查接口地址，默认 `https://api.bochaai.com/v1/web-search` |
| `MAX_SEARCH_PER_DAY` | 单设备每日搜索次数上限，默认 20 |
| `DAILY_SEARCH_BUDGET_RMB` | 单设备每日搜索预算，默认 5 元 |
| `LLM_BASE_URL` / `LLM_API_KEY` / `LLM_MODEL` | OpenAI 兼容模型配置 |
| `LINK_TIMEOUT_MS` | 链接解析超时 |
| `FEED_CACHE_TTL_MS` | 每日视频缓存 TTL |

## 搜索治理

- 仅 `climbing_qa` / `general_qa` / `training_requirement` 三个技能允许 `/api/search`；
- 单设备限流 + 日预算控制 + 结果缓存（30 分钟 / 6 小时）；
- 结果只保留 http/https 链接、去重、最多 5 条；
- 链接解析拒绝 localhost/私有网段/非 http(s) 协议，并限制重定向与响应大小；
- 前端 Tool 层还有 Skill 级 SearchPolicy（允许域名、最大次数、引用要求）。

## 微信小程序部署

1. 部署 BFF 到腾讯云云托管/云函数或自有服务器，提供 HTTPS；
2. 使用自有域名时完成 ICP 备案，并在微信公众平台「开发管理 → 开发设置 → 服务器域名 → request 合法域名」加入该域名；
3. 开发阶段可在微信开发者工具中关闭域名校验；
4. 若使用云开发 CloudBase 云函数，可通过 `wx.cloud.callFunction` 调用，减少 request 域名配置。

H5 部署到 GitHub Pages 时，在构建环境变量中设置 `TARO_APP_BFF_URL=https://你的BFF域名`，并确保 BFF 的 `CORS_ORIGINS` 包含 GitHub Pages 域名。
