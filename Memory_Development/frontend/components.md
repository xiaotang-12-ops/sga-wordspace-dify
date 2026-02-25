# 组件清单

> 来源：扫描 `components/**` 与 `app/components/**` 下的 `.ts/.tsx/.js/.jsx`。

## 关键行为备注（排障用）

### 1) Agent 卡片/头像的"默认人物画像"来源

`components/workspace/demo-inspired-layout.tsx` 对 `agent.photoUrl/agent.avatarUrl` 做了 hardcode Unsplash 兜底：

```tsx
// components/workspace/demo-inspired-layout.tsx:556
src={agent.photoUrl || agent.avatarUrl || 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=400&h=600&fit=crop'}

// components/workspace/demo-inspired-layout.tsx:675
src={realAgents[selectedIndex].avatarUrl || 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=200&h=200&fit=crop'}
```

当 DB 没有写入 `avatarUrl/photoUrl`（或接口没返回）时，就会出现"系统自带人物画像"效果。

### 2) 系统"头像生成器"

- 前端组件：`components/ui/avatar-generator.tsx`
- 后端接口：`POST /api/admin/agents/generate-avatar`（见 `Memory_Development/backend/api.md`）

### 3) Dify 聊天必须走流式（SSE streaming）

当 Dify 应用类型为 `Agent Chat App` 时，`response_mode=blocking` 会返回 `invalid_param`。当前项目采用"统一 streaming + 必要时聚合"的策略：

- 前端聊天 UI：`app/components/enhanced-chat-with-sidebar.tsx`
  - 消费 `DifyStreamMessage.type === "content"` 的增量 chunk 实时更新内容
  - Stop 按钮调用 `difyClientRef.current.stopCurrentRequest()` 并把当前 `isStreaming` 消息标记为"已停止"
- 后端测试接口：
  - `POST /api/admin/agents/test-config`：在 `/parameters` 后追加 `/chat-messages(streaming)` SSE 探测
  - `POST /api/admin/agents/[id]/test`：Dify 平台同样用 streaming SSE 探测，更新 `agent.isOnline`

### 4) 用户头像 vs Agent 头像上传链路差异

**用户头像上传（两种场景）**：

| 场景 | 组件 | API | 返回值 | 依赖 |
|------|------|-----|--------|------|
| 管理端"用户管理" | `app/admin/users/page.tsx` | `/api/upload` | base64 DataURL | 无 |
| 普通用户"个人设置" | `components/user/user-profile-dialog.tsx` | `/api/upload/image` | 文件URL路径 | 无 |

```tsx
// 管理端用户头像：app/admin/users/page.tsx:313
const response = await fetch('/api/upload', { method: 'POST', body: uploadFormData })

// 普通用户自己上传头像（v0.2.0新增）：components/user/user-profile-dialog.tsx
const response = await fetch('/api/upload/image', { method: 'POST', body: formDataUpload })
// 返回：{ url: '/uploads/images/1234567890.png' }
```

**Agent 头像/照片上传**：

| 场景 | 组件 | API | 返回值 | 依赖 |
|------|------|-----|--------|------|
| 管理端"Agent管理" | `components/ui/super-simple-upload.tsx` | `/api/upload/process-image` | photoUrl + avatarUrl | sharp |

```tsx
// Agent 照片上传：components/ui/super-simple-upload.tsx:73
const response = await fetch("/api/upload/process-image", { method: "POST", body: formData })
// 返回：{ photoUrl: '...', avatarUrl: '...' }
```

### 5) 聊天界面关键样式说明（v0.1.8+ DeepSeek风格）

`app/components/enhanced-chat-with-sidebar.tsx` 聊天界面样式：

| 元素 | 样式 | 说明 |
|------|------|------|
| 智能体消息 | `text-gray-800 py-1` + `w-full` | 无背景框，全宽显示 |
| 用户消息 | `rounded-2xl px-4 py-2 bg-gray-100 text-gray-800` + `max-w-[80%]` | 淡灰色气泡，80%宽度 |
| 聊天容器背景 | `bg-white`（demo-inspired-layout.tsx:901） | 白色背景（v0.2.0修复） |
| 侧边栏展开按钮 | 左上角绝对定位 `absolute top-3 left-3` | 仅一个按钮（v0.2.0删除重复） |
| 新对话欢迎语 | 空 `messages: []` | 无默认欢迎语（v0.1.9移除） |

### 6) Agent 等待提示文案支持管理员自定义（v0.3.2）

- 管理端配置入口：`app/admin/agents/page.tsx`
  - 创建/编辑 Agent 弹窗新增“等待提示文案（每行一条）”输入框
  - 保存时提交 `loadingMessages: string[]`
- 用户侧数据来源：`app/api/user/agents/route.ts`
  - 对 `loadingMessages` 做数组化与去重标准化后返回
- 聊天渲染入口：`app/components/enhanced-chat-with-sidebar.tsx`
  - `TypingIndicator` 优先使用 `agentConfig.loadingMessages`
  - 未配置时回退到内置默认文案

### 7) 思考流显示（`[THINK]` / `agent_thought`）与速度控制（v0.3.3）

- 前端流式入口：`lib/enhanced-dify-client.ts`
  - 解析 `delta.thinking` 并回调 `DifyStreamMessage.type === "thinking"`
- 聊天渲染入口：`app/components/enhanced-chat-with-sidebar.tsx`
  - `Message` 新增 `thinkingContent`
  - 消息区优先渲染 `ThinkingStreamPreview`（思考过程），再渲染回答正文
  - 新增 `ThinkSpeedControl`（`token/s`），本地存储键：`chat_think_speed_tps`
  - 当 `content` 与 `thinkingContent` 都为空时才显示 `TypingIndicator`

### 8) 思考区折叠/展开（v0.3.4）

- 渲染入口：`app/components/enhanced-chat-with-sidebar.tsx`
  - `ThinkingStreamPreview` 支持长文本折叠预览与“展开/收起”切换
  - 流式阶段强制展开，流式结束后可折叠
  - 长度阈值控制自动折叠，避免思考文本占满聊天窗口

### 9) 思考速度控制修复（v0.3.5）

- 渲染入口：`app/components/enhanced-chat-with-sidebar.tsx`
  - 思考动画不再仅依赖 `isStreaming`，新增消息级 `shouldAnimateThinking`
  - 动画结束后通过 `onAnimationDone` 自动关闭该消息动画标记
  - `1 token/s` 场景按速度逐步推进，不再“瞬间全文输出”

### 10) THINK 按智能体开关 + 速度按智能体配置（v0.3.6）

- 管理端配置入口：`app/admin/agents/page.tsx`
  - 新增 `enableThinking`（是否启用 THINK）与 `thinkTokensPerSecond`（token/s）
- 聊天渲染入口：`app/components/enhanced-chat-with-sidebar.tsx`
  - 仅当 `agentConfig.enableThinking=true` 才消费 `thinking` 消息并渲染 `ThinkingStreamPreview`
  - 思考速度取 `agentConfig.thinkTokensPerSecond`，不再使用前端本地全局速度
- 主页配置传递：`components/workspace/demo-inspired-layout.tsx`
  - 将 `enableThinking`、`thinkTokensPerSecond` 注入 `agentConfig` 下传聊天组件

## 文件清单

| Area | File | 说明 |
| --- | --- | --- |
| app | app/components/enhanced-chat-with-sidebar.tsx | **核心聊天组件**：DeepSeek风格UI |
| app | app/components/file-card.tsx | 文件卡片展示 |
| app | app/components/simple-content-renderer.tsx | 简单内容渲染 |
| app | app/components/markdown.tsx | Markdown渲染 |
| app | app/components/artifacts.tsx | 工件展示 |
| app | app/components/auth.tsx | 认证组件 |
| app | app/components/emoji.tsx | 表情组件 |
| app | app/components/error.tsx | 错误展示 |
| app | app/components/enhanced-message-renderer.tsx | 增强消息渲染 |
| app | app/components/realtime-chat/* | 实时聊天相关 |
| components | components/workspace/demo-inspired-layout.tsx | **主页布局**：Agent展示+聊天入口 |
| components | components/user/user-profile-dialog.tsx | **用户设置弹窗**：含头像上传 |
| components | components/user/change-password-dialog.tsx | 修改密码弹窗 |
| components | components/admin/agent-management.tsx | Agent管理 |
| components | components/admin/user-management.tsx | 用户管理 |
| components | components/admin/company-settings.tsx | 公司设置 |
| components | components/admin/dashboard.tsx | 管理仪表盘 |
| components | components/admin/new-admin-layout.tsx | 管理端布局 |
| components | components/ui/super-simple-upload.tsx | Agent图片上传 |
| components | components/ui/avatar-generator.tsx | 头像生成器 |
| components | components/ui/* | 基础UI组件（button/input/dialog等） |
| components | components/chat/* | 嵌入式/移动端聊天 |
| components | components/auth/* | 登录参考组件 |
| components | components/layout/* | 布局组件 |
| components | components/error-boundary.tsx | 错误边界 |
| components | components/theme-provider.tsx | 主题提供者 |
