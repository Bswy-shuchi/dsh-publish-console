# dsh-publish-console 设计契约

> 版本 v1 · 2026-12-01 · 参考主品牌：Vercel（`E:\DSH\workfiles\awesome-design-md-main\design-md\vercel\DESIGN.md`）

## 1. 档位与用途

低密度、长驻后台的操作页：一天用几次，每次十分钟内。目标是「填得对、看得见证据、导得出去」，不是浏览、不是营销。因此取 Vercel 的克制与 DSH 自己的主题 token，不做渐变、不做大图、不做动效。

## 2. 布局

- 内容列 `max-width: 880px`，左右内边距 `clamp(24px, 4vw, 48px)`，底部留出吸底栏高度 + 24px。
- 自上而下：标题区 → 阶段 0 账号卡 → 包信息 → 仓库 → 市场条目 → 导出。
- 分组纵向间距 `32px`；组内字段 `16px`；字段标签与控件 `6px`。
- 吸底栏：`position: sticky; bottom: 0`，上边 1px 发丝线，背景 `--dsw-alias-bg-base`，内边距 `12px 0`。

## 3. Token 表（只允许用这些）

### 颜色

| 用途 | Token |
| --- | --- |
| 页面背景 | `--dsw-alias-bg-base` |
| 卡片/输入框底 | `--dsw-alias-bg-layer-1` |
| 分组弱底、代码块 | `--dsw-alias-bg-layer-2` / `--dsw-alias-markdown-code-block` |
| 发丝线、输入框边 | `--dsw-alias-border-l2` |
| 卡片悬停边 | `--dsw-alias-border-l3` |
| 主文字 | `--dsw-alias-label-primary` |
| 次文字、说明 | `--dsw-alias-label-secondary` |
| 弱文字、占位 | `--dsw-alias-label-tertiary` |
| 强调/主按钮底 | `--dsw-alias-brand-primary` |
| 主按钮文字 | `--dsw-alias-bg-base` |
| 焦点环 | `--dsw-focus-ring-color`，宽 `--dsw-focus-ring-width` |
| 成功状态底 | `--dsw-alias-state-success-bg`（缺失时用 `--dsw-alias-bg-layer-2` + 绿字 `--dsw-alias-state-success-primary`） |
| 警告文案 | `--dsw-alias-state-warn-label` |
| 错误 | `--dsw-alias-state-error-primary` |
| 遮罩 | `--dsw-alias-bg-mask-1` |

不使用纯黑、纯白硬编码；不新增品牌色。

### 字号 / 行高 / 字重

| 角色 | 值 |
| --- | --- |
| 页面标题 | 20px / 28px / 500 |
| 分组标题 | 14px / 22px / 500 |
| 正文、输入 | 13px / 20px / 400 |
| 标签 | 12px / 18px / 500 |
| 说明、错误 | 12px / 18px / 400 |
| 胶囊 | 11px / 16px / 500 |
| 路径、文件名、JSON | 12px / 18px `--ds-font-family-code` |

### 间距 / 圆角 / 尺寸

- 间距刻度：`4 / 6 / 8 / 12 / 16 / 24 / 32`。
- 圆角：卡片与输入框 `8px`，胶囊 `999px`，弹层 `12px`。
- 控件高度：输入框与下拉 `34px`，主按钮 `34px`，次按钮 `30px`。
- 弹层宽 `min(760px, calc(100vw - 48px))`，最大高 `80vh`，正文区滚动。
- 选中态：`box-shadow: 0 0 0 1px` 焦点环色，不加粗。

## 4. 组件与状态矩阵

| 组件 | default | hover | focus-visible | disabled/只读 | loading | empty | error |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 文本输入 | layer-1 底 + l2 边 | 边 l3 | 焦点环 + 边 l3 | 底 layer-2、文字 tertiary | 值右对齐骨架条 | 占位文字 tertiary | 边 `state-error-primary` + 下方错误行 + `aria-invalid` |
| 人填输入（`data-human`） | 同输入，底换 `bg-skeleton`，标签后跟 11px「仅人填」 | 同输入 | 同输入 | — | — | — | 同输入 |
| 下拉 | 同输入 | 同输入 | 同输入 | 同输入只读 | — | — | 同输入 |
| 复选 | 13px 方框 | 边 l3 | 焦点环 | 文字 tertiary | — | — | — |
| 主按钮 | brand-primary 底 | 亮度 0.92（`filter`） | 焦点环 | 40% 不透明、`not-allowed` | 文案换成「正在导出…」+ 禁用 | — | 失败时按钮上方错误行 |
| 次按钮 | 透明底 + l2 边 | layer-2 底 | 焦点环 | 同主按钮 | 同主按钮 | — | — |
| 状态胶囊 | 见 §5 | 无 | — | — | 「检查中…」+ 骨架 | 「未查」tertiary | 红字 + 原因 |
| 提示框（导出结果） | layer-1 底 + l2 边，12px 圆角 | — | 内部首焦点可聚焦 | — | — | — | — |
| 预填条 | `bg-skeleton` 底 + l2 边 | 无 | 两个按钮可聚焦 | — | — | 无 `prefill.json` 时整条不渲染 | 文件不合法：边 `state-error-primary` + 「预填文件不可用：原因」+ 只有「忽略」 |
| 步骤带（六步） | 12px、tertiary、序号圆圈 l3 边 | 无（静态，不可点） | — | — | — | — | — |
| 选择弹层 | 同提示框，宽 640、max-h 70vh，body 可滚 | 列表行 layer-2 底 | 行可聚焦、Tab 陷阱 | — | 「扫描中…」行右对齐 | 没有候选：「没扫到可发布的包」+ 提示加扫描根 | 扫描根不存在：warning 行 + 保留已有候选 |
| 候选行 | 名称 13px 主色 + 版本/类型 11px 次要 | 底 layer-2 | 焦点环 | — | — | — | 技能条目整行 `not-allowed`，右侧「需先包成插件」；可发布的给「可发布」徽标 |
| 检查清单 | 每行 12px，id 用等宽 | 底 layer-2 | 「应用」按钮可聚焦 | — | 修复中按钮换「修复中…」 | 空态不渲染（未选包时整张卡不出现） | error 行左侧 2px `state-error-primary`、warn 行 `state-warn-label`、ok 行 tertiary |
| 凭据卡 | 两行：通道名 + `…abcd` + 登录名 | — | 输入与按钮可聚焦 | — | 保存中按钮换「保存中…」 | 未保存：「未保存 · 不填也能导出」+ `<details>` 获取说明 | 删除后复核失败：`state-warn-label`「仍有效，请去后台吊销」 |
| 就绪计数（底栏） | 12px tertiary，内容「还差 N 项：…」 | 无 | — | — | — | 必填齐时换成「必填项齐了，可以导出」 | 缺项时用 `state-warn-label` 色，不用红（红留给真错误） |

键盘：Tab 顺序 = 视觉顺序；弹层打开后 Tab 只在弹层内循环，Esc 关闭，关闭后焦点回到触发按钮。

## 5. 状态语义

- GitHub：`yes` 绿点 + 「存在 · 注册于 YYYY-MM-DD」；`no` 红点 + 「未找到」+ 注册链接；`unknown` 灰点 + 原因（「GitHub 查询受限」「网络不可达」「未查」）。
- npm：`yes` 绿点 + 「已有公开包 N 个」；`unknown` 灰点 + 「未知（新账号查询不到公开包）」——**不显示成「不存在」**；`unknown` 且原因是网络时显示原因。
- 账号卡右上角「重新检查」次按钮；两者都 `yes` 时卡片标题换成「账号已就绪」。
- 阶段 0 永远在最上面：账号没就绪时，下面字段仍可填，但吸底栏显示「账号未就绪，继续填表也可以」的灰字提示。
- 预填：只填空位，不覆盖已填内容；载入后必须点保存才落盘，页面明确写「确认后点保存」。账号与导出设置属于「填一次」的信息，「清空」不清它们。
- 暂存：底栏靠右一行 12px 灰字，四种状态 `idle`（不占位）/`pending`（有未保存的改动）/`saving`（暂存中…）/`saved`（已暂存 HH:MM）/`failed`（暂存失败，用 error 色）；它是状态播报不是操作，不给按钮。
- 人机分工的视觉标记：只有人知道的字段（GitHub/npm 用户名与作用域、两个 token、历史里补录的账号）用 `bg-skeleton` 灰底 + 标签后「仅人填」；AI 能从包里读出来的保持白底。表单区上方一行图例说明两色，不给每个字段加图标（视觉噪音）。

## 6. 文案

- 按钮是动词：保存、导出四份文件、检查账号、重新检查、复制、清空。
- 错误行说清「哪个字段、要什么」，不写「操作失败」。
- 一处品牌感：主按钮与焦点环用同一强调色，别处不重复。

## 7. 无障碍
- 正文对比度 ≥ 4.5:1，说明文字 ≥ 4.5:1。
- 每个输入有 `<label for>`；错误行 `aria-describedby` 指向。
- 复制结果用 `role="status" aria-live="polite"` 播报。
- 触控目标 ≥ 28px 高。

## 8. 三个取舍

**候选来自磁盘扫描，不来自对话。** Agent 最懂某个包想说什么，但它看不到页面里的实时状态；页面最懂规则，但不知道用户心里要发哪个包。所以分工是：页面扫出「有哪些东西可能值得发」，Agent 负责「这些字段怎么写更准」（`publish-fill` 写 `prefill.json`）。反过来让 Agent 决定发哪个包，用户就得在对话里点名目录，比在列表里点一下更绕。

**修复是按钮，不是自动执行。** 候选里可能包含正在运行的已装插件，静默改 `package.json` 等于给运行中的进程换零件。每条修复单独触发、写前留 `.bak.<时间戳>`、成功后立刻复检，用户看得见改了什么、也能退回去。代价是 error 多时要多点几次，这个代价比「打开插件发现被改过」小。

**凭据默认不留，留了就一键可删并复核。** 不填也能导出，导出件里没有 token。填了也只进 profile 下的 `credentials.json`（0600），页面只回末四位；删除时服务端用旧值再请求一次，告诉用户「真的失效了」还是「仍有效，去后台吊销」。这样「用完要删」不是一句提示，而是一个有回执的按钮。下一步若要「页内一键发布」，用的就是这个文件里的值 —— 那时它才从便利变成必要。
## 9. 一键发布区与进度窗口

- 按钮同「选择插件」用 data-primary（brand 底 + bg-base 字），禁用态只降 opacity 不换色；禁用原因写在按钮右侧的 meta 里，而不是收进 tooltip。有进行中的任务时按钮变「查看进度」，点了重新打开窗口。
- 进度窗口是独立弹层：顶部包名 + 状态 + 已用时（运行中每秒刷新），中间逐行 step，左侧 2px 色条表示 ok / failed / skipped，右上角 × 关闭；关掉不中断任务，回到页面点「查看进度」接着看。
- 出问题的行必须自带解法：检查项在错误文案下面用 12px tertiary 字给出「怎么做」，能机器改的给按钮，按钮文案写具体动作（生成 icon.png / 初始化本地仓库 / 写 README 骨架），不写笼统的「修复」；不能机器替的才给命令或路径。
- 失败时窗口里保留已完成的行，并在顶部显示 error 文本；不弹二次确认，因为每次执行都可重复，npm 版本已存在会被跳过。

## 10. 凭据卡：把「怎么建 token」写成可执行步骤

- 凭据卡里 `<details>` 展开后是编号步骤（1–4）+ 两条官方链接，不是一段连写的整段文字。省略号式的「勾 repo 与 Contents」正是让人建成一个没有建仓权限的 token 的原因，所以权限一条一行，且第一条就是最容易漏的 `Administration: Read and write`。
- 「检查能否建仓」按钮与「保存凭据」并排（保存是 data-primary），点击后用真实 API 探测权限：`GET /user` + 空 body `POST /user/repos`（422 = 有权限，403 = 没有，401 = token 失效）。它不创建任何东西，所以可以随便点。
- 判定结果用一行 12px 文本落在按钮下方，`role="status"`：ok 用 `--dsw-alias-state-success-primary`，缺权限/失效用 `--dsw-alias-state-error-primary`，检查中用 tertiary。禁止只把结果写进 notice 条——用户点的是这一块，答案必须留在这一块。
- 结论句带主语：ok 写「这个 token 能建仓（bswy-shuchi）」，缺权限写「能登录，但没有建仓权限（bswy-shuchi）」，避免用户以为是网络问题。
