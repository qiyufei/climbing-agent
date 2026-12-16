# 岩伴 · 攀岩训练 Agent

一个**纯前端、本地优先**的中文攀岩训练 Agent：生成 8 周训练计划，每周打卡后由确定性规则内核决定 `hold / adjust / deload / escalate`，每次变更给出结构化 diff、理由和版本，用户确认后才生效，并可回滚。

一套代码同时构建：

- 微信小程序：`pnpm build:weapp`
- H5（腾讯云静态网站托管等）：`pnpm build:h5`

> 纯前端 demo：没有后端、没有账号体系，画像 / 打卡 / 计划 / 版本都保存在本机。LLM 由客户端直连 OpenAI 兼容接口（默认 DeepSeek）。

---

## 1. 已实现功能

| 模块 | 内容 |
|---|---|
| 建档 | 昵称、身高、臂长、体重、目标（抱石/路线）、水平、难度、每周天数、单次时长、计划周期、器械、疼痛部位、偏好 |
| 动作库 | 以你提供的 CRUX 动作库为**基础 60 条**，另补 **12 条入门/自重动作**（共 72 条：热身 10 / 技术 17 / 力量 36 / 耐力 5 / 活动度 2 / 恢复 2）。全部中文命名；移除 Hollow hold 与「读线」；器械受限时有自重/弹力带动作与「自重力量与核心」课模板 |
| UI | 暗色运动科技风；顶部品牌 tab（计划 / 打卡 / 教练）；周列表以**完成率**进度条展示（未打卡显示「待打卡」）+ 选中周内联详情；右侧决策仪表盘（置信度环、证据条、命中规则） |
| 计划生成 | 周期模板 + 课模板 + 槽位填充 + 六维打分 + P1–P12 校验 + 自动修复；同一画像同一种子可复现 |
| 打卡 | 完成度、RPE、疼痛（部位/性质）、睡眠、睡眠不足天数；提交后自动运行确定性周评估 |
| 决策内核 | 安全门、证据分、8 条规则、冲突消解、变更幅度上限；输出结构化 `Decision` |
| 版本管理 | 计划是不可变版本；结构化 diff、审计、乐观锁、回滚（追加新版本） |
| 人机确认 | Agent 只能生成变更提案；`commit` / `rollback` 只在 UI 按钮中出现 |
| 对话 Agent | 纯前端 ReAct：中文系统提示 + 本地工具调用 + 非流式请求；工具参数 zod 校验 |
| 记忆 | 长期运动员模型 / 用户偏好 / 身体反应，设置页可查看与清空 |
| 演示 | 设置页一键载入 W1–W4 剧本；`pnpm demo` 可在终端直接跑 |

演示剧本结果：

| 周 | 输入 | 决策 |
|---|---|---|
| W1 | 3/3，RPE 7，无痛，睡 7.5h | `hold`（观察窗不足，不瞎改） |
| W2 | 1/2，RPE 8，肩痛 4/10，睡 5.5h | `deload`：容量 −40%，移除加重动作 |
| W3 | 3/3，RPE 6，无痛，睡 7h | `adjust`：ramp 到基线 80% |
| W4 | 3/3，RPE 6.5，无痛 | `adjust`：继续 ramp 到 90% |

---

## 2. 技术栈

- **Taro 4.3.3 + React 18 + TypeScript 5 + Webpack5 + Sass**
- 自定义顶部导航（`navigationStyle: custom`），一套代码在 H5 / 小程序保持同一套品牌 tab
- Zustand（状态）、zod（schema/工具参数）、dayjs（周维度）、Vitest（测试）
- 无 UI 框架、无图表库、无 Markdown 渲染库，控制小程序主包体积
- LLM：OpenAI 兼容 `/chat/completions`，默认 DeepSeek；`Taro.request` 非流式

架构分层：

```text
pages/ (UI)
   ↕ Zustand store
agent/ (中文 prompt / ReAct loop / tools)
   ↕
core/  (纯 TS：动作库、计划生成、决策内核、diff/版本；无 Taro/DOM 依赖)
   ↕
services/ (Taro storage、repositories、演示数据、导出)
```

`core/` 可以在 Node/Vitest 中直接测试；计划与决策**不依赖 LLM**，断网也能用。

---

## 3. 本地运行

环境：Node ≥ 18（推荐 20 LTS 或 22）、pnpm。

```bash
pnpm install
cp .env.example .env.development.local   # 可选：填 LLM Key
pnpm dev:h5                              # http://localhost:10086
pnpm dev:weapp                           # 产物在 dist/，用微信开发者工具打开
```

### 配置 LLM Key

两种方式，任选其一：

1. **应用内设置页**（推荐）：打开「设置 → 模型接入」，填 Base URL / 模型 / API Key，点「测试连接」。
2. **构建时注入**：在 `.env.development.local` / `.env.production.local` 中填写：

```bash
TARO_APP_LLM_BASE_URL="https://api.deepseek.com/v1"
TARO_APP_LLM_MODEL="deepseek-chat"
TARO_APP_LLM_API_KEY="sk-..."
TARO_APP_LLM_PROXY_URL=""   # 可选：自己的代理 /chat/completions
```

> **安全警告**：纯前端项目中，构建时注入的 Key 会进入客户端产物；设置页保存的 Key 也只在本机，但可被本机调试工具读取。请使用**低额度 Key**，不要把真实 Key 提交到仓库，上线前轮换。导出的 JSON 会自动抹掉 Key。

已验证（2026-12）DeepSeek / Moonshot / 硅基流动的浏览器 CORS 预检通过；OpenAI 在该环境下未通过。若 H5 直连失败，可在设置页填代理地址，或后续接云函数。

---

## 4. 微信小程序

### 开发

1. `pnpm dev:weapp`（或 `pnpm build:weapp`）。
2. 微信开发者工具导入项目根目录（`project.config.json` 已把 `miniprogramRoot` 指向 `dist`），把 `appid` 换成你的 AppID。
3. 「详情 → 本地设置」勾选 **不校验合法域名、TLS 版本及 HTTPS 证书**（项目配置里 `urlCheck` 已为 false）。

### 正式发布

- 小程序后台「开发设置 → 服务器域名」，把 `https://api.deepseek.com` 加入 **request 合法域名**。
- 该域名必须 HTTPS + ICP 备案；服务器域名配置不需要域名所有权验证（业务域名/web-view 才需要）。
- LLM 域名需可在微信后台成功保存；若被拦截，备选方案是用自有域名反代或微信云函数/云托管代理。
- AI 对话类目可能触发额外审核；demo 可先用体验版。
- 发布前确认主包体积（当前约 724KB，远低于 2MB）。

### 教学视频

v1 不编造具体视频 URL：

- 动作详情页「教学视频」按钮会打开/复制 Bilibili 搜索链接。
- 微信小程序不能直接打开任意外部浏览器，因此采用**复制链接**降级。
- `Exercise.media` 字段已预留 `{ url, credit, t, license }`，后续可填自有/授权视频；若要在小程序内嵌，需要业务域名与校验文件。

---

## 5. 构建与测试

```bash
pnpm test          # Vitest：动作库 / 计划 / 决策 / 版本 / Agent
pnpm typecheck     # tsc --noEmit
pnpm demo          # 终端跑 W1–W4 剧本
pnpm build:h5      # H5 产物 dist/
pnpm build:weapp   # 微信小程序产物 dist/
```

当前测试覆盖：

- 72 条动作库 lint（60 条 CRUX + 12 条自重补充；数量、唯一性、器械规则、疼痛退路）
- 动作多样性测试：主项/补强优先选计划未用过的动作，且同一周内不重复；器械受限时仍有自重动作
- 计划生成 P1–P12、器械/疼痛约束、4/8/12 周、确定性复现
- 8 条决策规则、安全门优先、证据阈值、ramp、连续增量上限
- W1–W4 演示剧本、版本不可变/回滚/幂等
- Agent 工具 schema、工具错误回传、ReAct 循环、Provider 重试/错误
- 疼痛临时作用域：W2 肩痛只影响目标周，不改写未来周

---

## 6. H5 部署（腾讯云静态网站托管）

```bash
pnpm build:h5
```

把 `dist/` 上传到静态托管即可。H5 使用 **hash 路由**（`#/pages/...`），刷新不会 404，无需 rewrite。若部署在子路径，修改 `config/index.ts` 的 `h5.publicPath`。

---

## 7. 关键设计

### 规则是验收器，不是大脑

- 计划生成、评估、校验、diff 全部是确定性代码；
- LLM 只负责解释、问询、调用工具与生成提案；
- 计划变更必须由用户在界面确认；LLM 工具列表里**没有** commit / rollback / clear。

### 决策门槛（初始 policy v0.3）

- 红旗（锐痛/麻木/夜间痛/疼痛≥7）→ `escalate`，不自动改计划；
- 疼痛 4–6 → `deload 30–50%`，移除加重动作；
- 完成度 <60% 连续 2 周 / 睡眠 <6h 连续 5 天 → `hold`；
- RPE >8.5 连续 2 次 → 容量 −15%；
- 完成度 ≥80% + RPE ≤7 + 无痛连续 2 周 → 渐进；
- deload 后按 80% → 90% → 100% ramp；
- 默认 `hold`；证据不足不改。

阈值集中在 `src/core/decision/thresholds.ts`，安全阈值 `frozen: true`。

### 周次锚点与决策刷新

- 计划记录第 1 周周一（`startDate`），当前周和打卡所属周都按日期计算，不再用「打卡条数 + 1」推断。
- 同一周的打卡被修改后，旧决策会自动失效并重新评估；基于旧决策的待确认提案会作废，避免展示过期 diff。
- 计划页支持同时展开多周、多天，点击新的周/天不会自动收起之前的内容，避免视线跳动。
- 教练对话使用轻量 Markdown 渲染（列表、加粗、行内代码、代码块），不再直接显示 `-` / `**` 等符号。
- 动作库是精选集而非全集；未收录的攀岩术语不会回答「动作库没有」，而是用通用攀岩知识解释。纯前端版本未内置通用搜索 API，接入 `web_search` 后应优先联网搜索。
- 动作详情底部弹层支持点击遮罩关闭，并带滑入动画和拖拽提示条。

### 本地数据

```text
climb.profile.v1
climb.settings.v1
climb.plan.index.v1
climb.plan.version.<n>   # 每个版本独立 key，最多保留 12 个
climb.checkins.v1
climb.decisions.v1
climb.memory.v1
climb.chat.v1
climb.proposal.pending.v1
```

微信 storage 总量约 10MB、单 key 约 1MB；H5 localStorage 约 5MB。设置页可导出 JSON、清空数据。

---

## 8. 目录

```text
config/                  Taro 构建配置（defineConstants 注入 LLM 默认值）
src/
  core/                  纯 TS 领域层
    domain/schema.ts     zod 模型
    library/             60 条 CRUX + 12 条自重补充 + lint + query
    plan/                周期/课模板、生成、打分、校验、修复、diff
    decision/            阈值、证据、规则、内核、apply
    versioning/          决策记录、导出 schema
    demo/seed.ts         W1–W4 剧本
  services/              storage、repositories、打卡/决策/导出/演示服务
  agent/                 provider、transport、tools、prompt、loop
  store/app.ts           Zustand
  pages/                 launch / onboarding / plan / checkin / chat / versions / settings
  components/            PageHeader / WeekView / DecisionCard / ProposalCard / ExerciseSheet
  app.scss               设计 token 与全局样式
tests/                   Vitest
scripts/demo.ts          命令行演示
```

---

## 9. 已知限制（demo 范围）

- 纯前端 Key 暴露；无后端代理、无跨设备同步、无账号。
- 打卡以**每周聚合**为主（数据模型支持后续日打卡）。
- 不做医疗诊断/康复处方；红旗症状只提示停止与就医。
- 教学视频只有搜索链接；未接自有/授权视频。
- 无日历、推送、订阅消息、视频自动摄取、动作库自更新（P2）。
- 对话非流式；长工具链最多 6 步；网络失败会显示中文错误并可重试。
- Agent 的 AI 输出仍可能出现措辞偏差，但计划/决策数据由确定性内核产生并通过校验。

---

## 10. 安全边界

- 出现锐痛、麻木、夜间痛、外伤或疼痛 ≥7/10：停止相关动作并寻求专业评估。
- 计划变更永远先生成提案，用户确认后才写入新版本；旧版本保留，可回滚。
- 默认 `hold`，证据不足不调整。
- 所有本地数据可通过设置页导出或清空。

---

## 11. 快速演示

1. `pnpm dev:h5`，打开 http://localhost:10086。
2. 填写昵称，勾选同意，点「生成我的初版计划」。
3. 或在「设置 → 演示与数据」点「载入 4 周演示」，会写入 W1–W4 打卡与 4 个计划版本。
4. 到「打卡」查看决策卡与 diff 提案；到「计划」确认应用；到「版本历史」查看差异与回滚。
5. 在「教练」中提问（需要先配置 Key）；未配置时会给出降级提示。

---

## 12. 2.0 升级：对话优先 + Go BFF

当前版本（v0.1.0 之后的工作区迭代）已从「三 Tab + 周打卡」升级为：

- **两个 Tab**：`对话`（默认主页，对话式规划/打卡/问答/导入/每日视频）与 `训练`（原计划页 + 每日打卡/周汇总）。
- **对话编排**：`src/agent/orchestrator/` 负责规则快路径意图识别、槽位收集、Skill 路由与确认卡片；
  Skills 位于 `src/agent/skills/registry.ts`（plan_generate / plan_modify / checkin_daily /
  library_import / climbing_qa / training_requirement / progress_review / daily_feed）。
- **每日打卡**：`climb.dailyCheckins.v1`，严格只能记录今天、今天只能一次；自动聚合为周 Checkin 供决策内核使用。
  相关实现：`src/core/checkin/daily.ts`、`src/services/dailyCheckinService.ts`、`src/components/DailyCheckinPanel.tsx`。
- **联网搜索与工具**：新增 `web_search`、`get_today_checkin`、`get_daily_v2_feed`、`parse_library_link`；
  搜索治理策略在 `src/core/search/policy.ts`。默认通过 Go BFF 的 `POST /api/search` 调用博查 Bocha，
  Provider 接口预留百度千帆等适配器。
- **Go BFF**：`server/`（标准库实现，无第三方依赖）
  - `POST /api/llm/chat`：服务端保存 LLM Key 并代理模型请求；
  - `POST /api/search`：联网搜索、限流、预算、缓存、结果归一化；
  - `POST /api/link/extract`：小红书/抖音/公开链接解析，失败返回 `needsPaste`；
  - `GET  /api/feed/v2-videos`：每日 V2 攀岩视频（B 站公开搜索 + 兜底搜索入口）。
  本地运行：`cd server && go test ./... && go run ./cmd/server`，配置见 `server/README.md` 与 `server/.env.example`。
- **成本控制与 Token 优化**：`src/agent/costGuard.ts`、`src/core/cost/budget.ts`；默认单日 5 元预算、步数/工具/搜索上限；
  `pnpm token:benchmark` 可复现 Token 估算对比，结果见 `docs/token-optimization.md`（Skill 级提示估算降低约 56%–68%）。
- **前端配置**：设置页可填「后端 BFF 地址」、单日费用上限、最大步数与搜索上限；环境变量 `TARO_APP_BFF_URL`。
  H5 可部署 GitHub Pages，小程序将 BFF HTTPS 域名加入 request 合法域名；未配置 BFF 时可使用 LocalBffClient 演示离线流程。
- **功能边界**：每日 V2 视频已提供展示与本地兜底；上海岩馆实时通知、社媒热帖、约爬暂不做，已在计划文档中评估难度与接口预留。
