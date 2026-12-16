# /publish-listing 市场条目与曝光优化

用户要写或改 DSH 插件市场条目（中英文简介、分类、图标）、README、截图或安装说明时，用这份规则。曝光来自四个环节，按顺序都要过关：**被搜到、卡片上点进来、详情页说服、装得上**。不要用夸大换点击——贡献指南明确要求描述只陈述事实，审核会对照源码核对，夸大是条目被打回的首要原因。

## 0. 底线

- 只写实际存在的能力。数字、命令、工具名、技能名、API 名必须能在 `package.json`、代码或 README 里找到；找不到依据就删掉或问用户。
- 不用 `best`、`first`、`only`、`powerful`、`all-in-one` 这类营销词或最高级；不承诺排名、不刷星、不刷下载。
- 说明文字不写个人用户名、邮箱、账号 ID、本机路径或凭据；示例用 `<owner>/<repo>`、`@your-scope/your-plugin`、`<exportDir>` 等中性占位。
- 不手改 awesome-dsh-plugin 自动生成的 README；不在市场条目 yml 里加 `npm:` 字段（npm 关联是自动识别的）。
- 不写 `%DSH_PROFILE_DIR%\publish-console\config.json`（只能由页面写）；本技能最多只写 `<exportDir>/prefill.json`。凭据不写进任何文件，也不出现在回复里。

## 1. 先读事实

1. 找目标插件的 `package.json`：必须声明 `dsh.bundle`（monorepo 找子包）。有多个候选先问用户，不要猜。
2. 读 `package.json`：`name`、`version`、`license`、`repository`、`engines.dsh`、`peerDependencies` 里的 `@deepseek-ai/*`、`dsh.bundle`、`dsh.client`；再读 README、icon、`screenshots.json`，以及实际注册的工具 / 技能 / 命令或页面入口。
3. 提炼用户会搜的 3–6 个关键词（如"技能管理 开关 搜索"、"任务结束 通知 弹窗"）；每个词都要有代码证据。
4. 要落进发布表单时：只读 `%DSH_PROFILE_DIR%\publish-console\config.json` 的 `fields` 拿导出目录等，再看 `<exportDir>` 下的 `prefill.json` 或已导出的 `<owner>__<repo>.yml`。读不到就提示用户先在左侧「发布」填表或用 `/publish-fill`。
5. 仓库或条目还没建时，把待确认项标出来，不要编造仓库地址、图标 URL 或版本。

## 2. 发布表单字段（与页面校验一致）

| 字段 | 规则 |
| --- | --- |
| `summaryZh` | ≤ 80 字符、单行；中文一句 |
| `descriptionEn` | ≤ 200 字符、单行、以 `.` / `!` / `?` 结尾；英文一句 |
| `category` | 必须是下面的完整分类表之一 |
| `iconUrl` | 必须是 https 的 GitHub 托管位图（png / jpg / jpeg / webp），不接受 SVG 与第三方图床 |
| `installKind` | `market` / `npm` / `github` 之一；已发 npm 包时选 `npm` |

### 2.1 summaryZh 与 descriptionEn 怎么写

公式：**核心能力/对象 + 怎么用/给谁 + 用户会搜的具体名词**。第一屏的具体名词比形容词有用。

- 中文例：`技能管理面板：在侧边栏一键开关、搜索和分组已安装技能。`
- 英文例：`Skill manager panel for DeepSeek Harness: enable, disable, and organize installed skills from a searchable sidebar.`
- 通知类例：`桌面通知：DSH 任务结束或等待确认时弹出卡片，切走时提醒。` / `Desktop notifications for DeepSeek Harness: pop up a card when a task finishes or waits for your confirmation.`
- 中文和英文说同一组事实，可以不是逐字翻译，但要能对上。
- 不要用 `A plugin for...` 开头浪费字符；不写空泛词（`powerful`、`better experience`、`all-in-one`）。
- 英文句末加句号；写完后数一遍字符：`summaryZh` ≤ 80，`descriptionEn` ≤ 200（含标点）。

### 2.2 category

控制台可选分类（完整列表）：`agi` `ui` `usage` `theme` `model` `identity` `session` `memory` `tools` `wsl` `browser` `vision` `voice` `docs` `skill` `workflow` `git` `notify` `dev` `security` `remote` `market` `fun`。

- 选插件实际行为对应的：技能是 `skill`，主题/皮肤必须是 `theme`（会自动出现在市场的主题页，不要放 UI 增强），通知类是 `notify`。
- 拿不准就选最接近的，并在回复里说明理由；审核方可能改标签，不会因此直接打回。
- 纯依赖清单的 meta 包不要提交条目——把组成它的插件逐个列出。

### 2.3 iconUrl

- GitHub 托管的方形位图，建议 ≥ 96px（512px 更稳），主体与背景对比明显。
- 形如 `https://raw.githubusercontent.com/<owner>/<repo>/<branch>/icon.png`。
- SVG 与第三方图床会被拒；仓库或分支不存在前链接会 404。
- 只有 `icon.svg` 时，先用「发布」页检查里的「生成 icon.png」修复，或转成 PNG 后再填。

### 2.4 installKind

- 已经发布 npm 包 → `npm`（市场安装链首选 npm 包）；没有 npm 包 → 按实际选 `github` 或 `market`；仓库地址都没有时不要填。

## 3. README（详情页与市场回退截图的来源）

- 中文首段和英文首段尽量与 `summaryZh` / `descriptionEn` 同义，方便 `/publish-fill` 和发布页自动起草字段。
- 结构（英文正文 + 中文段，或双语并列）：
  1. 标题、一句话价值、hero 截图或 GIF、两行安装命令；
  2. Install：市场内一键安装、`dsh plugin add github:<owner>/<repo>` 或 npm 包名（必要时 `@版本`）、有 Release tarball 就给链接；
  3. 功能：按场景或结果分条，每条配真实截图或命令示例，只写存在的功能；
  4. 兼容性 / 限制：`engines.dsh` 或 peer `@deepseek-ai/*` 版本范围、平台、依赖、权限；
  5. 常见问题 / 排障：后文第 5 节的安装坑、数据存哪、卸载如何清理；
  6. 许可与来源署名。
- 图片用 GitHub 托管；示例用中性占位；不出现个人路径。
- 改 README 前先给用户看拟改段落，确认后再写入，不覆盖无关内容。

## 4. screenshots.json（卡片转化的关键）

- 放在 `package.json` 旁（monorepo 放子包目录），列 1–8 个相对路径（不以 `/` 开头、不含 `..`），或写成 `{"screenshots": [...]}`。
- 只接受 GitHub 托管的图片。第一张放主界面或核心价值，后续放功能细节。
- 作者声明的截图直接显示在市场卡片上（零额外请求）；没有声明时，要打开安装弹窗才从 README 自动抽图。
- 截图里不要出现 token、个人路径或真实私密内容。没有现成截图就给拍摄清单（截哪个界面、对应哪条功能），不要编造文件路径。
- 改完次日夜间构建自动生效，不需要再提 PR。

## 5. 安装与下载统计（让"下载量"可展示、可排序）

- **npm 发包**：市场展示 30 天 npm 下载量并可按它排序；`package.json` 的 `repository` 要指回被收录仓库。发布后只认 registry 的 `dist-tags.latest` 与 `dist.tarball`（全量 packument 可能滞后数分钟）；核对 latest 是你的版本、tarball 能下载。
- **GitHub Release 预构建 `.tgz`**：市场安装顺序是 npm → Release tarball → 仓库源码；tarball 能显著降低源码安装失败。条目 `tarball` 用 `latest/download/<不带版本号的文件名>` 或钉住 tag 的地址。
- `githubReleaseDownloads` 是公开仓库 Release 资产累计下载（含校验和等配套文件，不等于安装数）；npm 下载是滚动 30 天。两者不相加、不当成安装数宣传。
- 安装坑：发布后 24 小时内的版本要显式 `@版本` 才装得上；native 依赖需要 `allowBuilds` 或改用预构建 tarball；官方 peer 的预发布版本范围要写显式分支（如 `">=0.0.1-rc.1 <0.1.0 || >=0.1.0-rc.1 <0.2.0-0"`）避免 ERESOLVE；准确声明 `engines.dsh` 或 lockstep peer，卡片才能正确显示兼容性。
- 不建议任何刷下载、刷星的做法。

## 6. 过审自查

- 仓库有 `dsh.bundle`（根 `package.json` 或子包）与 `cordis.patch.yml`、真实可用代码；不是占位、抢名或纯 README 仓库。
- 仓库含 `dsh-plugin` topic；创建满 1 天；持续维护；一个 PR 最多 3 条；不改其它条目。
- 描述与代码一致（数字、命令、API 名都能核对）；分类正确。
- 收到 `held: author`：在同一个分支改完并留一条评论；不自己重新生成 README。
- 条目 PR 只改 `data/plugins/<owner>__<repo>.yml`（monorepo 是 `<owner>__<repo>--<path>.yml`）。

## 7. 产出格式

1. **字段表**：`字段 | 当前值 | 建议值 | 依据`；依据写到文件/代码位置。
2. **可直接粘贴的值**：`summaryZh`、`descriptionEn`、`category`、`iconUrl`，以及英文/中文各一段的 README 首段。
3. **按影响排序的待办**：卡片截图 > 安装可靠性 > 描述关键词 > 兼容性声明 > README 细节；标出哪些需要用户拍板（实拍截图、是否发 npm、钉哪个 tag）。
4. **可选预填**（用户明确要求时）：按 `publish-fill` 的完整字段集写 `<exportDir>/prefill.json`，结构为 `{ "schemaVersion": 1, "generatedAt": "<ISO>", "fields": { ... }, "notes": [...] }`。`fields` 完整包含 `packageName`、`npmScope`、`version`、`license`、`publishNpm`、`publicSource`、`repoOwner`、`repoName`、`category`、`summaryZh`、`descriptionEn`、`iconUrl`、`installKind`、`exportDir`；缺必填身份字段就提示先 `/publish-fill`，不要写不完整的文件。页面「载入」只填空位：表单已有旧文案时，先清空对应字段再载入或手动替换，并写进 notes 说明来源。
5. **改文件**（README、`screenshots.json`）：先给拟改内容；用户确认后再写入，写前留 `.bak` 备份或说明改动，不覆盖无关内容。
