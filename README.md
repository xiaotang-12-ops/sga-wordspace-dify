# SGA Workspace Dify（中文说明）

企业级多智能体工作空间，基于 `Next.js + Prisma + PostgreSQL + Redis + Docker`，深度集成 Dify，支持部门化管理、用户授权、智能体配置、会话与流式聊天。

## 1. 项目定位

- 面向企业内部的 AI 工作台：管理员配置公司/部门/用户/智能体，普通用户按授权使用智能体对话。
- 支持多平台智能体配置（以 `DIFY` 为主，兼容 `OPENAI` 等）。
- 已实现思考流能力：
  - 管理员可按智能体配置等待提示文案。
  - 管理员可按智能体开启/关闭 `THINK` 解析。
  - 管理员可按智能体设置思考输出速度（token/s）。

## 2. 核心功能

- 系统初始化：首次启动自动检测，未初始化会跳转 `/setup` 创建管理员和公司。
- 管理后台：
  - 公司管理：公司名称、Logo。
  - 部门管理：部门与图标。
  - Agent 管理：平台配置、连通性测试、头像/照片上传、等待文案、THINK 开关与速度。
  - 用户管理：用户资料、角色、Agent 权限。
- 工作台：
  - 左侧组织架构 + 中央 3D 智能体展示。
  - 点击智能体头像或“智能对话”进入会话。
  - 与 Dify 流式对接，支持思考区与主回答分离展示。

## 3. 技术栈

- 前端：`Next.js 14`、`React 18`、`TypeScript`、`Tailwind CSS`、`Radix UI`
- 后端：`Next.js Route Handlers`、`Prisma`
- 数据层：`PostgreSQL`、`Redis`
- 基础设施：`Docker Compose`、`Nginx`
- 图像处理：`sharp`

## 4. 运行方式（推荐 Docker）

### 4.1 环境要求

- `Docker` 20+
- `Docker Compose` v2

### 4.2 准备环境变量

1. 复制示例文件：

```bash
cp .env.example .env
```

2. 至少确认以下变量：

- `POSTGRES_DB`
- `POSTGRES_USER`
- `POSTGRES_PASSWORD`
- `JWT_SECRET`
- `ENCRYPTION_KEY`
- `REDIS_PASSWORD`
- `DEFAULT_DIFY_BASE_URL`

### 4.3 启动（标准）

```bash
docker compose up -d --build
```

访问：`http://127.0.0.1:8100`

### 4.4 启动（中国网络优化）

```bash
docker compose -f docker-compose.china.yml up -d --build
```

## 5. 初始化与登录

- 首次访问 `/` 时会自动检查是否已初始化。
- 若未初始化，系统跳转 `/setup`，按页面提示创建管理员账号。
- 初始化完成后跳转 `/auth/login` 登录。

> 可选：也可使用脚本创建默认管理员（开发场景）

```bash
npm run create-admin
```

脚本默认账号（见 `scripts/create-admin-user.ts`）：
- 用户ID：`admin`
- 密码：`123456`

## 6. THINK 与等待文案配置（管理员）

入口：`/admin/agents` -> 编辑 Agent

可配置项：
- `等待提示文案（每行一条）`
- `启用 THINK 思考流`（开关）
- `思考速度（token/s）`（范围 `1-100`）

说明：
- 关闭 THINK：该智能体只展示主回答，不解析思考标记。
- 开启 THINK：优先解析 `agent_thought` 与文本中的 `THINK` 片段。
- 建议速度：`5-20`，过高会降低“逐字呈现感”。

## 7. 项目结构（关键目录）

```text
sga-workspace-dify/
├─ app/                   # Next.js App Router 页面与 API（app/api）
├─ components/            # 复用 UI 与业务组件
├─ lib/                   # 认证、数据库、Dify 客户端、工具函数
├─ prisma/                # Prisma 数据模型（schema.prisma）
├─ database/              # SQL 脚本与初始化数据
├─ docker/                # Dockerfile 与 Nginx/监控配置
├─ public/                # 静态资源（含上传后的可公开文件）
├─ scripts/               # 初始化/运维脚本
├─ docs/                  # 其他项目文档（部分为历史文档）
├─ docker-compose.yml     # 标准容器编排
├─ docker-compose.china.yml # 中国网络优化编排
└─ Memory_Development/    # 项目记忆文档（结构/API/变更记录）
```

## 8. 常用命令

### 8.1 Docker

```bash
# 启动并构建
docker compose up -d --build

# 查看日志
docker compose logs -f app

# 停止
docker compose down

# 仅重建 app（更快）
docker compose build app && docker compose up -d app
```

### 8.2 本地开发（非 Docker）

```bash
npm install
npx prisma generate
npx prisma db push
npm run dev
```

## 9. 主要 API 概览

| 模块 | 路径前缀 | 说明 |
| --- | --- | --- |
| 认证 | `/api/auth/*` | 登录、登出、会话校验 |
| 管理员-智能体 | `/api/admin/agents/*` | Agent 增删改查、测试连接 |
| 管理员-用户 | `/api/admin/users/*` | 用户管理与授权 |
| 管理员-部门 | `/api/admin/departments/*` | 部门管理 |
| 聊天 | `/api/dify-chat`、`/api/chat*` | Dify 流式聊天与会话 |
| 用户侧 | `/api/user/*` | 用户资料、可用 Agent 列表 |
| 系统 | `/api/system/*`、`/api/health` | 初始化检查、健康检查 |

## 10. 排障建议

- 页面没更新：
  - 优先用 `docker compose up -d --build app`，不必每次全量 `down + build + up`。
- 上传图片失败：
  - 检查 `app` 容器日志是否有 `sharp` 相关错误。
- Dify 无响应：
  - 先检查 Agent 的 `baseUrl/apiKey` 测试是否通过。
- 登录异常：
  - 检查 `JWT_SECRET` 与数据库连接配置。

## 11. 安全提示（上线前务必处理）

- 禁止将真实 `API Key`、数据库口令提交到公开仓库。
- 请为生产环境设置强随机 `JWT_SECRET`、`ENCRYPTION_KEY`。
- 若对公网开放，请将 CORS 与反向代理白名单按域名收敛。

---

如需我继续，我可以下一步帮你做两件事：
1. 再精简一版“给客户看的 README（更短）”。
2. 你确认后我再执行 `git add/commit/push` 到 `https://github.com/xiaotang-12-ops/sga-wordspace-dify.git`。
