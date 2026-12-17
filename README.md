# dsh-publish-console

DSH 左侧栏的「发布」页：从本机已有的插件里挑一个要发布的包，检查它是否够得着上架门槛并逐条补全，确认 GitHub 与 npm 账号就绪，再导出市场条目、PR 正文、发布配置与一份可交给 Agent 执行的发布提示词。临时 token 可以存在页面里、用完一键删除并复核失效。

## 它解决什么

插件在本机能跑，不等于别人能装。上架一套流程散在四处：npm 包名与作用域、GitHub 仓库与 topic、市场条目 YAML、PR 正文。写错一项，CI 打红叉，或者市场收录后装不上。这个页面把「需要人拍板的事」和「容易填错的事」分开：

- 需要人做的：注册账号、点 2FA、决定包名与是否公开源码、在会话里交付 PAT / npm token、最后点发布。
- 这个页面做的：扫出可发布的包、检查上架条件并逐条修复、账号存在性检查、字段校验、按仓库真实形状生成 YAML 与 PR 正文、算出「从哪一步开始」。
- Agent 做的：拿着导出件执行建仓、推送、打开 PR。

## 工作方式

```
侧栏「发布」
   │
   ├─ ① 选择插件        扫工作区 + 已装插件 + 技能目录，给出可发布清单
   ├─ ② 检查            上架条件逐条判定（error / warn / ok），每条可一键修复，改前留 .bak
   ├─ ③ 阶段 0 账号      GET api.github.com/users/<login>   /   npm search maintainer:<name>
   ├─ ④ 凭据（可选）     存本机文件、只回末尾四位、删除时用旧 token 复核 401
   ├─ ⑤ 表单            包 / 仓库 / 市场 / 导出目录（选中插件后自动填能推的字段）
   └─ ⑥ 一键发布         页面内执行；也可导出四份文件留档
```

四份文件写在 `<导出目录>\<owner>__<repo>\` 下（一个包一个目录，第二个包不会覆盖第一个）：
`发布配置.json` · `<owner>__<repo>.yml` · `PR正文.md` · `发布提示词.md`。

起点阶段由账号现状决定：GitHub 没有 → 从 P2 建仓前开始；GitHub 有、npm 没有 → 从 P3 注册 npm 开始；两者都有 → 从 P1 打包开始。

## 使用顺序

页面顶部有一条六步带，走完一步点亮一步：选插件 → 检查 → 填表 → 保存 → 凭据 → 一键发布（收口时删掉临时 token）。发布在页面里就能发完，不用新开对话。

「选择插件」扫三类来源：工作区里的包（含 `publish/` 下的改名副本）、profile 里已装的插件、`~/.agents/skills` 下的技能。技能不能直接上架——市场只收声明了 `dsh.bundle` 的仓库，所以技能条目在列表里是灰的，提示「需先包成插件」。选中的包会把 `package.json` 里**描述身份**的字段直接写进表单：包名、npm 作用域、版本、许可、仓库名——即使表单里原来有值也覆盖，因为选另一个包就是要发另一个包，留着上一个包的包名会把版本发错仓库。本地开发插件的 `package.json` 里 `name` 是 `@local/<裸名>`（DSH 本地安装的占位作用域，不能用于发布），选包时会换成已保存的账号作用域：先取凭据里的 npm 登录名，再取表单里保存的 npm 作用域，再退 GitHub 登录名；找不到账号作用域时包名只留裸名并提示补填，`local` 作用域在保存/导出/发布前会被校验拦下。中英文简介同样跟着包走：README 里**中英各写一段**（谁在前都行），中文取中文那一段的第一句（≤80 字），英文取英文那一段（单行、补句号、≤200 字符）；哪边 README 没写，就退回 `package.json#description` 里对应的语言（不足 30 字符的短描述只算名字，有 README 段时让位）。**两边都无条件重写**：某个语言在这个包里找不到取材原文时，那一行会被清空并提示「没有可取材的原文」，而不是留着上一个包的句子——否则中文来自新包、英文还是旧的，市场条目就会一半新一半旧（`suggested.missing` 会告诉你缺哪边）。**选包会重写这两行**——改完简介后就别再点「选包」。检查器写出来的 README 骨架带 `dsh-publish-console: readme-skeleton` 标记，这种骨架不会被当成简介，免得「这一段要写清……的说明」被填进表单。剩下的是判断题，只填空位：仓库所有者（GitHub 账号）、分类、图标地址、安装方式。页面提示会告诉你是按哪个包填的、简介是不是自动起草的、哪一边需要你补。

「检查」把上架门槛拆成逐条判定：manifest、包名、版本、许可、`dsh.bundle`、`dsh.client` 平台、`client.js` 是否存在、`exports`、`files`、README、图标、patch id、git 仓库。error 必须清零才能导出；warn（比如还没建 git 仓库）可以先放着。能机器改的项旁边都有修复按钮，按钮上直接写着要干什么（写 README 骨架、生成 icon.png、初始化本地仓库…），写入前会把原文件复制成 `.bak.<时间戳>`，改完自动复检。图标用运行时自带的 zlib 现画一张 180×180 png（有 `icon.svg` 就取它的两个主色）；本地仓库只写一个空的 `.git` 骨架（HEAD/config/refs），不替你提交——页内发布走 GitHub API，本地 git 只影响这条检查。

发布默认在页面里完成（「一键发布」卡）。`/publish` 只是没有页面时的后路：它会在 `<导出目录>` 下找含 `发布提示词.md` 的子目录——只找到一个就直接用，找到多个会先把候选（目录名、包名、导出时间）列出来让你选；你也可以直接在指令里点名，如 `/publish dsh-media-desk`。四份文件始终留在磁盘上，不用上传、不用粘贴。

底部操作栏右侧实时显示「还差 N 项：字段名…」，必填项没齐时导出会直接告诉你缺哪个。

## 一键发布

导出之后有两条路，页面上都给了：

- **页内直发**（推荐）：在「一键发布」区点「开始发布」。Host 用凭据区里保存的两个 token，依次做——建仓（`POST /user/repos`）、把包里的文件推到仓库（跳过 `tests/`、`tools/`、`.bak`）、设置 `dsh-plugin` topic、发 npm（自建 gzip tarball 后 `PUT registry.npmjs.org/<name>`）、fork 市场仓库并提 PR。
- **进度窗口**：点下「开始发布」会弹出进度窗，一行一步（打包 → 建仓 → 推文件 → topics → npm → 市场 PR），每完成一步就出现，带状态色条、耗时、失败原因与产物链接。任务在 Host 后台跑，关掉窗口不会中断；回来点「查看进度」接着看。`POST /execute` 立刻返回 `jobId`（202），页面每 700ms 轮询 `GET /execute/status?id=`，所以长任务不会把浏览器卡住。
- **交给 Agent**：敲 `/publish`（多个包时用 `/publish <仓库名>`），让 Agent 按提示词逐段跑（步骤与页内一致，区别是它在对话里给你贴证据）。

页内直发只读用户目录、不写：`package.json` 的改名与 `files` 收敛都在内存里做，仓库里落的是改好的版本；本地包一个字节都不动。

再次发布同一个插件时：同名仓库会原地更新内容，并从仓库里删掉本地已经删除的旧文件；已存在的文件和 `package.json` 都带 sha 覆盖写入，不会再因为缺 sha 失败。npm 只有版本号比已发布的新才会发新版本——版本没改时会提示「已存在，跳过发布；要发新版本请先把版本号改大」，所以改完内容记得把版本号加一位。带作用域的包首次发布会明确按公开（public）提交（包内 `publishConfig.access` 也会写成 `public`）——不声明的话 npm 会把新作用域包当私有包，回复 402「You must sign up for private packages」。

市场 PR：条目文件名用 GitHub 登录名的真实大小写（以 `/user` 返回为准，如 `Bswy-shuchi__<repo>.yml`），小写写入会和别人提交的正确文件撞成重复文件。每个插件单独一条分支 `market-<repo>`，不会把不同插件的条目塞进同一个 PR；再次发布只会复用指向本条分支的未合入 PR，fork 的 `main` 上别人开的 PR 不会被当成自己的。**PR 提交/更新成功 ≠ 市场已上架**：上游 `main` 里已经有该条目才算「已上架」，否则记录与进度里写「PR 待合并」，并给出 PR 链接；合并后重新刷新发布记录会自动变成「已上架」。提 PR 前会先把 fork 的 `main` 与上游同步（`merge-upstream`）；若上游改过 `.github/workflows` 而 token 没勾 `workflow`，这一步会失败并提示「给 token 补勾 workflow，或到 fork 页面点 Sync fork 后再发布」，不会拿着旧分支硬提一个含旧条目的 PR。历史记录里同名的多次发布只保留最新的一条，旧的失败记录不会盖住后来的成功。

## 临时 token 从哪来、交给谁、什么时候删

- **GitHub**：完整步骤（含注册）见 [`assets/账号与Token指南.md`](assets/账号与Token指南.md)。简单版：Settings → Developer settings → Personal access tokens → *Tokens (classic)* → Generate new token (classic) → Expiration 7 days → 勾 `repo` 和 `workflow`（`workflow` 只用于市场 PR 同步 fork 主分支；只勾 `repo` 也能发布，但遇到上游改过 `.github/workflows` 时需手动到 fork 页面点 Sync fork）→ 复制 `ghp_…`。不建议用 fine-grained：建仓与推文件实测仍常报 403。贴进「凭据」区的 GitHub 输入框，登录名填 GitHub 用户名，先点「检查能否建仓」再点「保存凭据」。
- **npm**：npmjs.com → Access Tokens → Generate New Token → **Granular Access Token** → 勾 *Bypass two-factor authentication (2FA)* → *Read and write (publish and stage)* → *Only select packages and scopes* 选 `@你的npm用户名`（不要 All packages）→ Organizations 不授权 → 有效期 30 天（临时用 7 天也行）→ 复制 `npm_…`。贴进 npm 输入框，登录名填 npm 用户名。注意 2027-02-28 后 bypass-2FA 直接发布 token 全部失效，长期自动化改用 trusted publishing 或 staged publishing。
- 两个 token 存在 `%DSH_PROFILE_DIR%\publish-console\credentials.json`（`0600`），页面只回末四位；「删除并复核」会删掉文件、再用旧值请求一次 `/user` 与 `/-/whoami`——返回 401 才算真删了。
- 发布完（三处地址都打开确认过）就点「删除并复核」，不要留到 7 天过期。

## 暂存：填到一半不会丢

表单每改一次，900 毫秒后写一份草稿到 profile 目录的 `draft.json`，底栏显示「已暂存 16:57」。关掉页面、切走、甚至换个会话再回来，打开时会把草稿合并回表单，并提示「已恢复上次未保存的草稿（16:57）」。

草稿和保存回答是两份文件，优先级也是分开的：**草稿 > 指令预填 > 已保存的配置**。因为草稿是你自己敲的字，可能是半句、可能不合校验，所以它不经过 `validate`；点「保存」成功后草稿文件被删除，明确保存永远赢过旧草稿。点「清空」同样会丢掉草稿，避免把清空前的半成品又恢复回来。

## 从对话里预填

在会话里说一句「帮我把发布表单填好」，Agent 会加载运行时技能 `publish-fill`：读包的 `package.json`、README、`icon.png`、git remote，把字段写进 `<导出目录>\prefill.json`，然后告诉你填了哪些、依据是什么、还缺什么。

页面打开时读这个文件，显示「Agent 预填了 N 个字段」和「还缺：…」；点「载入」只填空位，不覆盖你已经填过的值，也不会自动保存。保存时若载入过预填，会顺手删掉 `prefill.json`，避免下次又弹一遍。

预填不是绕过校验：字段过的是和手填完全一样的 `validate`，不合法就显示错误码而不是合并。`prefill.json` 由 Agent 写、由页面消费，`config.json` 只由页面写 —— 两条写路径不交叉。

## 写市场条目与曝光优化

在会话里问「这个插件的市场条目、README 怎么写更容易被搜到」或直接敲 `/publish-listing`，Agent 会加载运行时技能 `publish-listing`：先读 `package.json`、README 与实际能力，再给一张「当前 / 建议 / 依据」的字段表、可直接粘贴的 `summaryZh`、`descriptionEn`、`category`、`iconUrl`，以及按影响排序的待办（卡片截图、README 首屏、`screenshots.json`、npm 与 Release tarball、兼容性声明、常见安装坑和过审自查）。

技能正文在 [`assets/publish-listing.md`](assets/publish-listing.md)，规则与市场贡献指南和本页校验保持一致：`summaryZh` ≤ 80 字符、`descriptionEn` ≤ 200 字符且单行句号结尾、分类为市场 CI 的 23 个、图标必须是 GitHub 托管的 png/jpg/webp。它只做建议并可选写 `<导出目录>\prefill.json`（字段须齐全才能通过页面校验），不发布、不写 token、不改 `config.json`。

## 记住的信息

`config.json` 保存整张表单，包括 GitHub / npm 用户名和上次检查的账号状态。所以账号、作用域、导出目录、许可、是否发 npm 这些只需要填一次；页面「清空」只清当前插件的信息（包名、仓库名、简介、图标），账号和导出设置保留。

## 安装

```
plugin_manager install_bundle target=D:\DSH 插件制作\dsh-publish-console
```

在 DSH 里执行；装完侧栏「插件市场」下面出现「发布」。

## 交接：/publish

插件 apply 时向 skills 服务注册一个运行时技能 `publish`：`invocation { modelInvocable: false, userInvocable: true }`，provider 标为 `publish-console`。

用户在对话框敲 `/publish`（或 `/publish <仓库名>` 点名），就把「选包 → 读导出件 → 按 P1–P6 执行 → 逐段贴证据」注入会话；模型不会自动加载它，避免和普通对话抢触发。技能正文只做指路：先列 `<exportDir>` 下含 `发布提示词.md` 的子目录，一个直接用、多个让用户选、一个都没有就停下；配置优先读该目录的 `发布配置.json`，工序读同目录的 `发布提示词.md`。文本与 `发布流程/10` 互相引用，改了一边记得跑 `node scripts/sync-flow.mjs` 并重启插件。

## 接口

所有路由挂在 `/publish-console/api`，每次请求先过 `connection.requestRejection`（DSH 的连接门禁），未登录一律 403。

| 方法 | 路径 | 作用 |
| --- | --- | --- |
| GET | `/config` | 读取上次保存的配置、存储位置、账号快照、凭据状态、`prefill.json` 的内容、未保存的 `draft` |
| PUT | `/config` | 校验并保存配置（含扫描根）；`consumePrefill: true` 时保存成功后删除 `prefill.json`；保存成功后也会删除 `draft.json` |
| PUT | `/draft` | 写草稿（不校验，允许半填）；GET `/config` 会在 `draft` 字段里回它 |
| DELETE | `/draft` | 丢弃草稿，回 `removed`；草稿不存在也算成功 |
| GET | `/candidates` | 扫 `?roots=`（可多值，缺省用已保存的扫描根）下的可发布包与技能 |
| POST | `/inspect` | 逐条检查一个候选包的上架条件；扫描集外的目录返回 400 `not-candidate` |
| POST | `/apply-fixes` | 应用某几条检查项的修复（写前留 `.bak`），返回复检结果 |
| POST | `/select` | 选中一个候选：读它的 `package.json` 与 README，身份字段（包名/作用域/版本/许可/仓库名）与中英文简介一起覆盖写，判断题字段只填空；`@local/` 占位作用域会换成已保存的账号作用域（`scopeReplaced`/`scopeUsed`/`scopeMissing` 告诉页面换没换），返回合并后的表单、草稿来源与检查结果 |
| GET | `/credentials` | 只回两个通道的「有没有 / 末四位 / 登录名 / 时间」，不回 token |
| PUT | `/credentials` | 保存凭据到 profile 的 `credentials.json`（0600） |
| DELETE | `/credentials` | 删除凭据，并用刚删掉的 token 各请求一次，回 `verified` 供页面判定是否真的失效 |
| POST | `/token-check` | 检查 GitHub token 能否建仓：`GET /user` 拿登录名，再空 body 的 `POST /user/repos`（422 = 有权限，403 = 没有）。可传 `token` 测一个还没保存的，不传则测已保存的 |
| POST | `/accounts` | 检查 GitHub 与 npm 账号（缺省用已保存字段） |
| POST | `/repo` | 检查仓库是否存在、年龄、topic、`dsh.bundle` |
| POST | `/export` | 校验后在 `<导出目录>\<owner>__<repo>\` 写出四份文件（缺省用已保存配置）；账号未就绪返回 400 `accounts-incomplete` |
| POST | `/execute` | 用保存的凭据执行发布：建仓 → 推文件 → topics → npm → 市场 PR，返回逐步 `steps` 与 `urls`；检查有阻断错误返回 400 `inspect-failed` |

## 账号判定的边界

GitHub 能确定：`/users/<login>` 返回 200 即存在，404 即不存在，403/429 记为「未知」。

npm 不能确定：公开搜索只反映「有没有公开包」。新注册、还没发包的账号搜不到，和「不存在」长得一样，所以页面显示「未知」而不是「不存在」。这点决定了流程：npm 侧靠用户自述（已注册 / 有 token），页面不猜。

## 凭据

页面**默认不留凭据**：不填也能导出，导出的「发布提示词」里写的是凭据清单与交付方式（只在会话里给、不落盘）。

如果你把临时 token 填进「③ 凭据」卡，它会被写到 `%DSH_PROFILE_DIR%\publish-console\credentials.json`（尽力设 0600），页面只回末尾四位，任何接口、导出件、`prefill.json` 都不含原文。用完点「删除并复核」：服务先读出旧值、从文件里抹掉，再用旧值各请求一次（GitHub `/user`、npm `/-/whoami`），再回你「已撤销」或「仍然有效，请去后台吊销」。删不掉不算完成。

注意：凭据文件在插件目录之外，卸载插件不会删它；换一台机器也不会带过去。

### 建 token 时最容易漏的一条：建仓权限

发布第一步是 `POST /user/repos`。缺这个权限时 GitHub 只回一句 `Resource not accessible by personal access token`，看不出缺的是什么，所以推荐 **classic token 勾 `repo` 和 `workflow`**（`repo` 覆盖建仓、推文件、fork 市场仓库和提 PR；`workflow` 用于市场 PR 前同步 fork 主分支）：

| token 类型 | 要勾的权限 | 用途 |
| --- | --- | --- |
| Classic（推荐） | 勾整个 **repo** 大项 | 建仓库、推文件、开 PR、发 Release 全部 |
| Fine-grained（不推荐） | Account permissions → Administration: Read and write + Repository permissions → Contents / Pull requests: Read and write | 实测仍常报 403，改用 classic |

步骤（Classic）：Settings → Developer settings → Personal access tokens → *Tokens (classic)* → Generate new token (classic) → Expiration 7 days → 勾 `repo` + `workflow` → 生成 → 复制 `ghp_…`。完整图解见 [`assets/账号与Token指南.md`](assets/账号与Token指南.md)。

**填完先点「检查能否建仓」再保存**。这个按钮会做一次真实的权限探测：`GET /user` 拿登录名，再用**空 body** 的 `POST /user/repos`——GitHub 对空 body 的合法请求回 422（建仓权限有），无权限回 403。它不会创建任何仓库，测试与真实 token 都适用（注入点 `hooks.checkToken.github`）。

结果三种：绿字「能建仓」可以保存；「能登录但没有建仓权限」说明权限没开够；「无效或已撤销」需要重新生成。失败时页面也会把原始响应和该开的 scope 一起打出来。

## 导出物

| 文件 | 用途 |
| --- | --- |
| `发布配置.json` | 表单答案 + 派生值 + 账号现状 + 起点阶段，回填用 |
| `<owner>__<repo>.yml` | 市场条目，直接放进 `awesome-dsh-plugin/data/plugins/` |
| `PR正文.md` | 粘贴到市场仓库的 PR |
| `发布提示词.md` | 交给 Agent：角色、硬边界、已填答案、账号现状、P1–P6 阶段与出口条件 |

`发布提示词.md` 的流程正文来自「发布流程/10. 提示词：发布全流程系统提示词.md」，改那份文档后运行：

```
node scripts/sync-flow.mjs
```

## 开发

```
node tests/validate.test.mjs     # 字段校验与四个渲染器
node tests/discover.test.mjs     # 候选扫描（工作区/已装/技能、去重、深度限制）
node tests/inspect.test.mjs      # 上架条件检查与逐条修复
node tests/credentials.test.mjs  # 凭据脱敏、写入、删除与失效复核
node tests/accounts.test.mjs     # 账号/仓库探针（假 transport，无网络）
node tests/routes.test.mjs       # 七条内容的门禁与落盘
```

单测直接执行文件，不用 `node --test`（本机沙箱下 spawn 子进程会被拒）。设计决定写在 `DESIGN.md`。

## 数据

写盘位置三处：profile 下的 `publish-console/config.json`（表单）、同目录的 `credentials.json`（仅当你主动保存过凭据）、用户选择的导出目录（每个包一个 `<owner>__<repo>` 子目录，四份文件 + Agent 写的 `prefill.json` 在根上）。修复插件文件时会在原目录留 `.bak.<时间戳>`。不做遥测、不发任何写请求到 GitHub 或 npm。
