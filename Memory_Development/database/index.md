# 数据库（Prisma + PostgreSQL）

## 运行时 DB 依赖

- PostgreSQL：由 `docker-compose.yml` 的 `postgres:15-alpine` 提供
- Prisma Schema：`prisma/schema.prisma`
- Prisma Client：`lib/prisma.ts`

## 表结构清单（来自 Prisma）

| Prisma Model | 表名（@@map） | 说明 |
| --- | --- | --- |
| `Company` | `companies` | 企业信息（公司维度） |
| `Department` | `departments` | 部门（单层结构） |
| `User` | `users` | 用户（支持 username/userId/phone 登录） |
| `Agent` | `agents` | Agent 配置与状态（支持多平台） |
| `UserAgentPermission` | `user_agent_permissions` | 用户- Agent 授权关系 |
| `ChatSession` | `chat_sessions` | 聊天会话 |
| `ChatMessage` | `chat_messages` | 聊天消息 |
| `UploadedFile` | `uploaded_files` | 上传文件记录 |

## 关键枚举

- `UserRole`：`ADMIN` / `USER`
- `AgentPlatform`：`DIFY` / `RAGFLOW` / `HIAGENT` / `OPENAI` / `CLAUDE` / `CUSTOM`
- `MessageRole`：`USER` / `ASSISTANT`

## 字段说明（节选，完整以 `prisma/schema.prisma` 为准）

### `Company`（`companies`）

| 字段 | 类型 | 必填 | 映射 | 说明 |
| --- | --- | ---: | --- | --- |
| `id` | `String` | ✅ | PK | `cuid()` |
| `name` | `String` | ✅ | `@unique` | 公司名 |
| `logoUrl` | `String?` | ❌ | `logo_url` | Logo URL |
| `createdAt` | `DateTime` | ✅ | `created_at` | 创建时间 |
| `updatedAt` | `DateTime` | ✅ | `updated_at` | 更新时间（自动） |

### `Department`（`departments`）

| 字段 | 类型 | 必填 | 映射 | 说明 |
| --- | --- | ---: | --- | --- |
| `id` | `String` | ✅ | PK | `cuid()` |
| `companyId` | `String` | ✅ | `company_id` | 所属公司 |
| `name` | `String` | ✅ |  | 部门名（公司内唯一：`@@unique([companyId, name])`） |
| `description` | `String?` | ❌ |  | 描述 |
| `icon` | `String?` | ❌ |  | 图标名 |
| `sortOrder` | `Int` | ✅ | `sort_order` | 排序 |
| `createdAt` | `DateTime` | ✅ | `created_at` | 创建时间 |
| `updatedAt` | `DateTime` | ✅ | `updated_at` | 更新时间 |

### `User`（`users`）

| 字段 | 类型 | 必填 | 映射 | 说明 |
| --- | --- | ---: | --- | --- |
| `id` | `String` | ✅ | PK | `cuid()` |
| `companyId` | `String` | ✅ | `company_id` | 所属公司 |
| `username` | `String` | ✅ | `username` | 登录用户名（公司内唯一） |
| `userId` | `String` | ✅ | `user_id` | 企微 UserID / Dify 访问 ID（公司内唯一） |
| `phone` | `String` | ✅ |  | 手机号（公司内唯一） |
| `passwordHash` | `String` | ✅ | `password_hash` | 密码哈希 |
| `chineseName` | `String` | ✅ | `chinese_name` | 中文名 |
| `englishName` | `String?` | ❌ | `english_name` | 英文名 |
| `email` | `String?` | ❌ |  | 邮箱 |
| `departmentId` | `String?` | ❌ | `department_id` | 部门 |
| `role` | `UserRole` | ✅ |  | 角色 |
| `isActive` | `Boolean` | ✅ | `is_active` | 是否启用 |
| `lastLoginAt` | `DateTime?` | ❌ | `last_login_at` | 最近登录 |
| `createdAt` | `DateTime` | ✅ | `created_at` | 创建时间 |
| `updatedAt` | `DateTime` | ✅ | `updated_at` | 更新时间 |

### `Agent`（`agents`）

> 重点字段：`platform` + `platformConfig(Json?)`（多平台配置）、兼容字段 `difyUrl/difyKey`、状态字段 `isOnline/lastError/...`，以及头像相关 `avatarUrl/photoUrl`

新增字段（v0.3.2）：

| 字段 | Prisma 类型 | 默认值 | 映射列 | 说明 |
| --- | --- | --- | --- | --- |
| `loadingMessages` | `String[]` | `[]` | `loading_messages` | 聊天“转圈等待文案”配置，每个 Agent 独立存储 |

新增字段（v0.3.6）：

| 字段 | Prisma 类型 | 默认值 | 映射列 | 说明 |
| --- | --- | --- | --- | --- |
| `enableThinking` | `Boolean` | `false` | `enable_thinking` | 是否启用 THINK 思考流渲染（按 Agent 独立配置） |
| `thinkTokensPerSecond` | `Int` | `10` | `think_tokens_per_second` | 思考流展示速度（token/s，按 Agent 独立配置） |

## Seed / 演示数据（重要）

> 你看到“创建 Agent 后出现 Unsplash 人像”，通常来自两类来源：**DB 种子数据写死外链** + **前端组件 hardcode 兜底外链**（后者见 `Memory_Development/frontend/components.md`）。

### 1) SQL 种子：`database/init-sga-data.sql`

插入 `agents.avatar_url / agents.photo_url` 时写死了 Unsplash 外链：

```sql
-- database/init-sga-data.sql:18
INSERT INTO agents (..., avatar_url, photo_url, ...) VALUES
('agent_leon', ..., 
 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=100&h=100&fit=crop',
 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=400&h=600&fit=crop',
 ...);
```

### 2) TS 初始化脚本：`scripts/init-sga-database.ts`

脚本内同样写死了 `avatarUrl/photoUrl`：

```ts
// scripts/init-sga-database.ts:76
const agents = [
  {
    avatarUrl: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=100&h=100&fit=crop',
    photoUrl: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=400&h=600&fit=crop',
  },
]
```

### 风险提示（外链头像）

- **离线/内网部署**：外链图片可能加载失败，页面会出现空图或请求变慢。
- **合规/可控性**：外链图片受第三方策略影响（防盗链/变更/下线），不适合作为生产默认值。
- **建议策略**：生产环境可用 `public/` 静态资源/自建对象存储（MinIO）/或通过 `/api/proxy-image` 做缓存代理（结合权限与域名白名单）。

## 初始化/迁移相关脚本位置

- Prisma schema：`prisma/schema.prisma`
- 仓库内 SQL：
  - `database/schema.sql`
  - `database/lightweight-schema.sql`
  - `database/init-sga-data.sql`
  - `scripts/*.sql`（多份补丁/初始化脚本）

## 风险提示

- `package.json` 的 `docker:start` 中包含 `prisma db push --accept-data-loss`：在自动同步 schema 时可能发生数据丢失，需要在生产策略上替换为迁移（`prisma migrate`）或移除该参数。
