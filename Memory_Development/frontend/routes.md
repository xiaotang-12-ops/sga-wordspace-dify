# 前端路由（Next.js App Router）

> 来源：根据 `app/**/page.*` 文件路径整理（排除 `app/api/**`）。

## 用户端路由

| Route | Page File | 说明 | 权限 |
| --- | --- | --- | --- |
| / | app/page.tsx | 入口页，重定向到登录或工作区 | public |
| /workspace | app/workspace/page.tsx | **主工作区**：Agent列表+聊天入口（DeepSeek风格） | user |
| /auth/login | app/auth/login/page.tsx | 登录页 | public |
| /auth/reset-password | app/auth/reset-password/page.tsx | 重置密码页 | public |
| /setup | app/setup/page.tsx | 初始化设置页（首次部署用） | public |

## 管理端路由（需要ADMIN角色）

| Route | Page File | 说明 |
| --- | --- | --- |
| /admin | app/admin/page.tsx | 管理端首页/仪表盘 |
| /admin/agents | app/admin/agents/page.tsx | Agent管理：增删改查、Dify配置、在线状态测试 |
| /admin/users | app/admin/users/page.tsx | 用户管理：增删改查、头像上传、Agent权限分配 |
| /admin/departments | app/admin/departments/page.tsx | 部门管理：增删改查 |
| /admin/company | app/admin/company/page.tsx | 公司设置：名称、Logo |

## 调试/测试路由（开发用）

| Route | Page File | 说明 |
| --- | --- | --- |
| /debug | app/debug/page.tsx | 调试页面 |
| /debug-history | app/debug-history/page.tsx | 历史对话调试 |
| /edge-test | app/edge-test/page.tsx | Edge函数测试 |
| /test-message-format | app/test-message-format/page.tsx | 消息格式测试 |

## 页面交互说明

### /workspace 工作区

1. **Agent卡片轮播**：3D旋转展示可用Agent
2. **点击聊天**：打开全屏聊天界面（`enhanced-chat-with-sidebar.tsx`）
3. **个人设置**：右上角用户头像下拉菜单 → 打开`user-profile-dialog.tsx`
4. **返回主页**：聊天界面左上角返回按钮

### /admin 管理端

1. **左侧导航**：Agent/用户/部门/公司设置切换
2. **Agent管理**：支持Dify连接测试、头像上传
3. **用户管理**：支持批量导入、Agent权限分配

