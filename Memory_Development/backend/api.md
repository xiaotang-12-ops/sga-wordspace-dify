# Backend API 清单（Next.js App Router）

> 来源：根据 `app/api/**/route.*` 文件路径整理。

## 权限说明

| 标记 | 说明 |
|------|------|
| public | 无需登录 |
| user | 需要登录（任意角色） |
| admin | 需要ADMIN角色 |

## 管理端 API（admin）

| Path | Methods | Notes |
| --- | --- | --- |
| /api/admin/agents | GET, POST | GET：获取Agent列表；POST：创建Agent（支持 `loadingMessages`、`enableThinking`、`thinkTokensPerSecond`） |
| /api/admin/agents/[id] | GET, PUT, DELETE | Agent增删改查（支持更新 `loadingMessages`、`enableThinking`、`thinkTokensPerSecond`） |
| /api/admin/agents/[id]/test | POST | 测试Agent连接（Dify streaming SSE探测） |
| /api/admin/agents/generate-avatar | POST | 生成头像URL（ui-avatars/robohash等） |
| /api/admin/agents/test-config | POST | 测试连接配置（/parameters + /chat-messages SSE） |
| /api/admin/company | GET, PUT | 公司信息获取/更新 |
| /api/admin/company/logo | POST | 上传公司Logo |
| /api/admin/dashboard | GET | 获取仪表盘统计数据 |
| /api/admin/departments | GET, POST | 部门列表/创建 |
| /api/admin/departments/[id] | GET, PUT, DELETE | 部门增删改查 |
| /api/admin/users | GET, POST | 用户列表/创建 |
| /api/admin/users/[id] | PUT, DELETE | 用户更新/删除 |
| /api/admin/users/[id]/agents | GET, POST, DELETE | Agent权限管理 |

## 用户端 API（user）

| Path | Methods | Notes |
| --- | --- | --- |
| /api/user/agents | GET | 获取当前用户有权限的Agent列表（返回标准化后的 `loadingMessages`、`enableThinking`、`thinkTokensPerSecond`） |
| /api/user/profile | GET, PUT | GET：获取个人信息；PUT：更新个人信息（含头像URL） |
| /api/chat-sessions | GET, POST | 会话列表/创建 |
| /api/chat-sessions/[sessionId] | GET, PUT, DELETE | 会话详情/更新/删除 |
| /api/chat-sessions/[sessionId]/messages | GET, POST | 获取/添加会话消息 |
| /api/chat-messages | GET, POST | 消息操作 |

## 聊天/Dify 相关 API

| Path | Methods | Notes |
| --- | --- | --- |
| /api/dify-chat | POST | **主聊天接口**：Dify Chat适配，强制streaming，支持SSE聚合；按 Agent 配置启用 `delta.thinking`（`enableThinking`）；对 `workflow_finished` answer 去重避免重复回复 |
| /api/dify/[...path] | ALL | Dify代理（转发到Dify后端） |
| /api/dify/files/upload | POST | Dify文件上传代理 |
| /api/chat | POST | 通用聊天（NextChat遗留） |
| /api/chat/[agentId] | GET, POST | 指定Agent聊天 |

## 上传 API

| Path | Methods | Notes |
| --- | --- | --- |
| /api/upload | POST | 通用上传，返回base64 DataURL（管理端用户头像） |
| /api/upload/image | POST | 图片上传，保存到public/uploads/images，返回URL（普通用户头像） |
| /api/upload/process-image | POST | Agent图片处理，依赖sharp，返回photoUrl+avatarUrl |

## 系统/公共 API（public）

| Path | Methods | Notes |
| --- | --- | --- |
| /api/auth/login | POST | 用户登录，返回JWT token |
| /api/auth/logout | POST | 用户登出 |
| /api/company/info | GET | 获取公司基本信息（登录页展示） |
| /api/health | GET | 健康检查（Docker/K8s探针用） |
| /api/setup | POST | 创建演示用户（首次部署） |
| /api/system/init-admin | POST | 初始化管理员 |
| /api/system/init-check | GET | 检查是否需要初始化 |
| /api/system/simple-init-check | GET | 简化初始化检查 |
| /api/proxy-image | GET | 图片代理（解决跨域/Dify内网图片） |
| /api/files/download/[filename] | GET | 文件下载 |

## 测试/调试 API（开发环境）

| Path | Methods | Notes |
| --- | --- | --- |
| /api/test/db | GET | 数据库测试 |
| /api/test/db-connection | GET | 数据库连接测试 |
| /api/test-agent | POST | Agent测试 |

## 常用请求示例

### 用户登录
```bash
POST /api/auth/login
Content-Type: application/json

{ "username": "admin", "password": "123456" }
# 响应：{ "token": "eyJ...", "user": {...} }
```

### 获取用户Agent列表
```bash
GET /api/user/agents
Authorization: Bearer {token}
# 响应：{ "data": [{ "id": "...", "name": "...", ... }] }
```

### Dify聊天（SSE流式）
```bash
POST /api/dify-chat
Authorization: Bearer {token}
Content-Type: application/json

{
  "message": "hello",
  "conversationId": "",
  "agentConfig": { "difyUrl": "...", "difyKey": "...", "userId": "..." }
}
# 响应：SSE流（text/event-stream）
```
