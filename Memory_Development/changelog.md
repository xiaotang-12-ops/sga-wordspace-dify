# Changelog（历史版本）

> 规则：时间倒序；`index.md` 只保留最近 3 个版本快照，旧记录沉淀到这里。

## v0.3.6 (2026-02-13)

- **THINK 思考流深度修复（替换 `v0.3.3 ~ v0.3.5` 的实验性方案）**
  - **用户提问**：
    1. 希望在管理员配置每个智能体时，单独设置思考速度（token/s）。
    2. `THINK` 不是所有智能体都要，需按智能体单独开关。
    3. 当前实现导致“思考和回答混在一起、缺字、换行错乱、闪现后回退再慢打、非 THINK 智能体双回复”。
  - **问题根因**：
    1. `/api/dify-chat` 对 SSE 行做了激进 JSON“清洗/修复”（反斜杠与 Unicode 二次处理），会破坏合法内容，导致缺字与换行错乱。
    2. THINK 拆分规则对标记变体不鲁棒（空格/全角/大小写场景），导致回答误入思考区。
    3. 流式去重只做简单前缀判断，未覆盖重叠片段与累计片段混发，造成重复、闪烁、串台。
    4. 思考动画门控本身可用，但上游流内容错误会触发“先全量显示再回退”的错觉。
    5. 流式阶段在只收到单个 `[THINK]` 时就提前写入 `thinking` 缓冲，等第二个 `[THINK]` 到达后无法回滚，造成“回答文本被永久挤进思考框”。
  - **问题场景**：
    - 前端先看到一整段思考或思考+回答混合文本，随后又变成黄色慢打；
    - 思考区还没结束，主回答提前出现；
    - 非 THINK 智能体出现异常重复正文；
    - 同一轮回答出现断词、丢字、换行错位。
  - **修复方案**：
    1. **后端解析降复杂**：`app/api/dify-chat/route.ts` 移除破坏性 JSON 清洗链，改为原始 `JSON.parse`，失败仅跳过该 SSE 行。
    2. **后端增量合并重构**：新增 `appendStreamDelta`，统一处理累计/增量/重叠片段，避免重复或截断。
    3. **THINK 拆分统一**：后端 `message/agent_message`、`agent_thought`、`workflow_finished` 全链路统一按 THINK/ANSWER 拆分并分别输出 `delta.thinking` 与 `delta.content`。
    4. **标记匹配增强**：`[THINK]` 支持空格、全角括号、大小写变体，双开标记拆分优先。
    5. **前端合并策略同步**：`app/components/enhanced-chat-with-sidebar.tsx` 的 `mergeStreamText` 增加重叠合并，`extractThinkingAndAnswer` 与后端规则对齐。
    6. **显示时序强约束**：保留 `shouldHoldAnswerUntilThinkingDone` 门控，思考动画未结束时禁止主回答露出。
    7. **按智能体配置生效**：延续每个 Agent 的 `enableThinking` 与 `thinkTokensPerSecond`，非 THINK 智能体不再渲染思考通道。
    8. **单标记防污染补丁**：新增 `hasCompleteThinkSegment`（后端/前端各一份），仅当 THINK 片段“完整闭合或双开标记齐全”时才写入思考区；单个 `[THINK]` 仅等待后续分片，不再提前入思考缓存。
    9. **误去重根因修复（本轮追加）**：前后端流合并函数移除 `includes` 级别去重（会吞合法重复片段，如第二个 `[THINK]`），改为“累计前缀 + 末尾重发 + 尾首重叠”三段式合并，确保标记、换行、重复词不被误删。
    10. **思考门控释放兜底（本轮追加）**：`ThinkingStreamPreview` 的 `onAnimationDone` 回写改为按 `message.id` 跨会话定位，不再依赖当前激活会话，避免“动画结束但回答仍被门控”。
    11. **高速度回锁修复（本轮追加）**：当思考速度较高（如 `30`）时，动画可能先结束，再被后续 `content/complete` 更新强制把 `shouldAnimateThinking` 改回 `true`，导致回答长期被门控。已改为：仅在“思考文本实际增长”时重开动画；`complete` 阶段沿用当前状态，不再无条件回锁。
    12. **思考后等待态可视化（本轮追加）**：当思考文本已输出完、但主回答仍未返回时，思考框头部新增小转圈与“查询中”提示，避免用户误判系统已停止。显示条件：`hasThinking=true`、`shouldAnimateThinking=false`、`isStreaming=true`、`answer空`；回答一旦到达自动隐藏。
    13. **工作区入口与占位能力收敛（本轮追加）**：
       - 中央 3D 智能体卡片：点击当前激活卡片可直接进入对话；点击非激活卡片先切换选中。
       - 右侧智能体头像：支持直接点击进入对话（与“智能对话”按钮行为一致，受在线与配置校验约束）。
       - `语音通话` / `智能会议` / `交互历史`：在当前工作区未接后端流程时先隐藏，不再显示禁用占位按钮，避免误导用户。
    14. **占位功能彻底删除（本轮追加）**：按用户确认，工作区右侧操作区已移除 `语音通话`、`智能会议`、`交互历史` 的前端占位实现与开关变量，不再保留“前端仅隐藏”模式。
  - **影响文件**：
    - `app/api/dify-chat/route.ts`
    - `app/components/enhanced-chat-with-sidebar.tsx`
    - `components/workspace/demo-inspired-layout.tsx`
    - `Memory_Development/index.md`
    - `Memory_Development/changelog.md`
  - **记录人**：Codex（小雅）

## v0.3.5 (2026-02-13)

- **该条记录已并入 `v0.3.6`**
  - 说明：本版本为阶段性实验修复，最终有效方案已归档到 `v0.3.6`，不再单独作为可用基线。

## v0.3.4 (2026-02-13)

- **该条记录已并入 `v0.3.6`**
  - 说明：折叠/展开功能仍保留，但其行为定义与思考流时序最终以 `v0.3.6` 为准。

## v0.3.3 (2026-02-13)

- **该条记录已并入 `v0.3.6`**
  - 说明：本条为首轮接入记录，已被后续深度修复替换；请以 `v0.3.6` 的行为描述为唯一准入基线。

## v0.3.2 (2026-02-13)

- **Agent 等待提示文案可配置（每个智能体独立）**
  - **用户提问**：希望管理员可以给每个智能体配置“转圈等待文案”（例如“我正在思考”“我正在查询请稍等”），让用户等待时有动态反馈。
  - **问题根因**：
    1. 聊天加载状态文案硬编码在 `app/components/enhanced-chat-with-sidebar.tsx` 的 `TypingIndicator` 中。
    2. `Agent` 数据模型和管理端表单没有“等待文案”字段，无法按智能体保存与下发。
  - **问题场景**：用户发问后助手在等待 Dify 返回期间，只能看到固定文案，无法体现不同智能体风格。
  - **修复方案**：
    1. **数据层**：`Agent` 模型新增 `loadingMessages`（`String[]`，映射列 `loading_messages`）。
    2. **管理端 API**：`POST/PUT /api/admin/agents` 新增 `loadingMessages` 校验（去重、去空、每条长度上限、条数上限）。
    3. **用户端 API**：`GET /api/user/agents` 对 `loadingMessages` 做标准化（兼容数组/字符串/JSON字符串），保证前端拿到稳定 `string[]`。
    4. **管理端 UI**：`app/admin/agents/page.tsx` 创建/编辑弹窗新增“等待提示文案（每行一条）”，提交时随 Agent 保存。
    5. **聊天 UI**：`TypingIndicator` 优先使用 `agentConfig.loadingMessages` 轮播展示；未配置时回退默认文案。
  - **影响文件**：
    - `prisma/schema.prisma`
    - `app/api/admin/agents/route.ts`
    - `app/api/admin/agents/[id]/route.ts`
    - `app/api/user/agents/route.ts`
    - `app/admin/agents/page.tsx`
    - `components/workspace/demo-inspired-layout.tsx`
    - `app/components/enhanced-chat-with-sidebar.tsx`
    - `Memory_Development/index.md`
    - `Memory_Development/backend/api.md`
    - `Memory_Development/database/index.md`
    - `Memory_Development/frontend/components.md`
  - **记录人**：Codex（小雅）

## v0.3.1 (2026-01-10)

- **修复历史对话重命名功能 & 下拉菜单样式**
  - **改动背景**：
    1. 用户反馈点击历史对话的"重命名"按钮后没有任何反应
    2. 下拉菜单和标题文字在视觉上重叠，影响阅读
  - **根因分析**：
    - 历史会话列表渲染代码只设置了 `renamingHistoryId` 和 `renamingHistoryTitle` 状态
    - 但没有对应的输入框UI来响应这些状态变化
    - 对比"当前会话"部分有完整的 `editingSessionId === session.id ? <input /> : <span />` 条件渲染
    - 历史会话部分只有 `<span>{conv.name}</span>`，缺少输入框条件判断
    - 下拉菜单默认样式可能是半透明的，和标题文字重叠时看起来混乱
  - **改动内容**：
    1. `app/components/enhanced-chat-with-sidebar.tsx` 历史会话渲染部分（约2599-2680行）：
       - 添加条件判断：`(isLoaded && session && editingSessionId === session.id) || (!isLoaded && renamingHistoryId === conv.id)`
       - 为真时显示输入框（支持Enter保存、Esc取消）
       - 为假时显示标题文本
       - 编辑状态时隐藏下拉菜单
    2. 同文件，下拉菜单 `DropdownMenuContent` 样式优化：
       - 添加 `side="bottom" sideOffset={8}` 明确从下方弹出并增加偏移
       - 添加 `bg-white shadow-lg border border-gray-200` 确保不透明白色背景
  - **涉及文件**：`app/components/enhanced-chat-with-sidebar.tsx`

## v0.3.0 (2026-01-09)

- **彻底修复侧边栏三个点按钮不可见问题**
  - **改动背景**：用户反馈悬浮历史对话时看不到三个点（更多操作按钮），特别是长标题对话。此问题在 v0.2.6-v0.2.9 多次尝试修复（flex-1、min-w-0、truncate、absolute定位等），但始终无法彻底解决。
  - **调试过程**：
    1. 通过浏览器控制台诊断脚本发现：按钮 DOM 元素存在，但位置跑到了侧边栏右边界外
    2. 检查容器宽度发现：`.group` 宽度 335.87px，但侧边栏实际只有约 320px，内容超出了侧边栏
    3. 追溯父容器发现：ScrollArea 内部有一个 `display: table` 的 div（Radix UI 实现细节），允许内容无限撑开
    4. 通过脚本测试 `display: block` 覆盖后，按钮位置恢复正常
  - **根因分析**：
    - Radix ScrollArea 的 Viewport 内部渲染了一个 `display: table` 的 div，用于让内容可以自然撑开并滚动
    - 在有固定宽度侧边栏的场景下，`display: table` 会让内容宽度超出容器
    - 三个点按钮使用 `absolute right-3` 定位，相对于超宽的父容器（relative）定位后，实际位置跑到了侧边栏右边界外
    - 侧边栏的 `overflow: hidden` 把超出部分裁剪掉了，所以按钮不可见
  - **改动内容**：
    1. `components/ui/scroll-area.tsx` 第13行：
       - 原：`<ScrollAreaPrimitive.Viewport className="h-full w-full rounded-[inherit]">`
       - 改：`<ScrollAreaPrimitive.Viewport className="h-full w-full rounded-[inherit] [&>div]:!block">`
       - 说明：`[&>div]:!block` 是 Tailwind 选择器语法，选中子 div 并强制设为 `display: block`，覆盖 Radix 的 `display: table`
    2. `app/components/enhanced-chat-with-sidebar.tsx` 第2514行（当前会话按钮容器）：
       - 原：`className="absolute right-3 top-1/2 -translate-y-1/2 z-10 opacity-0 group-hover:opacity-100 transition-opacity"`
       - 改：`className="absolute -right-2 top-1/2 -translate-y-1/2 z-10 opacity-0 group-hover:opacity-100 transition-opacity"`
       - 说明：`right-3`（12px）改为 `-right-2`（-8px），负值让按钮往右移，贴近侧边栏右边界
    3. `app/components/enhanced-chat-with-sidebar.tsx` 第2521行（当前会话按钮样式）：
       - 原：`className="w-8 h-8 rounded-full bg-gray-200 shadow border border-gray-300 text-gray-700 hover:text-gray-900 hover:bg-gray-300 p-0"`
       - 改：`className="bg-transparent border-none shadow-none text-gray-400 hover:text-gray-600 hover:bg-transparent p-1"`
       - 说明：去掉圆形背景、边框、阴影，改为低调浅色样式
    4. `app/components/enhanced-chat-with-sidebar.tsx` 第2603行（历史会话按钮容器）：同上，`right-3` 改为 `-right-2`
    5. `app/components/enhanced-chat-with-sidebar.tsx` 第2610行（历史会话按钮样式）：同上，改为低调浅色样式
  - **影响文件**：
    - `components/ui/scroll-area.tsx`（第13行）
    - `app/components/enhanced-chat-with-sidebar.tsx`（第2514、2521、2603、2610行）
  - **技术要点**：
    - Radix UI 的 ScrollArea 使用 `display: table` 是为了让内容可以自然撑开并启用滚动，但在固定宽度侧边栏场景下会导致溢出
    - 用浏览器控制台脚本先测试 CSS 修复方案，确认效果后再落盘代码，是高效的前端调试方式
    - 负值 `right`（如 `-right-2`）在 absolute 定位中表示往右移动（超出 relative 父容器右边界）

## v0.2.9 (2026-01-08)

- **按钮悬停可见 & Agent自动测试改进**
- **问题根因**：
    1. 会话列表按钮依赖 `group-hover` 且被文字挤占空间，悬停区域过小/不稳定导致长标题时按钮看不到。
    2. 按钮容器绝对定位但缺少相对定位父容器，导致悬停生效但按钮漂移到可视区外；管理端 Agent 编辑/创建仍渲染手动“测试连接”按钮，更新时只在配置变更时自动测试；测试过程没有“连接中”提示，失败原因未在弹窗内展示。
  - **修复方案**：
    1. 会话行改为 `relative + pr-12`，按钮容器绝对定位在右侧并保持 hover 显示（`opacity-0 group-hover:opacity-100`），补充相对定位父容器，标题用 `min-w-0 block truncate`，保证悬停即可必现按钮且不被挤压。
    2. 管理端：移除 `ConnectionTest` 手动按钮，新增 `isConnectionTesting` 状态；创建/更新无条件先调用 `/api/admin/agents/test-config`，显示“连接中”动画，成功/失败均在同一块提示并附带后端返回的失败原因；测试失败直接拦截保存，成功后再提交并更新时间戳。
  - **影响文件**：`app/components/enhanced-chat-with-sidebar.tsx`、`app/admin/agents/page.tsx`

## v0.2.8 (2026-01-08)

- **长标题按钮可见性 + 管理端测试连接补全**
  - **问题根因**：
    1. 历史会话标题行使用行内元素且缺少 `min-w-0`，`truncate` 不生效，长标题挤压掉右侧编辑/删除按钮。
    2. `/admin/agents` 页面引用了 `ConnectionTest` 与 `handleConnectionTestResult` 但未导入/未定义，导致测试连接功能缺失甚至运行时报错；测试结果也未与 UI 状态绑定。
  - **修复方案**：
    1. 历史会话行：外层 `flex` 加 `min-w-0`，标题 `span` 改为 `block min-w-0 truncate` 并保留最大宽度限制，保证按钮始终可见。
    2. 管理端页面：导入 `ConnectionTest` 组件，新增 `connectionTestResult` 状态与 `handleConnectionTestResult`，在自动/手动测试时同步更新状态与提示；平台切换/重置表单时重置测试结果。
  - **影响文件**：`app/components/enhanced-chat-with-sidebar.tsx`、`app/admin/agents/page.tsx`

## v0.2.7 (2025-01-08)

- **补全编辑智能体对话框 + 保存自动测试连接**
  - **改动背景**：用户希望Agent保存时自动测试连接，不要单独的测试连接按钮。经检查发现编辑智能体对话框UI缺失
  - **改动内容**：
    1. 添加编辑智能体对话框UI（复用添加对话框的表单结构）
    2. 创建Agent时：先测试连接，测试通过才创建（v0.2.3已实现）
    3. 更新Agent时：仅当API配置变化时测试连接，测试通过才更新（v0.2.3已实现）
    4. 无单独的"测试连接"按钮
  - **影响文件**：`components/admin/agent-management.tsx`（第718-838行：添加编辑对话框）
  - **技术说明**：
    - `handleCreateAgent`：调用`/api/admin/agents/test-config`测试，失败则`setError`并return
    - `handleUpdateAgent`：检测`api_url`/`api_key`/`platform`变化，变化时才测试

## v0.2.6 (2025-01-08)

- **彻底修复长标题按钮不可见**
  - **改动背景**：用户反馈v0.2.2的修复无效，长标题时编辑/删除按钮仍然看不到
  - **根因分析**：之前只添加了 `flex-shrink-0` 和 `min-w-0`，但 `truncate` 在 flex 布局中需要配合明确的宽度限制才能生效
  - **改动内容**：
    1. 标题容器使用 `style={{ maxWidth: 'calc(100% - 56px)' }}` 明确限制最大宽度（56px = 两个按钮宽度）
    2. 按钮容器使用 `ml-auto` 替代 `ml-2`，确保始终靠右显示
    3. 父容器改用 `gap-2` 替代 `justify-between`
  - **影响文件**：`app/components/enhanced-chat-with-sidebar.tsx`
    - 第2473-2539行：当前会话列表项布局重构
    - 第2588-2624行：历史会话列表项布局重构
  - **技术说明**：`truncate` 需要元素有明确的宽度限制才能工作，`flex-1` 只会让元素扩展，不会限制宽度

## v0.2.5 (2025-01-08)

- **修复历史对话点击后位置变化**
  - **改动背景**：用户反馈点击历史对话后，该对话会跑到列表最前面，希望位置保持不变
  - **根因分析**：`groupConversationsByDate` 函数只按日期分组，但同一日期分组内没有排序。当对话从"未加载"变为"已加载"时，它在合并数组中的位置改变，导致显示顺序变化
  - **改动内容**：在 `groupConversationsByDate` 函数中，对每个日期分组内的对话按 `created_at` 时间戳降序排序（最新的在前）
  - **影响文件**：`app/components/enhanced-chat-with-sidebar.tsx`（第866-895行：修改groupConversationsByDate函数）
  - **技术说明**：排序时兼容秒级和毫秒级时间戳，小于10000000000的视为秒级并转换为毫秒级进行比较

## v0.2.4 (2025-01-08)

- **修复会话重命名功能**
  - **改动背景**：用户反馈"修改会话名称点了没反应"，经分析发现 `saveRename()` 函数只更新本地状态，没有调用 API 保存到后端
  - **改动内容**：
    1. `saveRename()` 改为 async 函数
    2. 检查被编辑的会话是否有 `difyConversationId`
    3. 有则调用 `renameHistoryConversation()` 保存到 Dify 后端
    4. 没有（本地新会话）则只更新本地状态并 toast 提示
  - **影响文件**：`app/components/enhanced-chat-with-sidebar.tsx`（第1668-1698行：重写saveRename函数）
  - **技术说明**：历史对话的重命名会通过 `difyClientRef.current.renameConversation()` 调用 Dify API；本地新会话因为还没有 difyConversationId，只更新前端状态

## v0.2.3 (2025-01-08)

- **新对话逻辑优化 + Agent保存自动测试**
  - **改动背景**：用户反馈两个问题：1.从历史对话点击新建还是会创建新对话，应该跳转到已有的空对话；2.配置Agent时希望保存时自动测试连接，而非单独点击测试按钮
  - **改动内容**：
    1. **新对话逻辑优化**：`createNewSession` 改为先查找是否已有空的非历史对话（`messages.length === 0 && !isHistory`），有则跳转，无则创建
    2. **Agent保存自动测试**：`handleCreateAgent` 和 `handleUpdateAgent` 在保存前先调用 `/api/admin/agents/test-config` 测试连接，测试失败则显示错误不保存
  - **影响文件**：
    - `app/components/enhanced-chat-with-sidebar.tsx`（第1228-1267行：重写createNewSession逻辑）
    - `components/admin/agent-management.tsx`（第146-207行：handleCreateAgent添加测试连接；第209-270行：handleUpdateAgent添加测试连接，仅配置变化时测试）
  - **技术说明**：更新Agent时只有当api_url、api_key、platform发生变化才进行连接测试，避免无意义的测试请求

## v0.2.2 (2025-01-07)

- **会话列表三项修复**
  - **改动背景**：用户反馈3个问题：1.长标题时删除/重命名按钮看不到；2.空对话时不应允许新建；3.选择早期历史对话后顺序混乱
  - **改动内容**：
    1. **长标题操作按钮不可见**：给按钮容器添加 `flex-shrink-0` 防止被压缩，给标题添加 `min-w-0` 确保truncate生效
    2. **空对话时禁止新建**：在 `createNewSession` 中检查当前会话的 messages 是否为空，为空则toast提示
    3. **历史会话顺序混乱**：在 `ChatSession` 接口新增 `originalCreatedAt` 字段保存原始创建时间，加载历史对话时保存该值，UI渲染时优先使用该字段进行日期分组
  - **影响文件**：`app/components/enhanced-chat-with-sidebar.tsx`
    - 第794-805行：`ChatSession` 接口新增 `originalCreatedAt?: string`
    - 第1228-1254行：`createNewSession` 添加空会话检查
    - 第1470-1500行：`loadHistoryConversation` 保存 `originalCreatedAt`
    - 第2520行：使用 `s.originalCreatedAt || lastUpdate` 进行日期分组
    - 第2481-2482行、第2558-2562行：按钮容器添加 `flex-shrink-0`
  - **技术说明**：问题3的根因是加载历史对话后 `lastUpdate` 可能被设为当前时间，导致日期分组错误；通过保存原始 `created_at` 解决

## v0.2.1 (2025-01-07)

- **交互优化四项修复**
  - **改动背景**：用户反馈4个问题：1.单个Agent时不应旋转；2.当前聊天历史对话无法删除；3.用户管理的批量导入功能无后端实现；4.智能体输出时强制滚动到底部影响用户查看历史。
  - **改动内容**：
    1. **单Agent不旋转**：自动旋转条件从 `realAgents.length === 0` 改为 `realAgents.length <= 1`，只有2个以上Agent才轮播
    2. **删除批量导入功能**：移除前端的批量导入UI和相关状态/函数（因后端API `/api/admin/users/import` 从未实现）
    3. **修复会话删除功能**：新增 `deleteSession(sessionId)` 函数，支持删除当前会话；启用之前被注释的删除按钮
    4. **智能滚动+回到底部按钮**：
       - 扩展 `ScrollArea` 组件支持 `viewportRef` 和 `onScrollCapture`
       - 添加 `isUserScrolling` 状态检测用户是否正在查看历史
       - 用户距离底部超过150px时不自动滚动，并显示"回到底部"浮动按钮
  - **影响文件**：
    - `components/workspace/demo-inspired-layout.tsx`（第354行：条件改为 `<= 1`）
    - `components/admin/user-management.tsx`（删除批量导入相关代码约80行）
    - `app/components/enhanced-chat-with-sidebar.tsx`（新增deleteSession函数、智能滚动逻辑、ArrowDown图标导入）
    - `components/ui/scroll-area.tsx`（扩展支持viewportRef和onScrollCapture）
  - **技术说明**：
    - 智能滚动通过检测滚动位置判断用户是否在底部附近（阈值150px）
    - "回到底部"按钮为圆形设计，位于消息区右下角
    - 删除会话支持：无difyConversationId的本地会话直接删除；有difyConversationId的会话走历史删除流程

## v0.2.0 (2025-01-07)

- **多项UI优化**
  - **改动背景**：用户反馈3个问题：1.普通用户无法设置头像；2.返回主页加载背景变黑；3.历史对话顶部栏有重复菜单按钮
  - **改动内容**：
    1. **普通用户头像上传**：给Camera按钮添加实际的上传功能，调用`/api/upload/image`接口上传图片
    2. **修复返回主页背景色**：聊天界面容器从`bg-black`改为`bg-white`
    3. **删除重复菜单按钮**：删除顶部栏agent头像旁边的展开按钮，保留左上角的展开按钮
  - **影响文件**：
    - `components/user/user-profile-dialog.tsx`（添加handleAvatarUpload函数、修改Camera按钮）
    - `components/workspace/demo-inspired-layout.tsx`（第901行：bg-black→bg-white）
    - `app/components/enhanced-chat-with-sidebar.tsx`（删除第2563-2574行的重复按钮）
  - **技术说明**：
    - 头像上传支持5MB以内的图片，上传后自动填入avatarUrl字段
    - 上传时显示loading状态，Camera按钮变为旋转图标

## v0.1.9 (2025-01-07)

- **用户消息气泡样式优化 + 去除默认欢迎语**
  - **改动背景**：用户希望用户消息气泡颜色改为淡灰色、高度更紧凑；新对话不要显示默认的"你好！我是xxx"欢迎消息。
  - **改动内容**：
    1. **用户消息气泡样式**：`bg-blue-600 text-white py-3` → `bg-gray-100 text-gray-800 py-2`
    2. **去除默认欢迎语**：初始会话和新建会话的 `messages` 改为空数组 `[]`
  - **影响文件**：
    - `app/components/enhanced-chat-with-sidebar.tsx`（第907-913行、第1220-1239行、第2719-2724行）
  - **技术说明**：
    - 新对话现在直接显示欢迎页（"今天有什么可以帮到你?"），不再有AI的默认问候语
    - 用户消息气泡更简洁，与DeepSeek风格一致

## v0.1.8 (2025-01-07)

- **智能体回复样式优化 - DeepSeek风格延续**
  - **改动背景**：用户希望智能体回复样式更接近DeepSeek：去掉消息框框，内容占满宽度。
  - **改动内容**：
    1. **去掉智能体消息框**：移除 `bg-white border border-gray-200 shadow-sm rounded-2xl px-4 py-3`，改为简单的 `text-gray-800 py-1`
    2. **智能体回复全宽显示**：容器从 `max-w-[80%]` 改为 `w-full`（仅智能体消息）
    3. **用户消息保持不变**：用户消息依然是蓝色气泡样式 `rounded-2xl px-4 py-3 bg-blue-600 text-white`
  - **影响文件**：
    - `app/components/enhanced-chat-with-sidebar.tsx`（第2715-2734行）
  - **技术说明**：
    - 仅样式调整，功能逻辑未变
    - 用户/智能体消息使用不同的宽度和样式策略

## v0.1.7 (2026-01-06)

- **聊天控制台日志降噪**
  - **问题根因**：前端渲染时对所有消息无差别 `JSON.parse`，普通文本必触发异常捕获并打印“不是有效JSON”；同时消息渲染组件常驻 `console.log`，导致控制台每次重渲染都刷屏，误以为“页面在刷新”。
  - **修复方案**：
    1. `parseJsonResponse` 增加 JSON 形态判定（仅 `{`/`[` 开头才尝试解析），并把解析日志与异常提示限制在 dev 环境。
    2. 删除 `EnhancedMessageContent` 常驻输入日志，降低噪声。
  - **影响文件**：
    - `app/components/enhanced-chat-with-sidebar.tsx`

## v0.1.6 (2026-01-06)

- **聊天页面UI改版 - DeepSeek风格**
  - **改动背景**：用户希望聊天页面UI更加简洁美观，参考DeepSeek的设计风格（不包括深度思考和联网搜索功能）。
  - **改动内容**：
    1. **新对话按钮**：从蓝色填充按钮改为白底圆角按钮 + RotateCcw图标，文案改为"开启新对话"
    2. **会话列表**：移除"当前会话"/"历史会话"分组标题，会话项只显示标题（移除"消息数•日期"），更简洁的hover效果
    3. **欢迎页**：大标题改为"今天有什么可以帮到你?"，输入框在欢迎页居中显示（卡片式设计），placeholder改为"给 {AgentName} 发消息"，保留Agent头像展示
    4. **输入框**：卡片化设计，更大圆角（rounded-2xl），阴影效果（shadow-sm），按钮颜色调整为更柔和的蓝色（bg-blue-500），居中对齐（max-w-4xl mx-auto）
    5. **顶部栏**：空状态时不显示（欢迎页已有Agent头像），有消息时简化显示只有头像+名称
    6. **新增图标导入**：Clock, RotateCcw（来自lucide-react）
  - **影响文件**：
    - `app/components/enhanced-chat-with-sidebar.tsx`（主要改动文件，约150行样式调整）
    - `Memory_Development/index.md`
    - `Memory_Development/changelog.md`
  - **技术说明**：
    - 核心功能（Dify流式调用、文件上传、会话管理）未受影响
    - 仅涉及样式和布局调整，无业务逻辑变更
    - 空状态和有消息状态使用不同的输入框布局

## v0.1.5 (2026-01-06)

- **首页头像回显/历史对话删除/文本选中高亮修复**
  - **问题根因**：
    - 用户头像：`GET /api/user/profile` 的查询条件使用了 `where: { userId: jwt.userId }`，但 JWT 里的 `userId` 实际存的是数据库主键 `User.id`（登录时写入），导致查不到用户数据，前端回退到默认头像。
    - 历史对话删除：历史对话被加载进 `sessions`（`isHistory=true`）后，UI 只保留了重命名按钮，“删除”入口只存在于“未加载历史会话”列表，导致“点开后删不了”。
    - 文本选中高亮：部分输入区域/组件缺少统一的 `::selection` 样式，选中后颜色对比不足，看起来像“没有选中效果”。
  - **问题场景**：
    - 在管理端/个人资料更新头像后，首页仍显示默认头像。
    - 点击某个历史对话进入当前会话后，左侧列表只剩“重命名”，删除按钮消失，需要刷新重进才能删。
    - 输入框/文本框选中文字没有明显高亮反馈。
  - **修复方案**：
    1. 修复 `GET /api/user/profile`：按 `id` 查询（与登录 JWT 写入保持一致），并将 `user` 放到 `try` 外避免 catch 引用导致运行时异常。
    2. 补齐“已加载历史会话”的删除入口：在 `sessions.isHistory` 列表中增加删除按钮，复用现有 `deleteHistoryConversation`；删除前增加确认提示，明确将同步删除 Dify 端对话且不可恢复。
    3. 全局增加 `::selection`：在 `app/globals.css` 统一设置选中背景/文字颜色，保证全站可见。
  - **影响文件**：
    - `app/api/user/profile/route.ts`
    - `app/components/enhanced-chat-with-sidebar.tsx`
    - `app/globals.css`
    - `Memory_Development/index.md`
    - `Memory_Development/changelog.md`

## v0.1.4 (2026-01-05)

- **Agent 头像/照片上传稳定性修复（sharp 可用性）**
  - **问题根因**：
    - Agent 上传走 `POST /api/upload/process-image`，后端依赖原生模块 `sharp`；其平台二进制属于 optionalDependencies，构建阶段可能被跳过，导致运行时 `require('sharp')` 失败。
    - 由于 `sharp` 在路由模块顶层加载失败，Next 会返回 **HTML 500 错误页**；前端再执行 `response.json()` 就会报 `Unexpected token '<'`（误导为“JSON 解析错误”）。
  - **问题场景**：
    - “用户头像上传”正常（走 `POST /api/upload`，返回 base64 DataURL），但“Agent 头像/图片上传”失败（走 `/api/upload/process-image`）。
    - 前端弹窗提示：`Unexpected token '<', '<!DOCTYPE ... is not valid JSON`，同时容器日志可见 `sharp` 加载失败。
  - **修复方案**：
    1. **构建期强制补齐 sharp optional 依赖**：`docker/app/Dockerfile.prod` 在 `npm ci` 后增加 `npm install --include=optional --no-save sharp@0.34.3`，并加入 `node -e "require('sharp')"` 的 `sharp-ok` 断言，避免“带病镜像”。
    2. **后端接口改为可降级报错**：`app/api/upload/process-image/route.ts` 将 `sharp` 改为函数内动态加载；当 `sharp` 不可用时返回 JSON 错误 `SHARP_UNAVAILABLE`（不再返回 HTML）。
    3. **前端错误提示防御性增强**：`components/ui/super-simple-upload.tsx` 在失败时按 `content-type` 读取 JSON 或 text，避免再次出现 “Unexpected token '<'”，并校验服务端返回必须包含 `photoUrl/avatarUrl`。
  - **影响文件**：
    - `docker/app/Dockerfile.prod`
    - `app/api/upload/process-image/route.ts`
    - `components/ui/super-simple-upload.tsx`
    - `Memory_Development/index.md`
    - `Memory_Development/backend/api.md`
    - `Memory_Development/backend/services.md`
    - `Memory_Development/frontend/components.md`
    - `Memory_Development/changelog.md`

## v0.1.3 (2026-01-05)

- **Dify 流式聊天全链路修复（测试成功=可聊天）+ Docker 编排稳定性修复**
  - **问题根因**：
    - Dify 的 `Agent Chat App` **不支持** `response_mode=blocking`（会返回 `invalid_param`），而系统内存在阻塞模式调用/假阳性测试。
    - 管理端“测试连接”原先只测 `/parameters`，导致“测试成功但实际聊天失败”。
    - 聊天 UI（`EnhancedChatWithSidebar`）仅处理 `complete`，未消费流式 `content` chunk，导致“必须流式输出”无法满足；停止按钮只对空消息生效。
    - `docker-compose.yml` 固定网段 `172.25.0.0/16` 与本机已有网络（如 `frp_default`）冲突；Nginx 健康检查使用 `localhost` 可能优先解析到 `::1` 造成误判。
  - **问题场景**：
    - 后台配置 Dify 后显示“测试成功”，但进入聊天返回 `404/400`，容器日志提示 `invalid_param`。
    - 聊天界面无法实时流式输出，或停止生成无效。
    - `docker compose up` 报网络网段冲突，或 nginx `healthcheck` 反复失败。
  - **修复方案**：
    1. **客户端统一流式**：`lib/enhanced-dify-client.ts` 强制 `stream: true`，并增强错误信息（读取 `response.text()`）；SSE 解析支持 `[DONE]/finish_reason` 结束与附件字段兼容。
    2. **网关层强制 streaming + 阻塞兼容**：`app/api/dify-chat/route.ts` 对 Dify 始终使用 `response_mode: "streaming"`；当外部 `stream:false` 时在服务端聚合 SSE 后返回 OpenAI JSON（避免再触发 blocking）；同时对 `difyKey` 日志打码。
    3. **前端真正流式渲染**：`app/components/enhanced-chat-with-sidebar.tsx` 处理 `message.type === "content"` 实时累加更新；Stop 按钮改为停止当前 `isStreaming` 消息并保留已生成内容。
    4. **测试成功=可聊天**：`app/api/admin/agents/test-config/route.ts` 在 `/parameters` 后追加 `/chat-messages(streaming)` SSE 探测；`app/api/admin/agents/[id]/test/route.ts` 同步改为 streaming 探测，避免假在线。
    5. **Docker 稳定性**：`docker-compose.yml`/`docker-compose.china.yml` 调整 `app-network` 子网到 `172.29.0.0/16` 避免冲突；Nginx 健康检查改用 `127.0.0.1` 避免 IPv6 `localhost` 误判。
  - **影响文件**：
    - `lib/enhanced-dify-client.ts`
    - `app/components/enhanced-chat-with-sidebar.tsx`
    - `app/api/dify-chat/route.ts`
    - `app/api/admin/agents/test-config/route.ts`
    - `app/api/admin/agents/[id]/test/route.ts`
    - `lib/api/dify.ts`
    - `docker-compose.yml`
    - `docker-compose.china.yml`

## v0.1.2 (2026-01-05)

- **开发记忆体系补强：数据库文档独立 + 默认头像来源沉淀**
  - **问题根因**：
    - `Memory_Development/` 只有 `backend/` 与 `frontend/` 两块，数据库文档归在 `backend` 下，导致 DB/种子/初始化相关信息查找分散。
    - 之前排查到的“Agent 创建后出现 Unsplash 人像”没有被沉淀到开发记忆，后续很容易反复踩坑。
    - 自动生成的 API 清单未识别 `export { POST }` 的导出形式，导致 `/api/admin/agents/generate-avatar`、`/api/admin/agents/test-config` 的 `Methods` 空白。
  - **问题场景**：
    - 创建/浏览 Agent 时，页面出现“系统自带人物画像”，难以判断图片来源（UI 兜底？DB 种子？还是头像生成器？）。
    - 想快速回答“默认头像从哪里来、在哪改、影响哪些位置”，但 Memory 文档缺少聚合记录。
  - **修复方案**：
    1. 新增 `Memory_Development/database/`：将原 `Memory_Development/backend/database.md` 迁移为 `Memory_Development/database/index.md`，并更新 `index.md` 文档索引。
    2. 在数据库文档补充“Seed/演示数据”章节：记录 `database/init-sga-data.sql` 与 `scripts/init-sga-database.ts` 中写死的 Unsplash `avatarUrl/photoUrl`。
    3. 在前端组件文档补充“默认头像兜底”记录：`components/workspace/demo-inspired-layout.tsx` 的 hardcode Unsplash fallback（与你截图的 DOM 证据一致）。
    4. 修正文档 `Memory_Development/backend/api.md`：补齐 `generate-avatar` 与 `test-config` 的 `POST` 方法，并注明导出形式。
    5. 更新后端模块索引：纠正 `lib/auth/index.ts` 中 `session-manager` 的真实状态（已注释而非运行时引用）。
  - **影响文件**：
    - `Memory_Development/index.md`
    - `Memory_Development/changelog.md`
    - `Memory_Development/backend/api.md`
    - `Memory_Development/backend/services.md`
    - `Memory_Development/frontend/components.md`
    - `Memory_Development/database/index.md`

## v0.1.1 (2026-01-04)

- **用户创建失败定位增强 & 潜在崩溃点修复**
  - **问题根因**：
    - 后端创建用户接口在校验失败时会返回结构化的字段错误 `error.details`，但前端仅展示了 `error.message`（统一为“请求参数错误”），导致无法定位具体字段。
    - `lib/auth/index.ts` 仍然 `import` 了不存在的 `./session-manager`，当代码路径触发 `@/lib/auth` 聚合导入时会直接报错。
  - **问题场景**：
    - 管理端“用户管理”页面创建用户时，控制台仅看到“请求参数错误/创建失败”，但不知道具体是哪一个字段不合法（例如密码长度、邮箱格式等）。
  - **修复方案**：
    1. 前端创建用户失败时解析后端响应：把 `error.details` 展示成“字段：提示”的多行文本，并在提示框启用换行显示（便于直接定位哪个字段不通过）。
    2. 前端在提交前增加关键前置校验：密码长度（≥6）与邮箱格式（非空时）直接在页面提示，减少无意义请求。
    3. 移除 `lib/auth/index.ts` 对缺失 `session-manager` 的引用，避免潜在运行时崩溃。
    4. 更新用户接口允许可选字段传 `null`（用于“清空字段”的场景，例如清空邮箱/部门/头像等）。
  - **影响文件**：
    - `app/admin/users/page.tsx`
    - `app/api/admin/users/[id]/route.ts`
    - `lib/auth/index.ts`

## v0.1.0 (2026-01-04)

- **建立 Memory_Development（项目记忆系统）**
  - **问题根因**：
    - 项目来源为外部拉取，缺少统一的“项目快照/接口清单/结构索引”，导致每次排查/开发都需要重复翻仓库，全局搜索成本高且容易信息污染。
  - **问题场景**：
    - 新接手时无法快速回答“有哪些 API/页面路由/核心模块在哪里”，沟通与排障效率低。
  - **修复方案**：
    1. 按“大型项目（API≥10）”结构创建 `Memory_Development/`，提供索引入口与拆分文档。
    2. 生成并落盘：API 路由表、前端路由表、组件清单、stores 清单、数据库/服务端模块索引。
  - **影响文件**：
    - `Memory_Development/index.md`
    - `Memory_Development/backend/api.md`
    - `Memory_Development/database/index.md`
    - `Memory_Development/backend/services.md`
    - `Memory_Development/frontend/routes.md`
    - `Memory_Development/frontend/components.md`
    - `Memory_Development/frontend/stores.md`
    - `Memory_Development/changelog.md`
