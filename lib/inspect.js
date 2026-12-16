/**
 * Package inspector for the publish console.
 *
 * The console answers one question per package: *would this survive the market
 * check?* so the answer has to be a list of concrete facts, not a score. Every
 * failing check carries a fix that the page can show as one sentence and apply
 * on click — the inspector never rewrites a manifest on its own, because the
 * package it is looking at may be installed and running.
 */

import { mkdir, readdir, readFile, stat, writeFile, copyFile } from 'node:fs/promises'
import { join } from 'node:path'
import { colorsFromSvg, makeIconPng } from './png-icon.js'

const PACKAGE_RE = /^@[a-z0-9][a-z0-9.-]*\/[a-z0-9][a-z0-9.-]*$/
const SEMVER_RE = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/

/** Files a publishable package must ship. */
const REQUIRED_FILES = ['index.js', 'client.js', 'cordis.patch.yml']

/** Exports every client half needs. */
const REQUIRED_EXPORTS = ['./client', './package.json']

export const README_SKELETON = `<!-- dsh-publish-console: readme-skeleton 补完下面几段后删掉这一行，市场简介才会从这里取。 -->
# {name}

<!-- 中文简介：一句话，说清它解决什么问题、什么时候该用它、不装它会怎样。市场页直接读这段。 -->

<!-- English summary: one sentence — what it solves, when to reach for it, what breaks without it. Keep this paragraph in English; the console reads each language from its own paragraph. -->

## 装法

\`\`\`bash
dsh plugin install {name}
\`\`\`

装好后在左侧栏能看到入口；想卸掉就在插件页关掉它。

## 说明

- 它会读什么、写什么、在哪个目录写。
- 它会不会出网、访问哪些域名。
- 它需要什么凭据，凭据存在哪、怎么删。
- 它暴露了哪些路由或工具，权限边界在哪。

## 卸载

删掉插件后还留在磁盘上的东西要在这里列清楚，避免用户以为删干净了。

## 许可

{MIT}
`

/**
 * Read a file as text, or return null.
 * @param {string} file - absolute path.
 * @returns {Promise<string|null>} contents.
 */
async function readText(file) {
  try {
    return await readFile(file, 'utf8')
  } catch {
    return null
  }
}

/**
 * Does a path exist?
 * @param {string} file - absolute path.
 * @returns {Promise<boolean>} true when stat succeeds.
 */
async function exists(file) {
  try {
    await stat(file)
    return true
  } catch {
    return false
  }
}

/**
 * Read a nested value.
 * @param {unknown} target - container.
 * @param {string[]} path - keys.
 * @returns {unknown} value or undefined.
 */
function getPath(target, path) {
  let current = target
  for (const key of path) {
    if (current === null || typeof current !== 'object') return undefined
    current = current[key]
  }
  return current
}

/**
 * Write a nested value, creating plain objects on the way.
 * @param {object} target - container.
 * @param {string[]} path - keys.
 * @param {unknown} value - value to set.
 * @returns {void}
 */
function setPath(target, path, value) {
  let current = target
  for (const key of path.slice(0, -1)) {
    const next = current[key]
    if (next === null || typeof next !== 'object') current[key] = {}
    current = current[key]
  }
  current[path[path.length - 1]] = value
}

/**
 * Inspect one package directory.
 * @param {string} dir - absolute package directory.
 * @returns {Promise<{dir: string, checks: object[], summary: {error: number, warn: number, ok: number}, name: string, version: string}>} report.
 */
export async function inspectPackage(dir) {
  const checks = []
  const add = (id, level, message, extra = {}) => checks.push({ id, level, message, ...extra })

  const manifestText = await readText(join(dir, 'package.json'))
  if (manifestText === null) {
    add('manifest', 'error', 'package.json 不存在')
    return { dir, checks, summary: summarize(checks), name: '', version: '' }
  }

  let manifest
  try {
    manifest = JSON.parse(manifestText)
  } catch {
    add('manifest', 'error', 'package.json 不是合法 JSON')
    return { dir, checks, summary: summarize(checks), name: '', version: '' }
  }
  if (manifest === null || typeof manifest !== 'object') {
    add('manifest', 'error', 'package.json 不是一个对象')
    return { dir, checks, summary: summarize(checks), name: '', version: '' }
  }

  const name = typeof manifest.name === 'string' ? manifest.name : ''
  const version = typeof manifest.version === 'string' ? manifest.version : ''

  if (PACKAGE_RE.test(name)) {
    add('name', 'ok', name)
  } else {
    add('name', 'error', name === '' ? '缺少 name' : `包名不合法：${name}`)
  }

  if (SEMVER_RE.test(version)) {
    add('version', 'ok', version)
  } else {
    add('version', 'error', version === '' ? '缺少 version' : `版本不是 semver：${version}`)
  }

  if (typeof manifest.license === 'string' && manifest.license !== '') {
    add('license', 'ok', manifest.license)
  } else {
    add('license', 'warn', '缺少 license 字段', {
      fix: { kind: 'json-set', file: 'package.json', path: ['license'], value: 'MIT', label: '写入 MIT' },
    })
  }

  const patch = manifest?.dsh?.bundle?.patch
  if (typeof patch === 'string' && patch !== '') {
    const patchFile = join(dir, patch)
    if (await exists(patchFile)) {
      add('bundle', 'ok', `patch：${patch}`)
    } else {
      add('bundle', 'error', `dsh.bundle.patch 指向的文件不存在：${patch}`, {
        fix: { kind: 'write-file', file: patch, content: patchSkeleton(name), label: '生成 patch 文件' },
      })
    }
  } else if (manifest?.dsh?.bundle !== undefined) {
    add('bundle', 'error', 'dsh.bundle 存在但没有 patch 路径')
  } else {
    add('bundle', 'error', '没有声明 dsh.bundle，市场不会收', {
      fix: {
        kind: 'json-set',
        file: 'package.json',
        path: ['dsh', 'bundle', 'patch'],
        value: './cordis.patch.yml',
        label: '声明 dsh.bundle.patch',
      },
    })
  }

  const client = manifest?.dsh?.client
  if (client !== undefined) {
    if (client?.platform === 'web') {
      add('client-platform', 'ok', 'client.platform=web')
    } else {
      add('client-platform', 'error', 'dsh.client 存在但 platform 不是 web', {
        fix: { kind: 'json-set', file: 'package.json', path: ['dsh', 'client', 'platform'], value: 'web', label: '设为 web' },
      })
    }
    const clientExport = getPath(manifest, ['exports', './client'])
    const clientFile = typeof clientExport === 'string' ? clientExport.replace(/^\.\//, '') : ''
    if (clientFile !== '' && (await exists(join(dir, clientFile)))) {
      add('client-file', 'ok', `浏览器半：${clientFile}`)
    } else {
      add('client-file', 'error', 'exports["./client"] 缺失或指向的文件不存在', {
        hint: '在 package.json 里加 "./client": "./client.js"，并确认 client.js 真的在包根目录；浏览器半缺了页面就加载不出来。',
      })
    }
  }

  const exportsValue = manifest.exports
  const missingExports = REQUIRED_EXPORTS.filter((key) => getPath(manifest, ['exports', key]) === undefined)
  if (typeof exportsValue === 'object' && exportsValue !== null && missingExports.length === 0) {
    add('exports', 'ok', '导出齐全')
  } else {
    add('exports', 'warn', `exports 缺少：${missingExports.join('、') || './client、./package.json'}`, {
      fix: { kind: 'json-set', file: 'package.json', path: ['exports'], value: defaultExports(manifest), label: '补齐 exports' },
    })
  }

  const filesValue = Array.isArray(manifest.files) ? manifest.files.map(String) : []
  const missingFiles = REQUIRED_FILES.filter((file) => !filesValue.includes(file))
  if (missingFiles.length === 0) {
    add('files', 'ok', `files 共 ${filesValue.length} 项`)
  } else {
    add('files', 'warn', `files 缺少：${missingFiles.join('、')}`, {
      fix: {
        kind: 'json-set',
        file: 'package.json',
        path: ['files'],
        value: Array.from(new Set([...filesValue, ...missingFiles])),
        label: '补齐 files',
      },
    })
  }

  const readme = await readText(join(dir, 'README.md'))
  if (readme === null || readme.trim().length < 200) {
    add('readme', 'warn', readme === null ? '没有 README.md' : 'README.md 太短（< 200 字）', {
      fix: {
        kind: 'write-file',
        file: 'README.md',
        content: README_SKELETON.replaceAll('{name}', name === '' ? 'my-plugin' : name).replace(
          '{MIT}',
          typeof manifest.license === 'string' && manifest.license !== '' ? manifest.license : 'MIT',
        ),
        label: '写 README 骨架',
      },
    })
  } else {
    add('readme', 'ok', 'README.md 存在')
  }

  const hasPng = await exists(join(dir, 'icon.png'))
  const hasSvg = await exists(join(dir, 'icon.svg'))
  if (hasPng) {
    add('icon', 'ok', 'icon.png 存在')
  } else if (hasSvg) {
    add('icon', 'warn', '只有 icon.svg，市场图标要 png', {
      hint: '市场条目只收 png/jpg/webp 的图床地址。点「应用修复」会按 svg 里的两个颜色生成一张 180×180 的 icon.png，不满意可以再换。',
      fix: { kind: 'icon-png', file: 'icon.png', label: '生成 icon.png（取 svg 配色）' },
    })
  } else {
    add('icon', 'warn', '没有图标（市场图标需 png）', {
      hint: '点「应用修复」会生成一张 180×180 的默认 icon.png；想换成自己的图，直接覆盖同名文件即可。',
      fix: { kind: 'icon-png', file: 'icon.png', label: '生成 icon.png' },
    })
  }

  if (typeof patch === 'string' && patch !== '') {
    const patchText = (await readText(join(dir, patch))) ?? ''
    const declared = /^\s*-\s*id:\s*(\S+)\s*$/m.exec(patchText)
    if (declared === null) {
      add('patch-id', 'warn', `${patch} 里没有 id 行`, {
        hint: `在 ${patch} 里写一行「- id: <你的插件 id>」，缩进两个空格放在 insert 下面。`,
      })
    } else {
      add('patch-id', 'ok', `patch id：${declared[1]}`)
    }
  }

  const hasGit = await exists(join(dir, '.git'))
  add('git', hasGit ? 'ok' : 'warn', hasGit ? '是 git 仓库' : '不是 git 仓库（发布前需要建仓）', {
    hint: hasGit
      ? undefined
      : '点「应用修复」会在包目录建一个空的 .git 骨架（HEAD/config/refs），不会替你提交任何东西。页内发布只通过 GitHub API 推文件，本地 git 只是让这条检查变绿；想保留提交历史就在终端里自己 git init。',
    fix: hasGit ? undefined : { kind: 'git-init', label: '初始化本地仓库' },
  })

  return { dir, checks, summary: summarize(checks), name, version }
}

/**
 * Count checks by level.
 * @param {object[]} checks - report rows.
 * @returns {{error: number, warn: number, ok: number}} summary.
 */
function summarize(checks) {
  return {
    error: checks.filter((check) => check.level === 'error').length,
    warn: checks.filter((check) => check.level === 'warn').length,
    ok: checks.filter((check) => check.level === 'ok').length,
  }
}

/**
 * Default exports block for a package that has none.
 * @param {object} manifest - package.json.
 * @returns {object} exports.
 */
function defaultExports(manifest) {
  const existing = manifest.exports
  const base = existing !== null && typeof existing === 'object' ? { ...existing } : {}
  if (base['./client'] === undefined) base['./client'] = './client.js'
  if (base['./package.json'] === undefined) base['./package.json'] = './package.json'
  if (base['.'] === undefined) base['.'] = './index.js'
  return base
}

/**
 * Patch skeleton used when a bundle declares a patch file that does not exist.
 * @param {string} name - package name.
 * @returns {string} YAML.
 */
function patchSkeleton(name) {
  const id = name.includes('/') ? name.slice(name.indexOf('/') + 1) : name || 'my-plugin'
  return `# Generated by the publish console. Rename the id to match the plugin.\n- insert:\n    - id: ${id}\n      name: '${name || '@scope/my-plugin'}'\n      config: {}\n`
}

/**
 * Write an empty `.git` skeleton.
 *
 * The console cannot run `git init` — the sandbox forbids subprocesses — and it
 * does not need to: the publish flow pushes through the GitHub API, and this
 * check only asks whether the folder looks like a repository. So the fix writes
 * the files git itself would create, nothing more: no index, no objects, no
 * commit. Running a real `git init` later is harmless and keeps whatever the
 * user commits.
 * @param {string} dir - package directory.
 * @returns {Promise<void>} resolves once the skeleton exists.
 */
async function writeGitSkeleton(dir) {
  const git = join(dir, '.git')
  await mkdir(join(git, 'objects', 'info'), { recursive: true })
  await mkdir(join(git, 'objects', 'pack'), { recursive: true })
  await mkdir(join(git, 'refs', 'heads'), { recursive: true })
  await mkdir(join(git, 'refs', 'tags'), { recursive: true })
  await mkdir(join(git, 'info'), { recursive: true })
  const write = async (name, content) => {
    const file = join(git, name)
    if (!(await exists(file))) await writeFile(file, content, 'utf8')
  }
  await write('HEAD', 'ref: refs/heads/main\n')
  await write(
    'config',
    '[core]\n\trepositoryformatversion = 0\n\tfilemode = false\n\tbare = false\n\tlogallrefupdates = true\n',
  )
  await write('description', 'Unnamed repository; edit this file to name it.\n')
  await write(join('info', 'exclude'), '# git ls-files --others --exclude-from=.git/info/exclude\n')
}

/**
 * Apply the fixes the caller selected.
 *
 * Every write is preceded by a `.bak.<timestamp>` copy when the file exists, and
 * the returned report is a fresh inspection so the page never has to guess what
 * changed.
 * @param {string} dir - package directory.
 * @param {string[]} fixIds - check ids to fix.
 * @returns {Promise<{applied: string[], failed: object[], inspect: object}>} outcome.
 */
export async function applyFixes(dir, fixIds) {
  const before = await inspectPackage(dir)
  const wanted = new Set(fixIds)
  const applied = []
  const failed = []
  const stamp = Date.now()

  for (const check of before.checks) {
    if (!wanted.has(check.id)) continue
    const fix = check.fix
    if (fix === undefined) {
      failed.push({ id: check.id, code: 'no-fix' })
      continue
    }
    const target = typeof fix.file === 'string' ? join(dir, fix.file) : null
    try {
      if (fix.kind === 'write-file') {
        if (await exists(target)) await copyFile(target, `${target}.bak.${stamp}`)
        await writeFile(target, fix.content, 'utf8')
      } else if (fix.kind === 'json-set') {
        const text = await readText(target)
        if (text === null) throw new Error(`${fix.file} 不存在`)
        const manifest = JSON.parse(text)
        setPath(manifest, fix.path, fix.value)
        await copyFile(target, `${target}.bak.${stamp}`)
        await writeFile(target, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8')
      } else if (fix.kind === 'icon-png') {
        const svg = await readText(join(dir, 'icon.svg'))
        const colors = svg === null ? undefined : colorsFromSvg(svg)
        if (await exists(target)) await copyFile(target, `${target}.bak.${stamp}`)
        await writeFile(target, makeIconPng(180, colors))
      } else if (fix.kind === 'git-init') {
        await writeGitSkeleton(dir)
      } else {
        failed.push({ id: check.id, code: 'unknown-fix-kind' })
        continue
      }
      applied.push(check.id)
    } catch (error) {
      failed.push({ id: check.id, code: 'write-failed', message: String(error?.message ?? error) })
    }
  }

  return { applied, failed, inspect: await inspectPackage(dir) }
}

/**
 * Count directories below a path, bounded — used by discovery tests.
 * @param {string} dir - directory.
 * @returns {Promise<string[]>} entry names.
 */
export async function listDir(dir) {
  try {
    return (await readdir(dir)).sort()
  } catch {
    return []
  }
}
