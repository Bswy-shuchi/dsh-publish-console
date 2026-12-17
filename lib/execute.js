/**
 * Publish runner: takes a checked package directory plus the two tokens and
 * walks the six publish stages the console describes.
 *
 * Nothing here mutates the user's plugin directory: files are read, the
 * manifest is rewritten in memory, and the writes go to GitHub / npm.
 */

import { readFile, readdir, stat } from 'node:fs/promises'
import { join, relative } from 'node:path'
import { createHash } from 'node:crypto'
import { request as httpsRequest } from 'node:https'

import { makeTarball } from './tarball.js'
import { renderPrBody, renderPrTitle, renderMarketYml } from './validate.js'

const UA = 'dsh-publish-console/1.0'
const MARKET_OWNER = 'awesome-dsh-plugin'
const MARKET_REPO = 'awesome-dsh-plugin'
const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'build', 'out', 'coverage', '.verify', 'tests', 'tools', 'publish'])
const MAX_FILES = 80
const MAX_FILE_BYTES = 256 * 1024

/** Promise-based https call returning status + parsed body, never rejecting. */
export function apiRequest(url, { method = 'GET', token, headers = {}, body, timeoutMs = 20000 } = {}) {
  return new Promise((resolve) => {
    let payload
    if (body !== undefined) payload = Buffer.from(typeof body === 'string' ? body : JSON.stringify(body), 'utf8')
    const target = new URL(url)
    const req = httpsRequest(
      {
        method,
        hostname: target.hostname,
        path: `${target.pathname}${target.search}`,
        headers: {
          'user-agent': UA,
          accept: 'application/vnd.github+json',
          'x-github-api-version': '2022-11-28',
          ...(payload ? { 'content-type': 'application/json', 'content-length': payload.length } : {}),
          ...(token ? { authorization: `Bearer ${token}` } : {}),
          ...headers,
        },
        timeout: timeoutMs,
      },
      (res) => {
        const chunks = []
        res.on('data', (chunk) => chunks.push(chunk))
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8')
          let json = null
          try {
            json = text ? JSON.parse(text) : null
          } catch {
            json = null
          }
          resolve({ status: res.statusCode ?? 0, json, text, headers: res.headers ?? {} })
        })
      },
    )
    req.on('timeout', () => {
      req.destroy(new Error('timeout'))
    })
    req.on('error', (error) => resolve({ status: 0, json: null, text: '', error: error.message }))
    if (payload) req.write(payload)
    req.end()
  })
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

/**
 * Turn a failed GitHub call into something the user can act on. The raw message
 * ("Resource not accessible by personal access token") says what happened but
 * not what to fix, and the fix is always in the token's scopes.
 * @param {number} status - HTTP status.
 * @param {string} text - response body.
 * @returns {string} one line of advice, or an empty string.
 */
export function tokenHint(status, text) {
  const body = String(text ?? '')
  if (status === 401 || /bad credentials/i.test(body)) {
    return 'token 无效或已被撤销，去凭据区重新保存一个再来。'
  }
  if (/personal access token/i.test(body) && /not accessible/i.test(body)) {
    return '这个 token 没有建仓权限：fine-grained token 要开 Account permissions → Administration: Read and write；classic token 要勾 repo。改完重新保存 token 再点发布。'
  }
  if (/rate limit/i.test(body)) return 'GitHub 限流了，等一分钟再点一次。'
  if (status === 422 && /already exists/i.test(body)) return '仓库已经存在（上次可能建成功了），直接再点一次发布，会跳过建仓继续推文件。'
  return ''
}

function describe(status, text) {
  const snippet = String(text ?? '').replace(/\s+/g, ' ').slice(0, 160)
  const hint = tokenHint(status, snippet)
  return `HTTP ${status}${snippet ? ` · ${snippet}` : ''}${hint === '' ? '' : ` —— ${hint}`}`
}

function describeNpm(status, text) {
  const snippet = String(text ?? '').replace(/\s+/g, ' ').slice(0, 160)
  let hint = ''
  if (/private packages/i.test(snippet)) {
    hint = 'npm 的带作用域新包默认按私有发布（需要付费）；插件已改为按公开（public）发布，若仍报此错，请确认 token 所属账号正是这个作用域的所有者后重新保存 token 再试。'
  } else if (/one-time pass|EOTP/i.test(snippet)) {
    hint = '这个 npm 账号开着 2FA：发布要用开了「Bypass two-factor authentication」的 granular token。'
  } else if (status === 401) {
    hint = 'npm token 无效或已过期，去 npmjs.com 重新生成后回凭据区保存。'
  }
  return `HTTP ${status}${snippet ? ` · ${snippet}` : ''}${hint === '' ? '' : ` —— ${hint}`}`
}

/**
 * Check that a GitHub token can do the one write the publish flow needs: create
 * a repository. GitHub answers an empty `POST /user/repos` with 422 when the
 * token may create repositories and 403 when its scopes do not cover it, so this
 * is a real permission test that creates nothing.
 * @param {string} token - secret to test.
 * @param {{request?: Function}} [options] - injectable transport.
 * @returns {Promise<{ok: boolean, code: string, login: string, scopes: string, detail?: string}>} verdict.
 */
export async function checkGithubToken(token, { request = apiRequest } = {}) {
  const who = await request('https://api.github.com/user', { token, timeoutMs: 12000 })
  const status = Number(who?.status ?? 0)
  if (status !== 200) {
    return { ok: false, code: 'no-auth', login: '', scopes: '', detail: tokenHint(status, who?.text) || `HTTP ${status}` }
  }
  const login = String(who?.json?.login ?? '')
  const scopes = String(who?.headers?.['x-oauth-scopes'] ?? '')
  const probe = await request('https://api.github.com/user/repos', { method: 'POST', token, body: {}, timeoutMs: 12000 })
  if (probe?.status === 422) return { ok: true, code: 'repo-write', login, scopes }
  const code = probe?.status === 403 || probe?.status === 401 ? 'no-repo-write' : 'unknown'
  return { ok: false, code, login, scopes, detail: tokenHint(probe?.status, probe?.text) || `HTTP ${probe?.status ?? 0}` }
}

async function walkFiles(dir, base = dir, out = []) {
  if (out.length >= MAX_FILES) return out
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => [])
  for (const entry of entries) {
    if (out.length >= MAX_FILES) break
    if (entry.name.startsWith('.')) continue
    const full = join(dir, entry.name)
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue
      await walkFiles(full, base, out)
      continue
    }
    if (!entry.isFile()) continue
    if (/\.bak\.\d+$/.test(entry.name)) continue
    const info = await stat(full).catch(() => null)
    if (!info || info.size > MAX_FILE_BYTES) continue
    out.push({ path: relative(base, full).replace(/\\/g, '/'), full, size: info.size })
  }
  return out
}

function rewriteManifest(raw, fields, derived, fileNames) {
  const manifest = { ...raw }
  delete manifest.private
  manifest.name = derived.packageName
  manifest.version = fields.version
  manifest.description = fields.descriptionEn
  manifest.license = fields.license === 'none' ? 'UNLICENSED' : fields.license
  // Scoped packages default to restricted access; a free account gets 402
  // "You must sign up for private packages" on the first publish unless the
  // package declares itself public.
  manifest.publishConfig = {
    ...(raw.publishConfig && typeof raw.publishConfig === 'object' ? raw.publishConfig : {}),
    access: 'public',
  }
  manifest.keywords = Array.from(new Set([...(Array.isArray(raw.keywords) ? raw.keywords : []), 'dsh-plugin']))
  manifest.repository = { type: 'git', url: `git+${derived.repoUrl}.git` }
  manifest.homepage = `${derived.repoUrl}#readme`
  manifest.bugs = { url: `${derived.repoUrl}/issues` }
  manifest.files = fileNames.filter((name) => !name.includes('/') && !['README.md', 'LICENSE', 'icon.png'].includes(name))
  return manifest
}

const LICENSE_TEXT = `MIT License

Copyright (c) ${new Date().getFullYear()} ${'{{owner}}'}

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
`

/**
 * Collect everything a publish needs, without touching disk.
 * @returns {Promise<{manifest: object, files: Array<{path: string, data: Buffer}>, tarball: Buffer, prBody: string}>}
 */
export async function packageForPublish(dir, fields, derived, accounts) {
  const found = await walkFiles(dir)
  const raw = JSON.parse(await readFile(join(dir, 'package.json'), 'utf8'))
  const manifest = rewriteManifest(raw, fields, derived, found.map((f) => f.path))
  const files = []
  for (const file of found) {
    if (file.path === 'package.json') continue
    files.push({ path: file.path, data: await readFile(file.full) })
  }
  if (!files.some((f) => f.path === 'LICENSE')) {
    files.push({ path: 'LICENSE', data: Buffer.from(LICENSE_TEXT.replace('{{owner}}', accounts.github.login ?? derived.repoOwner), 'utf8') })
  }
  const packed = [
    { path: 'package.json', data: Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`, 'utf8') },
    ...files.filter((f) => !f.path.startsWith('assets/') && f.path !== 'DESIGN.md'),
  ]
  const tarball = makeTarball(packed)
  const prBody = renderPrBody(fields, derived)
  return { manifest, files, tarball, prBody }
}

/** @returns {Promise<{steps: Array<object>, urls: object, ok: boolean, market: 'listed'|'pending'|'absent'}>} */
export async function runPublish({ dir, fields, derived, accounts, creds, deps = {}, marketRepo = {}, onStep }) {
  const api = deps.apiRequest ?? apiRequest
  const steps = []
  const urls = {}
  let market = 'absent'
  const finish = () => ({ ok: steps.every((s) => s.status !== 'failed'), steps, urls, market })
  const add = (id, label, status, detail, url) => {
    const step = { id, label, status, detail: detail ?? '', url: url ?? null }
    steps.push(step)
    if (url) urls[id] = url
    if (typeof onStep === 'function') {
      try {
        onStep(step)
      } catch {
        // a broken listener must never abort a release
      }
    }
  }
  if (!creds?.github?.token) {
    add('github', 'GitHub', 'failed', '没有 GitHub token，先在凭据区保存')
    return finish()
  }
  const gh = (path, options = {}) => api(`https://api.github.com${path}`, { token: creds.github.token, ...options })
  // PUT a file, carrying the existing sha when the file is already there
  // (GitHub rejects an update without sha). Works for new and existing files,
  // and on a named branch when `ref` is provided.
  const putContent = async (repoFull, filePath, data, message, ref) => {
    const encoded = encodeURIComponent(filePath).replace(/%2F/g, '/')
    const current = await gh(`/repos/${repoFull}/contents/${encoded}${ref ? `?ref=${encodeURIComponent(ref)}` : ''}`)
    const body = { message, content: Buffer.from(data).toString('base64') }
    if (current.status === 200 && current.json?.sha) body.sha = current.json.sha
    if (ref) body.branch = ref
    return gh(`/repos/${repoFull}/contents/${encoded}`, { method: 'PUT', body })
  }

  let prepared
  try {
    prepared = await packageForPublish(dir, fields, derived, accounts)
  } catch (error) {
    add('package', '打包', 'failed', error.message)
    return finish()
  }
  add('package', '打包', 'ok', `${prepared.files.length + 1} 个文件，${prepared.tarball.length} 字节`)

  // 1. repository
  const owner = derived.repoOwner
  const repo = derived.repoName
  const existing = await gh(`/repos/${owner}/${repo}`)
  if (existing.status === 200) {
    add('repo', '仓库', 'ok', '仓库已存在，直接更新内容', `${derived.repoUrl}`)
  } else if (existing.status === 404) {
    const created = await gh('/user/repos', {
      method: 'POST',
      body: { name: repo, description: fields.descriptionEn, private: false, auto_init: false },
    })
    if (created.status !== 201) {
      add('repo', '仓库', 'failed', describe(created.status, created.text))
      return finish()
    }
    add('repo', '仓库', 'ok', '已创建空仓库', created.json?.html_url ?? derived.repoUrl)
  } else {
    add('repo', '仓库', 'failed', describe(existing.status, existing.text))
    return finish()
  }

  // 2. files
  const failedFiles = []
  const desired = new Set(['package.json'])
  for (const file of prepared.files) {
    desired.add(file.path)
    const put = await putContent(`${owner}/${repo}`, file.path, file.data, `chore: sync ${file.path}`)
    if (put.status !== 200 && put.status !== 201) failedFiles.push(`${file.path} (${put.status})`)
  }
  const manifestPut = await putContent(
    `${owner}/${repo}`,
    'package.json',
    Buffer.from(`${JSON.stringify(prepared.manifest, null, 2)}\n`, 'utf8'),
    'chore: sync package.json',
  )
  if (manifestPut.status !== 200 && manifestPut.status !== 201) failedFiles.push(`package.json (${manifestPut.status})`)
  if (failedFiles.length > 0) {
    add('files', '文件', 'failed', failedFiles.slice(0, 4).join('；'))
    return finish()
  }
  // Remove files that were deleted from the plugin after the last release.
  let removed = 0
  if (existing.status === 200) {
    const branch = existing.json?.default_branch ?? 'main'
    const tree = await gh(`/repos/${owner}/${repo}/git/trees/${encodeURIComponent(branch)}?recursive=1`)
    const items = tree.status === 200 && Array.isArray(tree.json?.tree) ? tree.json.tree : []
    for (const item of items) {
      if (item.type !== 'blob' || desired.has(item.path) || item.path.startsWith('.')) continue
      const del = await gh(`/repos/${owner}/${repo}/contents/${encodeURIComponent(item.path).replace(/%2F/g, '/')}`, {
        method: 'DELETE',
        body: { message: `chore: remove ${item.path}`, sha: item.sha },
      })
      if (del.status === 200) removed += 1
    }
  }
  add('files', '文件', 'ok', `${prepared.files.length + 1} 个文件已上传${removed > 0 ? `，移除 ${removed} 个旧文件` : ''}`, `${derived.repoUrl}`)

  // 3. topics
  const topics = await gh(`/repos/${owner}/${repo}/topics`, { method: 'PUT', body: { names: ['dsh-plugin', 'deepseek-harness', 'skills'] } })
  add('topics', '话题标签', topics.status === 200 ? 'ok' : 'failed', topics.status === 200 ? 'dsh-plugin 已设置' : describe(topics.status, topics.text))

  // 4. npm
  if (fields.publishNpm === true) {
    if (!creds?.npm?.token) {
      add('npm', 'npm', 'failed', '选了发 npm 但没有 npm token')
    } else {
      const npmAuth = { authorization: `Bearer ${creds.npm.token}` }
      const who = await api('https://registry.npmjs.org/-/whoami', { token: creds.npm.token, headers: npmAuth })
      if (who.status !== 200) {
        add('npm', 'npm', 'failed', `token 无效（${describe(who.status, who.text)}）`)
      } else {
        // npm's publish endpoint addresses a scoped package with an encoded
        // slash (@scope%2Fname); the decoded /@scope/name form 404s on PUT.
        const namePath = encodeURIComponent(derived.packageName).replace('%40', '@')
        const packument = await api(`https://registry.npmjs.org/${namePath}`, {})
        const published = packument.status === 200 && packument.json?.versions?.[fields.version]
        if (published) {
          add('npm', 'npm', 'ok', `${fields.version} 已存在，跳过发布；要发新版本请先把版本号改大`, `https://www.npmjs.com/package/${derived.packageName}`)
        } else {
          const shasum = createHash('sha1').update(prepared.tarball).digest('hex')
          const integrity = `sha512-${createHash('sha512').update(prepared.tarball).digest('base64')}`
          const filename = `${derived.packageName}-${fields.version}.tgz`
          const metadata = {
            _id: derived.packageName,
            name: derived.packageName,
            description: fields.descriptionEn,
            access: 'public',
            'dist-tags': { latest: fields.version },
            versions: {
              [fields.version]: {
                ...prepared.manifest,
                _id: `${derived.packageName}@${fields.version}`,
                dist: {
                  shasum,
                  integrity,
                  tarball: `https://registry.npmjs.org/${derived.packageName}/-/${filename.split('/').pop()}`,
                },
              },
            },
            _attachments: {
              [filename.split('/').pop()]: {
                content_type: 'application/octet-stream',
                data: prepared.tarball.toString('base64'),
                length: prepared.tarball.length,
              },
            },
          }
          const put = await api(`https://registry.npmjs.org/${namePath}`, { method: 'PUT', token: creds.npm.token, headers: npmAuth, body: metadata })
          // npm answers 202 Accepted for an asynchronous publish; 200/201 also count.
          const npmOk = put.status === 200 || put.status === 201 || put.status === 202
          add('npm', 'npm', npmOk ? 'ok' : 'failed', npmOk ? `${fields.version} 已发布` : describeNpm(put.status, put.text), `https://www.npmjs.com/package/${derived.packageName}`)
        }
      }
    }
  } else {
    add('npm', 'npm', 'skipped', '未选择发布到 npm')
  }

  // 5. market PR
  const me = await gh('/user')
  const login = (me.status === 200 && me.json?.login) || accounts.github.login
  if (!login) {
    add('market', '市场 PR', 'failed', '拿不到 GitHub 用户名，先在凭据区保存 GitHub 账号')
    return finish()
  }
  // The upstream market file name must follow the GitHub login's real casing
  // (`Bswy-shuchi__…`, not `bswy-shuchi__…`); a lowercase entry creates a
  // duplicate-file conflict in the submission gate.
  const marketFile = `${login}__${derived.repoName}.yml`
  const headPath = `data/plugins/${marketFile}`
  const encodedHead = encodeURIComponent(headPath).replace(/%2F/g, '/')
  const marketRepoFull = `${marketRepo.owner ?? MARKET_OWNER}/${marketRepo.name ?? MARKET_REPO}`
  const entry = renderMarketYml(fields, derived)
  const upstreamEntry = await gh(`/repos/${marketRepoFull}/contents/${encodedHead}`)
  const wasListed = upstreamEntry.status === 200
  if (wasListed) {
    const existingContent =
      typeof upstreamEntry.json?.content === 'string' ? Buffer.from(upstreamEntry.json.content, 'base64').toString('utf8') : ''
    if (existingContent.trim() === entry.trim()) {
      market = 'listed'
      add('market', '市场 PR', 'ok', '市场条目已上架且内容一致，无需更新', upstreamEntry.json?.html_url ?? null)
      return finish()
    }
  }
  const fork = await gh(`/repos/${marketRepoFull}/forks`, { method: 'POST', body: { default_branch_only: true } })
  if (fork.status !== 202 && fork.status !== 200) {
    add('market', '市场 PR', 'failed', describe(fork.status, fork.text))
    return finish()
  }
  const forkFull =
    typeof fork.json?.full_name === 'string' && fork.json.full_name !== ''
      ? fork.json.full_name
      : `${login}/${marketRepo.name ?? MARKET_REPO}`
  let forkReady = fork.status === 200
  let last = null
  if (!forkReady) {
    for (let i = 0; i < 40; i += 1) {
      const probe = await gh(`/repos/${forkFull}`)
      last = probe
      if (probe.status === 200) {
        forkReady = true
        break
      }
      if (probe.status === 401 || probe.status === 403) break
      await sleep(2000)
    }
  }
  if (!forkReady) {
    const why = last ? describe(last.status, last.text) : '没有响应'
    add('market', '市场 PR', 'failed', `fork 未就绪（GET ${forkFull} → ${why}）。若持续 404，通常是 fine-grained token 没把这个 fork 加进可访问仓库：在 token 里勾选该 fork，或换一枚 classic token（勾 repo）。`)
    return finish()
  }
  // Bring the fork up to date with upstream first so the new branch only
  // carries this entry. A stale fork would make the PR repeat older entries.
  const synced = await gh(`/repos/${forkFull}/merge-upstream`, { method: 'POST', body: { branch: 'main' } })
  if (synced.status !== 200) {
    const hint = synced.status === 422
      ? '通常是 token 缺 workflow 权限（上游改了 .github/workflows）：给 token 补勾 workflow，或在 fork 页面点 Sync fork 后再发布。'
      : '在 fork 页面点 Sync fork 后再发布，或检查 token 是否有该 fork 的写权限。'
    add('market', '市场 PR', 'failed', `fork 主分支同步失败（${describe(synced.status, synced.text)}）。${hint}`)
    return finish()
  }
  const forkOwner = forkFull.split('/')[0]
  // One branch per plugin: entries from different plugins must never share one
  // PR (a fork's main can only have one open PR against upstream, and that PR
  // then collects every later entry — the old bug).
  const branch = `market-${derived.repoName}`
  const mainRef = await gh(`/repos/${forkFull}/git/ref/heads/main`)
  const mainSha = mainRef.status === 200 && typeof mainRef.json?.object?.sha === 'string' ? mainRef.json.object.sha : ''
  if (mainSha === '') {
    add('market', '市场 PR', 'failed', `拿不到 fork 的 main 分支（GET ${forkFull}/git/ref/heads/main → ${describe(mainRef.status, mainRef.text)}）`)
    return finish()
  }
  const existingRef = await gh(`/repos/${forkFull}/git/ref/heads/${encodeURIComponent(branch)}`)
  if (existingRef.status !== 200) {
    const made = await gh(`/repos/${forkFull}/git/refs`, {
      method: 'POST',
      body: { ref: `refs/heads/${branch}`, sha: mainSha },
    })
    if (made.status !== 201 && made.status !== 200) {
      add('market', '市场 PR', 'failed', describe(made.status, made.text))
      return finish()
    }
  }
  const put = await putContent(forkFull, headPath, Buffer.from(entry, 'utf8'), `Add ${derived.repoName} plugin`, branch)
  if (put.status !== 200 && put.status !== 201) {
    add('market', '市场 PR', 'failed', describe(put.status, put.text))
    return finish()
  }
  // Only an open PR whose head is THIS plugin's branch counts as ours.
  const openPrs = await gh(`/repos/${marketRepoFull}/pulls?state=open&head=${encodeURIComponent(`${forkOwner}:${branch}`)}`)
  const opened = Array.isArray(openPrs.json) && openPrs.json.length > 0 ? openPrs.json[0] : null
  let prUrl = ''
  let updated = false
  if (opened?.html_url) {
    prUrl = opened.html_url
    updated = true
    if (typeof opened.number === 'number') {
      await gh(`/repos/${marketRepoFull}/pulls/${opened.number}`, {
        method: 'PATCH',
        body: { title: renderPrTitle(fields, derived), body: prepared.prBody },
      })
    }
  } else {
    const pr = await gh(`/repos/${marketRepoFull}/pulls`, {
      method: 'POST',
      body: { title: renderPrTitle(fields, derived), head: `${forkOwner}:${branch}`, base: 'main', body: prepared.prBody },
    })
    if (pr.status !== 201) {
      add('market', '市场 PR', 'failed', describe(pr.status, pr.text))
      return finish()
    }
    prUrl = pr.json?.html_url ?? ''
  }
  if (wasListed) {
    // The entry is already on upstream main; only its content is being updated.
    market = 'listed'
    add('market', '市场 PR', 'ok', updated ? '市场已上架，PR 已更新（合并后生效）' : '市场已上架，PR 已提交（合并后生效）', prUrl || undefined)
  } else {
    // A PR is not a listing: the market only sees entries merged into upstream.
    market = 'pending'
    add('market', '市场 PR', 'ok', updated ? 'PR 已更新，待合并后才会出现在市场' : 'PR 已提交，待合并后才会出现在市场', prUrl || undefined)
  }
  return finish()
}
