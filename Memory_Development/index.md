# Memory_Development（开发记忆系统）

> 目的：用尽量少的"人工翻仓库"成本，快速定位 **项目结构 / API / 前端路由 / 关键模块**；后续每次改接口或结构时同步更新这里，避免信息污染。

## 项目概览

- **项目名（package.json）**：`my-v0-project`
- **定位**：企业 AI 工作空间（Next.js 全栈：页面 + API Routes）
- **技术栈（从仓库现状推断）**
  - Web：Next.js（App Router）+ React + TypeScript
  - DB：PostgreSQL（Docker `postgres:15-alpine`）+ Prisma
  - 缓存：Redis（Docker `redis:7-alpine`）
  - 网关：Nginx（Docker `nginx:alpine`）
  - 对象存储（可选）：MinIO（`profile: storage`）
  - 监控（可选）：Prometheus/Grafana（`profile: monitoring`）

## 文档索引（这里能查到什么）

| 文档 | 你能在这里找到什么 |
| --- | --- |
| `Memory_Development/index.md` | 项目快照、结构树、核心清单入口、近期版本（最多 3 条） |
| `Memory_Development/backend/api.md` | **所有 API 路由**清单（路径/方法/对应文件/注释说明） |
| `Memory_Development/database/index.md` | Prisma 模型/表结构、关键约束、初始化脚本位置、Seed/演示数据说明 |
| `Memory_Development/backend/services.md` | 后端关键模块（鉴权/安全/DB/第三方）与入口文件索引 |
| `Memory_Development/frontend/routes.md` | App Router 页面路由清单（URL -> page 文件） |
| `Memory_Development/frontend/components.md` | 组件清单（按目录：`components/`、`app/components/`） |
| `Memory_Development/frontend/stores.md` | 前端状态（`app/store/*`）清单 |
| `Memory_Development/changelog.md` | 完整版本历史（时间倒序） |

## 项目结构（仅展示关键目录）

```
sga-workspace-dify/
├─ app/                  # Next.js App Router：页面 + API Routes（app/api）
├─ components/           # 复用 React 组件（admin/auth/chat/ui/user/workspace）
├─ lib/                  # 服务端/通用库（鉴权、安全、数据库封装、第三方客户端）
├─ prisma/               # Prisma schema（数据库模型定义）
├─ database/             # SQL schema / 初始化脚本
├─ docker/               # Dockerfile、Nginx/监控/其他配置
├─ nginx/                # Nginx 配置（仓库内另一份配置）
├─ docs/                 # 现有项目文档（API 设计、部署说明等）
├─ scripts/              # 初始化/修复/运维脚本（ts/js/sql）
├─ public/               # Next.js 静态资源
├─ styles/               # 样式资源
├─ uploads/              # 上传文件（与容器挂载相关）
├─ logs/                 # 日志（与容器挂载相关）
└─ docker-compose.yml    # 本地轻量 Docker 编排（含可选 profiles）
```

## API 概览（按模块）

> 完整清单见：`Memory_Development/backend/api.md`

| 模块（app/api/*） | 路由数量 | 典型前缀 |
| --- | ---: | --- |
| `admin` | 13 | `/api/admin/*` |
| `chat-sessions` | 3 | `/api/chat-sessions/*` |
| `system` | 3 | `/api/system/*` |
| `upload` | 3 | `/api/upload/*` |
| `auth` | 2 | `/api/auth/*` |
| `chat` | 2 | `/api/chat/*` |
| `dify` | 2 | `/api/dify/*` |
| `test` | 2 | `/api/test/*` |
| `user` | 2 | `/api/user/*` |
| 其他（`company`/`files`/`proxy-image`/`setup`/`health`/`dify-chat`/`test-agent`/`chat-messages`） | 8 | `/api/...` |

## 前端页面路由概览

> 完整清单见：`Memory_Development/frontend/routes.md`

- 主入口页面：`/`、`/workspace`
- 管理端页面：`/admin/*`
- 认证页面：`/auth/*`
- 调试/测试页面：`/debug`、`/debug-history`、`/edge-test`、`/test-message-format`

## 已知风险点（先记录，避免踩坑）

- `package.json` 的 `docker:start` 包含 `prisma db push --accept-data-loss`：**开发/初始化时可能覆盖或丢数据**（上线前需确认策略）。
- 代码里同时存在 Prisma 数据层与 `lib/database/simple-db.ts` 这类"简化/演示数据层"，需要明确当前环境实际使用哪套（避免"看起来连了 Postgres，实际走 mock"）。
- Agent 默认头像来源混杂：前端 `components/workspace/demo-inspired-layout.tsx` 存在 hardcode Unsplash 兜底图 + DB 种子数据也写死外链（见 `Memory_Development/database/index.md` 与 `Memory_Development/frontend/components.md`），需要明确生产环境策略（自有图片/对象存储/代理缓存）。
- Agent 照片/头像上传（`POST /api/upload/process-image`）依赖 `sharp` 原生模块；其平台二进制属于 optionalDependencies，构建阶段安装失败会导致上传失败（当前 `docker/app/Dockerfile.prod` 已做"补装 + sharp-ok 断言"，避免带病镜像）。
- Dify 的 `Agent Chat App` **不支持** `response_mode=blocking`：如果某段代码仍直接对 Dify 发 blocking，会返回 `invalid_param`；当前方案是统一 streaming，并在 `app/api/dify-chat/route.ts` 对 `stream:false` 做 SSE 聚合兼容。
- Docker 网络：`docker-compose.yml` 固定子网可能与本机其他项目冲突（本项目当前使用 `172.29.0.0/16`）；Nginx 健康检查需避免 `localhost -> ::1` 解析导致误判（已改为 `127.0.0.1`）。

## 最近版本（最多 3 条）

- `v0.3.6`（THINK 思考流深度修复，替换 `v0.3.3~v0.3.5` 实验方案）：**根因**：1) SSE 解析存在破坏性 JSON 清洗导致缺字/换行错乱；2) THINK 标记拆分不鲁棒导致思考与回答串台；3) 前后端流合并里使用 `includes` 级别去重，误吞合法重复片段（会吃掉第二个 `[THINK]`、重复词、换行）；4) 单个 `[THINK]` 在流式阶段被提前写入思考缓存，后续无法回滚；5) 思考动画结束回写依赖当前会话，切换会话时可能释放失败；6) 高速思考（如 `30`）时动画先结束，后续 `content/complete` 又把门控状态回锁；7) 思考先结束而回答仍在后端查询时，UI缺少“仍在处理”提示，用户误判停住；8) 工作区入口仅“智能对话”按钮可进聊天，头像不可点击，且若后端未接线仍展示语音/会议/历史占位按钮。**修复**：1) `/api/dify-chat` 改为原始 JSON 解析失败即跳过；2) 新增/重构 `appendStreamDelta`，仅保留“累计前缀 + 末尾重发 + 尾首重叠”安全合并；3) `message/agent_message`、`agent_thought`、`workflow_finished` 统一 THINK/ANSWER 分流；4) 前端 `mergeStreamText` 同步改为安全合并策略；5) 保留“思考未结束不显示主回答”的门控；6) 新增 `hasCompleteThinkSegment`，仅完整 THINK 片段才允许入思考区；7) `onAnimationDone` 改为按 `message.id` 跨会话释放门控；8) 仅在“思考文本增长”时重开动画，`complete` 阶段不再无条件回锁；9) 新增“思考后等待回答”转圈提示；10) 工作区支持“点击头像直接进聊天”；11) 按用户确认彻底删除 `语音通话/智能会议/交互历史` 的前端占位入口（不再仅隐藏）。文件：`app/api/dify-chat/route.ts`、`app/components/enhanced-chat-with-sidebar.tsx`、`components/workspace/demo-inspired-layout.tsx`、`Memory_Development/changelog.md`
- `v0.3.5`：已并入 `v0.3.6`，不再作为有效基线。
- `v0.3.4`：已并入 `v0.3.6`，功能描述以 `v0.3.6` 为准。
