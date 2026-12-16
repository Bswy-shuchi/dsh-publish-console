/**
 * Account and repository probes for the publish console.
 *
 * `node:https` is used directly because this machine's certificate stack
 * refuses several plain HTTP clients; every probe is a single GET with a hard
 * deadline, and the request function is injectable so tests never touch the
 * network.
 *
 * The rule that matters: only GitHub can be answered with certainty. npm has
 * no unauthenticated "does this account exist" endpoint, so a search hit means
 * "has public packages" and a miss means "unknown", never "does not exist".
 */

import { request as httpsRequest } from 'node:https'

/** Deadline for one probe; a stuck DNS lookup must not pin a request. */
export const PROBE_TIMEOUT_MS = 8000

const USER_AGENT = 'dsh-publish-console/1.0'

/**
 * GET a URL and decode JSON, resolving — never rejecting — on transport errors.
 * @param {string} url - absolute https URL.
 * @param {{timeoutMs?: number, headers?: Record<string, string>}} [options] - deadline and extra headers.
 * @returns {Promise<{status: number, headers: Record<string, string|string[]|undefined>, json: any, text: string, error?: string}>} response.
 */
export function httpsJson(url, { timeoutMs = PROBE_TIMEOUT_MS, headers = {} } = {}) {
  return new Promise((resolve) => {
    let settled = false
    const settle = (value) => {
      if (settled) return
      settled = true
      resolve(value)
    }
    let req
    try {
      req = httpsRequest(
        url,
        {
          method: 'GET',
          headers: {
            accept: 'application/vnd.github+json, application/json',
            'user-agent': USER_AGENT,
            ...headers,
          },
        },
        (res) => {
          const chunks = []
          res.on('data', (chunk) => chunks.push(chunk))
          res.on('end', () => {
            const text = Buffer.concat(chunks).toString('utf8')
            let json = null
            try {
              json = JSON.parse(text)
            } catch {
              json = null
            }
            settle({ status: res.statusCode ?? 0, headers: res.headers, json, text })
          })
          res.on('error', (error) => settle({ status: 0, headers: {}, json: null, text: '', error: String(error?.message ?? error) }))
        },
      )
    } catch (error) {
      settle({ status: 0, headers: {}, json: null, text: '', error: String(error?.message ?? error) })
      return
    }
    req.setTimeout(timeoutMs, () => {
      req.destroy(new Error('probe timed out'))
    })
    req.on('error', (error) => settle({ status: 0, headers: {}, json: null, text: '', error: String(error?.message ?? error) }))
    req.end()
  })
}

/**
 * Whether a GitHub account exists, and how old it is.
 * @param {string} login - GitHub username.
 * @param {{request?: typeof httpsJson}} [options] - injectable transport.
 * @returns {Promise<{ok: 'yes'|'no'|'unknown', reason: string, meta?: object}>} verdict.
 */
export async function probeGithub(login, { request = httpsJson } = {}) {
  const name = typeof login === 'string' ? login.trim() : ''
  if (name === '') return { ok: 'unknown', reason: 'not-checked' }
  if (!/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/.test(name)) {
    return { ok: 'no', reason: 'invalid-login' }
  }
  const response = await request(`https://api.github.com/users/${encodeURIComponent(name)}`)
  if (response.status === 200 && response.json !== null) {
    const json = response.json
    return {
      ok: 'yes',
      reason: 'exists',
      meta: {
        login: typeof json.login === 'string' ? json.login : name,
        createdAt: typeof json.created_at === 'string' ? json.created_at : null,
        publicRepos: typeof json.public_repos === 'number' ? json.public_repos : null,
        htmlUrl: typeof json.html_url === 'string' ? json.html_url : null,
      },
    }
  }
  if (response.status === 404) return { ok: 'no', reason: 'missing' }
  if (response.status === 403 || response.status === 429) return { ok: 'unknown', reason: 'rate-limited' }
  return { ok: 'unknown', reason: response.error !== undefined ? 'network' : `http-${response.status}` }
}

/**
 * Whether an npm account has any public package.
 *
 * A hit proves the account exists; a miss proves nothing, because a brand new
 * account looks exactly like a miss. The page must say "unknown" for that.
 * @param {string} login - npm username (the scope is usually the same string).
 * @param {{request?: typeof httpsJson}} [options] - injectable transport.
 * @returns {Promise<{ok: 'yes'|'no'|'unknown', reason: string, meta?: object}>} verdict.
 */
export async function probeNpm(login, { request = httpsJson } = {}) {
  const name = typeof login === 'string' ? login.trim() : ''
  if (name === '') return { ok: 'unknown', reason: 'not-checked' }
  if (!/^[a-z0-9][a-z0-9-]{0,213}$/.test(name.toLowerCase())) {
    return { ok: 'unknown', reason: 'invalid-login' }
  }
  const response = await request(
    `https://registry.npmjs.org/-/v1/search?text=maintainer:${encodeURIComponent(name.toLowerCase())}&size=1`,
  )
  if (response.status === 200 && response.json !== null && typeof response.json.total === 'number') {
    const total = response.json.total
    if (total > 0) return { ok: 'yes', reason: 'has-packages', meta: { total } }
    return { ok: 'unknown', reason: 'no-public-packages' }
  }
  if (response.status === 429) return { ok: 'unknown', reason: 'rate-limited' }
  return { ok: 'unknown', reason: response.error !== undefined ? 'network' : `http-${response.status}` }
}

/**
 * Whether the repository exists, how old it is, and what it declares.
 *
 * The market CI refuses repositories younger than a day and repositories whose
 * `package.json` has no `dsh.bundle`, so both are answered here instead of
 * letting the PR fail later.
 * @param {string} owner - GitHub account.
 * @param {string} repo - repository name.
 * @param {{request?: typeof httpsJson, now?: number}} [options] - injectable transport and clock.
 * @returns {Promise<{exists: boolean|null, ageDays: number|null, createdAt: string|null,
 *   topics: string[], hasTopic: boolean|null, hasBundle: boolean|null, message?: string}>} facts.
 */
export async function probeRepo(owner, repo, { request = httpsJson, now = Date.now() } = {}) {
  const facts = {
    exists: null,
    ageDays: null,
    createdAt: null,
    topics: [],
    hasTopic: null,
    hasBundle: null,
  }
  if (typeof owner !== 'string' || typeof repo !== 'string' || owner === '' || repo === '') {
    facts.message = 'owner and repository name are required'
    return facts
  }
  const response = await request(`https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`)
  if (response.status === 404) {
    facts.exists = false
    return facts
  }
  if (response.status !== 200 || response.json === null) {
    facts.message = response.status === 403 || response.status === 429 ? 'GitHub query limited; try again later' : 'repository lookup failed'
    return facts
  }
  const json = response.json
  facts.exists = true
  facts.createdAt = typeof json.created_at === 'string' ? json.created_at : null
  facts.topics = Array.isArray(json.topics) ? json.topics.filter((topic) => typeof topic === 'string') : []
  facts.hasTopic = facts.topics.includes('dsh-plugin')
  if (facts.createdAt !== null) {
    const created = Date.parse(facts.createdAt)
    if (Number.isFinite(created)) facts.ageDays = Math.floor((now - created) / 86400000)
  }
  const contents = await request(
    `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/package.json`,
  )
  if (contents.status === 200 && contents.json !== null && typeof contents.json.content === 'string') {
    try {
      const text = Buffer.from(contents.json.content, 'base64').toString('utf8')
      const pkg = JSON.parse(text)
      facts.hasBundle = Boolean(pkg && pkg.dsh && pkg.dsh.bundle && pkg.dsh.bundle.patch)
    } catch {
      facts.hasBundle = false
    }
  }
  return facts
}
