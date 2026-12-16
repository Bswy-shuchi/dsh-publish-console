/**
 * Field rules, derivations and renderers for the publish console.
 *
 * Pure functions only: the browser page, the Host routes and the tests all
 * consume the same answers, so a preview can never drift from what export
 * writes. Nothing here touches the file system or the network.
 */

/** Categories the market CI accepts. */
export const CATEGORIES = [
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

/** Licenses offered in the license field; `none` means the author declined one. */
export const LICENSES = ['MIT', 'Apache-2.0', 'ISC', 'MPL-2.0', 'none']

/** Ways the market page can tell a reader how to install the plugin. */
export const INSTALL_KINDS = ['market', 'npm', 'github']

/** Where the four files land when the field is left alone. */
export const DEFAULT_EXPORT_DIR = 'D:\\DSH 插件制作\\publish'

/** Every field the form owns, in the order the page renders them. */
export const FIELD_ORDER = [
  'packageName',
  'npmScope',
  'version',
  'license',
  'publishNpm',
  'publicSource',
  'repoOwner',
  'repoName',
  'category',
  'summaryZh',
  'descriptionEn',
  'iconUrl',
  'installKind',
  'exportDir',
]

// Stricter than npm on purpose: the console only accepts what the publish
// guide allows — lowercase, digits, dots and hyphens.
const PACKAGE_RE = /^@[a-z0-9][a-z0-9.-]*\/[a-z0-9][a-z0-9.-]*$/
const SEMVER_RE = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/
const SCOPE_RE = /^[a-z0-9][a-z0-9-]{0,213}$/
const OWNER_RE = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/
const REPO_RE = /^[A-Za-z0-9._-]{1,100}$/
const ICON_RE = /^https:\/\/\S+\.(?:png|jpe?g|webp)(?:[?#]\S*)?$/i
const ABSOLUTE_RE = /^(?:[A-Za-z]:[\\/]|\\\\|\/)/

/** Field values with every default applied. */
export function emptyFields() {
  return {
    packageName: '',
    npmScope: '',
    version: '1.0.0',
    license: 'MIT',
    publishNpm: true,
    publicSource: true,
    repoOwner: '',
    repoName: '',
    category: 'skill',
    summaryZh: '',
    descriptionEn: '',
    iconUrl: '',
    installKind: 'market',
    exportDir: DEFAULT_EXPORT_DIR,
  }
}

/**
 * Coerce one untrusted input into the field shape.
 * @param {unknown} input - decoded JSON body or a stored config.
 * @returns {object} every known field, strings trimmed, booleans strict.
 */
export function normalizeFields(input) {
  const base = emptyFields()
  if (input === null || typeof input !== 'object') return base
  const source = /** @type {Record<string, unknown>} */ (input)
  for (const key of FIELD_ORDER) {
    const value = source[key]
    if (typeof base[key] === 'boolean') {
      if (typeof value === 'boolean') base[key] = value
      continue
    }
    if (typeof value === 'string') base[key] = value.trim()
  }
  // An empty choice means "use the default"; an unknown value is kept so that
  // `validate` can report it instead of the form silently repairing a typo.
  if (base.license === '') base.license = 'MIT'
  if (base.category === '') base.category = 'skill'
  if (base.installKind === '') base.installKind = 'market'
  if (base.exportDir === '') base.exportDir = DEFAULT_EXPORT_DIR
  return base
}

/**
 * Values that follow from the fields instead of being typed twice.
 * @param {object} fields - normalized fields.
 * @returns {{packageName: string, packageScope: string, packageBare: string, npmScope: string,
 *   repoOwner: string, repoName: string, repoUrl: string, marketFile: string, icon: string}} derivations.
 */
export function derive(fields) {
  const packageName = fields.packageName.trim()
  const slash = packageName.indexOf('/')
  const packageScope = slash === -1 ? '' : packageName.slice(1, slash)
  const packageBare = slash === -1 ? packageName : packageName.slice(slash + 1)
  const repoOwner = fields.repoOwner.trim()
  const repoName = fields.repoName.trim() !== '' ? fields.repoName.trim() : packageBare
  const repoUrl = repoOwner !== '' && repoName !== '' ? `https://github.com/${repoOwner}/${repoName}` : ''
  const marketFile = repoOwner !== '' && repoName !== '' ? `${repoOwner}__${repoName}.yml` : ''
  return {
    packageName,
    packageScope,
    packageBare,
    npmScope: fields.npmScope.trim() !== '' ? fields.npmScope.trim() : packageScope,
    repoOwner,
    repoName,
    repoUrl,
    marketFile,
    icon: fields.iconUrl.trim(),
  }
}

/**
 * Explain one rule failure without deciding how it is worded on screen.
 * @param {string} field - field id.
 * @param {string} code - rule id the page maps to a sentence.
 * @param {object} [params] - values the sentence interpolates.
 * @returns {{field: string, code: string, params: object}} error row.
 */
function fail(field, code, params = {}) {
  return { field, code, params }
}

/**
 * Validate the fields as a whole.
 * @param {object} fields - normalized fields.
 * @returns {{ok: boolean, errors: Array<{field: string, code: string, params: object}>}} verdict.
 */
export function validate(fields) {
  const errors = []
  const d = derive(fields)

  if (fields.packageName === '') errors.push(fail('packageName', 'required'))
  else if (!PACKAGE_RE.test(fields.packageName)) errors.push(fail('packageName', 'package'))
  else if (d.packageScope === 'local') errors.push(fail('packageName', 'placeholder'))

  if (d.npmScope === '') errors.push(fail('npmScope', 'required'))
  else if (!SCOPE_RE.test(d.npmScope)) errors.push(fail('npmScope', 'scope'))
  else if (d.npmScope === 'local') errors.push(fail('npmScope', 'placeholder'))

  if (fields.version === '') errors.push(fail('version', 'required'))
  else if (!SEMVER_RE.test(fields.version)) errors.push(fail('version', 'semver'))
  else if (fields.version === '0.0.0' || fields.version.startsWith('0.0.0-')) errors.push(fail('version', 'version'))

  if (fields.repoOwner === '') errors.push(fail('repoOwner', 'required'))
  else if (!OWNER_RE.test(fields.repoOwner)) errors.push(fail('repoOwner', 'owner'))

  if (d.repoName === '') errors.push(fail('repoName', 'required'))
  else if (!REPO_RE.test(d.repoName) || d.repoName.startsWith('.')) errors.push(fail('repoName', 'repo'))

  if (fields.category === '') errors.push(fail('category', 'required'))
  else if (!CATEGORIES.includes(fields.category)) errors.push(fail('category', 'category'))

  if (fields.descriptionEn === '') errors.push(fail('descriptionEn', 'required'))
  else if (/[\r\n]/.test(fields.descriptionEn)) errors.push(fail('descriptionEn', 'oneLine'))
  else if (fields.descriptionEn.length > 200) errors.push(fail('descriptionEn', 'long', { max: 200 }))
  else if (!/[.!?]$/.test(fields.descriptionEn)) errors.push(fail('descriptionEn', 'sentence'))

  if (/[\r\n]/.test(fields.summaryZh)) errors.push(fail('summaryZh', 'oneLine'))
  else if (fields.summaryZh.length > 80) errors.push(fail('summaryZh', 'long', { max: 80 }))

  if (fields.iconUrl !== '' && !ICON_RE.test(fields.iconUrl)) errors.push(fail('iconUrl', 'icon'))

  if (fields.exportDir === '') errors.push(fail('exportDir', 'required'))
  else if (!ABSOLUTE_RE.test(fields.exportDir)) errors.push(fail('exportDir', 'absolute'))

  return { ok: errors.length === 0, errors }
}

/**
 * The first stage whose entry conditions are not met.
 *
 * P1 needs both accounts, because packaging is only useful when there is
 * somewhere to send it; P3 is npm registration; P2 is the GitHub account and
 * repository step, which comes before npm publishing can mean anything.
 * @param {{github?: {ok?: string}, npm?: {ok?: string}}} [accounts] - probe results.
 * @returns {{stage: 'P1'|'P2'|'P3', missing: string[]}} stage verdict.
 */
export function computeStartStage(accounts = {}) {
  const github = accounts?.github?.ok ?? 'unknown'
  const npm = accounts?.npm?.ok ?? 'unknown'
  const missing = []
  if (github !== 'yes') missing.push('github')
  if (npm !== 'yes') missing.push('npm')
  const stage = github !== 'yes' ? 'P2' : npm !== 'yes' ? 'P3' : 'P1'
  return { stage, missing }
}

/**
 * Quote a scalar the way the market entries are written: plain when safe,
 * double-quoted otherwise, so a colon or a leading dash cannot break the YAML.
 * @param {string} value - scalar text.
 * @returns {string} YAML scalar.
 */
function scalar(value) {
  const plain = /^[A-Za-z0-9\u4e00-\u9fff][^:#\n]*$/.test(value) && !/^[-?*&!|>%@`]/.test(value)
  return plain ? value : JSON.stringify(value)
}

/**
 * One market entry file, ready for `data/plugins/<owner>__<repo>.yml`.
 * @param {object} fields - normalized fields.
 * @returns {string} YAML text ending in a newline.
 */
export function renderMarketYml(fields) {
  const d = derive(fields)
  const lines = [`url: ${d.repoUrl}`, `name: ${d.repoOwner}/${d.repoName}`, `category: ${fields.category}`, 'description:']
  lines.push(`  en: ${scalar(fields.descriptionEn)}`)
  if (fields.summaryZh !== '') lines.push(`  zh: ${scalar(fields.summaryZh)}`)
  if (d.icon !== '') lines.push(`icon: ${d.icon}`)
  return `${lines.join('\n')}\n`
}

/**
 * How a reader installs the plugin, phrased per channel.
 * @param {object} fields - normalized fields.
 * @returns {string} one sentence.
 */
function installSentence(fields) {
  const d = derive(fields)
  if (fields.installKind === 'npm') return `Install from npm with \`dsh plugin install ${d.packageName}\`.`
  if (fields.installKind === 'github') return `Install from the repository with \`dsh plugin install ${d.repoUrl}\`.`
  return 'Install it from the DSH plugin market once the entry is merged.'
}

/**
 * PR title for the market repository.
 * @param {object} fields - normalized fields.
 * @returns {string} title.
 */
export function renderPrTitle(fields) {
  const d = derive(fields)
  return `Add ${d.repoName} plugin`
}

/**
 * PR body: what it does, how to install it, what was verified locally.
 * @param {object} fields - normalized fields.
 * @returns {string} Markdown.
 */
export function renderPrBody(fields) {
  const d = derive(fields)
  const done = `- [x] Added exactly one file at \`data/plugins/${d.marketFile}\``
  const bundle = '- [x] The repository declares `dsh.bundle` (and `dsh.client` for the browser half)'
  const topic = '- [x] The repository carries the `dsh-plugin` topic'
  const category = `- [x] \`category: ${fields.category}\``
  const license = fields.license === 'none' ? '' : `- [x] Released under \`${fields.license}\``
  const visibility = fields.publicSource ? '- [x] Source is public in this repository' : '- [ ] Source stays closed; the market entry links here anyway'
  const npm = fields.publishNpm ? `- [x] Published on npm as \`${d.packageName}@${fields.version}\`` : '- [ ] Not published on npm yet (the market entry still works; only the download count is missing)'
  const summary = fields.summaryZh === '' ? '' : `\n${fields.summaryZh}\n`
  return [
    '## What it does',
    '',
    fields.descriptionEn,
    summary,
    '## How to install',
    '',
    installSentence(fields),
    '',
    '## Self-check',
    '',
    done,
    bundle,
    topic,
    category,
    license,
    visibility,
    npm,
    '',
  ]
    .filter((line) => line !== null)
    .join('\n')
}

/** Fence-safe code block wrapper for text that may contain a fence. */
function fenced(text, language = 'text') {
  let longest = 2
  for (const match of text.matchAll(/`+/g)) longest = Math.max(longest, match[0].length)
  const fence = '`'.repeat(longest + 1)
  return `${fence}${language}\n${text.replace(/\n$/, '')}\n${fence}`
}

/**
 * The handoff prompt: the flow text, the filled answers, the account state.
 * @param {{flow: string, fields: object, accounts: object, generatedAt?: string}} input - pieces.
 * @returns {string} Markdown the Agent can execute.
 */
export function renderPrompt({ flow, fields, accounts, generatedAt = new Date().toISOString() }) {
  const d = derive(fields)
  const start = computeStartStage(accounts)
  const github = accounts?.github ?? { ok: 'unknown' }
  const npm = accounts?.npm ?? { ok: 'unknown' }
  const describe = (probe) => {
    if (probe.ok === 'yes') {
      const extra = probe.meta?.createdAt ? `，注册于 ${String(probe.meta.createdAt).slice(0, 10)}` : ''
      return `已就绪${extra}`
    }
    if (probe.ok === 'no') return '不存在（需要先注册或改名）'
    if (probe.reason === 'no-public-packages') return '未知（新账号还没有公开包，无法据此判定）'
    if (probe.reason === 'rate-limited') return '查询受限（GitHub 未授权限流），可稍后重试'
    return '未查（填写字段后点「检查账号」）'
  }
  const missing = start.missing.length === 0 ? '无' : start.missing.map((item) => (item === 'github' ? 'GitHub 账号' : 'npm 账号')).join('、')
  return [
    flow.trim(),
    '',
    '---',
    '',
    '## 已填配置（由「插件发布控制台」导出，逐项照做，不要重新猜测）',
    '',
    fenced(JSON.stringify({ fields, derived: d }, null, 2), 'json'),
    '',
    '## 账号与凭据现状',
    '',
    `- GitHub 账号 \`${d.repoOwner || '（未填）'}\`：${describe(github)}`,
    `- npm 账号 / 作用域 \`${d.npmScope || '（未填）'}\`：${describe(npm)}`,
    `- 仓库：${d.repoUrl || '（未填）'}`,
    `- 市场条目文件名：\`${d.marketFile || '（未填）'}\``,
    `- 是否发 npm：${fields.publishNpm ? '是' : '否（只上市场，没有下载量数字）'}`,
    '',
    '## 起点阶段与未满足项',
    '',
    `- 起点：${start.stage}`,
    `- 未满足：${missing}`,
    start.stage === 'P2'
      ? '- 先带用户确认/注册 GitHub 账号，再建仓库；不要对着一个不存在的账号发请求。'
      : start.stage === 'P3'
        ? '- 账号与仓库就绪，先带用户注册 npm 并说明 2FA 与 token 形状，再发布。'
        : '- 账号就绪，从 P1 打包自查开始。',
    '',
    '## 交接约定',
    '',
    '- 凭据（GitHub PAT、npm token）只在会话里给，不要写进任何文件、提交或导出件。',
    '- 需要人点 2FA、登录浏览器、确认公开文案时停下来等人。',
    '- 每阶段结束时把「证据」贴给用户，再进入下一阶段；卡点不满足就停。',
    `- 导出时间：${generatedAt}`,
    '',
  ].join('\n')
}

/**
 * The config file the console keeps between visits.
 * @param {object} fields - normalized fields.
 * @param {object} accounts - last probe results.
 * @returns {object} JSON-serializable config.
 */
export function buildConfig(fields, accounts = {}) {
  const start = computeStartStage(accounts)
  const verdict = validate(fields)
  return {
    schemaVersion: 1,
    savedAt: new Date().toISOString(),
    fields,
    accounts,
    derived: derive(fields),
    ready: verdict.ok && start.stage === 'P1',
    startStage: start.stage,
    errors: verdict.errors,
  }
}
