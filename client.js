/**
 * Publish console, Client half.
 *
 * Registers the sidebar row (`publish-console`, right after the plugin market)
 * and the page it opens: an account-readiness gate, one filling form, and the
 * four files the Agent executes. Nothing here holds a credential — the page
 * only ever describes the token shapes the user must create in their browser.
 *
 * Plain browser JavaScript: React comes from the module table, no JSX and no
 * build step. Styles are rendered by the page itself so unmounting removes
 * them, and every color is a theme token.
 */

window.__ModuleLoader__.load({
  id: '@local/dsh-publish-console',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useCallback, useEffect, useMemo, useRef, useState } = React

    /** Locale namespace owned by this package. */
    const NS = 'publishConsole'
    /** The `main` key and `sidebar.panellist` id this package registers. */
    const PANEL_ID = 'publish-console'

    const CATEGORIES = [
      'agi',
      'ui',
      'usage',
      'theme',
      'model',
      'identity',
      'session',
      'memory',
      'tools',
      'wsl',
      'browser',
      'vision',
      'voice',
      'docs',
      'skill',
      'workflow',
      'git',
      'notify',
      'dev',
      'security',
      'remote',
      'market',
      'fun',
    ]
    const LICENSES = ['MIT', 'Apache-2.0', 'ISC', 'MPL-2.0', 'none']
    const INSTALL_KINDS = ['market', 'npm', 'github']

    const zh = {
      panel: '发布',
      title: '插件发布控制台',
      intro: '先确认账号就绪，再填一张表。导出四份文件，交给 Agent 执行发布；凭据始终不经过这个页面。',
      fieldLegendHuman: '灰底 = 只有你能填（账号、token）',
      fieldLegendAuto: ' 白底 = 能从包里读出来，可以交给 AI 起草或预填',
      humanOnly: '仅人填',
      storage: '配置保存在 {path}',
      stageTitle: '开工前：账号与凭据',
      stageIntro: '发布依赖三个外部条件。前两个能当场查，第三个只给清单。',
      rowGithub: 'GitHub 账号',
      rowGithubHint: '仓库会长在这个账号下；市场 CI 还要求仓库满 1 天。',
      rowNpm: 'npm 账号',
      rowNpmHint: 'npm 只暴露「有没有公开包」这一个信号，新账号会显示为未知，不是出错。',
      rowCred: '一次性凭据',
      rowCredHint: '在下方「凭据（存本机）」区保存，页面只显示后四位；发布完就点「删除并复核」。',
      credList: 'GitHub：classic token 勾 repo + workflow，7 天。npm：Granular，Read and write (publish and stage)，勾 Bypass 2FA，选 @作用域，30 天。',
      check: '检查账号',
      checkRepo: '检查仓库',
      checking: '查询中…',
      statusYes: '已就绪',
      statusNo: '不存在',
      statusUnknown: '未知',
      statusUnchecked: '未查',
      statusRateLimited: '查询受限',
      age: '注册于 {date}，已 {days} 天',
      ghMissing: '查不到这个账号。确认用户名，或先去注册。',
      npmHasPackages: '有 {n} 个公开包',
      npmNoPackages: '没有公开包，无法判定（新账号正常）',
      registerGithub: '注册 GitHub',
      registerNpm: '注册 npm',
      startStage: '起点阶段',
      stageP1: 'P1 打包自查',
      stageP2: 'P2 建 GitHub 仓库',
      stageP3: 'P3 注册 npm',
      missing: '未满足：{list}',
      missingNone: '未满足：无',
      missingGithub: 'GitHub 账号',
      missingNpm: 'npm 账号',
      secPackage: '包',
      secRepo: '仓库',
      secMarket: '市场条目',
      secExport: '导出',
      fPackageName: '包名',
      hPackageName: '作用域名 + 包名，例如 @your-name/your-plugin',
      fNpmScope: 'npm 作用域',
      hNpmScope: '通常等于 npm 用户名；留空则从包名推导',
      fVersion: '版本',
      fLicense: '许可证',
      fPublishNpm: '发布到 npm',
      hPublishNpm: '不发也能上市场，只是没有下载量数字。',
      fPublicSource: '公开源码',
      fRepoOwner: 'GitHub 账号',
      hRepoOwner: '填了就点「检查账号」——用户名错在这里暴露，比在 PR 里暴露便宜。',
      fRepoName: '仓库名',
      hRepoName: '留空则取包名去掉作用域',
      fRepoUrl: '仓库地址',
      marketFile: '市场文件：{file}',
      fCategory: '市场分类',
      fSummaryZh: '中文简介',
      hSummaryZh: '不超过 80 字，一行',
      fDescriptionEn: '英文简介',
      hDescriptionEn: '单行、以句号结尾、不超过 200 字符；市场 CI 会校验。',
      fIcon: '图标地址（可选）',
      hIcon: 'https 直链，png / jpg / webp；不接受 SVG',
      fInstall: '安装方式',
      fExportDir: '导出目录',
      repoYes: '存在',
      repoNo: '不存在，先建仓库',
      repoFacts: '存在 · 创建于 {date} · {days} 天 · topic {topic} · dsh.bundle {bundle}',
      yesLabel: '是',
      noLabel: '否',
      save: '保存',
      saving: '保存中…',
      export: '导出四份文件',
      exporting: '正在写文件…',
      reset: '清空',
      saved: '已保存',
      exported: '已导出到 {dir}',
      resetKept: '已清空包信息；账号与导出设置保留',
      draftSaved: '已暂存 {time}',
      draftPending: '有未保存的改动',
      draftSaving: '暂存中…',
      draftFailed: '暂存失败，改动还在本页',
      draftRestored: '已恢复上次未保存的草稿（{time}）',
      prefillTitle: 'Agent 预填了 {n} 个字段',
      prefillMissing: '还缺：{list}',
      prefillInvalid: '预填文件不可用：{code}',
      prefillLoad: '载入',
      prefillDismiss: '忽略',
      prefillApplied: '已载入预填字段，确认后点保存',
      stepPick: '选插件',
      stepCheck: '检查',
      step1: '填表（Agent 可预填）',
      step2: '保存配置',
      step3: '导出四份文件',
      step4: '点「一键发布」，页面里直接发完',
      flowNote: '第 4 步就在这个页面里：存好凭据后点「一键发布」，建仓、推送、发 npm、开 PR 都在这跑。',
      readyOk: '必填项齐了，可以导出',
      readyMissing: '还差 {n} 项：{list}',
      dialogTitle: '发布件已导出',
      dialogIntro: '四个文件写在 {dir}。点文件名看内容，再整段复制给 Agent。',
      dialogNext1: '想留在页面里就滚到「一键发布」；要在对话里跑，敲 /publish <仓库名> 指定发哪个包（多个包时它会把候选列出来让你选）。',
      dialogNext2: '每段结束对照「发布配置.json」里的起点阶段，确认没有漏段、没有跳过卡点。',
      dialogNext3: '三处地址都通了再去删临时 GitHub PAT 与 npm token，并用旧 token 请求一次确认返回 401。删不掉，发布就不算完成。',
      copy: '复制',
      copied: '已复制',
      copyFailed: '复制失败，请手动选择文本',
      close: '关闭',
      loadFailed: '读取配置失败：{error}',
      saveFailed: '保存失败：{error}',
      exportFailed: '导出失败：{error}',
      checkFailed: '查询失败：{error}',
      accountsNotReady: '账号还没就绪也没关系：提示词里会写明起点阶段，Agent 会先带你处理那一项。',
      errRequired: '必填',
      errPackage: '要写成 @作用域/包名，全小写 kebab-case',
      errScope: '只能用小写字母、数字、短横线',
      errPlaceholder: 'local 是本地占位作用域，不能用于发布；请填你的 npm 账号名',
      errSemver: '要写成 1.2.3 这样的版本号',
      errVersion: '不能是 0.0.0',
      errOwner: 'GitHub 用户名格式不对',
      errRepo: '仓库名只能用字母、数字、点、下划线、短横线',
      errCategory: '不在市场允许的分类里',
      errOneLine: '只能一行',
      errLong: '不能超过 {max} 个字符。',
      errSentence: '要以句号结尾',
      errIcon: '要用 https 直链，且以 .png/.jpg/.webp 结尾',
      errAbsolute: '要填绝对路径',
      errUnknown: '格式不对',
      errAccountsIncomplete: 'GitHub 与 npm 两个账号都验完才能导出。',
      retry: '重试',
      listSep: '、',
      pickTitle: '要发布的插件',
      pickBtn: '选择要发布的插件',
      pickChange: '重新选择',
      pickIntro: '从你做好的插件或技能里选一个。选完会自动读它的 package.json 与文件，然后逐条检查。',
      pickNone: '还没选。先选一个已经做好的插件，包名、版本、仓库名会自动填好。',
      pickDialogTitle: '选择插件',
      pickScanRoots: '扫描目录',
      pickScanHint: '每行一个目录。工作区里的包、已装插件、技能目录都会列出来。',
      pickDiag: '扫的 profile：{profile}；已装 {installed} · 工作区 {workspace} · 技能 {skill}',
      pickScan: '重新扫描',
      pickGroupInstalled: '已装插件',
      pickGroupWorkspace: '工作区里的包',
      pickGroupSkill: '技能',
      pickNeedsBundle: '需先包成插件',
      pickPublishable: '可发布',
      pickEmpty: '这些目录里没找到可发布的插件。检查扫描目录，或直接把包名填进下面的表单。',
      pickTabPlugins: '插件',
      pickTabSkills: '技能',
      pickSkillHint: '技能不能直接上架：先把它包成插件（package.json 声明 dsh.bundle），再回到「插件」页选。',
      pickEmptyTab: '这一页还没有条目。换个扫描目录再试。',
      pickError: '扫描失败：{error}',
      checkTitle: '检查',
      quickNext: '下一步：{text}',
      quickPick: '选插件',
      quickCheck: '检查格式',
      quickPrefill: '重新读预填',
      quickCred: '查看凭据',
      quickAccounts: '核对账号',
      quickFields: '补完表单',
      needPickFirst: '先选一个插件，再检查格式。',
      prefillNone: '没找到 prefill.json。先在对话里让 Agent 预填，或直接在下面填表。',
      prefillOk: '已载入预填：{n} 个字段。',
      checkIntro: '上架前逐条核对。标红的那条不解决，市场 CI 会打回。',
      checkPass: '通过',
      checkWarn: '提醒',
      checkFail: '阻断',
      checkApply: '应用修复',
      checkApplied: '已应用 {n} 项，重新检查如下',
      selectFilled: '已选 {name}：包名/版本/仓库名按它的 package.json 填好',
      selectVersionKept: '已选 {name}：包名/仓库名按它的 package.json 填好，版本沿用你填的 {version}',
      selectScopeUsed: '包名作用域用了你的账号 @{scope}（package.json 里的 @local 是本地占位，不用于发布）',
      selectScopeMissing: '没找到已保存的账号作用域，请把 npm 作用域填成你的账号名',
      selectDrafted: '中英文简介也按这个包重写了（不想要就自己改，改完别再点选包）',
      selectMissing: '{langs}简介在这个包里没有可取材的原文，已清空——自己写一句，或让 Agent 跑 /publish-fill 起草。',
      langZh: '中文',
      langEn: '英文',
      checkRecheck: '重新检查',
      checkAllOk: '全部通过',
      checkSummary: '{ok} 通过 · {warn} 提醒 · {error} 阻断',
      checkFailed: '应用失败：{error}',
      checkEmpty: '还没检查。选了插件会自动检查一次。',
      credTitle: '凭据（存本机）',
      credIntro: '两个 token 只写进这台机器的 profile 目录，页面只显示后四位；导出的四份文件里没有它们。',
      credGithub: 'GitHub PAT',
      credNpm: 'npm token',
      credLogin: '登录名',
      credSave: '保存凭据',
      credSaved: '已保存，只保留后四位。',
      credDelete: '删除并复核',
      credDeleted: '已删除，旧 token 复核返回 {status}',
      credStale: '删除了本地文件，但旧 token 仍然有效（HTTP {status}），去服务端撤销。',
      credMissing: '还没保存',
      credHowTitle: '账号注册与 Token 设置指南（点开照着做）',
      credGuideLoading: '正在读取指南……',
      credGuideFailed: '指南读取失败：{error}',
      credGuideRestart: '新增的指南接口需要重启 DSH 后才生效（插件的服务端代码不会热重载）。重启前可以先直接打开插件目录里的 assets/账号与Token指南.md。',
      credGuideRetry: '重试',
      credCheck: '检查能否建仓',
      credChecking: '检查中…',
      credCheckOk: '这个 token 能建仓 {who}，可以保存了。',
      credCheckNoRepo: '能登录，但没有建仓权限 {who}：回到 token 页面加上 Administration: Read and write（classic 勾 repo）再试。',
      credCheckNoAuth: '这个 token 无效或已被撤销，重新生成一个。',
      credCheckFailed: '检查失败，看下面的接口原文。',
      gateBlocked: '账号还没验完：{list}。导出按钮在两步都通过前保持禁用。',
      secExec: '一键发布',
      execIntro: '用凭据区里保存的两个 token 直接建仓、推文件、发 npm、开市场 PR。只在你点下去之后才动网，进度会一行一行落在这里。导出四份文件不是发布的前提——那是交给 Agent 的后路，可以先导也可以发完再导。',
    exportOptional: '可选：给 Agent 的后路，不导出也能直接发布',
      execNow: '开始发布',
      execRunning: '发布中…（建仓、推文件、发 npm、开 PR，可能一两分钟）',
      execDone: '发布完成：三处地址都点了才算过。',
      execFailed: '发布中断，下面标了断在哪一步。',
      execNeedAccounts: '先过阶段 0 的账号检查',
      execNeedPick: '先选择一个插件',
      execNeedCheck: '先把检查项的阻断错误修掉',
      execNeedToken: '先在凭据区保存 GitHub token',
      execOpen: '打开',
    execView: '查看进度',
    execAgain: '重新发布',
    execMonitor: '发布进度',
    execElapsed: '已用时 {s} 秒',
    execWaiting: '正在执行——关掉这个窗口不会中断，回来点「查看进度」还能接着看。',
        secHistory: '发布记录',
        histIntro: '本机会记下每次执行；账号上已有的 dsh 插件也会读回来，所以以前手工发布的包也在。',
        histRefresh: '刷新',
        histLoading: '读取中…',
        histClear: '清空本地记录',
        histCleared: '本地发布记录已清空（账号上的内容不受影响）。',
        histEmpty: '还没有记录。发布一次，或点刷新从账号读回。',
        histAllWorkspaces: '全部工作区',
        histAllAccounts: '全部账号',
        histWorkspaceFilter: '工作区',
        histAccountFilter: '账号',
        histTotals: '本地 {local} 条 · 当前 {rows} 行',
        histExtraGithub: '另外的 GitHub 账号（每行一个）',
        histExtraNpm: '另外的 npm 账号（每行一个）',
        histExtraHint: '每行一个登录名',
        histExtraNote: '保存后一起查询；凭据只用来读，不会写进记录。',
        histGithubError: 'GitHub 账号 {account} 读取失败：{error}',
        histNpmError: 'npm 账号 {account} 读取失败：{error}',
        histMarket_listed: '已上架',
        histMarket_pending: 'PR 待合并',
        histMarket_absent: '未上架',
        histMarket_unknown: '市场未知',
      gateReady: '账号闸门已过，可以导出。',
    }

    const en = {
      panel: 'Publish',
      title: 'Plugin publish console',
      intro: 'Confirm the accounts first, then fill one form. Export four files and hand them to an Agent; credentials never pass through this page.',
      fieldLegendHuman: 'Grey = only you can fill this (accounts, tokens)',
      fieldLegendAuto: '. White = derivable from the package, so an Agent can draft it',
      humanOnly: 'you only',
      storage: 'Saved at {path}',
      stageTitle: 'Before you start: accounts and credentials',
      stageIntro: 'Publishing needs three outside conditions. The first two can be checked here; the third is only described.',
      rowGithub: 'GitHub account',
      rowGithubHint: 'The repository lives under this account, and market CI wants it at least one day old.',
      rowNpm: 'npm account',
      rowNpmHint: 'npm exposes only one signal, whether public packages exist; a new account shows as unknown, which is not an error.',
      rowCred: 'One-time credentials',
      rowCredHint: 'Save the GitHub PAT and npm token under "Credentials (stored locally)" below; the page only shows the last four characters. Press "Delete and recheck" after publishing.',
      credList: 'GitHub: classic token with only the repo scope, 7 days. npm: granular token, Read and write (publish and stage), tick Bypass 2FA, pick the @scope, 30 days.',
      check: 'Check accounts',
      checkRepo: 'Check repository',
      checking: 'Checking…',
      statusYes: 'Ready',
      statusNo: 'Not found',
      statusUnknown: 'Unknown',
      statusUnchecked: 'Not checked',
      statusRateLimited: 'Rate limited',
      age: 'Created {date}, {days} days old',
      ghMissing: 'No such account. Check the name, or sign up first.',
      npmHasPackages: '{n} public packages',
      npmNoPackages: 'No public packages, cannot decide (normal for a new account)',
      registerGithub: 'Sign up on GitHub',
      registerNpm: 'Sign up on npm',
      startStage: 'Start stage',
      stageP1: 'P1 package self-check',
      stageP2: 'P2 create the GitHub repository',
      stageP3: 'P3 register on npm',
      missing: 'Not met: {list}',
      missingNone: 'Not met: nothing',
      missingGithub: 'GitHub account',
      missingNpm: 'npm account',
      secPackage: 'Package',
      secRepo: 'Repository',
      secMarket: 'Market entry',
      secExport: 'Export',
      fPackageName: 'Package name',
      hPackageName: 'Scope and name, for example @your-name/your-plugin',
      fNpmScope: 'npm scope',
      hNpmScope: 'Usually the npm username; empty derives it from the package name',
      fVersion: 'Version',
      fLicense: 'License',
      fPublishNpm: 'Publish to npm',
      hPublishNpm: 'Skipping it still lists the plugin; only the download count is missing',
      fPublicSource: 'Public source',
      fRepoOwner: 'GitHub account',
      hRepoOwner: 'Press "Check accounts" once filled; a wrong login fails here, not in the PR',
      fRepoName: 'Repository',
      hRepoName: 'Empty derives it from the package name',
      fRepoUrl: 'Repository URL',
      marketFile: 'Market file {file}',
      fCategory: 'Market category',
      fSummaryZh: 'Chinese summary',
      hSummaryZh: 'At most 80 characters, one line',
      fDescriptionEn: 'English summary',
      hDescriptionEn: 'One line, a period at the end, at most 200 characters; market CI checks it',
      fIcon: 'Icon URL (optional)',
      hIcon: 'https, png / jpg / webp; SVG is rejected',
      fInstall: 'Install channel',
      fExportDir: 'Export folder',
      repoYes: 'Exists',
      repoNo: 'Not found yet; create it first',
      repoFacts: 'Exists · created {date} · {days} days old · topic {topic} · dsh.bundle {bundle}',
      yesLabel: 'yes',
      noLabel: 'no',
      save: 'Save',
      saving: 'Saving…',
      export: 'Export four files',
      exporting: 'Writing files…',
      reset: 'Reset',
      saved: 'Saved',
      exported: 'Exported to {dir}',
      resetKept: 'Package fields cleared; accounts and export settings kept',
      draftSaved: 'Draft saved {time}',
      draftPending: 'Unsaved changes',
      draftSaving: 'Saving draft…',
      draftFailed: 'Draft not saved - your changes are still on this page',
      draftRestored: 'Restored the unsaved draft from {time}',
      prefillTitle: 'Agent prefilled {n} fields',
      prefillMissing: 'Still missing: {list}',
      prefillInvalid: 'Prefill file unusable: {code}',
      prefillLoad: 'Load',
      prefillDismiss: 'Dismiss',
      prefillApplied: 'Prefilled fields loaded — review, then save',
      stepPick: 'Choose',
      stepCheck: 'Check',
      step1: 'Fill the form (Agent can prefill)',
      step2: 'Save',
      step3: 'Export four files',
      step4: 'Hit "Publish now" — it runs inside this page',
      flowNote: 'Step 4 happens right here: save the credentials, then "Publish now" creates the repo, pushes the files, publishes to npm and opens the PR.',
      readyOk: 'All required fields are set — ready to export',
      readyMissing: '{n} left: {list}',
      dialogTitle: 'Handoff files exported',
      dialogIntro: 'Four files are in {dir}. Pick one to read, then copy the whole thing to the Agent.',
      dialogNext1: 'Stay in the page and scroll to "Publish now"; to run it in a chat instead, type /publish <repo> so it knows which package to release (it lists candidates when several exist).',
      dialogNext2: 'After each stage, compare against the start stage in 发布配置.json to be sure no stage was skipped.',
      dialogNext3: 'Once all three addresses resolve, delete the temporary GitHub PAT and npm token, then call the API with the old token and confirm a 401. Until that is done, the release is not finished.',
      copy: 'Copy',
      copied: 'Copied',
      copyFailed: 'Copy failed; select the text manually',
      close: 'Close',
      loadFailed: 'Could not read the saved answers: {error}',
      saveFailed: 'Could not save: {error}',
      exportFailed: 'Could not export: {error}',
      checkFailed: 'Check failed: {error}',
      accountsNotReady: 'It is fine if the accounts are not ready: the prompt records the start stage, and the Agent handles it with you first.',
      errRequired: 'Required',
      errPackage: 'Use @scope/name, lower-case kebab-case',
      errScope: 'Lower-case letters, digits and dashes only',
      errPlaceholder: 'local is the local placeholder scope and cannot be published; use your npm account name',
      errSemver: 'Use a version such as 1.2.3',
      errVersion: 'Cannot be 0.0.0',
      errOwner: 'That is not a GitHub login',
      errRepo: 'Letters, digits, dots, underscores and dashes only',
      errCategory: 'Not one of the accepted categories',
      errOneLine: 'Must be a single line',
      errLong: 'At most {max} characters',
      errSentence: 'Must end with a period',
      errIcon: 'Needs an https link ending in .png/.jpg/.webp',
      errAbsolute: 'Needs an absolute path',
      errUnknown: 'Invalid value',
      errAccountsIncomplete: 'Verify both accounts before exporting',
      retry: 'Retry',
      listSep: ', ',
      pickTitle: 'Plugin to publish',
      pickBtn: 'Choose a plugin to publish',
      pickChange: 'Choose another',
      pickIntro: 'Pick one of your own plugins or skills. The console reads its package.json and files, then checks it item by item.',
      pickNone: 'Nothing chosen yet. Pick a finished plugin and the package name, version and repository fill themselves in.',
      pickDialogTitle: 'Choose a plugin',
      pickScanRoots: 'Scan folders',
      pickScanHint: 'One folder per line. Workspace packages, installed plugins and skills are all listed.',
      pickDiag: 'Profile scanned: {profile}; installed {installed} · workspace {workspace} · skill {skill}',
      pickScan: 'Rescan',
      pickGroupInstalled: 'Installed plugins',
      pickGroupWorkspace: 'Workspace packages',
      pickGroupSkill: 'Skills',
      pickNeedsBundle: 'Wrap in a bundle first',
      pickPublishable: 'Ready',
      pickEmpty: 'No publishable plugin under these folders. Adjust the scan folders, or type the package name in the form below.',
      pickTabPlugins: 'Plugins',
      pickTabSkills: 'Skills',
      pickSkillHint: 'Skills are not listed directly: wrap one into a plugin (package.json declares dsh.bundle), then pick it on the Plugins tab.',
      pickEmptyTab: 'Nothing on this tab yet. Try another scan folder.',
      pickError: 'Scan failed: {error}',
      checkTitle: 'Check',
      quickNext: 'Next: {text}',
      quickPick: 'Pick plugin',
      quickCheck: 'Check format',
      quickPrefill: 'Reload prefill',
      quickCred: 'Credentials',
      quickAccounts: 'Verify accounts',
      quickFields: 'Complete the form',
      needPickFirst: 'Pick a plugin first, then run the check.',
      prefillNone: 'No prefill.json found. Ask the agent to prefill, or fill the form below.',
      prefillOk: 'Prefill loaded: {n} fields.',
      checkIntro: 'Go through it before listing. A red row means the market CI will bounce the PR.',
      checkPass: 'Pass',
      checkWarn: 'Warn',
      checkFail: 'Block',
      checkApply: 'Apply fix',
      checkApplied: 'Applied {n} fix(es); rechecked below',
      selectFilled: 'Selected {name}: package name, version and repo name come from its package.json',
      selectVersionKept: 'Selected {name}: package name and repo name come from its package.json; version kept at {version}',
      selectScopeUsed: 'Package scope uses your account @{scope} (@local in package.json is a local placeholder, not for publishing)',
      selectScopeMissing: 'No saved account scope found; fill the npm scope with your account name',
      selectDrafted: 'Both summaries were rewritten from this package too — edit them, but do not re-pick the package afterwards',
      selectMissing: 'No source text for the {langs} summary here, so it is now empty — write one line, or let an Agent run /publish-fill.',
      langZh: 'Chinese',
      langEn: 'English',
      checkRecheck: 'Recheck',
      checkAllOk: 'Everything passes',
      checkSummary: '{ok} pass · {warn} warn · {error} block',
      checkFailed: 'Fix failed: {error}',
      checkEmpty: 'Nothing checked yet. Choosing a plugin runs the check once.',
      credTitle: 'Credentials (stored locally)',
      credIntro: 'Both tokens are written only into this machine profile; the page shows the last four characters and the exported files never contain them.',
      credGithub: 'GitHub PAT',
      credNpm: 'npm token',
      credLogin: 'Login',
      credSave: 'Save credentials',
      credSaved: 'Saved; only the last four characters stay visible.',
      credDelete: 'Delete and recheck',
      credDeleted: 'Deleted; the old token now answers {status}',
      credStale: 'Local file removed, but the old token still works (HTTP {status}). Revoke it at the provider.',
      credMissing: 'Not stored',
      credHowTitle: 'Account signup and token setup guide (open and follow)',
      credGuideLoading: 'Loading the guide…',
      credGuideFailed: 'Could not read the guide: {error}',
      credGuideRestart: 'The new guide endpoint starts working after DSH restarts (plugin server code does not hot-reload). Until then, open assets/账号与Token指南.md in the plugin folder.',
      credGuideRetry: 'Retry',
      credCheck: 'Check repo access',
      credChecking: 'Checking…',
      credCheckOk: 'This token can create repositories {who} — save it.',
      credCheckNoRepo: 'Signed in, but it cannot create repositories {who}: add Administration: Read and write on the token page (classic: tick repo) and retry.',
      credCheckNoAuth: 'This token is invalid or revoked; generate a new one.',
      credCheckFailed: 'The check failed; see the raw response below.',
      gateBlocked: 'Accounts are not verified yet: {list}. Export stays disabled until both pass.',
      secExec: 'One-click publish',
      execIntro: 'Uses the two tokens saved above to create the repo, push files, publish to npm and open the market PR. Nothing touches the network until you press the button; progress lands here line by line. The four files are not a prerequisite — they are the hand-off for the Agent, export before or after.',
    exportOptional: 'Optional: the Agent hand-off — publishing works without it',
      execNow: 'Publish now',
      execRunning: 'Publishing… (repo, files, npm, PR — may take a minute or two)',
      execDone: 'Publish finished: click all three URLs before you call it done.',
      execFailed: 'Publish stopped; the failing step is marked below.',
      execNeedAccounts: 'pass the stage-0 account checks first',
      execNeedPick: 'pick a plugin first',
      execNeedCheck: 'fix the blocking checks first',
      execNeedToken: 'save a GitHub token first',
      execOpen: 'Open',
    execView: 'View progress',
    execAgain: 'Publish again',
    execMonitor: 'Release progress',
    execElapsed: '{s}s elapsed',
    execWaiting: 'Running — closing this window does not cancel it; open "View progress" to keep watching.',
      gateReady: 'Account gate passed, export is available.',
      secHistory: 'Publish history',
      histIntro: 'This machine records every run, and the accounts are read back, so packages published by hand earlier still show up.',
      histRefresh: 'Refresh',
      histLoading: 'Reading…',
      histClear: 'Clear local log',
      histCleared: 'Local log cleared (nothing on the accounts changed).',
      histEmpty: 'Nothing yet. Publish once, or refresh to read the accounts.',
      histAllWorkspaces: 'All workspaces',
      histAllAccounts: 'All accounts',
      histWorkspaceFilter: 'Workspace',
      histAccountFilter: 'Account',
      histTotals: '{local} local · {rows} rows shown',
      histExtraGithub: 'Other GitHub accounts (one per line)',
      histExtraNpm: 'Other npm accounts (one per line)',
      histExtraHint: 'One login per line',
      histExtraNote: 'Saved accounts are queried too; tokens are only read, never stored in the log.',
      histGithubError: 'GitHub account {account} could not be read: {error}',
      histNpmError: 'npm account {account} could not be read: {error}',
      histMarket_listed: 'Listed',
      histMarket_pending: 'PR pending',
      histMarket_absent: 'Not listed',
      histMarket_unknown: 'Market unknown',
    }

    const RING =
      'outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));'
    const MONO = 'var(--ds-font-family-code,ui-monospace,SFMono-Regular,Consolas,monospace)'

    const FIELD_LABEL = {
      packageName: 'fPackageName',
      npmScope: 'fNpmScope',
      version: 'fVersion',
      repoOwner: 'fRepoOwner',
      repoName: 'fRepoName',
      category: 'fCategory',
      summaryZh: 'fSummaryZh',
      descriptionEn: 'fDescriptionEn',
      iconUrl: 'fIcon',
      exportDir: 'fExportDir',
    }

    const CSS = [
      '.pc-root{height:100%;overflow-y:auto;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);box-sizing:border-box}',
      '.pc-col{max-width:880px;margin:0 auto;padding:28px clamp(24px,4vw,48px) 96px;box-sizing:border-box}',
      '.pc-title{margin:0;font-size:20px;line-height:28px;font-weight:500}',
      '.pc-intro{margin:6px 0 0;font-size:13px;line-height:20px;color:var(--dsw-alias-label-secondary);max-width:64ch}',
      '.pc-storage{margin:4px 0 0;font-size:11px;line-height:16px;color:var(--dsw-alias-label-tertiary);overflow-wrap:anywhere}',
      '.pc-section{margin-top:28px;padding:16px;border:0.5px solid var(--dsw-alias-border-l2);border-radius:10px;box-sizing:border-box}',
      '.pc-section-head{display:flex;flex-wrap:wrap;align-items:center;gap:8px;justify-content:space-between;margin-bottom:12px}',
      '.pc-h2{margin:0;font-size:14px;line-height:22px;font-weight:500}',
      '.pc-sub{margin:2px 0 0;font-size:12px;line-height:18px;color:var(--dsw-alias-label-tertiary)}',
      '.pc-rows{display:flex;flex-direction:column;margin:0;border-top:0.5px solid var(--dsw-alias-border-l1)}',
      '.pc-row{display:flex;align-items:flex-start;gap:12px;padding:12px 0;border-bottom:0.5px solid var(--dsw-alias-border-l1)}',
      '.pc-row-text{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}',
      '.pc-row-label{font-size:13px;line-height:20px;font-weight:500}',
      '.pc-row-hint{font-size:12px;line-height:18px;color:var(--dsw-alias-label-tertiary)}',
      '.pc-row-side{flex:none;display:flex;flex-direction:column;align-items:flex-end;gap:6px;max-width:46%}',
      '.pc-chip{display:inline-flex;align-items:center;gap:4px;padding:1px 7px;border-radius:9999px;font-size:11px;line-height:16px;white-space:nowrap;background:var(--dsw-alias-bg-skeleton);color:var(--dsw-alias-label-secondary)}',
      '.pc-chip[data-tone="yes"]{background:var(--dsw-alias-state-success-bg,rgba(46,160,67,.12));color:var(--dsw-alias-state-success-primary,var(--dsw-alias-label-primary))}',
      '.pc-chip[data-tone="no"]{color:var(--dsw-alias-state-error-primary);background:var(--dsw-alias-state-error-bg,rgba(207,34,46,.1))}',
      '.pc-chip[data-tone="warn"]{color:var(--dsw-alias-state-warn-label);background:var(--dsw-alias-state-warn-bg,rgba(154,103,0,.12))}',
      '.pc-meta{font-size:11px;line-height:16px;color:var(--dsw-alias-label-tertiary);text-align:right;overflow-wrap:anywhere}',
      '.pc-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:12px 16px}',
      '.pc-field{display:flex;flex-direction:column;gap:4px;min-width:0}',
      '.pc-field[data-wide]{grid-column:1/-1}',
      '.pc-label{font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary)}',
      '.pc-label b{color:var(--dsw-alias-state-error-primary);font-weight:400}',
      '.pc-hint{margin:0;font-size:11px;line-height:16px;color:var(--dsw-alias-label-tertiary)}',
      '.pc-input,.pc-select{width:100%;height:34px;box-sizing:border-box;padding:0 10px;border:0.5px solid var(--dsw-alias-border-l2);border-radius:6px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font:inherit;font-size:13px;line-height:20px;outline:none}',
      '.pc-input[data-mono]{font-family:' + MONO + ';font-size:12px}',
      '.pc-input[data-readonly]{background:transparent;color:var(--dsw-alias-label-secondary)}',
      '.pc-input::placeholder{color:var(--dsw-alias-label-tertiary)}',
      '.pc-input[data-human]{background:var(--dsw-alias-bg-skeleton);border-color:var(--dsw-alias-border-l3)}',
      '.pc-label-human{margin-left:6px;font-style:normal;font-weight:400;font-size:11px;line-height:16px;color:var(--dsw-alias-label-tertiary)}',
      '.pc-legend{margin:0 0 8px;font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary)}',
      '.pc-legend em{font-style:normal;font-weight:500;color:var(--dsw-alias-label-tertiary)}',
      '.pc-input:focus-visible,.pc-select:focus-visible{border-color:var(--dsw-alias-brand-primary);' + RING + 'outline-offset:1px}',
      '.pc-input[aria-invalid="true"]{border-color:var(--dsw-alias-state-error-primary)}',
      '.pc-err{margin:0;font-size:11px;line-height:16px;color:var(--dsw-alias-state-error-primary)}',
      '.pc-check{display:flex;align-items:flex-start;gap:8px;font-size:13px;line-height:20px;cursor:pointer}',
      '.pc-check input{margin:3px 0 0;accent-color:var(--dsw-alias-brand-primary)}',
      '.pc-readout{display:flex;flex-wrap:wrap;gap:6px 16px;margin:12px 0 0;font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary)}',
      '.pc-btn{display:inline-flex;align-items:center;gap:6px;height:30px;padding:0 12px;border:0.5px solid var(--dsw-alias-border-l2);border-radius:6px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:13px;line-height:20px;cursor:pointer;transition:background 120ms ease}',
      '.pc-btn[data-primary]{background:var(--dsw-alias-brand-primary);border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-bg-base)}',
      '.pc-btn[disabled]{opacity:.5;cursor:default}',
      '.pc-btn:focus-visible{' + RING + 'outline-offset:1px}',
      '@media (hover:hover){.pc-btn:not([disabled]):hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}.pc-btn[data-primary]:not([disabled]):hover{filter:brightness(1.08);color:var(--dsw-alias-bg-base)}}',
      '.pc-btn:not([disabled]):active{background:var(--dsw-alias-interactive-bg-active)}',
      '.pc-bar{position:sticky;bottom:0;z-index:5;display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-top:24px;padding:12px 0;background:linear-gradient(to top,var(--dsw-alias-bg-base) 72%,transparent);border-top:0.5px solid var(--dsw-alias-border-l1)}',
      '.pc-bar-spacer{flex:1}',
  '.pc-draft{font-size:12px;line-height:18px;color:var(--dsw-alias-label-tertiary)}',
  '.pc-draft[data-state="failed"]{color:var(--dsw-alias-state-error-primary)}',
      '.pc-notice{margin:12px 0 0;font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere}',
      '.pc-notice[data-kind="error"]{color:var(--dsw-alias-state-error-primary)}',
      '.pc-notice[data-kind="warn"]{color:var(--dsw-alias-state-warn-label)}',
  '.pc-prefill{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;margin:14px 0 0;padding:10px 12px;border:0.5px solid var(--dsw-alias-border-l2);border-radius:8px;background:var(--dsw-alias-bg-skeleton)}',
  '.pc-prefill[data-valid="false"]{border-color:var(--dsw-alias-state-error-primary);background:transparent}',
  '.pc-prefill-text{display:flex;flex-direction:column;gap:2px;min-width:0}',
  '.pc-prefill-title{font-size:12px;line-height:18px;font-weight:500}',
  '.pc-prefill-actions{display:flex;gap:6px;flex:none}',
  '.pc-flow{display:flex;flex-wrap:wrap;gap:6px 14px;margin:12px 0 0;padding:0;list-style:none}',
  '.pc-flow li{display:flex;align-items:center;gap:6px;font-size:12px;line-height:18px;color:var(--dsw-alias-label-tertiary)}',
  '.pc-flow li[data-done="true"]{color:var(--dsw-alias-label-secondary)}',
  '.pc-flow-n{display:inline-flex;align-items:center;justify-content:center;width:16px;height:16px;border-radius:50%;border:0.5px solid var(--dsw-alias-border-l3);font-size:10px;line-height:1}',
  '.pc-flow li[data-done="true"] .pc-flow-n{border-color:transparent;background:var(--dsw-alias-brand-primary);color:var(--dsw-alias-bg-base)}',
  '.pc-flow-note{margin:6px 0 0;font-size:12px;line-height:18px;color:var(--dsw-alias-label-tertiary);max-width:72ch}',
  '.pc-ready{font-size:12px;line-height:18px;color:var(--dsw-alias-label-tertiary);min-width:0}',
  '.pc-ready[data-state="missing"]{color:var(--dsw-alias-state-warn-label)}',
      '.pc-skeleton{height:34px;border-radius:6px;background:var(--dsw-alias-bg-skeleton);animation:pc-pulse 2000ms cubic-bezier(.36,0,.64,1) infinite}',
      '.pc-skeleton[data-block]{height:96px;margin-top:12px}',
      '@keyframes pc-pulse{0%{opacity:1}40%{opacity:.6}80%,100%{opacity:1}}',
      '.pc-scrim{position:fixed;inset:0;z-index:70;display:flex;align-items:center;justify-content:center;padding:24px;background:var(--dsw-alias-bg-mask-1)}',
      '.pc-dialog{width:min(760px,100%);max-height:calc(100vh - 96px);display:flex;flex-direction:column;box-sizing:border-box;padding:18px;border:0.5px solid var(--dsw-alias-border-l2);border-radius:12px;background:var(--dsw-alias-bg-layer-1);box-shadow:0 2px 2px var(--dsw-alias-bg-mask-2),0 12px 32px -12px var(--dsw-alias-bg-mask-1);outline:none}',
      '.pc-dialog-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px}',
      '.pc-dialog-title{margin:0;font-size:16px;line-height:24px;font-weight:500}',
      '.pc-dialog-close{flex:none;width:24px;height:24px;padding:0;border:0;border-radius:6px;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer;font-size:16px;line-height:1}',
      '.pc-dialog-close:focus-visible{' + RING + 'outline-offset:1px}',
      '.pc-tabs{display:flex;flex-wrap:wrap;gap:6px;margin:14px 0 0}',
  '.pc-steps{margin:12px 0 0;padding-left:20px;font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary)}',
  '.pc-steps li{margin:2px 0}',
      '.pc-tab{padding:2px 8px;border:0.5px solid var(--dsw-alias-border-l2);border-radius:9999px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;line-height:18px;cursor:pointer}',
      '.pc-tab[aria-selected="true"]{background:var(--dsw-alias-bg-skeleton);color:var(--dsw-alias-label-primary)}',
      '.pc-tab:focus-visible{' + RING + 'outline-offset:1px}',
      '.pc-file{margin:10px 0 0;padding:12px;max-height:42vh;overflow:auto;border:0.5px solid var(--dsw-alias-border-l1);border-radius:8px;background:var(--dsw-alias-markdown-code-block);font-family:' + MONO + ';font-size:12px;line-height:18px;white-space:pre-wrap;overflow-wrap:anywhere;color:var(--dsw-alias-label-secondary)}',
      '.pc-dialog-foot{display:flex;align-items:center;gap:8px;margin-top:12px}',
      '@media (max-width:640px){.pc-grid{grid-template-columns:1fr}.pc-row{flex-direction:column}.pc-row-side{max-width:none;align-items:flex-start}.pc-meta{text-align:left}}',
      '@media (pointer:coarse){.pc-input,.pc-select{font-size:16px}}',
      '@media (prefers-reduced-motion:reduce){.pc-btn,.pc-skeleton{transition:none;animation:none}}',
      '.pc-pick{display:flex;align-items:flex-start;justify-content:space-between;gap:16px;padding:14px;border:0.5px solid var(--dsw-alias-border-l2);border-radius:10px;background:var(--dsw-alias-bg-layer-2)}',
      '.pc-pick-summary{min-width:0;display:flex;flex-direction:column;gap:6px}',
      '.pc-picked{display:flex;flex-direction:column;gap:2px}',
      '.pc-picked-name{font-size:14px;line-height:20px;font-weight:500;color:var(--dsw-alias-label-primary)}',
      '.pc-pick-dir{font-size:11px;line-height:16px;color:var(--dsw-alias-label-tertiary);overflow-wrap:anywhere}',
      '.pc-pick-actions{flex:none}',
      '.pc-pick-controls{display:flex;align-items:flex-end;gap:12px;margin-top:12px}',
      '.pc-pick-body{display:flex;flex-direction:column;min-height:0;overflow:auto}',
      '.pc-tabs{display:flex;gap:4px;margin-top:16px;border-bottom:0.5px solid var(--dsw-alias-border-l2)}',
      '.pc-tab{display:inline-flex;align-items:center;gap:6px;padding:6px 10px 8px;border:0;border-bottom:1.5px solid transparent;background:transparent;font-size:13px;line-height:20px;color:var(--dsw-alias-label-secondary);cursor:pointer}',
      '.pc-tab:hover{color:var(--dsw-alias-label-primary)}',
      '.pc-tab[data-on="true"]{color:var(--dsw-alias-label-primary);border-bottom-color:var(--dsw-alias-brand-primary);font-weight:500}',
      '.pc-pick-groups{display:flex;flex-direction:column;gap:16px;margin-top:16px;padding-right:4px}',
      '.pc-pick-group{display:flex;flex-direction:column;gap:6px}',
      '.pc-pick-head{display:flex;align-items:center;gap:8px;margin:0;font-size:12px;line-height:18px;font-weight:500;color:var(--dsw-alias-label-secondary)}',
      '.pc-count{font-size:11px;line-height:16px;color:var(--dsw-alias-label-tertiary)}',
      '.pc-pick-row{display:flex;align-items:center;justify-content:space-between;gap:12px;width:100%;padding:8px 10px;border:0.5px solid var(--dsw-alias-border-l2);border-radius:8px;background:var(--dsw-alias-bg-layer-1);cursor:pointer;text-align:left;font:inherit;color:inherit}',
      '.pc-pick-row:hover:not(:disabled){border-color:var(--dsw-alias-border-l3)}',
      '.pc-pick-row:focus-visible{' + RING + 'outline-offset:2px}',
      '.pc-pick-row:disabled{cursor:not-allowed;opacity:.6}',
      '.pc-pick-main{display:flex;flex-direction:column;gap:2px;min-width:0}',
      '.pc-pick-name{font-size:13px;line-height:18px;color:var(--dsw-alias-label-primary)}',
      '.pc-pick-side{flex:none}',
      '.pc-badge{display:inline-block;padding:1px 6px;border-radius:999px;font-size:11px;line-height:16px;background:var(--dsw-alias-bg-skeleton);color:var(--dsw-alias-label-secondary)}',
      '.pc-badge[data-tone="warn"]{color:var(--dsw-alias-state-warn-label)}',
      '.pc-check{display:flex;flex-direction:column;gap:8px}',
      '.pc-check-head{display:flex;align-items:center;justify-content:space-between;gap:12px}',
      '.pc-check-sum{font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary)}',
      '.pc-check-sum[data-state="ok"]{color:var(--dsw-alias-state-business-primary)}',
      '.pc-check-sum[data-state="error"]{color:var(--dsw-alias-state-error-primary)}',
      '.pc-check-sum[data-state="warn"]{color:var(--dsw-alias-state-warn-label)}',
      '.pc-checks{list-style:none;margin:0;padding:0;display:flex;flex-direction:column}',
      '.pc-check-row{display:flex;align-items:center;gap:8px;padding:6px 0;border-top:0.5px solid var(--dsw-alias-border-l1)}',
      '.pc-check-dot{flex:none;width:6px;height:6px;border-radius:999px;background:var(--dsw-alias-label-tertiary)}',
      '.pc-check-row[data-level="ok"] .pc-check-dot{background:var(--dsw-alias-state-business-primary)}',
      '.pc-check-row[data-level="warn"] .pc-check-dot{background:var(--dsw-alias-state-warn-label)}',
      '.pc-check-row[data-level="error"] .pc-check-dot{background:var(--dsw-alias-state-error-primary)}',
      '.pc-check-text{display:flex;flex-direction:column;gap:1px;min-width:0;flex:1}',
      '.pc-check-id{font-family:' + MONO + ';font-size:11px;line-height:16px;color:var(--dsw-alias-label-tertiary)}',
      '.pc-check-msg{font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere}',
      '.pc-exec{list-style:none;margin:12px 0 0;padding:0;display:flex;flex-direction:column;gap:6px}',
      '.pc-exec-row{display:grid;grid-template-columns:88px 96px 1fr auto;gap:10px;align-items:baseline;padding:8px 10px;border:0.5px solid var(--dsw-alias-border-l2);border-radius:8px;background:var(--dsw-alias-bg-layer-2);font-size:13px;line-height:20px}',
      '.pc-exec-row[data-status="ok"]{border-left:2px solid var(--dsw-alias-state-success-primary, var(--dsw-alias-brand-primary))}',
      '.pc-exec-row[data-status="failed"]{border-left:2px solid var(--dsw-alias-state-error-primary)}',
      '.pc-exec-row[data-status="skipped"]{border-left:2px solid var(--dsw-alias-border-l3);color:var(--dsw-alias-label-tertiary)}',
      '.pc-exec-id{font:12px/18px ' + MONO + ';color:var(--dsw-alias-label-caption)}',
      '.pc-exec-label{font-weight:500;color:var(--dsw-alias-label-primary)}',
      '.pc-exec-detail{color:var(--dsw-alias-label-secondary)}',
      '.pc-exec-row[data-status="running"]{border-left:2px solid var(--dsw-alias-state-business-primary, var(--dsw-alias-brand-primary))}',
      '.pc-warn{margin:12px 0 0;padding:8px 10px;border-radius:6px;font-size:12px;line-height:18px;color:var(--dsw-alias-state-error-primary);background:var(--dsw-alias-bg-skeleton)}',
      '.pc-dialog-sub{margin:4px 0 0;font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary)}',
      '.pc-check-hint{display:block;margin:4px 0 0;font-size:12px;line-height:18px;color:var(--dsw-alias-label-tertiary)}',
      '.pc-link{color:var(--dsw-alias-state-business-primary);text-decoration:none}',
      '.pc-link:hover{text-decoration:underline}',
      '.pc-cred{display:flex;flex-direction:column;gap:12px}',
      '.pc-cred-grid{display:grid;grid-template-columns:1fr 1fr;gap:12px}',
      '.pc-cred-row{display:flex;flex-direction:column;gap:8px;padding:12px;border:0.5px solid var(--dsw-alias-border-l2);border-radius:10px;background:var(--dsw-alias-bg-layer-2)}',
      '.pc-cred-actions{display:flex;gap:8px;flex-wrap:wrap}',
      '.pc-cred-how{font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary)}',
      '.pc-cred-how summary{cursor:pointer}',
      '.pc-cred-how summary:focus-visible{' + RING + 'outline-offset:2px}',
      '.pc-cred-steps{margin:6px 0 8px;padding-left:20px}',
      '.pc-cred-steps li{margin:2px 0}',
      '.pc-cred-check{margin:0;font-size:12px;line-height:18px}',
      '.pc-cred-check[data-tone="ok"]{color:var(--dsw-alias-state-success-primary, var(--dsw-alias-label-primary))}',
      '.pc-cred-check[data-tone="bad"]{color:var(--dsw-alias-state-error-primary)}',
      '.pc-cred-check[data-tone="muted"]{color:var(--dsw-alias-label-tertiary)}',
      '.pc-quick{display:flex;flex-direction:column;gap:10px;padding:14px 16px;margin:0 0 8px;border:0.5px solid var(--dsw-alias-border-l2);border-radius:12px;background:var(--dsw-alias-bg-layer-2)}',
      '.pc-quick-next{margin:0;font-size:13px;line-height:20px;color:var(--dsw-alias-label-secondary)}',
      '.pc-quick-next b{color:var(--dsw-alias-label-primary);font-weight:500}',
      '.pc-quick-row{display:flex;gap:8px;flex-wrap:wrap}',
      '@media (max-width:720px){.pc-cred-grid{grid-template-columns:1fr}.pc-pick{flex-direction:column}.pc-pick-controls{flex-direction:column;align-items:stretch}}',
    ].join('\n')

    /**
     * Resolve an API path against the directory the app is served from.
     * @param {string} path - root-relative path.
     * @returns {string} absolute pathname plus search.
     */
    function apiPath(path) {
      const relative = path.replace(/^\/+/, '')
      if (typeof document === 'undefined') return `/${relative}`
      const url = new URL(relative, document.baseURI)
      return `${url.pathname}${url.search}`
    }

    /**
     * Fetch JSON, surfacing the Host's `{ code, error, errors }` as exceptions.
     * @param {string} path - API path.
     * @param {RequestInit} [init] - fetch options.
     * @returns {Promise<any>} decoded body.
     */
    async function requestJson(path, init) {
      const response = await fetch(path, {
        cache: 'no-store',
        credentials: 'same-origin',
        ...(init ?? {}),
        headers: { accept: 'application/json', ...((init && init.headers) ?? {}) },
      })
      let payload = null
      try {
        payload = await response.json()
      } catch {
        payload = null
      }
      if (!response.ok) {
        const error = new Error(payload && payload.error ? payload.error : `HTTP ${response.status}`)
        error.code = payload && payload.code ? payload.code : undefined
        error.errors = Array.isArray(payload && payload.errors) ? payload.errors : []
        throw error
      }
      if (payload === null) throw new Error(`HTTP ${response.status}: response was not JSON`)
      return payload
    }

    /**
     * Local clock time of a draft, for "restored from 16:57".
     * @param {string|null|undefined} iso - ISO timestamp.
     * @returns {string} HH:MM, or an empty string when unusable.
     */
    function draftTime(iso) {
      if (typeof iso !== 'string' || iso === '') return ''
      const date = new Date(iso)
      if (Number.isNaN(date.getTime())) return ''
      const pad = (value) => String(value).padStart(2, '0')
      return `${pad(date.getHours())}:${pad(date.getMinutes())}`
    }

    /**
     * Split a textarea into one login per line.
     * @param {string} text - raw text.
     * @returns {string[]} trimmed, non-empty lines.
     */
    function loginLines(text) {
      return String(text ?? '')
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line !== '')
    }

    /**
     * POST JSON and decode the reply.
     * @param {string} path - API path.
     * @param {any} body - payload.
     * @returns {Promise<any>} decoded body.
     */
    async function postJson(path, body) {
      return requestJson(apiPath(path), {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      })
    }

    /**
     * Copy text, falling back to a hidden textarea on browsers that block the
     * async clipboard.
     * @param {string} text - text to copy.
     * @returns {Promise<boolean>} whether the copy landed.
     */
    async function copyText(text) {
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          await navigator.clipboard.writeText(text)
          return true
        }
      } catch {
        // Fall through to the selection based path.
      }
      try {
        const area = document.createElement('textarea')
        area.value = text
        area.setAttribute('readonly', 'true')
        area.style.position = 'fixed'
        area.style.opacity = '0'
        document.body.appendChild(area)
        area.select()
        const ok = document.execCommand('copy')
        document.body.removeChild(area)
        return ok
      } catch {
        return false
      }
    }

    /** Sidebar glyph: an arrow leaving a tray, the publish act itself. */
    function PublishIcon({ size = 16 }) {
      return h(
        'svg',
        {
          width: size,
          height: size,
          viewBox: '0 0 16 16',
          fill: 'none',
          stroke: 'currentColor',
          strokeWidth: 1.3,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
          'aria-hidden': 'true',
          focusable: 'false',
          style: { display: 'block' },
        },
        h('path', { d: 'M8 10V2.6' }),
        h('path', { d: 'M5.2 5.4 8 2.6l2.8 2.8' }),
        h('path', { d: 'M2.6 9.4v2.6c0 .7.5 1.2 1.2 1.2h8.4c.7 0 1.2-.5 1.2-1.2V9.4' }),
      )
    }

    function Label({ text, required, human, humanText }) {
      return h(
        'span',
        { className: 'pc-label' },
        text,
        required ? h('b', { 'aria-hidden': 'true' }, ' *') : null,
        human ? h('em', { className: 'pc-label-human' }, humanText ?? '') : null,
      )
    }

    function Field({ label, hint, required, error, wide, human, humanText, children }) {
      return h(
        'div',
        { className: 'pc-field', ...(wide ? { 'data-wide': 'true' } : {}) },
        h(Label, { text: label, required, human, humanText }),
        children,
        error ? h('p', { className: 'pc-err', role: 'alert' }, error) : null,
        hint ? h('p', { className: 'pc-hint' }, hint) : null,
      )
    }

    function TextInput({ id, value, onChange, placeholder, invalid, mono, readOnly, human, onBlur }) {
      return h('input', {
        id,
        type: 'text',
        className: 'pc-input',
        value,
        placeholder: placeholder ?? '',
        spellCheck: false,
        autoComplete: 'off',
        'aria-invalid': invalid ? 'true' : 'false',
        ...(mono ? { 'data-mono': 'true' } : {}),
        ...(readOnly ? { 'data-readonly': 'true', readOnly: true } : {}),
        ...(human ? { 'data-human': 'true' } : {}),
        onBlur: onBlur ?? undefined,
        onChange: (event) => onChange(event.target.value),
      })
    }

    function Select({ id, value, onChange, options }) {
      return h(
        'select',
        { id, className: 'pc-select', value, onChange: (event) => onChange(event.target.value) },
        options.map((option) => h('option', { key: option, value: option }, option)),
      )
    }

    function Check({ id, checked, onChange, label, hint }) {
      return h(
        'label',
        { className: 'pc-check', htmlFor: id },
        h('input', {
          id,
          type: 'checkbox',
          checked,
          onChange: (event) => onChange(event.target.checked),
        }),
        h('span', null, label, hint ? h('span', { className: 'pc-hint', style: { display: 'block' } }, hint) : null),
      )
    }

    function Chip({ probe, t }) {
      const kind = probe?.ok ?? 'unknown'
      if (probe === undefined || probe === null || probe.reason === 'not-checked') {
        return h('span', { className: 'pc-chip' }, t('statusUnchecked'))
      }
      if (kind === 'yes') return h('span', { className: 'pc-chip', 'data-tone': 'yes' }, t('statusYes'))
      if (kind === 'no') return h('span', { className: 'pc-chip', 'data-tone': 'no' }, t('statusNo'))
      if (probe.reason === 'rate-limited') return h('span', { className: 'pc-chip', 'data-tone': 'warn' }, t('statusRateLimited'))
      return h('span', { className: 'pc-chip' }, t('statusUnknown'))
    }

    function daysSince(iso) {
      if (typeof iso !== 'string') return null
      const at = Date.parse(iso)
      if (!Number.isFinite(at)) return null
      return Math.max(0, Math.floor((Date.now() - at) / 86400000))
    }

    // Fill only the blanks: what the user already typed always wins over a prefill.
    function mergePrefill(base, incoming) {
      if (base === null || incoming === null || typeof incoming !== 'object') return base
      const next = { ...base }
      for (const key of Object.keys(next)) {
        const current = next[key]
        const candidate = incoming[key]
        const blank = current === '' || current === null || current === undefined
        const filled = candidate !== '' && candidate !== null && candidate !== undefined
        if (blank && filled) next[key] = candidate
      }
      return next
    }

    function ExecDialog({ job, t, onClose }) {
  const dialogRef = useRef(null)
  const [, setTick] = useState(0)

  useEffect(() => {
    const node = dialogRef.current
    if (node !== null && typeof node.focus === 'function') node.focus()
    const onKey = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        onClose()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  // Keep the elapsed counter honest while the job is still running.
  useEffect(() => {
    if (job === null || job.status !== 'running') return undefined
    const timer = window.setInterval(() => setTick((value) => value + 1), 1000)
    return () => window.clearInterval(timer)
  }, [job?.status])

  if (job === null) return null
  const started = Date.parse(job.startedAt ?? '')
  const ended = job.finishedAt === null ? Date.now() : Date.parse(job.finishedAt)
  const seconds = Number.isFinite(started) && Number.isFinite(ended) ? Math.max(0, Math.round((ended - started) / 1000)) : 0
  const statusText = job.status === 'running' ? t('execRunning') : job.status === 'done' ? t('execDone') : t('execFailed')
  const steps = Array.isArray(job.steps) ? job.steps : []

  return h(
    'div',
    { className: 'pc-scrim', onClick: (event) => event.target === event.currentTarget && onClose() },
    h(
      'div',
      { className: 'pc-dialog', role: 'dialog', 'aria-modal': 'true', 'aria-live': 'polite', tabIndex: -1, ref: dialogRef },
      h(
        'div',
        { className: 'pc-dialog-head' },
        h(
          'div',
          null,
          h('h2', { className: 'pc-dialog-title' }, t('execMonitor')),
          h('p', { className: 'pc-dialog-sub' }, `${job.packageName ?? ''} · ${statusText} · ${t('execElapsed', { s: seconds })}`),
        ),
        h('button', { type: 'button', className: 'pc-dialog-close', 'aria-label': t('close'), onClick: onClose }, '×'),
      ),
      job.error === null || job.error === undefined || job.error === ''
        ? null
        : h('p', { className: 'pc-warn', role: 'alert' }, job.error),
      steps.length === 0
        ? h('p', { className: 'pc-meta' }, t('execWaiting'))
        : h(
            'ul',
            { className: 'pc-exec' },
            steps.map((step, index) =>
              h(
                'li',
                { key: `${step.id}-${index}`, className: 'pc-exec-row', 'data-status': step.status },
                h('span', { className: 'pc-exec-id' }, step.id),
                h('span', { className: 'pc-exec-label' }, step.label),
                h('span', { className: 'pc-exec-detail' }, step.detail),
                step.url === null || step.url === undefined
                  ? null
                  : h('a', { className: 'pc-link', href: step.url, target: '_blank', rel: 'noreferrer noopener' }, t('execOpen')),
              ),
            ),
          ),
      job.status === 'running' ? h('p', { className: 'pc-meta' }, t('execWaiting')) : null,
    ),
  )
}

function PickDialog({ roots, onRoots, onScan, groups, kinds, profileDir, busy, t, onPick, onClose }) {
      const dialogRef = useRef(null)
      const closeRef = useRef(null)

      useEffect(() => {
        if (closeRef.current) closeRef.current.focus()
      }, [])

      useEffect(() => {
        const onKey = (event) => {
          if (event.key === 'Escape') {
            event.preventDefault()
            onClose()
            return
          }
          if (event.key !== 'Tab') return
          const node = dialogRef.current
          if (node === null) return
          const focusable = node.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')
          if (focusable.length === 0) return
          const first = focusable[0]
          const last = focusable[focusable.length - 1]
          if (event.shiftKey && document.activeElement === first) {
            event.preventDefault()
            last.focus()
          } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault()
            first.focus()
          }
        }
        document.addEventListener('keydown', onKey)
        return () => document.removeEventListener('keydown', onKey)
      }, [onClose])

      const total = groups.reduce((sum, group) => sum + group.items.length, 0)
      const [tab, setTab] = useState('plugins')
      const pluginGroups = groups.filter((group) => group.key !== 'skill')
      const skillGroups = groups.filter((group) => group.key === 'skill')
      const activeGroups = tab === 'skills' ? skillGroups : pluginGroups
      const pluginTotal = (kinds?.workspace ?? 0) + (kinds?.installed ?? 0)
      const skillTotal = kinds?.skill ?? 0

      return h(
        'div',
        { className: 'pc-scrim', onClick: (event) => event.target === event.currentTarget && onClose() },
        h(
          'div',
          { className: 'pc-dialog', ref: dialogRef, role: 'dialog', 'aria-modal': 'true', 'aria-label': t('pickDialogTitle') },
          h(
            'div',
            { className: 'pc-dialog-head' },
            h('h2', { className: 'pc-dialog-title' }, t('pickDialogTitle')),
            h('button', { type: 'button', className: 'pc-btn', ref: closeRef, onClick: onClose }, t('close')),
          ),
          h(
            'div',
            { className: 'pc-pick-controls' },
            h(
              'div',
              { className: 'pc-field', 'data-wide': 'true' },
              h(Label, { text: t('pickScanRoots') }),
              h('textarea', {
                className: 'pc-input',
                rows: 3,
                spellCheck: false,
                value: roots,
                onChange: (event) => onRoots(event.target.value),
              }),
              h('p', { className: 'pc-hint' }, t('pickScanHint')),
              h(
                'p',
                { className: 'pc-hint' },
                t('pickDiag', {
                  profile: profileDir,
                  installed: kinds?.installed ?? 0,
                  workspace: kinds?.workspace ?? 0,
                  skill: kinds?.skill ?? 0,
                }),
              ),
            ),
            h(
              'div',
              null,
              h('button', { type: 'button', className: 'pc-btn', disabled: busy, onClick: onScan }, busy ? '…' : t('pickScan')),
            ),
          ),
          total === 0
            ? h('p', { className: 'pc-hint' }, t('pickEmpty'))
            : h(
                'div',
                { className: 'pc-pick-body' },
                h(
                  'div',
                  { className: 'pc-tabs', role: 'tablist' },
                  h(
                    'button',
                    {
                      type: 'button',
                      role: 'tab',
                      'aria-selected': tab === 'plugins',
                      className: 'pc-tab',
                      'data-on': tab === 'plugins',
                      onClick: () => setTab('plugins'),
                    },
                    t('pickTabPlugins'),
                    h('span', { className: 'pc-count' }, String(pluginTotal)),
                  ),
                  h(
                    'button',
                    {
                      type: 'button',
                      role: 'tab',
                      'aria-selected': tab === 'skills',
                      className: 'pc-tab',
                      'data-on': tab === 'skills',
                      onClick: () => setTab('skills'),
                    },
                    t('pickTabSkills'),
                    h('span', { className: 'pc-count' }, String(skillTotal)),
                  ),
                ),
                tab === 'skills' ? h('p', { className: 'pc-hint' }, t('pickSkillHint')) : null,
                activeGroups.length === 0
                  ? h('p', { className: 'pc-hint' }, t('pickEmptyTab'))
                  : h(
                      'div',
                      { className: 'pc-pick-groups' },
                      activeGroups.map((group) =>
                        h(
                          'div',
                          { className: 'pc-pick-group', key: group.key },
                          h('h3', { className: 'pc-pick-head' }, group.label, h('span', { className: 'pc-count' }, String(group.items.length))),
                          group.items.map((item) =>
                            h(
                              'button',
                              {
                                type: 'button',
                                className: 'pc-pick-row',
                                key: item.dir,
                                disabled: item.publishable !== true,
                                onClick: () => onPick(item),
                              },
                              h(
                                'span',
                                { className: 'pc-pick-main' },
                                h('span', { className: 'pc-pick-name' }, item.name),
                                h('span', { className: 'pc-pick-dir', style: { fontFamily: MONO } }, item.dir),
                              ),
                              h(
                                'span',
                                { className: 'pc-pick-side' },
                                item.publishable === true
                                  ? h('span', { className: 'pc-badge', 'data-tone': 'ok' }, t('pickPublishable'))
                                  : h('span', { className: 'pc-badge', 'data-tone': 'warn' }, t('pickNeedsBundle')),
                              ),
                            ),
                          ),
                        ),
                      ),
                    ),
              ),
        ),
      )
    }

    const CHECK_TONE = { ok: 'ok', warn: 'warn', error: 'error' }

    function CheckList({ check, busy, t, onFix, onRecheck }) {
      if (check === null) return h('p', { className: 'pc-hint' }, t('checkEmpty'))
      const summary = check.summary ?? { ok: 0, warn: 0, error: 0 }
      const allOk = summary.error === 0 && summary.warn === 0
      return h(
        'div',
        { className: 'pc-check' },
        h(
          'div',
          { className: 'pc-check-head' },
          h(
            'span',
            { className: 'pc-check-sum', 'data-state': allOk ? 'ok' : summary.error > 0 ? 'error' : 'warn' },
            allOk
              ? t('checkAllOk')
              : t('checkSummary', { ok: summary.ok, warn: summary.warn, error: summary.error }),
          ),
          h('button', { type: 'button', className: 'pc-btn', disabled: busy !== '', onClick: onRecheck }, t('checkRecheck')),
        ),
        h(
          'ul',
          { className: 'pc-checks' },
          (check.checks ?? []).map((item) =>
            h(
              'li',
              { className: 'pc-check-row', 'data-level': CHECK_TONE[item.level] ?? 'warn', key: item.id },
              h('span', { className: 'pc-check-dot', 'aria-hidden': 'true' }),
              h(
                'span',
                { className: 'pc-check-text' },
                h('span', { className: 'pc-check-id' }, item.id),
                h('span', { className: 'pc-check-msg' }, item.message),
                typeof item.hint === 'string' && item.hint !== ''
                  ? h('span', { className: 'pc-check-hint' }, item.hint)
                  : null,
              ),
              item.fix
                ? h(
                    'button',
                    { type: 'button', className: 'pc-btn', disabled: busy !== '', onClick: () => onFix(item) },
                    typeof item.fix.label === 'string' && item.fix.label !== '' ? item.fix.label : t('checkApply'),
                  )
                : null,
            ),
          ),
        ),
      )
    }

    function CredCard({ credentials, draft, check, onDraft, onSave, onDelete, onCheck, busy, t }) {
      const [guideOpen, setGuideOpen] = useState(false)
      const [guideTry, setGuideTry] = useState(0)
      const [guide, setGuide] = useState({ state: 'idle', text: '', error: '' })
      useEffect(() => {
        if (!guideOpen || guide.state !== 'idle') return undefined
        let cancelled = false
        const controller = new AbortController()
        const timer = setTimeout(() => controller.abort(), 8000)
        setGuide({ state: 'loading', text: '', error: '' })
        requestJson(apiPath('publish-console/api/guide'), { signal: controller.signal })
          .then((payload) => {
            if (!cancelled) setGuide({ state: 'done', text: String(payload?.text ?? ''), error: '' })
          })
          .catch((error) => {
            if (!cancelled) setGuide({ state: 'error', text: '', error: String(error?.message ?? error) })
          })
          .finally(() => clearTimeout(timer))
        return () => {
          cancelled = true
          clearTimeout(timer)
          controller.abort()
        }
      }, [guideOpen, guideTry])
      const verdict = (() => {
        if (check.state === 'checking') return { tone: 'muted', text: t('credChecking') }
        if (check.state === 'ok') return { tone: 'ok', text: t('credCheckOk', { who: check.login === '' ? '' : `（${check.login}）` }) }
        if (check.state === 'no-repo-write') return { tone: 'bad', text: t('credCheckNoRepo', { who: check.login === '' ? '' : `（${check.login}）` }) }
        if (check.state === 'no-auth') return { tone: 'bad', text: t('credCheckNoAuth') }
        if (check.state === 'failed') return { tone: 'bad', text: check.detail === '' ? t('credCheckFailed') : check.detail }
        return null
      })()
      const one = (channel) => {
        const view = credentials[channel] ?? { present: false, last4: '', login: '' }
        return h(
          'div',
          { className: 'pc-cred-row', key: channel },
          h(
            'div',
            { className: 'pc-field' },
            h(Label, { text: channel === 'github' ? t('credGithub') : t('credNpm'), human: true, humanText: t('humanOnly') }),
            h('input', {
              className: 'pc-input',
              type: 'password',
              value: draft[channel]?.token ?? '',
              autoComplete: 'off',
              spellCheck: false,
              'data-human': 'true',
              placeholder: view.present ? `••••${view.last4}` : '',
              onChange: (event) => onDraft(channel, { token: event.target.value }),
            }),
          ),
          h(
            'div',
            { className: 'pc-field' },
            h(Label, { text: t('credLogin'), human: true, humanText: t('humanOnly') }),
            h('input', {
              className: 'pc-input',
              type: 'text',
              value: draft[channel]?.login ?? view.login ?? '',
              autoComplete: 'off',
              spellCheck: false,
              'data-human': 'true',
              onChange: (event) => onDraft(channel, { login: event.target.value }),
            }),
          ),
          h(
            'span',
            { className: 'pc-meta' },
            view.present ? `••••${view.last4}` : t('credMissing'),
          ),
        )
      }
      return h(
        'div',
        { className: 'pc-cred' },
        h(
          'div',
          { className: 'pc-cred-grid' },
          one('github'),
          one('npm'),
        ),
        h(
          'div',
          { className: 'pc-cred-actions' },
          h('button', { type: 'button', className: 'pc-btn', 'data-primary': 'true', disabled: busy !== '', onClick: onSave }, t('credSave')),
          h(
            'button',
            { type: 'button', className: 'pc-btn', disabled: busy !== '' || check.state === 'checking', onClick: onCheck },
            check.state === 'checking' ? t('credChecking') : t('credCheck'),
          ),
          h('button', { type: 'button', className: 'pc-btn', disabled: busy !== '', onClick: onDelete }, t('credDelete')),
        ),
        verdict === null ? null : h('p', { className: 'pc-cred-check', 'data-tone': verdict.tone, role: 'status' }, verdict.text),
        h(
          'details',
          {
            className: 'pc-cred-how',
            onToggle: (event) => setGuideOpen(event.currentTarget.open),
          },
          h('summary', null, t('credHowTitle')),
          guide.state === 'loading'
            ? h('p', { className: 'pc-hint' }, t('credGuideLoading'))
            : guide.state === 'error'
              ? h(
                  'div',
                  null,
                  /^no route for /i.test(guide.error)
                    ? h('p', { className: 'pc-hint' }, t('credGuideRestart'))
                    : h('p', { className: 'pc-cred-check', 'data-tone': 'bad' }, t('credGuideFailed', { error: guide.error })),
                  h(
                    'button',
                    {
                      type: 'button',
                      className: 'pc-btn',
                      onClick: () => {
                        setGuide({ state: 'idle', text: '', error: '' })
                        setGuideTry((value) => value + 1)
                      },
                    },
                    t('credGuideRetry'),
                  ),
                )
              : guide.state === 'done'
                ? h('pre', { className: 'pc-file' }, guide.text)
                : null,
        ),
      )
    }

    function ExportDialog({ result, t, onClose }) {
      const [index, setIndex] = useState(0)
      const [copied, setCopied] = useState(false)
      const dialogRef = useRef(null)
      const closeRef = useRef(null)
      const files = result.files ?? []
      const active = files[index]

      useEffect(() => {
        if (closeRef.current) closeRef.current.focus()
      }, [])

      useEffect(() => {
        const onKey = (event) => {
          if (event.key === 'Escape') {
            event.preventDefault()
            onClose()
            return
          }
          if (event.key !== 'Tab') return
          const node = dialogRef.current
          if (node === null) return
          const focusable = node.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')
          if (focusable.length === 0) return
          const first = focusable[0]
          const last = focusable[focusable.length - 1]
          if (event.shiftKey && document.activeElement === first) {
            event.preventDefault()
            last.focus()
          } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault()
            first.focus()
          }
        }
        document.addEventListener('keydown', onKey)
        return () => document.removeEventListener('keydown', onKey)
      }, [onClose])

      const copy = async () => {
        if (active === undefined) return
        const ok = await copyText(active.content)
        setCopied(ok)
        if (!ok) window.setTimeout(() => setCopied(false), 2400)
        else window.setTimeout(() => setCopied(false), 1600)
      }

      return h(
        'div',
        { className: 'pc-scrim', onClick: (event) => event.target === event.currentTarget && onClose() },
        h(
          'div',
          { className: 'pc-dialog', role: 'dialog', 'aria-modal': 'true', 'aria-label': t('dialogTitle'), ref: dialogRef },
          h(
            'div',
            { className: 'pc-dialog-head' },
            h(
              'div',
              null,
              h('h2', { className: 'pc-dialog-title' }, t('dialogTitle')),
              h('p', { className: 'pc-hint', style: { marginTop: 4 } }, t('dialogIntro', { dir: result.dir })),
            ),
            h('button', { type: 'button', className: 'pc-dialog-close', 'aria-label': t('close'), ref: closeRef, onClick: onClose }, '×'),
          ),
          h(
            'ol',
            { className: 'pc-steps' },
            h('li', null, t('dialogNext1')),
            h('li', null, t('dialogNext2')),
            h('li', null, t('dialogNext3')),
          ),
          h(
            'div',
            { className: 'pc-tabs', role: 'tablist' },
            files.map((file, at) =>
              h(
                'button',
                {
                  key: file.name,
                  type: 'button',
                  role: 'tab',
                  className: 'pc-tab',
                  'aria-selected': at === index ? 'true' : 'false',
                  onClick: () => setIndex(at),
                },
                file.name,
              ),
            ),
          ),
          active === undefined ? null : h('pre', { className: 'pc-file', tabIndex: 0 }, active.content),
          h(
            'div',
            { className: 'pc-dialog-foot' },
            h('button', { type: 'button', className: 'pc-btn', 'data-primary': 'true', onClick: () => void copy() }, t('copy')),
            h('span', { className: 'pc-hint', role: 'status', 'aria-live': 'polite' }, copied === true ? t('copied') : ''),
            h('span', { className: 'pc-bar-spacer' }),
            h('button', { type: 'button', className: 'pc-btn', onClick: onClose }, t('close')),
          ),
        ),
      )
    }

    /**
     * Render failures inside the page would otherwise leave an empty panel with
     * nothing to act on. This boundary turns them into visible text so the
     * failing expression can be reported instead of guessed at.
     */
    class PageBoundary extends React.Component {
      constructor(props) {
        super(props)
        this.state = { error: null }
      }

      static getDerivedStateFromError(error) {
        return { error }
      }

      componentDidCatch(error) {
        try {
          console.error('[publish-console]', error)
        } catch {
          /* console may be gone */
        }
      }

      render() {
        if (this.state.error !== null) {
          return h(
            'div',
            { className: 'pc-root' },
            h(
              'pre',
              {
                style: {
                  whiteSpace: 'pre-wrap',
                  font: '12px/18px ui-monospace,Consolas,monospace',
                  color: 'var(--dsw-alias-state-error-primary)',
                  padding: 16,
                },
              },
              `发布界面渲染出错：\n${String(this.state.error?.stack ?? this.state.error)}`,
            ),
          )
        }
        return this.props.children
      }
    }

    function PublishPage({ t }) {
      const [status, setStatus] = useState('loading')
      const [loadError, setLoadError] = useState(null)
      const [storage, setStorage] = useState(null)
      const [saved, setSaved] = useState(false)
      // Autosave: the form writes what is typed to a draft file, so closing the
      // page mid-fill costs nothing. `state` drives the small status line.
      const [draftState, setDraftState] = useState({ at: null, state: 'idle' })
      const autosaveTimer = useRef(null)
      const skipAutosave = useRef(true)
      const [fields, setFields] = useState(null)
      const [accounts, setAccounts] = useState({})
      const [repo, setRepo] = useState(null)
      const [errors, setErrors] = useState([])
      const [busy, setBusy] = useState('')
      const [notice, setNotice] = useState(null)
      const [result, setResult] = useState(null)
      const [prefill, setPrefill] = useState(null)
      const [prefillApplied, setPrefillApplied] = useState(false)
      const [credentials, setCredentials] = useState({ github: {}, npm: {} })
      const [credDraft, setCredDraft] = useState({ github: { token: '', login: '' }, npm: { token: '', login: '' } })
      const [credCheck, setCredCheck] = useState({ state: 'idle', login: '', detail: '' })
      const [candidates, setCandidates] = useState([])
      const [candWarn, setCandWarn] = useState(0)
      const [candKinds, setCandKinds] = useState({ workspace: 0, installed: 0, skill: 0 })
      const [scannedProfile, setScannedProfile] = useState('')
      const [pickOpen, setPickOpen] = useState(false)
      const [picked, setPicked] = useState(null)
      const [check, setCheck] = useState(null)
      const [roots, setRoots] = useState('')
      const [exec, setExec] = useState(null)
      const [execBusy, setExecBusy] = useState(false)
      const [execOpen, setExecOpen] = useState(false)
      const [hist, setHist] = useState(null)
      const [histBusy, setHistBusy] = useState(false)
      const [histFilters, setHistFilters] = useState({ workspace: '', account: '' })
      const [histLogins, setHistLogins] = useState({ github: '', npm: '' })

      const loadHistory = useCallback(async () => {
        setHistBusy(true)
        try {
          const payload = await requestJson(apiPath('publish-console/api/history'))
          setHist(payload)
        } catch (error) {
          setHist({ rows: [], meta: {}, error: String(error?.message ?? error) })
        } finally {
          setHistBusy(false)
        }
      }, [])

      const load = useCallback(async () => {
        setStatus('loading')
        try {
          const payload = await requestJson(apiPath('publish-console/api/config'))
          setStorage(payload.storage ?? null)
          setSaved(payload.savedAt !== null && payload.savedAt !== undefined)
          const pre = payload.prefill ?? null
          const loaded = payload.fields ?? null
          setAccounts(payload.accounts ?? {})
          const savedCredentials = payload.credentials ?? { github: {}, npm: {} }
          setCredentials(savedCredentials)
          // Remember the account names, so they never have to be typed again.
          setCredDraft({
            github: { token: '', login: savedCredentials.github?.login ?? '' },
            npm: { token: '', login: savedCredentials.npm?.login ?? '' },
          })
          // A saved login also seeds the account fields of the form.
          const seedAccounts = (next) => {
            const base = next ?? {}
            const github = String(base.repoOwner ?? '').trim() === '' ? (savedCredentials.github?.login ?? '') : base.repoOwner
            const npm = String(base.npmScope ?? '').trim() === '' ? (savedCredentials.npm?.login ?? '') : base.npmScope
            return { ...base, repoOwner: github, npmScope: npm }
          }
          setRoots(Array.isArray(payload.scanRoots) ? payload.scanRoots.join('\n') : '')
          setHistLogins({
            github: Array.isArray(payload.historyLogins?.github) ? payload.historyLogins.github.join('\n') : '',
            npm: Array.isArray(payload.historyLogins?.npm) ? payload.historyLogins.npm.join('\n') : '',
          })
          setPrefill(pre)
          const draft = payload.draft ?? null
          if (draft !== null && draft.fields != null) {
            // A draft is the user's own unsaved typing: it outranks both the saved
            // answers and an Agent prefill, and it may legitimately be invalid.
            setFields({ ...(loaded ?? {}), ...draft.fields })
            setPrefillApplied(false)
            const clock = draftTime(draft.updatedAt)
            setDraftState({ at: draft.updatedAt ?? null, state: 'saved' })
            setNotice({ kind: 'info', text: t('draftRestored', { time: clock }) })
            skipAutosave.current = true
          } else if (pre !== null && pre.valid === true && payload.savedAt === null) {
            setFields(mergePrefill(loaded, pre.fields))
            setPrefillApplied(true)
            setNotice({ kind: 'info', text: t('prefillApplied') })
          } else {
            setFields(loaded)
            setPrefillApplied(false)
          }
          setStatus('ready')
          setLoadError(null)
          void loadHistory()
        } catch (error) {
          setStatus('error')
          setLoadError(String(error?.message ?? error))
        }
      }, [t, loadHistory])

      useEffect(() => {
        void load()
      }, [load])

      // Debounced autosave. Skipped once per hydration so loading a page never
      // rewrites the draft it just read.
      useEffect(() => {
        if (status !== 'ready' || fields === null) return undefined
        if (skipAutosave.current) {
          skipAutosave.current = false
          return undefined
        }
        setDraftState((previous) => ({ ...previous, state: 'pending' }))
        autosaveTimer.current = setTimeout(() => {
          autosaveTimer.current = null
          void (async () => {
            setDraftState((previous) => ({ ...previous, state: 'saving' }))
            try {
              const payload = await requestJson(apiPath('publish-console/api/draft'), {
                method: 'PUT',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ fields }),
              })
              setDraftState({ at: payload.updatedAt ?? new Date().toISOString(), state: 'saved' })
            } catch {
              setDraftState((previous) => ({ ...previous, state: 'failed' }))
            }
          })()
        }, 900)
        return () => {
          if (autosaveTimer.current !== null) {
            clearTimeout(autosaveTimer.current)
            autosaveTimer.current = null
          }
        }
      }, [fields, status])

      const derived = useMemo(() => {
        if (fields === null) return { packageScope: '', packageBare: '', repoName: '', repoUrl: '', marketFile: '', npmScope: '' }
        const pkg = fields.packageName ?? ''
        const slash = pkg.indexOf('/')
        const packageScope = slash === -1 ? '' : pkg.slice(1, slash)
        const packageBare = slash === -1 ? pkg : pkg.slice(slash + 1)
        const repoName = (fields.repoName ?? '') !== '' ? fields.repoName : packageBare
        const repoOwner = fields.repoOwner ?? ''
        return {
          packageScope,
          packageBare,
          repoName,
          npmScope: fields.npmScope !== '' ? fields.npmScope : packageScope,
          repoUrl: repoOwner !== '' && repoName !== '' ? `https://github.com/${repoOwner}/${repoName}` : '',
          marketFile: repoOwner !== '' && repoName !== '' ? `${repoOwner}__${repoName}.yml` : '',
        }
      }, [fields])

      const startStage = useMemo(() => {
        const github = accounts.github?.ok ?? 'unknown'
        const npm = accounts.npm?.ok ?? 'unknown'
        const missing = []
        if (github !== 'yes') missing.push('github')
        if (npm !== 'yes') missing.push('npm')
        const stage = github !== 'yes' ? 'P2' : npm !== 'yes' ? 'P3' : 'P1'
        return { stage, missing }
      }, [accounts])

      const setField = useCallback((key, value) => {
        setFields((previous) => (previous === null ? previous : { ...previous, [key]: value }))
      }, [])

      const applyPrefill = useCallback(() => {
        setFields((previous) => mergePrefill(previous, prefill?.fields ?? null))
        setPrefillApplied(true)
        setNotice({ kind: 'info', text: t('prefillApplied') })
      }, [prefill, t])

      const errorFor = useCallback(
        (field) => {
          const found = errors.find((item) => item.field === field)
          if (found === undefined) return null
          const params = { ...(found.params ?? {}), field: t(FIELD_LABEL[field] ?? 'errUnknown') }
          const text = t(`err${found.code.charAt(0).toUpperCase()}${found.code.slice(1)}`, params)
          return text === `err${found.code.charAt(0).toUpperCase()}${found.code.slice(1)}` ? t('errUnknown') : text
        },
        [errors, t],
      )

      const checkAccounts = useCallback(async () => {
        if (fields === null) return
        setBusy('accounts')
        setNotice(null)
        try {
          const payload = await requestJson(apiPath('publish-console/api/accounts'), {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ githubLogin: fields.repoOwner, npmLogin: derived.npmScope }),
          })
          setAccounts({ github: payload.github, npm: payload.npm })
        } catch (error) {
          setNotice({ kind: 'error', text: t('checkFailed', { error: String(error?.message ?? error) }) })
        } finally {
          setBusy('')
        }
      }, [fields, derived.npmScope, t])

      const checkRepo = useCallback(async () => {
        if (fields === null) return
        setBusy('repo')
        setNotice(null)
        try {
          const payload = await requestJson(apiPath('publish-console/api/repo'), {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ repoOwner: fields.repoOwner, repoName: derived.repoName }),
          })
          setRepo(payload.repo ?? null)
        } catch (error) {
          setNotice({ kind: 'error', text: t('checkFailed', { error: String(error?.message ?? error) }) })
        } finally {
          setBusy('')
        }
      }, [fields, derived.repoName, t])

      const rootList = useCallback(
        () =>
          roots
            .split('\n')
            .map((line) => line.trim())
            .filter((line) => line !== ''),
        [roots],
      )

      const scanCandidates = useCallback(async () => {
        setBusy('scan')
        setNotice(null)
        try {
          const params = new URLSearchParams()
          for (const root of rootList()) params.append('roots', root)
          const query = params.toString()
          const payload = await requestJson(apiPath(`publish-console/api/candidates${query === '' ? '' : `?${query}`}`))
          setCandidates(Array.isArray(payload.items) ? payload.items : [])
          setCandWarn(Array.isArray(payload.warnings) ? payload.warnings.length : 0)
          setCandKinds(payload.kinds ?? { workspace: 0, installed: 0, skill: 0 })
          setScannedProfile(typeof payload.profileDir === 'string' ? payload.profileDir : '')
          setPickOpen(true)
        } catch (error) {
          setNotice({ kind: 'error', text: t('pickError', { error: String(error?.message ?? error) }) })
        } finally {
          setBusy('')
        }
      }, [rootList, t])

      const chooseCandidate = useCallback(
        async (item) => {
          setBusy('select')
          setNotice(null)
          try {
            const payload = await postJson('publish-console/api/select', { dir: item.dir, scanRoots: rootList() })
            setPicked(item)
            // Belt and braces for the same package: if the draft had not been
            // flushed to disk before the request, the page still holds the
            // version the user typed — never let a re-pick drag it backwards.
            let incoming = payload.fields ?? null
            // @local/foo and @account/foo are the same package: the bare name is
            // the identity, the scope is only where it is published.
            const canonical = (value) => {
              const name = String(value ?? '').trim()
              const slash = name.indexOf('/')
              return slash >= 0 ? name.slice(slash + 1) : name
            }
            if (
              incoming !== null &&
              fields !== null &&
              String(fields.packageName ?? '').trim() !== '' &&
              canonical(fields.packageName) === canonical(incoming.packageName) &&
              String(fields.version ?? '').trim() !== ''
            ) {
              incoming = { ...incoming, version: fields.version }
            }
            setFields(incoming)
            setCheck(payload.inspect ?? null)
            setErrors([])
            setRepo(null)
            setPickOpen(false)
            const drafted =
              payload.suggested !== null &&
              typeof payload.suggested === 'object' &&
              (String(payload.suggested.zh ?? '') !== '' || String(payload.suggested.en ?? '') !== '')
            const missing = Array.isArray(payload.suggested?.missing) ? payload.suggested.missing : []
            const missingText =
              missing.length === 0
                ? ''
                : ` ${t('selectMissing', { langs: missing.map((code) => t(code === 'zh' ? 'langZh' : 'langEn')).join(t('listSep')) })}`
            const base =
              payload.versionKept === true || (incoming !== null && incoming.version !== payload.fields?.version)
                ? t('selectVersionKept', {
                    name: String(payload.fields?.packageName ?? ''),
                    version: String(incoming?.version ?? ''),
                  })
                : t('selectFilled', { name: String(payload.fields?.packageName ?? '') })
            const scopeNote =
              payload.scopeReplaced === true
                ? t('selectScopeUsed', { scope: String(payload.scopeUsed ?? '') })
                : payload.scopeMissing === true
                  ? t('selectScopeMissing')
                  : ''
            const summary = scopeNote === '' ? base : `${base} · ${scopeNote}`
            setNotice({
              kind: drafted ? 'info' : 'warn',
              text: drafted ? `${summary} · ${t('selectDrafted')}${missingText}` : `${summary}${missingText}`,
            })
          } catch (error) {
            setNotice({ kind: 'error', text: t('checkFailed', { error: String(error?.message ?? error) }) })
          } finally {
            setBusy('')
          }
        },
        [rootList, t, fields],
      )

      const runCheck = useCallback(async () => {
        if (picked === null) return
        setBusy('check')
        setNotice(null)
        try {
          const payload = await postJson('publish-console/api/inspect', { dir: picked.dir })
          setCheck(payload.inspect ?? null)
        } catch (error) {
          setNotice({ kind: 'error', text: t('checkFailed', { error: String(error?.message ?? error) }) })
        } finally {
          setBusy('')
        }
      }, [picked, t])

      const applyFix = useCallback(
        async (row) => {
          if (picked === null) return
          setBusy(`fix:${row.id}`)
          setNotice(null)
          try {
            const payload = await postJson('publish-console/api/apply-fixes', { dir: picked.dir, fixIds: [row.id] })
            setCheck(payload.inspect ?? null)
            setNotice({ kind: 'info', text: t('checkApplied', { n: (payload.applied ?? []).length }) })
          } catch (error) {
            setNotice({ kind: 'error', text: t('checkFailed', { error: String(error?.message ?? error) }) })
          } finally {
            setBusy('')
          }
        },
        [picked, t],
      )

      const draftCred = useCallback((channel, patch) => {
        setCredDraft((previous) => ({ ...previous, [channel]: { ...previous[channel], ...patch } }))
      }, [])

      const saveCredentials = useCallback(async () => {
        setBusy('cred')
        setNotice(null)
        try {
          const body = {}
          for (const channel of ['github', 'npm']) {
            const token = String(credDraft[channel]?.token ?? '').trim()
            const login = String(credDraft[channel]?.login ?? '').trim()
            // A login alone is enough: the stored token stays untouched.
            if (token !== '' || login !== '') body[channel] = { token, login }
          }
          if (Object.keys(body).length === 0) {
            setNotice({ kind: 'error', text: t('credMissing') })
            return
          }
          const payload = await requestJson(apiPath('publish-console/api/credentials'), {
            method: 'PUT',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(body),
          })
          const next = payload.credentials ?? { github: {}, npm: {} }
          setCredentials(next)
          setCredDraft({
            github: { token: '', login: next.github?.login ?? '' },
            npm: { token: '', login: next.npm?.login ?? '' },
          })
          setNotice({ kind: 'info', text: t('credSaved') })
        } catch (error) {
          setNotice({ kind: 'error', text: t('saveFailed', { error: String(error?.message ?? error) }) })
        } finally {
          setBusy('')
        }
      }, [credDraft, t])

      const deleteCredentials = useCallback(async () => {
        setBusy('cred')
        setNotice(null)
        try {
          const payload = await requestJson(apiPath('publish-console/api/credentials'), { method: 'DELETE' })
          const keptView = payload.credentials ?? { github: {}, npm: {} }
          setCredentials(keptView)
          setCredDraft({
            github: { token: '', login: keptView.github?.login ?? '' },
            npm: { token: '', login: keptView.npm?.login ?? '' },
          })
          const verified = payload.verified ?? {}
          const stale = ['github', 'npm'].filter((channel) => verified[channel]?.ok === true)
          if (stale.length > 0) {
            setNotice({ kind: 'error', text: t('credStale', { status: String(verified[stale[0]]?.status ?? '') }) })
          } else {
            const status = String(verified.github?.status ?? verified.npm?.status ?? '401')
            setNotice({ kind: 'info', text: t('credDeleted', { status }) })
          }
        } catch (error) {
          setNotice({ kind: 'error', text: t('saveFailed', { error: String(error?.message ?? error) }) })
        } finally {
          setBusy('')
        }
      }, [t])

      const checkToken = useCallback(async () => {
        setCredCheck({ state: 'checking', login: '', detail: '' })
        try {
          const payload = await requestJson(apiPath('publish-console/api/token-check'), {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ token: credDraft.github?.token ?? '' }),
          })
          if (payload.ok === true) setCredCheck({ state: 'ok', login: String(payload.login ?? ''), detail: '' })
          else if (payload.code === 'no-auth' || payload.code === 'no-token') setCredCheck({ state: 'no-auth', login: '', detail: '' })
          else if (payload.code === 'no-repo-write') setCredCheck({ state: 'no-repo-write', login: String(payload.login ?? ''), detail: String(payload.detail ?? '') })
          else setCredCheck({ state: 'failed', login: '', detail: String(payload.detail ?? '') })
        } catch (error) {
          const detail = Array.isArray(error?.errors) && error.errors.length > 0
            ? String(error.errors[0]?.params?.detail ?? error.message)
            : String(error?.message ?? error)
          setCredCheck({ state: 'failed', login: '', detail })
        }
      }, [credDraft, t])

      const clearLedger = useCallback(async () => {
        setHistBusy(true)
        try {
          await requestJson(apiPath('publish-console/api/history'), { method: 'DELETE' })
          setNotice({ kind: 'info', text: t('histCleared') })
          await loadHistory()
        } catch (error) {
          setNotice({ kind: 'error', text: t('saveFailed', { error: String(error?.message ?? error) }) })
        } finally {
          setHistBusy(false)
        }
      }, [loadHistory, t])

      const save = useCallback(async () => {
        if (fields === null) return false
        setBusy('save')
        setNotice(null)
        try {
          const payload = await requestJson(apiPath('publish-console/api/config'), {
            method: 'PUT',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
              fields,
              accounts,
              consumePrefill: prefillApplied,
              scanRoots: rootList(),
              historyLogins: { github: loginLines(histLogins.github), npm: loginLines(histLogins.npm) },
            }),
          })
          setErrors([])
          setStorage(payload.storage ?? storage)
          if (payload.consumedPrefill === true) {
            setPrefill(null)
            setPrefillApplied(false)
          }
          setNotice({ kind: 'info', text: t('saved') })
          setSaved(true)
          // A save supersedes the draft; leaving it behind would resurrect over it.
          await requestJson(apiPath('publish-console/api/draft'), { method: 'DELETE' }).catch(() => null)
          setDraftState({ at: null, state: 'idle' })
          return true
        } catch (error) {
          if (Array.isArray(error?.errors) && error.errors.length > 0) {
            setErrors(error.errors)
            setNotice({ kind: 'error', text: t('saveFailed', { error: String(error.message) }) })
          } else {
            setNotice({ kind: 'error', text: t('saveFailed', { error: String(error?.message ?? error) }) })
          }
          return false
        } finally {
          setBusy('')
        }
      }, [fields, accounts, storage, prefillApplied, rootList, histLogins, t])

      const runExport = useCallback(async () => {
        if (fields === null) return
        setBusy('export')
        setNotice(null)
        try {
          const payload = await requestJson(apiPath('publish-console/api/export'), {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ fields, accounts }),
          })
          setErrors([])
          setResult(payload)
          setNotice({ kind: 'info', text: t('exported', { dir: payload.dir }) })
        } catch (error) {
          if (Array.isArray(error?.errors) && error.errors.length > 0) setErrors(error.errors)
          setNotice({ kind: 'error', text: t('exportFailed', { error: String(error?.message ?? error) }) })
        } finally {
          setBusy('')
        }
      }, [fields, accounts, t])

      const runPublishNow = useCallback(async () => {
        if (fields === null || picked === null) return
        setExecBusy(true)
        setNotice(null)
        try {
          const payload = await postJson('publish-console/api/execute', {
            dir: picked.dir,
            fields,
            accounts,
          })
          setExec({ id: payload.jobId, status: 'running', steps: [], urls: {}, error: null, startedAt: new Date().toISOString(), finishedAt: null, packageName: payload.packageName })
          setExecOpen(true)
        } catch (error) {
          const list = Array.isArray(error?.missing) ? error.missing.join(' / ') : ''
          setNotice({ kind: 'error', text: t('execFailed') + (list ? `（${list}）` : `（${String(error?.message ?? error)}）`) })
        } finally {
          setExecBusy(false)
        }
      }, [fields, picked, accounts, t])

      // The job runs on the host; poll it so the dialog can show each step as it lands.
      useEffect(() => {
        if (exec === null || exec.status !== 'running') return undefined
        const jobId = exec.id
        let alive = true
        let timer = null
        const tick = async () => {
          try {
            const payload = await requestJson(`publish-console/api/execute/status?id=${encodeURIComponent(jobId)}`)
            if (!alive) return
            setExec(payload.job)
            if (payload.job.status === 'running') {
              timer = setTimeout(tick, 700)
              return
            }
            void loadHistory()
            setNotice({ kind: payload.job.status === 'done' ? 'info' : 'error', text: payload.job.status === 'done' ? t('execDone') : t('execFailed') })
          } catch (error) {
            if (!alive) return
            setExec((prev) => (prev === null ? prev : { ...prev, status: 'failed', error: String(error?.message ?? error) }))
          }
        }
        timer = setTimeout(tick, 400)
        return () => {
          alive = false
          if (timer !== null) clearTimeout(timer)
        }
      }, [exec?.id, exec?.status, loadHistory, t])

      const reset = useCallback(() => {
        if (fields === null) return
        setFields({
          ...fields,
          packageName: '',
          repoName: '',
          version: '1.0.0',
          summaryZh: '',
          descriptionEn: '',
          iconUrl: '',
        })
        setErrors([])
        setRepo(null)
        setNotice({ kind: 'info', text: t('resetKept') })
        // The cleared form becomes the draft too, instead of leaving the old
        // half-filled one to be restored later.
        skipAutosave.current = false
        void requestJson(apiPath('publish-console/api/draft'), { method: 'DELETE' }).catch(() => null)
        setDraftState({ at: null, state: 'idle' })
      }, [fields, t])

      if (status === 'loading' || fields === null) {
        return h(
          'div',
          { className: 'pc-root' },
          h('style', null, CSS),
          h(
            'div',
            { className: 'pc-col' },
            h('div', { className: 'pc-skeleton', style: { width: '38%', height: 28 } }),
            h('div', { className: 'pc-skeleton', 'data-block': 'true' }),
            h('div', { className: 'pc-skeleton', 'data-block': 'true' }),
          ),
        )
      }

      if (status === 'error') {
        return h(
          'div',
          { className: 'pc-root' },
          h('style', null, CSS),
          h(
            'div',
            { className: 'pc-col' },
            h('p', { className: 'pc-notice', 'data-kind': 'error', role: 'alert' }, t('loadFailed', { error: loadError })),
            h('button', { type: 'button', className: 'pc-btn', style: { marginTop: 12 }, onClick: () => void load() }, t('retry')),
          ),
        )
      }

      const sectionHead = (title, sub) =>
        h('div', { className: 'pc-section-head' }, h('div', null, h('h2', { className: 'pc-h2' }, title), sub ? h('p', { className: 'pc-sub' }, sub) : null))

      const stage = sectionHead(t('stageTitle'), t('stageIntro'))
      const REQUIRED_FIELDS = ['packageName', 'npmScope', 'repoOwner', 'repoName', 'summaryZh', 'descriptionEn']
      const emptyRequired = REQUIRED_FIELDS.filter((key) => String((fields ?? {})[key] ?? '').trim() === '')
      // Derived flags must be declared before the flow strip reads them.
      const accountsReady = accounts.github?.ok === 'yes' && accounts.npm?.ok === 'yes'
      const checksReady = check !== null && (check.summary?.error ?? 1) === 0
      const execBlocked = !accountsReady
        ? t('execNeedAccounts')
        : picked === null
          ? t('execNeedPick')
          : !checksReady
            ? t('execNeedCheck')
            : credentials.github?.present !== true
              ? t('execNeedToken')
              : null
      const flow = h(
        'div',
        { className: 'pc-flow-wrap' },
        h(
          'ol',
          { className: 'pc-flow' },
          [
            { key: 'stepPick', done: picked !== null },
            { key: 'stepCheck', done: checksReady },
            { key: 'step1', done: emptyRequired.length === 0 },
            { key: 'step2', done: saved },
            { key: 'step3', done: result !== null },
            { key: 'step4', done: false },
          ].map((step, index) =>
            h(
              'li',
              { key: step.key, 'data-done': step.done ? 'true' : 'false' },
              h('span', { className: 'pc-flow-n' }, String(index + 1)),
              h('span', null, t(step.key)),
            ),
          ),
        ),
        h('p', { className: 'pc-flow-note' }, t('flowNote')),
      )
      const githubProbe = accounts.github ?? null
      const npmProbe = accounts.npm ?? null
      const githubDays = daysSince(githubProbe?.meta?.createdAt)
      const missingText =
        startStage.missing.length === 0
          ? t('missingNone')
          : t('missing', { list: startStage.missing.map((item) => t(item === 'github' ? 'missingGithub' : 'missingNpm')).join(t('listSep')) })

      const stageRows = [
        h(
          'div',
          { className: 'pc-row', key: 'github' },
          h(
            'div',
            { className: 'pc-row-text' },
            h('span', { className: 'pc-row-label' }, t('rowGithub')),
            h('span', { className: 'pc-row-hint' }, t('rowGithubHint')),
          ),
          h(
            'div',
            { className: 'pc-row-side' },
            h(Chip, { probe: githubProbe, t }),
            githubProbe?.ok === 'yes'
              ? h(
                  'span',
                  { className: 'pc-meta' },
                  t('age', { date: String(githubProbe.meta?.createdAt ?? '').slice(0, 10), days: githubDays ?? 0 }),
                )
              : githubProbe?.ok === 'no'
                ? h('span', { className: 'pc-meta' }, t('ghMissing'))
                : null,
          ),
        ),
        h(
          'div',
          { className: 'pc-row', key: 'npm' },
          h(
            'div',
            { className: 'pc-row-text' },
            h('span', { className: 'pc-row-label' }, t('rowNpm')),
            h('span', { className: 'pc-row-hint' }, t('rowNpmHint')),
          ),
          h(
            'div',
            { className: 'pc-row-side' },
            h(Chip, { probe: npmProbe, t }),
            npmProbe?.ok === 'yes'
              ? h('span', { className: 'pc-meta' }, t('npmHasPackages', { n: npmProbe.meta?.total ?? 0 }))
              : npmProbe?.reason === 'no-public-packages'
                ? h('span', { className: 'pc-meta' }, t('npmNoPackages'))
                : null,
          ),
        ),
        h(
          'div',
          { className: 'pc-row', key: 'cred' },
          h(
            'div',
            { className: 'pc-row-text' },
            h('span', { className: 'pc-row-label' }, t('rowCred')),
            h('span', { className: 'pc-row-hint' }, t('rowCredHint')),
            h('span', { className: 'pc-row-hint', style: { fontFamily: MONO } }, t('credList')),
          ),
        ),
      ]

      const pkgFields = h(
        'div',
        { className: 'pc-grid' },
        h(
          Field,
          { label: t('fPackageName'), hint: t('hPackageName'), required: true, error: errorFor('packageName'), wide: true },
          h(TextInput, {
            id: 'pc-package',
            value: fields.packageName,
            mono: true,
            placeholder: '@your-name/your-plugin',
            invalid: errorFor('packageName') !== null,
            onChange: (value) => setField('packageName', value),
          }),
        ),
        h(
          Field,
          { label: t('fNpmScope'), hint: t('hNpmScope'), required: true, error: errorFor('npmScope'), human: true, humanText: t('humanOnly') },
          h(TextInput, {
            id: 'pc-scope',
            value: fields.npmScope,
            mono: true,
            human: true,
            placeholder: derived.packageScope || 'your-name',
            invalid: errorFor('npmScope') !== null,
            onChange: (value) => setField('npmScope', value),
          }),
        ),
        h(
          Field,
          { label: t('fVersion'), required: true, error: errorFor('version') },
          h(TextInput, {
            id: 'pc-version',
            value: fields.version,
            mono: true,
            invalid: errorFor('version') !== null,
            onChange: (value) => setField('version', value),
          }),
        ),
        h(
          Field,
          { label: t('fLicense') },
          h(Select, {
            id: 'pc-license',
            value: fields.license,
            options: LICENSES,
            onChange: (value) => setField('license', value),
          }),
        ),
        h(
          'div',
          { className: 'pc-field' },
          h(Check, {
            id: 'pc-npm',
            checked: fields.publishNpm,
            label: t('fPublishNpm'),
            hint: t('hPublishNpm'),
            onChange: (value) => setField('publishNpm', value),
          }),
        ),
        h(
          'div',
          { className: 'pc-field' },
          h(Check, {
            id: 'pc-public',
            checked: fields.publicSource,
            label: t('fPublicSource'),
            onChange: (value) => setField('publicSource', value),
          }),
        ),
      )

      const repoFields = h(
        'div',
        { className: 'pc-grid' },
        h(
          Field,
          { label: t('fRepoOwner'), hint: t('hRepoOwner'), required: true, error: errorFor('repoOwner'), human: true, humanText: t('humanOnly') },
          h(TextInput, {
            id: 'pc-owner',
            value: fields.repoOwner,
            human: true,
            placeholder: 'your-name',
            invalid: errorFor('repoOwner') !== null,
            onChange: (value) => setField('repoOwner', value),
            onBlur: () => void checkAccounts(),
          }),
        ),
        h(
          Field,
          { label: t('fRepoName'), hint: t('hRepoName'), required: true, error: errorFor('repoName') },
          h(TextInput, {
            id: 'pc-repo',
            value: fields.repoName,
            mono: true,
            placeholder: derived.packageBare || 'dsh-skills-manager',
            invalid: errorFor('repoName') !== null,
            onChange: (value) => setField('repoName', value),
          }),
        ),
        h(
          Field,
          { label: t('fRepoUrl'), wide: true },
          h(TextInput, {
            id: 'pc-url',
            value: derived.repoUrl,
            mono: true,
            readOnly: true,
            onChange: () => {},
          }),
          h('p', { className: 'pc-hint' }, t('marketFile', { file: derived.marketFile || '—' })),
        ),
      )

      const marketFields = h(
        'div',
        { className: 'pc-grid' },
        h(
          Field,
          { label: t('fCategory'), required: true, error: errorFor('category') },
          h(Select, {
            id: 'pc-category',
            value: fields.category,
            options: CATEGORIES,
            onChange: (value) => setField('category', value),
          }),
        ),
        h(
          Field,
          { label: t('fInstall') },
          h(Select, {
            id: 'pc-install',
            value: fields.installKind,
            options: INSTALL_KINDS,
            onChange: (value) => setField('installKind', value),
          }),
        ),
        h(
          Field,
          { label: t('fSummaryZh'), hint: t('hSummaryZh'), wide: true, error: errorFor('summaryZh') },
          h(TextInput, {
            id: 'pc-zh',
            value: fields.summaryZh,
            invalid: errorFor('summaryZh') !== null,
            onChange: (value) => setField('summaryZh', value),
          }),
        ),
        h(
          Field,
          { label: t('fDescriptionEn'), hint: t('hDescriptionEn'), wide: true, error: errorFor('descriptionEn') },
          h(TextInput, {
            id: 'pc-en',
            value: fields.descriptionEn,
            invalid: errorFor('descriptionEn') !== null,
            onChange: (value) => setField('descriptionEn', value),
          }),
        ),
        h(
          Field,
          { label: t('fIcon'), hint: t('hIcon'), wide: true, error: errorFor('iconUrl') },
          h(TextInput, {
            id: 'pc-icon',
            value: fields.iconUrl,
            mono: true,
            placeholder: 'https://raw.githubusercontent.com/<owner>/<repo>/main/icon.png',
            invalid: errorFor('iconUrl') !== null,
            onChange: (value) => setField('iconUrl', value),
          }),
        ),
      )

      const exportField = h(
        'div',
        null,
        h(
          'div',
          { className: 'pc-grid' },
          h(
            Field,
            { label: t('fExportDir'), required: true, wide: true, error: errorFor('exportDir') },
            h(TextInput, {
              id: 'pc-dir',
              value: fields.exportDir,
              mono: true,
              invalid: errorFor('exportDir') !== null,
              onChange: (value) => setField('exportDir', value),
            }),
          ),
        ),
        h(
          'div',
          { className: 'pc-pick-actions', style: { marginTop: 12 } },
          h(
            'button',
            {
              type: 'button',
              className: 'pc-btn',
              disabled: busy !== '' || !accountsReady,
              title: accountsReady ? undefined : t('gateBlocked', { list: startStage.missing.join(t('listSep')) }),
              onClick: () => void runExport(),
            },
            busy === 'export' ? t('exporting') : t('export'),
          ),
          h('span', { className: 'pc-meta' }, t('exportOptional')),
        ),
      )

      const repoFacts = repo === null
        ? null
        : h(
            'p',
            { className: 'pc-readout' },
            repo.exists === false
              ? h('span', null, t('repoNo'))
              : h(
                  'span',
                  null,
                  t('repoFacts', {
                    date: String(repo.createdAt ?? '').slice(0, 10),
                    days: repo.ageDays ?? 0,
                    topic: repo.hasTopic === true ? t('yesLabel') : t('noLabel'),
                    bundle: repo.hasBundle === true ? t('yesLabel') : t('noLabel'),
                  }),
                ),
          )

      const prefillBanner =
        prefill === null
          ? null
          : (() => {
              const filled = Object.values(prefill.fields ?? {}).filter((value) => typeof value === 'string' && value !== '').length
              const missing = Array.isArray(prefill.missing) ? prefill.missing : []
              return h(
                'div',
                { className: 'pc-prefill', 'data-valid': prefill.valid === true ? 'true' : 'false' },
                h(
                  'div',
                  { className: 'pc-prefill-text' },
                  h(
                    'span',
                    { className: 'pc-prefill-title' },
                    prefill.valid === true
                      ? t('prefillTitle', { n: filled })
                      : t('prefillInvalid', { code: prefill.errors?.[0]?.code ?? 'unknown' }),
                  ),
                  prefill.valid === true && missing.length > 0
                    ? h(
                        'span',
                        { className: 'pc-hint' },
                        t('prefillMissing', { list: missing.map((key) => t(FIELD_LABEL[key] ?? 'errUnknown')).join(t('listSep')) }),
                      )
                    : null,
                  prefillApplied ? h('span', { className: 'pc-hint' }, t('prefillApplied')) : null,
                ),
                h(
                  'div',
                  { className: 'pc-prefill-actions' },
                  prefill.valid === true && !prefillApplied
                    ? h('button', { type: 'button', className: 'pc-btn', onClick: applyPrefill }, t('prefillLoad'))
                    : null,
                  h('button', { type: 'button', className: 'pc-btn', onClick: () => setPrefill(null) }, t('prefillDismiss')),
                ),
              )
            })()

      const groups = [
        { key: 'workspace', label: t('pickGroupWorkspace'), items: candidates.filter((item) => item.kind === 'workspace') },
        { key: 'installed', label: t('pickGroupInstalled'), items: candidates.filter((item) => item.kind === 'installed') },
        { key: 'skill', label: t('pickGroupSkill'), items: candidates.filter((item) => item.kind === 'skill') },
      ].filter((group) => group.items.length > 0)

      const pickCard = h(
        'section',
        { className: 'pc-section' },
        sectionHead(t('pickTitle'), t('pickIntro')),
        h(
          'div',
          { className: 'pc-pick' },
          h(
            'div',
            { className: 'pc-pick-summary' },
            picked === null
              ? h('p', { className: 'pc-hint' }, t('pickNone'))
              : h(
                  'div',
                  { className: 'pc-picked' },
                  h('span', { className: 'pc-picked-name' }, picked.name),
                  h('span', { className: 'pc-pick-dir', style: { fontFamily: MONO } }, picked.dir),
                  h('span', { className: 'pc-meta' }, checksReady ? t('checkPass') : t('checkFail')),
                ),
          ),
          h(
            'div',
            { className: 'pc-pick-actions' },
            h(
              'button',
              { type: 'button', className: 'pc-btn', 'data-primary': 'true', disabled: busy !== '', onClick: () => void scanCandidates() },
              busy === 'scan' ? '…' : picked === null ? t('pickBtn') : t('pickChange'),
            ),
          ),
        ),
      )

      const checkCard =
        picked === null
          ? null
          : h(
              'section',
              { className: 'pc-section' },
              sectionHead(t('checkTitle'), t('checkIntro')),
              h(CheckList, { check, busy, t, onFix: (row) => void applyFix(row), onRecheck: () => void runCheck() }),
            )

      const credCard = h(
        'section',
        { className: 'pc-section' },
        sectionHead(t('credTitle'), t('credIntro')),
        h(CredCard, {
          credentials,
          draft: credDraft,
          check: credCheck,
          onDraft: draftCred,
          onSave: () => void saveCredentials(),
          onDelete: () => void deleteCredentials(),
          onCheck: () => void checkToken(),
          busy,
          t,
        }),
      )

      // A finished run keeps its steps on screen; the primary button turns into
      // "publish again" instead of leaving the user with nothing to click.
      const execRunning = execBusy || (exec !== null && exec.status === 'running')

      const execCard = h(
        'section',
        { className: 'pc-section' },
        sectionHead(t('secExec'), t('execIntro')),
        h(
          'div',
          { className: 'pc-pick-actions' },
          h(
            'button',
            {
              type: 'button',
              className: 'pc-btn',
              'data-primary': 'true',
              disabled: execRunning || (exec === null && execBlocked !== null),
              title: exec === null ? (execBlocked ?? undefined) : undefined,
              onClick: () => void runPublishNow(),
            },
            execRunning ? t('execRunning') : exec === null ? t('execNow') : t('execAgain'),
          ),
          exec === null
            ? null
            : h('button', { type: 'button', className: 'pc-btn', onClick: () => setExecOpen(true) }, t('execView')),
          exec === null || exec.status === 'running' ? null : h('span', { className: 'pc-meta' }, exec.status === 'done' ? t('execDone') : t('execFailed')),
          execBlocked === null || exec !== null ? null : h('span', { className: 'pc-meta' }, execBlocked),
        ),
        exec === null || exec.steps.length === 0
          ? null
          : h(
              'ul',
              { className: 'pc-exec' },
              exec.steps.map((step, index) =>
                h(
                  'li',
                  { key: `${step.id}-${index}`, className: 'pc-exec-row', 'data-status': step.status },
                  h('span', { className: 'pc-exec-id' }, step.id),
                  h('span', { className: 'pc-exec-label' }, step.label),
                  h('span', { className: 'pc-exec-detail' }, step.detail),
                  step.url === null || step.url === undefined
                    ? null
                    : h(
                        'a',
                        { className: 'pc-link', href: step.url, target: '_blank', rel: 'noreferrer noopener' },
                        t('execOpen'),
                      ),
                ),
              ),
            ),
      )

      const histRows = (hist?.rows ?? []).filter(
        (row) =>
          (histFilters.workspace === '' || row.workspace === histFilters.workspace) &&
          (histFilters.account === '' || row.account === histFilters.account),
      )
      const histMeta = hist?.meta ?? {}
      const histCard = h(
        'section',
        { className: 'pc-section' },
        h(
          'div',
          { className: 'pc-hist-head' },
          sectionHead(t('secHistory'), t('histIntro')),
          h(
            'div',
            { className: 'pc-pick-actions' },
            h(
              'button',
              { type: 'button', className: 'pc-btn', disabled: histBusy, onClick: () => void loadHistory() },
              histBusy ? t('histLoading') : t('histRefresh'),
            ),
            h(
              'button',
              { type: 'button', className: 'pc-btn', disabled: histBusy, onClick: () => void clearLedger() },
              t('histClear'),
            ),
          ),
        ),
        h(
          'div',
          { className: 'pc-hist-logins' },
          h(Label, { t }, t('histExtraGithub')),
          h('textarea', {
            className: 'pc-input pc-textarea',
            rows: 2,
            'data-human': 'true',
            value: histLogins.github,
            placeholder: t('histExtraHint'),
            onChange: (event) => setHistLogins({ ...histLogins, github: event.target.value }),
          }),
          h(Label, { t }, t('histExtraNpm')),
          h('textarea', {
            className: 'pc-input pc-textarea',
            rows: 2,
            'data-human': 'true',
            value: histLogins.npm,
            placeholder: t('histExtraHint'),
            onChange: (event) => setHistLogins({ ...histLogins, npm: event.target.value }),
          }),
          h('span', { className: 'pc-meta' }, t('histExtraNote')),
        ),
        h(
          'div',
          { className: 'pc-hist-filters' },
          h('label', { className: 'pc-meta' }, t('histWorkspaceFilter')),
          h(
            'select',
            {
              className: 'pc-input pc-select',
              value: histFilters.workspace,
              onChange: (event) => setHistFilters({ ...histFilters, workspace: event.target.value }),
            },
            h('option', { value: '' }, t('histAllWorkspaces')),
            (histMeta.workspaces ?? []).map((value) => h('option', { key: value, value }, value)),
          ),
          h('label', { className: 'pc-meta' }, t('histAccountFilter')),
          h(
            'select',
            {
              className: 'pc-input pc-select',
              value: histFilters.account,
              onChange: (event) => setHistFilters({ ...histFilters, account: event.target.value }),
            },
            h('option', { value: '' }, t('histAllAccounts')),
            (histMeta.accounts ?? []).map((value) => h('option', { key: value, value }, value)),
          ),
          h('span', { className: 'pc-meta' }, t('histTotals', { local: histMeta.localCount ?? 0, rows: histRows.length })),
        ),
        Array.isArray(histMeta.githubErrors) && histMeta.githubErrors.length > 0
          ? h('p', { className: 'pc-meta pc-hist-note' }, t('histGithubError', { account: histMeta.githubErrors[0].account, error: histMeta.githubErrors[0].error }))
          : null,
        Array.isArray(histMeta.npmErrors) && histMeta.npmErrors.length > 0
          ? h('p', { className: 'pc-meta pc-hist-note' }, t('histNpmError', { account: histMeta.npmErrors[0].account, error: histMeta.npmErrors[0].error }))
          : null,
        histRows.length === 0
          ? h('p', { className: 'pc-meta' }, histBusy ? t('histLoading') : t('histEmpty'))
          : h(
              'ul',
              { className: 'pc-hist' },
              histRows.map((row) =>
                h(
                  'li',
                  { key: row.key, className: 'pc-hist-row' },
                  h(
                    'span',
                    { className: 'pc-hist-name' },
                    row.packageName !== '' ? row.packageName : row.key,
                    h('span', { className: 'pc-hist-badge', 'data-state': row.market }, t(`histMarket_${row.market}`)),
                  ),
                  h(
                    'span',
                    { className: 'pc-hist-meta' },
                    [...new Set([row.version, row.account, String(row.workspace ?? '').split(/[\\/]/).pop(), String(row.lastAt ?? '').slice(0, 10), (row.sources ?? []).join('+')].filter((value) => value !== '' && value !== undefined))].join(' · '),
                  ),
                  row.npmUrl === '' ? null : h('a', { className: 'pc-link', href: row.npmUrl, target: '_blank', rel: 'noreferrer noopener' }, 'npm'),
                  row.repoUrl === '' ? null : h('a', { className: 'pc-link', href: row.repoUrl, target: '_blank', rel: 'noreferrer noopener' }, 'GitHub'),
                  (row.prUrl ?? '') === '' ? null : h('a', { className: 'pc-link', href: row.prUrl, target: '_blank', rel: 'noreferrer noopener' }, 'PR'),
                ),
              ),
            ),
      )

      const scrollToId = (id) => {
        if (typeof document === 'undefined') return
        const el = document.getElementById(id)
        if (el !== null && typeof el.scrollIntoView === 'function') el.scrollIntoView({ block: 'start', behavior: 'smooth' })
      }

      const reloadPrefill = async () => {
        try {
          const payload = await requestJson('publish-console/api/config')
          const pf = payload?.prefill ?? null
          if (pf === null || pf.valid !== true) {
            setNotice({ kind: 'error', text: t('prefillNone') })
            return
          }
          const incoming = pf.fields ?? {}
          setFields((previous) => mergePrefill(previous, incoming))
          setNotice({ kind: 'info', text: t('prefillOk', { n: Object.keys(incoming).length }) })
        } catch (error) {
          setNotice({ kind: 'error', text: String(error?.message ?? error) })
        }
      }

      const quickNext = !accountsReady
        ? t('quickAccounts')
        : picked === null
          ? t('pickTitle')
          : checksReady !== true
            ? t('quickCheck')
            : emptyRequired.length > 0
              ? t('quickFields')
              : t('execNow')

      const pickDialog =
        pickOpen === true
          ? h(PickDialog, {
              roots,
              onRoots: setRoots,
              onScan: () => void scanCandidates(),
              groups,
              kinds: candKinds,
              profileDir: scannedProfile,
              busy: busy === 'scan',
              t,
              onPick: (item) => void chooseCandidate(item),
              onClose: () => setPickOpen(false),
            })
          : null

      return h(
        'div',
        { className: 'pc-root' },
        h('style', null, CSS),
        h(
          'div',
          { className: 'pc-col' },
          h('h1', { className: 'pc-title' }, t('title')),
          h('p', { className: 'pc-intro' }, t('intro')),
          flow,
          h(
            'div',
            { className: 'pc-quick' },
            h('p', { className: 'pc-quick-next' }, t('quickNext', { text: quickNext })),
            h(
              'div',
              { className: 'pc-quick-row' },
              h(
                'button',
                { type: 'button', className: 'pc-btn', disabled: busy === 'scan', onClick: () => void scanCandidates() },
                t('quickPick'),
              ),
              h(
                'button',
                {
                  type: 'button',
                  className: 'pc-btn',
                  disabled: busy === 'inspect',
                  onClick: () => {
                    if (picked === null) {
                      setNotice({ kind: 'error', text: t('needPickFirst') })
                      return
                    }
                    void runCheck()
                  },
                },
                busy === 'inspect' ? t('checking') : t('quickCheck'),
              ),
              h('button', { type: 'button', className: 'pc-btn', onClick: () => void reloadPrefill() }, t('quickPrefill')),
              h(
                'button',
                { type: 'button', className: 'pc-btn', onClick: () => scrollToId('publish-console-credentials') },
                t('quickCred'),
              ),
            ),
          ),
          storage === null ? null : h('p', { className: 'pc-storage' }, t('storage', { path: storage.file })),
          prefillBanner,
          pickCard,
          checkCard,
          h(
            'section',
            { className: 'pc-section' },
            stage,
            h('div', { className: 'pc-rows' }, stageRows),
            h(
              'div',
              { className: 'pc-readout' },
              h('span', null, `${t('startStage')} · ${t(`stage${startStage.stage}`)}`),
              h('span', null, missingText),
            ),
            h(
              'div',
              { style: { display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap' } },
              h(
                'button',
                { type: 'button', className: 'pc-btn', disabled: busy === 'accounts', onClick: () => void checkAccounts() },
                busy === 'accounts' ? t('checking') : t('check'),
              ),
              h(
                'a',
                {
                  className: 'pc-btn',
                  href: 'https://github.com/signup',
                  target: '_blank',
                  rel: 'noreferrer noopener',
                  style: { textDecoration: 'none' },
                },
                t('registerGithub'),
              ),
              h(
                'a',
                {
                  className: 'pc-btn',
                  href: 'https://www.npmjs.com/signup',
                  target: '_blank',
                  rel: 'noreferrer noopener',
                  style: { textDecoration: 'none' },
                },
                t('registerNpm'),
              ),
            ),
            h('p', { className: 'pc-hint', style: { marginTop: 10 } }, t('accountsNotReady')),
          ),
          h(
            'p',
            { className: 'pc-legend' },
            t('fieldLegendHuman'),
            h('em', null, t('fieldLegendAuto')),
          ),
          h('div', { id: 'publish-console-credentials' }, credCard),
          h('section', { className: 'pc-section' }, sectionHead(t('secPackage')), pkgFields),
          h(
            'section',
            { className: 'pc-section' },
            h(
              'div',
              { className: 'pc-section-head' },
              h('div', null, h('h2', { className: 'pc-h2' }, t('secRepo')), null),
              h(
                'button',
                { type: 'button', className: 'pc-btn', disabled: busy === 'repo', onClick: () => void checkRepo() },
                busy === 'repo' ? t('checking') : t('checkRepo'),
              ),
            ),
            repoFields,
            repoFacts,
          ),
          h('section', { className: 'pc-section' }, sectionHead(t('secMarket')), marketFields),
          h('section', { className: 'pc-section' }, sectionHead(t('secExport')), exportField),
          execCard,
          histCard,
          notice === null
            ? null
            : h('p', { className: 'pc-notice', 'data-kind': notice.kind, role: 'status', 'aria-live': 'polite' }, notice.text),
          h(
            'div',
            { className: 'pc-bar' },
            h('button', { type: 'button', className: 'pc-btn', 'data-primary': 'true', disabled: busy !== '', onClick: () => void save() }, busy === 'save' ? t('saving') : t('save')),
            h(
              'span',
              { className: 'pc-ready', 'data-state': emptyRequired.length === 0 ? 'ok' : 'missing' },
              emptyRequired.length === 0
                ? t('readyOk')
                : t('readyMissing', {
                    n: emptyRequired.length,
                    list: emptyRequired.map((key) => t(FIELD_LABEL[key] ?? 'errUnknown')).join(t('listSep')),
                  }),
            ),
            h('span', { className: 'pc-bar-spacer' }),
            draftState.state === 'idle'
              ? null
              : h(
                  'span',
                  { className: 'pc-draft', 'data-state': draftState.state, role: 'status', 'aria-live': 'polite' },
                  draftState.state === 'saved'
                    ? t('draftSaved', { time: draftTime(draftState.at) })
                    : t(draftState.state === 'failed' ? 'draftFailed' : draftState.state === 'saving' ? 'draftSaving' : 'draftPending'),
                ),
            h('button', { type: 'button', className: 'pc-btn', disabled: busy !== '', onClick: reset }, t('reset')),
          ),
        ),
        result === null ? null : h(ExportDialog, { result, t, onClose: () => setResult(null) }),
        pickDialog,
        execOpen && exec !== null ? h(ExecDialog, { job: exec, t, onClose: () => setExecOpen(false) }) : null,
      )
    }

    function apply(ctx) {
      ctx.effect(() => ctx.locale.register(NS, 'zh', zh), 'publish-console: zh dictionary')
      ctx.effect(() => ctx.locale.register(NS, 'en', en), 'publish-console: en dictionary')
      const t = ctx.locale.bind(NS)
      ctx.slots.inject('main', () =>
        ctx.slots.register({ name: 'main', key: PANEL_ID, locale: NS, registrant: 'publish-console', inject: () => ({ t }) }, ({ t }) => h(PageBoundary, null, h(PublishPage, { t }))),
      )
      ctx.slots.inject('sidebar.panellist', () =>
        ctx.slots.register(
          { name: 'sidebar.panellist', id: PANEL_ID, order: 2, label: () => t('panel'), locale: NS, registrant: 'publish-console' },
          PublishIcon,
        ),
      )
    }

    return { inject: ['slots', 'locale'], apply }
  },
})
