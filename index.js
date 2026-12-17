/**
 * Publish console, Host half.
 *
 * Serves a small JSON API under `/publish-console/api` for the form the
 * sidebar's `publish-console` row opens:
 *
 *   GET  /publish-console/api/config     last saved answers plus storage path
 *   PUT  /publish-console/api/config     validate and save the answers
 *   POST /publish-console/api/accounts   probe the GitHub and npm accounts
 *   POST /publish-console/api/repo       probe the repository's CI gates
 *   POST /publish-console/api/export     write the four handoff files
 *
 * Nothing here publishes anything: the console turns a filled form into files
 * an Agent can execute, and the credentials for that execution stay in the
 * conversation, never in this directory.
 *
 * It also registers one user-invocable runtime skill, `/publish`, so the handoff
 * is a keystroke instead of a paste: the skill tells the Agent where the exported
 * files are and forbids it from inventing stages when they are missing.
 */

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { listCandidates } from './lib/discover.js'
import { applyFixes, inspectPackage } from './lib/inspect.js'
import {
  clearCredentials,
  credentialsFile,
  publicView,
  readCredentials,
  verifyToken,
  writeCredentials,
} from './lib/credentials.js'
import { checkGithubToken, runPublish } from './lib/execute.js'
import { summarizeReadme } from './lib/readme.js'
import {
  appendHistory,
  buildHistory,
  clearHistory,
  historyFile,
  readHistory,
} from './lib/history.js'
import { probeGithub, probeNpm, probeRepo } from './lib/probe.js'
import {
  DEFAULT_EXPORT_DIR,
  LICENSES,
  buildConfig,
  derive,
  emptyFields,
  normalizeFields,
  renderMarketYml,
  renderPrBody,
  renderPrTitle,
  renderPrompt,
  validate,
} from './lib/validate.js'

/** Route prefix owned by this plugin. */
const PREFIX = '/publish-console/api'

/** Refuse a request body above this size. */
const MAX_BODY_BYTES = 64 * 1024

/** Runtime skill that hands the exported answers to an Agent. */
const SKILL_NAME = 'publish'

const SKILL_CONTENT = `# /publish 插件发布

用户已从左侧「发布」控制台导出配置。你的任务是从起点阶段开始，把这次发布执行完，每段收尾贴证据。

0. 四份文件已经在磁盘上，直接用路径读，不要让用户上传、粘贴或重发文件。用哪个对话都可以，不要求是填表时那个会话。
1. 先确定这次发哪一个包。每个包导出到自己的目录：\`<fields.exportDir>\\<owner>__<repo>\\\`。列一下 \`<fields.exportDir>\` 下含 \`发布提示词.md\` 的子目录：
   - 只有一个：直接用它。
   - 多于一个：把候选（目录名、包名、导出时间）列给用户，让他选；用户已经在指令里点名了（如 \`/publish dsh-media-desk\`）就直接按名字匹配，匹配不上再问。
   - 一个都没有：停下，让用户先去「发布」填表并点「导出四份文件」。
2. 读配置：优先 \`<该目录>\\发布配置.json\`（字段在 \`fields\`，账号快照在 \`accounts\`，起点在 \`startStage\`）；没有时退回 \`%DSH_PROFILE_DIR%\\publish-console\\config.json\`，但要先确认它的 \`fields.repoName\` 与选中的目录一致，不一致就以目录里的导出件为准并告诉用户。
3. 读工序：同目录的 \`发布提示词.md\`。缺就停下，不要自己编流程，也不要凭记忆跳过卡点。
4. 按 P1–P6 顺序执行；\`startStage\` 之前的阶段视为已完成，不复述、不重跑。
5. 每段结束给一行证据：命令的真实返回值、URL 状态码、文件名与大小。不要把「命令跑过了」当证据，也不要把退出码当成功。
6. 命中提示词里「卡点」一栏的情形就停下问用户，不要绕、不要猜。
7. 凭据只让用户在会话里给；发完提醒删除两把 token，并用旧 token 请求一次确认 401。凭据不写进文件、不提交、不进导出件。
8. 结束时汇报：三个地址、起点落在哪一段、走到哪一段、哪些项还等用户确认。`

const skillState = { name: SKILL_NAME, registered: false, error: null }

/** Runtime skill that prefills the console form from a plugin package. */
const FILL_SKILL_NAME = 'publish-fill'

const FILL_SKILL_CONTENT = `# /publish-fill 预填发布字段

用户想让你把「发布」控制台的字段填好，他只确认账号。先做两步：从插件包里算出字段，写成预填文件；再让他在页面上核对。

## 1. 找目标插件

在当前工作区里找声明了 \`dsh.bundle\` 的 \`package.json\`。多于一个就问用户挑哪个，不要猜。

## 2. 读事实（不要凭印象）

- \`package.json\`：\`name\`、\`version\`、\`license\`。\`@local/\` 开头的是本地占位作用域，不能拿去发布：发布用包名要换成用户已保存的账号作用域（先读凭据里的 \`npm.login\`，再读 config 的 \`fields.npmScope\`）；取不到就留空并在 notes 里说明，不要写 \`@local\`
- \`README.md\` 第一段：一句话说明
- \`icon.png\` 是否存在（市场只收 png/jpg/webp，不收 svg）
- \`git remote -v\`（有则取 owner/repo；没有就用用户的 GitHub 登录名）
- 导出目录：先读 \`%DSH_PROFILE_DIR%\\publish-console\\config.json\` 的 \`fields.exportDir\`；没有就用 \`D:\\DSH 插件制作\\publish\`

## 3. 组装 fields

\`packageName\`、\`npmScope\`、\`version\`、\`license\`、\`publishNpm\`、\`publicSource\`、\`repoOwner\`、\`repoName\`、\`category\`、\`summaryZh\`（≤80 字中文一句）、\`descriptionEn\`（≤200 字符、单行、句号结尾）、\`iconUrl\`（\`https://raw.githubusercontent.com/<owner>/<repo>/main/icon.png\`，建仓前必然 404，写进 notes）、\`installKind\`、\`exportDir\`。
\`category\` 只能是 skill/tools/ui/theme/memory/workflow/browser/docs/dev/market/fun；拿不准就在回复里说明你选它的理由。

## 4. 写预填文件

写到 \`<exportDir>\\prefill.json\`：
\`\`\`json
{ "schemaVersion": 1, "generatedAt": "<ISO>", "fields": { ... }, "notes": ["包名取自 package.json", "iconUrl 待建仓后才可访问"] }
\`\`\`

## 5. 回复用户

填了哪些、依据是什么、还缺什么（账号、图标、英文简介要不要改），然后让他打开左侧「发布」点载入。字段会在页面上显示成可改的输入框，校验与手填一致。

## 禁止

- 不写 token、不碰 \`config.json\`、不改用户已保存的答案。
- 不替用户决定包名是否公开、不伪造市场条目。
- 预填没把握的字段就留空并写进 notes，不要猜。`

/** Runtime skill that guides writing market listings and README for exposure. */
const LISTING_SKILL_NAME = 'publish-listing'

/** Skill body lives in assets/ so it can be edited without touching this file. */
const LISTING_SKILL_PATH = new URL('./assets/publish-listing.md', import.meta.url)

/** Longest flow text embedded into an export. */
const MAX_FLOW_BYTES = 256 * 1024

/**
 * Write a JSON response with the headers a management read needs.
 * @param {import('node:http').ServerResponse} res - response to own.
 * @param {number} status - HTTP status.
 * @param {unknown} payload - JSON-serializable body.
 */
function sendJson(res, status, payload) {
  if (res.writableEnded === true) return
  const text = JSON.stringify(payload)
  try {
    res.writeHead(status, {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'content-length': String(Buffer.byteLength(text)),
    })
    res.end(text)
  } catch {
    try {
      res.destroy()
    } catch {
      // Already torn down.
    }
  }
}

/**
 * Read a bounded JSON request body.
 * @param {import('node:http').IncomingMessage} req - request to read.
 * @returns {Promise<any>} decoded body.
 */
function readJson(req) {
  return new Promise((resolvePromise, reject) => {
    const chunks = []
    let size = 0
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > MAX_BODY_BYTES) {
        reject(Object.assign(new Error('request body too large'), { status: 413 }))
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      const text = Buffer.concat(chunks).toString('utf8')
      if (text.trim() === '') {
        resolvePromise({})
        return
      }
      try {
        resolvePromise(JSON.parse(text))
      } catch {
        reject(Object.assign(new Error('request body must be JSON'), { status: 400 }))
      }
    })
    req.on('error', reject)
  })
}

/** File an Agent drops into the export directory to prefill the form. */
const PREFILL_FILE = 'prefill.json'

/**
 * Where this plugin keeps its saved answers.
 * @returns {{dir: string, file: string}} storage location.
 */
function profileDirOf() {
  const env = process.env
  const named = typeof env.DSH_PROFILE_DIR === 'string' && env.DSH_PROFILE_DIR !== ''
  if (named) return env.DSH_PROFILE_DIR
  const base = join(homedir(), '.dsh', 'profiles')
  if (typeof env.DSH_PROFILE === 'string' && env.DSH_PROFILE !== '') return join(base, env.DSH_PROFILE)
  // The Host process does not always inherit DSH_PROFILE*: pick the profile that
  // actually has installed packages instead of inventing a `default` folder.
  try {
    const names = readdirSync(base, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .filter((name) => existsSync(join(base, name, 'node_modules')))
    if (names.includes('desktop')) return join(base, 'desktop')
    if (names.length === 1) return join(base, names[0])
  } catch {
    /* fall through to the plain default */
  }
  return join(base, 'default')
}

/**
 * Where this plugin keeps its saved answers.
 * @returns {{dir: string, file: string}} storage location.
 */
function storageOf() {
  const dir = join(profileDirOf(), 'publish-console')
  return { dir, file: join(dir, 'config.json') }
}

/**
 * Where the form keeps what the user typed but has not saved.
 *
 * A half-filled form is the normal state of this page — accounts get checked,
 * packages get compared, and the browser can be closed at any moment. Drafts
 * therefore live in their own file next to the saved answers instead of being
 * written into them: a draft may be invalid mid-typing, and it must never win
 * over an explicit save.
 * @returns {string} absolute path of the draft file.
 */
function draftFileOf() {
  return join(storageOf().dir, 'draft.json')
}

/**
 * Decode one Session directory name back into the Workspace path it encodes.
 * `--D-DSH~0020~63D2--` is `D:\DSH 插件制作`; a wrong decode simply fails the
 * existence check in {@link recentWorkspaceRoots}.
 * @param {string} name - directory name under the sessions root.
 * @returns {string|null} absolute path, or null when the name is not a path.
 */
function decodeSessionDir(name) {
  const inner = name.replace(/^--/, '').replace(/--$/, '')
  if (inner === '') return null
  const parts = inner
    .split('-')
    .map((part) => part.replace(/~([0-9A-Fa-f]{4})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16))))
  if (parts.length < 2 || !/^[A-Za-z]$/.test(parts[0])) return null
  return `${parts[0]}:\\${parts.slice(1).join('\\')}`
}

/**
 * Workspace paths this machine opened most recently, newest first.
 * @param {number} limit - how many to keep.
 * @returns {string[]} absolute paths that still exist outside `~/.dsh`.
 */
function recentWorkspaceRoots(limit = 4) {
  const home = join(homedir(), '.dsh')
  const sessions = join(process.env.DSH_HOME ?? home, 'sessions')
  const scored = []
  try {
    for (const entry of readdirSync(sessions, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue
      const path = decodeSessionDir(entry.name)
      if (path === null || !existsSync(path)) continue
      if (path.startsWith(home)) continue
      let mtime = 0
      try {
        mtime = statSync(join(sessions, entry.name)).mtimeMs
      } catch {
        /* a vanished directory only costs ordering */
      }
      scored.push({ path, mtime })
    }
  } catch {
    return []
  }
  scored.sort((left, right) => right.mtime - left.mtime)
  return scored.slice(0, limit).map((row) => row.path)
}

/** Roots scanned for packages when the user has not chosen any. */
function defaultScanRoots() {
  const env = process.env
  const roots = []
  for (const value of [env.DSH_WORKSPACE, env.DSH_SESSION_WORKSPACE, env.DSH_CWD]) {
    if (typeof value === 'string' && value !== '' && !roots.includes(value)) roots.push(value)
  }
  for (const path of recentWorkspaceRoots()) {
    if (!roots.includes(path)) roots.push(path)
  }
  const profile = profileDirOf()
  if (!roots.includes(profile)) roots.push(profile)
  return roots
}

/**
 * Normalize the roots a scan should walk.
 * @param {unknown} input - candidate roots from the request.
 * @param {object|null} saved - saved configuration.
 * @returns {string[]} absolute roots.
 */
function scanRootsOf(input, saved) {
  const cleaned = (value) =>
    (Array.isArray(value) ? value : [])
      .filter((root) => typeof root === 'string' && root.trim() !== '')
      .map((root) => resolve(root.trim()))
  const fromBody = cleaned(input)
  if (fromBody.length > 0) return fromBody.slice(0, 8)
  const fromSaved = cleaned(saved?.scanRoots)
  if (fromSaved.length > 0) return fromSaved.slice(0, 8)
  return defaultScanRoots().map((root) => resolve(root))
}

/**
 * The saved configuration document, if any.
 * @returns {Promise<object|null>} parsed config.
 */
async function savedConfig() {
  try {
    const text = await readFile(storageOf().file, 'utf8')
    const parsed = JSON.parse(text)
    return parsed !== null && typeof parsed === 'object' ? parsed : null
  } catch {
    return null
  }
}

/**
 * The unsaved draft, if the page left one behind.
 * @returns {Promise<{fields: object, updatedAt: string|null}|null>} draft.
 */
async function savedDraft() {
  try {
    const parsed = JSON.parse(await readFile(draftFileOf(), 'utf8'))
    if (parsed === null || typeof parsed !== 'object') return null
    return {
      fields: normalizeFields(parsed.fields),
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : null,
    }
  } catch {
    return null
  }
}

/**
 * Is the account gate satisfied?
 * @param {object} accounts - probe snapshot.
 * @returns {{ok: boolean, missing: string[]}} verdict.
 */
function accountsVerdict(accounts) {
  const github = accounts?.github?.ok ?? 'unknown'
  const npm = accounts?.npm?.ok ?? 'unknown'
  const missing = []
  if (github !== 'yes') missing.push('github')
  if (npm !== 'yes') missing.push('npm')
  return { ok: missing.length === 0, missing }
}

/**
 * Publish jobs run in the background so the page can follow them step by step.
 * A job lives only in memory: restarting the host forgets it, and the ledger
 * (history.json) stays the durable record of what actually happened.
 */
const jobs = new Map()

/** Forget finished jobs after this long. */
const JOB_TTL_MS = 30 * 60 * 1000

/** How many jobs to keep around at most. */
const JOB_LIMIT = 20

/**
 * Strip internal fields before a job travels to the browser.
 * @param {object} job - in-memory job.
 * @returns {object} browser-safe snapshot.
 */
function publicJob(job) {
  return {
    id: job.id,
    status: job.status,
    packageName: job.packageName,
    version: job.version,
    dir: job.dir,
    startedAt: job.startedAt,
    finishedAt: job.finishedAt,
    steps: job.steps,
    urls: job.urls,
    error: job.error,
  }
}

/** Drop stale jobs so a long session cannot grow the map without bound. */
function pruneJobs() {
  const now = Date.now()
  for (const [id, job] of jobs) {
    const stamp = job.finishedAt ? Date.parse(job.finishedAt) : Date.parse(job.startedAt)
    if (Number.isFinite(stamp) && now - stamp > JOB_TTL_MS) jobs.delete(id)
  }
  if (jobs.size <= JOB_LIMIT) return
  const ordered = [...jobs.values()].sort((a, b) => Date.parse(a.startedAt) - Date.parse(b.startedAt))
  for (const job of ordered.slice(0, jobs.size - JOB_LIMIT)) jobs.delete(job.id)
}

/**
 * Resolve the injectable test hooks.
 * A live Cordis context is a Proxy that throws "cannot get property ...
 * without inject" for services this plugin never injected, so the plain
 * property read has to be guarded; tests hand over a plain object instead.
 * @param {object} scoped - plugin context.
 * @param {object} [deps] - hooks passed straight to `handle`.
 * @returns {object} hooks; empty when nothing was injected.
 */
function resolveHooks(scoped, deps) {
  const provided = deps ?? {}
  if (Object.keys(provided).length > 0) return provided
  try {
    return scoped?.publishConsoleDeps ?? {}
  } catch {
    return {}
  }
}

/**
 * Start one release in the background.
 * @param {object} input - scoped services plus the prepared release.
 * @returns {{id: string}} the new job.
 */
function startJob({ scoped, dir, fields, derived, accounts, creds, roots, runner, deps, marketRepo }) {
  const id = `job-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
  const job = {
    id,
    status: 'running',
    packageName: derived?.packageName ?? '',
    version: fields?.version ?? '',
    dir,
    startedAt: new Date().toISOString(),
    finishedAt: null,
    steps: [],
    urls: {},
    error: null,
  }
  jobs.set(id, job)
  const run = async () => {
    const result = await runner({
      dir,
      fields,
      derived,
      accounts,
      creds,
      marketRepo,
      deps: { apiRequest: deps?.apiRequest },
      onStep: (step) => {
        job.steps.push(step)
        if (step.url) job.urls[step.id] = step.url
      },
    })
    job.steps = result?.steps ?? job.steps
    job.urls = result?.urls ?? job.urls
    try {
      const marketStep = (result?.steps ?? []).find((step) => step.id === 'market')
      await appendHistory(historyFile(profileDirOf()), {
        packageName: derived.packageName,
        version: fields.version,
        repoUrl: result?.urls?.repo ?? derived.repoUrl,
        npmUrl: fields.publishNpm ? `https://www.npmjs.com/package/${derived.packageName}` : '',
        market: result?.market ?? (marketStep?.status === 'ok' ? 'listed' : 'absent'),
        prUrl: result?.urls?.market ?? '',
        ok: result?.ok === true,
        account: fields.repoOwner,
        workspace: workspaceOf(dir, roots),
        dir,
      })
    } catch (error) {
      scoped?.logger?.warn?.(`publish-console: history write failed: ${String(error?.message ?? error)}`)
    }
    return result
  }
  const settle = (status, error) => {
    job.status = status
    if (error) job.error = error
    job.finishedAt = new Date().toISOString()
    pruneJobs()
  }
  Promise.resolve()
    .then(run)
    .then((result) => settle(result?.ok === true ? 'done' : 'failed'))
    .catch((error) => settle('failed', String(error?.message ?? error)))
  return job
}

/**
 * One folder per package inside the export root, so exporting a second plugin
 * never overwrites the first one's handoff files.
 * @param {{repoOwner: string, repoName: string}} derived - derived repo parts.
 * @returns {string} file-system-safe folder name.
 */
function exportSlug(derived) {
  const owner = String(derived?.repoOwner ?? '').replace(/[^A-Za-z0-9._-]/g, '-')
  const repo = String(derived?.repoName ?? '').replace(/[^A-Za-z0-9._-]/g, '-')
  return `${owner}__${repo}`
}

/**
 * Deduplicate account logins and keep only plausible ones.
 * @param {unknown[]} values - candidate logins.
 * @returns {string[]} at most five logins.
 */
function uniqueLogins(values) {
  const out = []
  for (const value of Array.isArray(values) ? values : []) {
    if (typeof value !== 'string') continue
    const trimmed = value.trim()
    if (!/^[A-Za-z0-9][A-Za-z0-9-]{0,38}$/.test(trimmed)) continue
    if (out.includes(trimmed)) continue
    out.push(trimmed)
    if (out.length >= 5) break
  }
  return out
}

/**
 * Whether a string is shaped like an npm scope.
 * @param {string} value - candidate scope.
 * @returns {boolean} valid scope shape.
 */
function validScope(value) {
  return /^[a-z0-9][a-z0-9-]{0,213}$/.test(value)
}

/**
 * The npm scope to print for a local package: the user's own account, never the
 * `@local/` placeholder DSH uses for links. The npm login is the most direct
 * answer, then the saved form value, then the GitHub login as a last resort
 * (the two names are usually the same).
 * @param {object|null} saved - saved configuration.
 * @param {{github: object|null, npm: object|null}|null} credentials - stored credential logins.
 * @returns {string} scope, or '' when no account scope is known.
 */
function resolvePublishScope(saved, credentials) {
  const candidates = [
    credentials?.npm?.login,
    saved?.fields?.npmScope,
    ...(Array.isArray(saved?.historyLogins?.npm) ? saved.historyLogins.npm : []),
    credentials?.github?.login,
    saved?.fields?.repoOwner,
    ...(Array.isArray(saved?.historyLogins?.github) ? saved.historyLogins.github : []),
  ]
  for (const value of candidates) {
    const scope = typeof value === 'string' ? value.trim().toLowerCase() : ''
    if (scope !== '' && scope !== 'local' && validScope(scope)) return scope
  }
  return ''
}

/**
 * Compare package identities across scopes: a local `@local/foo` draft and the
 * `@account/foo` publish name it turns into are the same package, so the bare
 * name is what counts.
 * @param {unknown} value - package name.
 * @returns {string} bare package name.
 */
function canonicalPackageName(value) {
  const name = typeof value === 'string' ? value.trim() : ''
  const slash = name.indexOf('/')
  return slash >= 0 ? name.slice(slash + 1) : name
}

/**
 * Accounts the history view queries: the primary login plus any extras.
 * @param {object|null} saved - saved configuration.
 * @returns {{github: string[], npm: string[]}} deduplicated logins.
 */
function historyLoginsOf(saved) {
  const extra = saved?.historyLogins ?? {}
  return {
    github: uniqueLogins([saved?.fields?.repoOwner, ...(Array.isArray(extra.github) ? extra.github : [])]),
    npm: uniqueLogins([saved?.fields?.npmScope, ...(Array.isArray(extra.npm) ? extra.npm : [])]),
  }
}

/**
 * Which workspace a package directory belongs to.
 * @param {string} dir - absolute package directory.
 * @param {string[]} roots - scanned roots.
 * @returns {string} the owning root, or the directory itself.
 */
function workspaceOf(dir, roots) {
  for (const root of Array.isArray(roots) ? roots : []) {
    if (typeof root !== 'string' || root === '') continue
    if (dir === root || dir.startsWith(`${root}\\`) || dir.startsWith(`${root}/`)) return root
  }
  return dir
}

/**
 * Resolve a candidate directory and prove it came from a scan.
 * @param {unknown} input - requested directory.
 * @param {object|null} saved - saved configuration.
 * @returns {Promise<{item: object|null, items: object[]}>} match, or null.
 */
async function resolveCandidate(input, saved, roots) {
  const dir = typeof input === 'string' ? resolve(input) : ''
  if (dir === '') return { item: null, items: [] }
  const found = await listCandidates({
    roots: scanRootsOf(roots, saved),
    profileDir: profileDirOf(),
    skillsDir: join(homedir(), '.agents', 'skills'),
  })
  const item = found.items.find((candidate) => candidate.dir === dir) ?? null
  return { item, items: found.items }
}

/**
 * The flow text embedded into every export, synced from the project notes.
 * @returns {Promise<string>} Markdown.
 */
async function readFlow() {
  try {
    const file = fileURLToPath(new URL('./assets/flow.md', import.meta.url))
    const text = await readFile(file, 'utf8')
    if (text.length > MAX_FLOW_BYTES) return text.slice(0, MAX_FLOW_BYTES)
    return text
  } catch {
    return '# 发布流程未同步\n\n运行 `npm run sync-flow` 生成 assets/flow.md。'
  }
}

/**
 * The account/token setup guide shown in the page and kept next to the code.
 * @returns {Promise<string>} Markdown.
 */
async function readGuide() {
  try {
    const file = fileURLToPath(new URL('./assets/账号与Token指南.md', import.meta.url))
    const text = await readFile(file, 'utf8')
    if (text.length > MAX_FLOW_BYTES) return text.slice(0, MAX_FLOW_BYTES)
    return text
  } catch {
    return '# 指南未找到\n\n请检查插件目录下的 assets/账号与Token指南.md。'
  }
}

/**
 * Normalize and validate an incoming `fields` object.
 * @param {unknown} input - decoded body.
 * @returns {{fields: object, verdict: {ok: boolean, errors: object[]}}} prepared fields.
 */
function prepare(input) {
  const fields = normalizeFields(input)
  return { fields, verdict: validate(fields) }
}

/**
 * The fields of the last saved configuration, if any.
 *
 * Requests without an explicit payload fall back to it so that the page can
 * export or re-run a probe without shipping the whole form back.
 * @returns {Promise<object|undefined>} saved fields.
 */
async function savedFields() {
  try {
    const text = await readFile(storageOf().file, 'utf8')
    const config = JSON.parse(text)
    return config?.fields
  } catch {
    return undefined
  }
}

/**
 * Read the prefill file an Agent may have written into the export directory.
 *
 * The file is data only: it is never executed, never merged into the saved
 * answers here, and its fields go through the same validation as hand typing.
 * @param {string} exportDir - directory the form currently exports to.
 * @returns {Promise<object|null>} prefill state, or null when the file is absent.
 */
async function readPrefill(exportDir) {
  const dir = typeof exportDir === 'string' && exportDir !== '' ? exportDir : DEFAULT_EXPORT_DIR
  const file = join(resolve(dir), PREFILL_FILE)
  const invalid = (code) => ({
    file,
    valid: false,
    fields: emptyFields(),
    errors: [{ field: 'prefill', code }],
    generatedAt: null,
    notes: [],
    missing: [],
  })

  let text
  try {
    text = await readFile(file, 'utf8')
  } catch (error) {
    return error?.code === 'ENOENT' ? null : invalid('unreadable')
  }

  let parsed
  try {
    parsed = JSON.parse(text)
  } catch {
    return invalid('invalid-prefill')
  }

  const { fields, verdict } = prepare(parsed?.fields)
  const notes = Array.isArray(parsed?.notes)
    ? parsed.notes.filter((note) => typeof note === 'string').slice(0, 20)
    : []
  const missing = Object.keys(fields).filter((key) => typeof fields[key] === 'string' && fields[key] === '')

  return {
    file,
    valid: verdict.ok,
    errors: verdict.errors,
    fields,
    generatedAt: typeof parsed?.generatedAt === 'string' ? parsed.generatedAt : null,
    notes,
    missing,
  }
}

/**
 * Handle one API request.
 * @param {object} scoped - plugin context with `webServer` and `connection`.
 * @param {import('node:http').IncomingMessage} req - incoming request.
 * @param {import('node:http').ServerResponse} res - response to own.
 */
async function handle(scoped, req, res, deps = {}) {
  const connection = scoped.connection
  const rejected =
    connection === undefined || typeof connection.requestRejection !== 'function'
      ? 'connection service unavailable'
      : connection.requestRejection(req)
  if (rejected !== undefined) {
    sendJson(res, 403, { code: 'forbidden', error: 'forbidden' })
    return
  }

  let url
  try {
    url = new URL(req.url ?? '/', 'http://dsh.internal')
  } catch {
    sendJson(res, 400, { code: 'bad-request', error: 'malformed request url' })
    return
  }
  const pathname = url.pathname
  const hooks = resolveHooks(scoped, deps)

  try {
    if (pathname === `${PREFIX}/config` && req.method === 'GET') {
      const storage = storageOf()
      const saved = await savedConfig()
      const current = saved === null ? emptyFields() : normalizeFields(saved.fields)
      const prefill = await readPrefill(current.exportDir)
      const draft = await savedDraft()
      const credentials = await readCredentials(credentialsFile(profileDirOf()))
      sendJson(res, 200, {
        ok: true,
        storage: { file: storage.file, dir: storage.dir },
        defaults: emptyFields(),
        fields: current,
        savedAt: saved !== null && typeof saved.savedAt === 'string' ? saved.savedAt : null,
        accounts: saved !== null && typeof saved.accounts === 'object' && saved.accounts !== null ? saved.accounts : {},
        scanRoots: scanRootsOf(undefined, saved),
        historyLogins: {
          github: uniqueLogins(saved?.historyLogins?.github),
          npm: uniqueLogins(saved?.historyLogins?.npm),
        },
        credentials: publicView(credentials),
        gate: {
          accounts: accountsVerdict(saved?.accounts ?? {}),
          credentials: { github: credentials.github !== null, npm: credentials.npm !== null },
        },
        prefill,
        draft,
        skill: { ...skillState, command: `/${SKILL_NAME}` },
      })
      return
    }

    if (pathname === `${PREFIX}/config` && req.method === 'PUT') {
      const body = await readJson(req)
      const { fields, verdict } = prepare(body?.fields)
      if (!verdict.ok) {
        sendJson(res, 400, { code: 'invalid', error: 'some fields are not valid', errors: verdict.errors })
        return
      }
      const storage = storageOf()
      const config = buildConfig(fields, body?.accounts ?? {})
      const previous = await savedConfig()
      config.scanRoots = Array.isArray(body?.scanRoots)
        ? scanRootsOf(body.scanRoots, null)
        : Array.isArray(previous?.scanRoots)
          ? previous.scanRoots
          : scanRootsOf(undefined, null)
      const stored = await readCredentials(credentialsFile(profileDirOf()))
      config.credentialsSet = { github: stored.github !== null, npm: stored.npm !== null }
      config.historyLogins = {
        github: uniqueLogins(body?.historyLogins?.github ?? previous?.historyLogins?.github),
        npm: uniqueLogins(body?.historyLogins?.npm ?? previous?.historyLogins?.npm),
      }
      await mkdir(storage.dir, { recursive: true })
      await writeFile(storage.file, `${JSON.stringify(config, null, 2)}\n`, 'utf8')
      // The saved answers now say everything the draft said, so drop it: a stale
      // draft would otherwise resurrect over a deliberate save on the next load.
      await unlink(draftFileOf()).catch(() => {})

      let consumedPrefill = false
      if (body?.consumePrefill === true) {
        try {
          await unlink(join(resolve(fields.exportDir), PREFILL_FILE))
          consumedPrefill = true
        } catch (error) {
          if (error?.code !== 'ENOENT') {
            scoped.logger?.warn?.(`publish-console: could not remove prefill: ${String(error?.message ?? error)}`)
          }
        }
      }

      sendJson(res, 200, {
        ok: true,
        savedAt: config.savedAt,
        storage,
        derived: config.derived,
        startStage: config.startStage,
        consumedPrefill,
      })
      return
    }

    if (pathname === `${PREFIX}/draft` && req.method === 'PUT') {
      const body = await readJson(req)
      const storage = storageOf()
      const fields = normalizeFields(body?.fields)
      const updatedAt = new Date().toISOString()
      await mkdir(storage.dir, { recursive: true })
      await writeFile(draftFileOf(), `${JSON.stringify({ schemaVersion: 1, updatedAt, fields }, null, 2)}\n`, 'utf8')
      sendJson(res, 200, { ok: true, updatedAt })
      return
    }

    if (pathname === `${PREFIX}/draft` && req.method === 'DELETE') {
      let removed = false
      try {
        await unlink(draftFileOf())
        removed = true
      } catch (error) {
        if (error?.code !== 'ENOENT') throw error
      }
      sendJson(res, 200, { ok: true, removed })
      return
    }

    if (pathname === `${PREFIX}/accounts` && req.method === 'POST') {
      const body = await readJson(req)
      const saved = await savedFields()
      const githubLogin = typeof body?.githubLogin === 'string' ? body.githubLogin.trim() : (saved?.repoOwner ?? '')
      const npmLogin = typeof body?.npmLogin === 'string' ? body.npmLogin.trim() : (saved?.npmScope ?? '')
      const [github, npm] = await Promise.all([probeGithub(githubLogin), probeNpm(npmLogin)])
      sendJson(res, 200, { ok: true, github, npm })
      return
    }

    if (pathname === `${PREFIX}/repo` && req.method === 'POST') {
      const body = await readJson(req)
      const saved = await savedFields()
      const owner = typeof body?.repoOwner === 'string' ? body.repoOwner.trim() : (saved?.repoOwner ?? '')
      const repo = typeof body?.repoName === 'string' ? body.repoName.trim() : (saved?.repoName ?? '')
      const facts = await probeRepo(owner, repo)
      sendJson(res, 200, { ok: true, repo: facts })
      return
    }

    if (pathname === `${PREFIX}/export` && req.method === 'POST') {
      const body = await readJson(req)
      const { fields, verdict } = prepare(body?.fields ?? (await savedFields()))
      if (!verdict.ok) {
        sendJson(res, 400, { code: 'invalid', error: 'some fields are not valid', errors: verdict.errors })
        return
      }
      const accounts = body?.accounts ?? {}
      const accountGate = accountsVerdict(accounts)
      if (!accountGate.ok) {
        sendJson(res, 400, {
          code: 'accounts-incomplete',
          error: 'check the GitHub and npm accounts before exporting',
          missing: accountGate.missing,
          errors: [{ field: 'repoOwner', code: 'accountsIncomplete', params: { list: accountGate.missing.join(' / ') } }],
        })
        return
      }
      const d = derive(fields)
      const flow = await readFlow()
      const config = buildConfig(fields, accounts)
      const files = [
        { name: '发布配置.json', content: `${JSON.stringify(config, null, 2)}\n` },
        { name: d.marketFile === '' ? 'market-entry.yml' : d.marketFile, content: renderMarketYml(fields) },
        { name: 'PR正文.md', content: renderPrBody(fields) },
        { name: '发布提示词.md', content: renderPrompt({ flow, fields, accounts }) },
      ]
      const dir = join(resolve(fields.exportDir), exportSlug(d))
      try {
        await mkdir(dir, { recursive: true })
        for (const file of files) {
          await writeFile(join(dir, file.name), file.content, 'utf8')
        }
      } catch (error) {
        sendJson(res, 500, { code: 'write-failed', error: `could not write to ${dir}: ${String(error?.message ?? error)}` })
        return
      }
      sendJson(res, 200, {
        ok: true,
        dir,
        title: renderPrTitle(fields),
        derived: d,
        startStage: config.startStage,
        files: files.map((file) => ({ name: file.name, path: join(dir, file.name), content: file.content })),
      })
      return
    }

    if (pathname === `${PREFIX}/candidates` && req.method === 'GET') {
      const saved = await savedConfig()
      const rootsParam = url.searchParams.getAll('roots')
      const roots = scanRootsOf(rootsParam.length > 0 ? rootsParam : undefined, saved)
      const found = await listCandidates({
        roots,
        profileDir: profileDirOf(),
        skillsDir: join(homedir(), '.agents', 'skills'),
      })
      const kinds = { workspace: 0, installed: 0, skill: 0 }
      for (const item of found.items) kinds[item.kind] = (kinds[item.kind] ?? 0) + 1
      sendJson(res, 200, {
        ok: true,
        roots,
        profileDir: profileDirOf(),
        kinds,
        items: found.items,
        warnings: found.warnings,
        scannedAt: found.scannedAt,
      })
      return
    }

    if (pathname === `${PREFIX}/inspect` && req.method === 'POST') {
      const body = await readJson(req)
      const saved = await savedConfig()
      const resolved = await resolveCandidate(body?.dir, saved, body?.scanRoots)
      if (resolved.item === null) {
        sendJson(res, 400, { code: 'not-candidate', error: 'that directory is not in the scan' })
        return
      }
      if (resolved.item.publishable !== true) {
        sendJson(res, 400, { code: 'needs-bundle', error: 'wrap the skill in a plugin bundle first' })
        return
      }
      sendJson(res, 200, { ok: true, item: resolved.item, inspect: await inspectPackage(resolved.item.dir) })
      return
    }

    if (pathname === `${PREFIX}/apply-fixes` && req.method === 'POST') {
      const body = await readJson(req)
      const saved = await savedConfig()
      const resolved = await resolveCandidate(body?.dir, saved, body?.scanRoots)
      if (resolved.item === null) {
        sendJson(res, 400, { code: 'not-candidate', error: 'that directory is not in the scan' })
        return
      }
      const fixIds = Array.isArray(body?.fixIds)
        ? body.fixIds.filter((id) => typeof id === 'string').slice(0, 40)
        : []
      if (fixIds.length === 0) {
        sendJson(res, 400, { code: 'no-fix-selected', error: 'no fix was selected' })
        return
      }
      const result = await applyFixes(resolved.item.dir, fixIds)
      sendJson(res, 200, { ok: true, ...result })
      return
    }

    if (pathname === `${PREFIX}/select` && req.method === 'POST') {
      const body = await readJson(req)
      const saved = await savedConfig()
      const resolved = await resolveCandidate(body?.dir, saved, body?.scanRoots)
      if (resolved.item === null) {
        sendJson(res, 400, { code: 'not-candidate', error: 'that directory is not in the scan' })
        return
      }
      const item = resolved.item
      const inspect = item.publishable === true ? await inspectPackage(item.dir) : null
      let manifest = null
      try {
        manifest = JSON.parse(await readFile(join(item.dir, 'package.json'), 'utf8'))
      } catch {
        manifest = null
      }
      const readme = await readFile(join(item.dir, 'README.md'), 'utf8').catch(() => '')
      const drafts = summarizeReadme(readme, manifest)
      // The page autosaves what is on screen as a draft. When it exists it is
      // newer than the saved config, so selecting a package must build on it —
      // otherwise re-selecting the package the user just published wipes the
      // version they typed (e.g. 1.1.0) back to the manifest's 1.0.0.
      const draft = await savedDraft()
      const base = draft !== null ? draft.fields : saved === null ? emptyFields() : normalizeFields(saved.fields)
      const next = { ...base }
      const credentials = await readCredentials(credentialsFile(profileDirOf()))
      const packageName = typeof manifest?.name === 'string' ? manifest.name.trim() : ''
      const bare = packageName.startsWith('@') ? packageName.slice(packageName.indexOf('/') + 1) : packageName
      // Local plugins carry the `@local/` placeholder scope (DSH's local-install
      // convention), which is not a publishable account. Swap it for the user's
      // own scope so the form starts from @account/name; a scoped manifest is
      // always kept as written.
      const localScoped = /^@local\//i.test(packageName)
      const unscoped = packageName !== '' && !packageName.startsWith('@')
      const accountScope = localScoped || unscoped ? resolvePublishScope(saved, credentials) : ''
      let effectiveName = packageName
      let scopeReplaced = false
      let scopeMissing = false
      if (packageName !== '' && (localScoped || unscoped)) {
        if (accountScope !== '') {
          effectiveName = `@${accountScope}/${bare}`
          scopeReplaced = true
        } else {
          effectiveName = bare
          scopeMissing = true
        }
      }
      const samePackage =
        effectiveName !== '' && canonicalPackageName(base.packageName) === canonicalPackageName(effectiveName)
      const license =
        typeof manifest?.license === 'string'
          ? manifest.license
          : typeof manifest?.license?.type === 'string'
            ? manifest.license.type
            : ''
      // Picking a package is a deliberate identity switch, so the fields that
      // describe *which* package this is come from the manifest when the
      // package changes — otherwise selecting plugin B keeps plugin A's name
      // and version, which is how a release goes to the wrong repo. The version
      // is the one exception for the SAME package: the user raises it (1.1.0)
      // before publishing, while package.json still says 1.0.0, so re-selecting
      // must keep what they typed. Everything that is a judgement call
      // (repository owner, category the user chose, summaries, icon) is only
      // filled when blank.
      if (effectiveName !== '') {
        next.packageName = effectiveName
        next.repoName = bare
      }
      if (localScoped || unscoped) {
        // A local placeholder or bare name: the scope is the account scope when
        // one was found, otherwise empty so the form shows the required error
        // instead of publishing to @local by accident.
        next.npmScope = scopeReplaced ? accountScope : ''
      } else if (packageName.startsWith('@')) {
        next.npmScope = packageName.slice(1, packageName.indexOf('/'))
      }
      const keepVersion = samePackage && String(base.version ?? '').trim() !== ''
      if (!keepVersion && typeof manifest?.version === 'string' && manifest.version.trim() !== '') {
        next.version = manifest.version.trim()
      }
      if (LICENSES.includes(license)) next.license = license
      const fill = (key, value) => {
        const text = typeof value === 'string' ? value.trim() : ''
        if (text !== '' && String(next[key] ?? '').trim() === '') next[key] = text
      }
      // Category is a judgement call, so it is only guessed on a first visit;
      // once the form has a stored value the console leaves it alone.
      if (saved === null) next.category = item.hasBundle || item.hasClient ? 'tools' : 'skill'
      if (String(base.installKind ?? '').trim() === '') next.installKind = 'market'
      // The two summaries describe *this* package, so selecting one rewrites
      // them the way the package name is rewritten. Filling only the blanks is
      // what shipped one plugin's pitch inside another plugin's market entry —
      // and skipping a blank draft is what kept a stale English pitch when the
      // new package only had Chinese sources. Both fields are therefore always
      // written, empty means "write it yourself", never "reuse the last one".
      const suggested = {
        zh: drafts.zh,
        en: drafts.en,
        sources: drafts.sources,
        missing: [drafts.zh === '' ? 'zh' : null, drafts.en === '' ? 'en' : null].filter((code) => code !== null),
      }
      next.summaryZh = drafts.zh
      next.descriptionEn = drafts.en
      sendJson(res, 200, {
        ok: true,
        item,
        fields: next,
        inspect,
        derived: derive(next),
        suggested,
        versionKept: keepVersion,
        scopeReplaced,
        scopeUsed: scopeReplaced ? accountScope : '',
        scopeMissing,
        changed: Object.keys(next).filter((key) => next[key] !== base[key]),
      })
      return
    }

    if (pathname === `${PREFIX}/credentials` && ['GET', 'PUT', 'DELETE'].includes(req.method ?? '')) {
      const file = credentialsFile(profileDirOf())
      if (req.method === 'PUT') {
        const body = await readJson(req)
        const view = await writeCredentials(file, { github: body?.github, npm: body?.npm })
        sendJson(res, 200, { ok: true, file, credentials: view })
        return
      }
      if (req.method === 'DELETE') {
        const old = await readCredentials(file)
        const cleared = await clearCredentials(file)
        const check = async (channel, value) => {
          if (value === null) return null
          const injected = hooks.verify?.[channel]
          if (typeof injected === 'function') return injected(value.token)
          return verifyToken(channel, value.token)
        }
        const [github, npm] = await Promise.all([check('github', old.github), check('npm', old.npm)])
        sendJson(res, 200, {
          ok: true,
          file,
          cleared,
          credentials: publicView(await readCredentials(file)),
          verified: { github, npm },
        })
        return
      }
      sendJson(res, 200, { ok: true, file, credentials: publicView(await readCredentials(file)) })
      return
    }

    if (pathname === `${PREFIX}/token-check` && req.method === 'POST') {
      const body = await readJson(req)
      const typed = typeof body?.token === 'string' ? body.token.trim() : ''
      const stored = typed === '' ? await readCredentials(credentialsFile(profileDirOf())) : null
      const token = typed !== '' ? typed : (stored?.github?.token ?? '')
      if (token === '') {
        sendJson(res, 400, { code: 'no-token', error: 'no github token to check; paste one or save it first' })
        return
      }
      const check = async (value) => {
        const injected = hooks.checkToken?.github
        if (typeof injected === 'function') return injected(value)
        return checkGithubToken(value)
      }
      const result = await check(token)
      sendJson(res, 200, { ...result, source: typed === '' ? 'stored' : 'draft' })
      return
    }

    if (pathname === `${PREFIX}/execute` && req.method === 'POST') {
      const body = await readJson(req)
      const saved = await savedConfig()
      const roots = scanRootsOf(body?.dir ? [body.dir] : undefined, saved)
      const { item } = await resolveCandidate(body?.dir, saved, roots)
      if (item === null) {
        sendJson(res, 400, { code: 'not-candidate', error: 'directory is not a scanned candidate' })
        return
      }
      if (item.publishable !== true) {
        sendJson(res, 400, { code: 'needs-bundle', error: 'skill must be wrapped in a bundle first' })
        return
      }
      const inspected = await inspectPackage(item.dir)
      if (inspected.summary.error > 0) {
        sendJson(res, 400, {
          code: 'inspect-failed',
          error: 'fix the blocking checks before publishing',
          blockers: inspected.checks.filter((check) => check.level === 'error').map((check) => check.id),
        })
        return
      }
      const fields = normalizeFields(body?.fields ?? saved?.fields ?? {})
      const invalid = validate(fields)
      if (!invalid.ok) {
        sendJson(res, 400, { code: 'invalid', errors: invalid.errors })
        return
      }
      const accounts = body?.accounts ?? saved?.accounts ?? {}
      const verdict = accountsVerdict(accounts)
      if (!verdict.ok) {
        sendJson(res, 400, { code: 'accounts-incomplete', error: 'check the accounts first', missing: verdict.missing })
        return
      }
      const derived = derive(fields)
      const creds = await readCredentials(credentialsFile(profileDirOf()))
      const runner = hooks.runPublish ?? runPublish
      const job = startJob({ scoped, dir: item.dir, fields, derived, accounts, creds, roots, runner, deps: hooks, marketRepo: body?.marketRepo ?? {} })
      sendJson(res, 202, { ok: true, jobId: job.id, dir: item.dir, packageName: derived.packageName, derived })
      return
    }

    if (pathname === `${PREFIX}/execute/status` && req.method === 'GET') {
      const id = String(url.searchParams.get('id') ?? '')
      const job = jobs.get(id)
      if (!job) {
        sendJson(res, 404, { code: 'no-such-job', error: 'this publish job is gone; start it again' })
        return
      }
      sendJson(res, 200, { ok: true, job: publicJob(job) })
      return
    }

    if (pathname === `${PREFIX}/history` && req.method === 'GET') {
      const saved = await savedConfig()
      const logins = historyLoginsOf(saved)
      const ledger = await readHistory(historyFile(profileDirOf()))
      const creds = await readCredentials(credentialsFile(profileDirOf()))
      const view = await buildHistory({
        entries: ledger.entries,
        githubLogins: logins.github,
        npmLogins: logins.npm,
        tokens: { github: creds.github?.token, npm: creds.npm?.token },
      })
      sendJson(res, 200, { ok: true, ...view, file: historyFile(profileDirOf()) })
      return
    }

    if (pathname === `${PREFIX}/history` && req.method === 'DELETE') {
      await clearHistory(historyFile(profileDirOf()))
      sendJson(res, 200, { ok: true, cleared: true })
      return
    }

    if (pathname === `${PREFIX}/guide` && req.method === 'GET') {
      sendJson(res, 200, { ok: true, text: await readGuide() })
      return
    }

    sendJson(res, 404, { code: 'not-found', error: `no route for ${req.method ?? 'GET'} ${pathname}` })
  } catch (error) {
    if (typeof error?.status === 'number') {
      sendJson(res, error.status, { code: 'bad-request', error: String(error?.message ?? error) })
      return
    }
    scoped.logger?.warn?.(`publish-console: request failed: ${String(error?.stack ?? error)}`)
    sendJson(res, 500, { code: 'internal', error: String(error?.message ?? error) })
  }
}

/**
 * Register the routes once the services they need are available.
 * @param {object} ctx - plugin context.
 * @param {object} [hooks] - test seams (verify/runPublish); empty in production.
 */
export function apply(ctx, hooks = {}) {
  ctx.inject(['webServer', 'connection', 'skills'], (scoped) => {
    const disposers = []

    try {
      disposers.push(
        scoped.skills.register({
          name: SKILL_NAME,
          description:
            'Execute the DSH plugin release prepared by the Publish console: read the exported 发布配置.json and 发布提示词.md, then run stages P1–P6 and show evidence for each.',
          whenToUse:
            'The user filled the Publish console and exported the four handoff files, and wants the release executed.',
          content: SKILL_CONTENT,
          invocation: { modelInvocable: false, userInvocable: true },
          source: 'runtime',
          rank: 250,
          provider: 'publish-console',
        }),
      )
      skillState.registered = true
      skillState.error = null

      disposers.push(
        scoped.skills.register({
          name: FILL_SKILL_NAME,
          description:
            'Prefill the Publish console from a plugin package in this workspace: derive package, repository, category and descriptions from package.json and README, then write <exportDir>/prefill.json so the user only confirms accounts.',
          whenToUse:
            'The user asks to auto-fill the Publish console (自动填写到发布插件里) or wants the release form prepared without typing the fields.',
          content: FILL_SKILL_CONTENT,
          invocation: { modelInvocable: true, userInvocable: true },
          source: 'runtime',
          rank: 250,
          provider: 'publish-console',
        }),
      )

      let listingContent = ''
      try {
        listingContent = readFileSync(LISTING_SKILL_PATH, 'utf8')
      } catch {
        listingContent = ''
      }
      if (listingContent.trim()) {
        disposers.push(
          scoped.skills.register({
            name: LISTING_SKILL_NAME,
            description:
              'Guide writing a DSH Market listing for exposure: bilingual descriptions, category, icon, README structure, screenshots.json, install and download statistics.',
            whenToUse:
              'The user wants to write or improve a DSH Market entry, plugin README, screenshots.json, icon, or install copy for discovery and downloads.',
            content: listingContent,
            invocation: { modelInvocable: true, userInvocable: true },
            source: 'runtime',
            rank: 250,
            provider: 'publish-console',
          }),
        )
      } else {
        scoped.logger?.warn?.('publish-console: assets/publish-listing.md is missing or empty; listing skill not registered')
      }
    } catch (error) {
      skillState.registered = false
      skillState.error = String(error?.message ?? error)
      scoped.logger?.warn?.(`publish-console: skill registration failed: ${skillState.error}`)
    }

    const handler = (req, res) => handle(scoped, req, res, hooks)
    disposers.push(scoped.webServer.register({ kind: 'prefix', path: PREFIX, handler }))

    return () => {
      for (const dispose of disposers.reverse()) dispose()
    }
  })
}

