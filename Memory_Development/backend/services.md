# 后端关键模块索引

> 目标：快速知道"某个能力/逻辑在哪个文件"，减少全局搜索成本。

## 鉴权/用户

- `lib/auth/jwt.ts`：JWT 生成/校验（供登录接口使用）
- `lib/auth/password.ts`：密码哈希/校验
- `lib/auth/middleware.ts`：API 中间件（写 Cookie、Admin 保护等）
- `lib/auth/index.ts`：聚合导出
- `app/api/auth/*`：登录/登出接口实现（Prisma + JWT）

## 数据访问

- `lib/prisma.ts`：Prisma Client 单例
- `prisma/schema.prisma`：数据模型定义
- `lib/database/chat-db.ts`：聊天会话/消息的数据访问封装
- `lib/database/simple-db.ts`：简化/演示用数据层

## Dify/第三方

- `lib/api/dify.ts`：Dify 请求与自定义 API 适配（统一走 streaming 聚合）
- `lib/enhanced-dify-client.ts`：增强版 Dify Client
- `app/api/dify/*`：Dify 代理/文件上传路由
- `app/api/dify-chat/route.ts`：Dify Chat 适配接口（强制 streaming；stream:false 时服务端聚合 SSE）

## 上传/图片处理

| API | 用途 | 返回值 | 依赖 |
|-----|------|--------|------|
| `/api/upload` | 管理端用户头像 | base64 DataURL | 无 |
| `/api/upload/image` | 普通用户头像（v0.2.0新增） | URL路径 | 无 |
| `/api/upload/process-image` | Agent照片 | photoUrl + avatarUrl | sharp |

详细说明：
- `app/api/upload/route.ts`：通用上传（返回 base64 DataURL）
- `app/api/upload/image/route.ts`：图片上传（保存到 `public/uploads/images`，用于普通用户头像上传）
- `app/api/upload/process-image/route.ts`：Agent 图片处理
  - 返回：`photoUrl`（展示照）+ `avatarUrl`（聊天头像）
  - 裁剪策略：竖图使用 `position: 'top'`（更容易保留头部区域）
  - 依赖说明：`sharp` 平台二进制属于 optionalDependencies；若构建时被跳过导致 API 失败

## Agent 头像生成/默认图（外链来源）

- `app/api/admin/agents/generate-avatar/route.ts`：生成头像 URL（ui-avatars/robohash/avataaars 等）
- `database/init-sga-data.sql`、`scripts/init-sga-database.ts`：演示种子写死 Unsplash avatarUrl/photoUrl
- `components/workspace/demo-inspired-layout.tsx`：无 photoUrl/avatarUrl 时 UI 会 hardcode Unsplash 兜底

## 安全/风控

- `lib/security/csrf.ts`：CSRF
- `lib/security/rate-limiter.ts`：限流
- `lib/security/validation.ts`：通用校验

## 日志

- `lib/utils/logger.ts`：结构化日志
- `lib/utils/simple-logger.ts`：简化日志（多用于 demo/simple-db）

## 配置

- `lib/config/env.ts`：环境变量校验（Zod）+ 默认值
- `.env.example`：环境变量示例

