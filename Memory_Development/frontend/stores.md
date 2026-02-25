# 前端状态（stores）

> 来源：扫描 `app/store/**`。
>
> 注意：当前项目主要使用 **React useState/useRef** 管理组件状态，这些store文件是原NextChat模板遗留，部分未实际使用。

## Store 文件清单

| File | 说明 | 使用情况 |
| --- | --- | --- |
| app/store/index.ts | Store聚合导出 | 入口文件 |
| app/store/access.ts | 访问控制/API密钥配置 | NextChat遗留 |
| app/store/chat.ts | 聊天会话管理 | NextChat遗留，当前聊天用组件内useState |
| app/store/config.ts | 应用配置 | NextChat遗留 |
| app/store/mask.ts | 角色面具（prompt模板） | NextChat遗留 |
| app/store/plugin.ts | 插件管理 | NextChat遗留 |
| app/store/prompt.ts | Prompt管理 | NextChat遗留 |
| app/store/sd.ts | Stable Diffusion相关 | NextChat遗留 |
| app/store/sync.ts | 同步配置 | NextChat遗留 |
| app/store/update.ts | 更新检查 | NextChat遗留 |

## 实际状态管理方式

当前项目主要状态管理：

| 状态 | 管理方式 | 位置 |
| --- | --- | --- |
| 聊天会话列表 | `useState<ChatSession[]>` | enhanced-chat-with-sidebar.tsx |
| 当前会话ID | `useState<string>` | enhanced-chat-with-sidebar.tsx |
| 历史对话 | `useState` + 缓存对象 | enhanced-chat-with-sidebar.tsx |
| 用户信息 | `useState` + localStorage | user-profile-dialog.tsx |
| 认证Token | localStorage `auth-token` | 全局 |
| Agent列表 | API请求 + `useState` | demo-inspired-layout.tsx |
| 侧边栏折叠状态 | `useState<boolean>` | enhanced-chat-with-sidebar.tsx |

## 缓存策略

```tsx
// enhanced-chat-with-sidebar.tsx 中的缓存
const historyCacheRef = useRef<HistoryCache>({
  conversations: [],
  lastFetch: 0,      // 5分钟缓存
  hasMore: true,
  lastId: undefined
})

const messageCacheRef = useRef<MessageCache>({})  // 会话消息缓存
```

