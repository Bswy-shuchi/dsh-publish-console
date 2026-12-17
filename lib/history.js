/**
 * Publish history: what this console executed, plus what the accounts already
 * published before the console existed.
 *
 * Two sources, one row shape:
 *   - the local ledger (`history.json`), appended every time `/execute` runs;
 *   - the accounts themselves, read from the GitHub and npm APIs so a package
 *     published by hand months ago still shows up in the list.
 *
 * Several accounts and several workspaces are supported: every lookup is
 * tagged with the account it came from, and every local run keeps the
 * directory it was started from, so the page can filter by both.
 *
 * Nothing here writes to either account: both collectors are read-only, and a
 * failed lookup degrades to a note instead of failing the whole list.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'

import { httpsJson } from './probe.js'

/** Entries kept in the local ledger; older runs drop off the end. */
export const HISTORY_LIMIT = 200

/** How many rows one list may return. */
const ROW_LIMIT = 120

/** How many accounts the history view will query in one pass. */
const ACCOUNT_LIMIT = 6

/**
 * Where the local ledger lives.
 * @param {string} profileDir - active profile directory.
 * @returns {string} absolute path to history.json.
 */
export function historyFile(profileDir) {
  return join(profileDir, 'publish-console', 'history.json')
}

/**
 * Read the local ledger, tolerating a missing or damaged file.
 * @param {string} file - path to history.json.
 * @returns {Promise<{entries: object[]}>} entries, newest first.
 */
export async function readHistory(file) {
  let text
  try {
    text = await readFile(file, 'utf8')
  } catch (error) {
    if (error?.code === 'ENOENT') return { entries: [] }
    throw error
  }
  try {
    const parsed = JSON.parse(text)
    const entries = Array.isArray(parsed?.entries) ? parsed.entries : []
    return { entries: entries.filter((entry) => entry !== null && typeof entry === 'object') }
  } catch {
    return { entries: [] }
  }
}

/**
 * Append one run to the local ledger.
 * @param {string} file - path to history.json.
 * @param {object} entry - run summary.
 * @returns {Promise<{entries: object[]}>} the new ledger.
 */
export async function appendHistory(file, entry) {
  const { entries } = await readHistory(file)
  const next = [{ at: new Date().toISOString(), ...entry }, ...entries].slice(0, HISTORY_LIMIT)
  await mkdir(dirname(file), { recursive: true })
  await writeFile(file, `${JSON.stringify({ entries: next }, null, 2)}\n`, 'utf8')
  return { entries: next }
}

/**
 * Forget the local ledger without touching either account.
 * @param {string} file - path to history.json.
 * @returns {Promise<void>} resolves once the empty ledger is on disk.
 */
export async function clearHistory(file) {
  await mkdir(dirname(file), { recursive: true })
  await writeFile(file, `${JSON.stringify({ entries: [] }, null, 2)}\n`, 'utf8')
}

/**
 * One row per package, whichever source it came from.
 * @param {object} entry - local ledger entry.
 * @returns {object} row.
 */
function rowFromLocal(entry) {
  return {
    key: entry.packageName ?? entry.repoUrl ?? entry.dir,
    packageName: entry.packageName ?? '',
    version: entry.version ?? '',
    repoUrl: entry.repoUrl ?? '',
    npmUrl: entry.npmUrl ?? (entry.packageName ? `https://www.npmjs.com/package/${entry.packageName}` : ''),
    market: entry.market ?? 'unknown',
    outcome: entry.ok === true ? 'ok' : 'failed',
    lastAt: entry.at ?? '',
    account: entry.account ?? '',
    workspace: entry.workspace ?? '',
    prUrl: entry.prUrl ?? '',
    sources: ['local'],
  }
}

/**
 * Query every GitHub account in turn.
 * @param {object} input - `{logins, token, request}`.
 * @returns {Promise<{items: object[], errors: object[]}>} repositories.
 */
export async function collectGithub({ logins, token, request = httpsJson }) {
  const headers = typeof token === 'string' && token !== '' ? { Authorization: `Bearer ${token}` } : {}
  const items = []
  const errors = []
  for (const login of (Array.isArray(logins) ? logins : []).slice(0, ACCOUNT_LIMIT)) {
    const response = await request(`https://api.github.com/users/${login}/repos?per_page=100&sort=updated`, { headers })
    if (response.status !== 200 || !Array.isArray(response.json)) {
      errors.push({ account: login, error: `status ${response.status}` })
      continue
    }
    for (const repo of response.json) {
      if (!Array.isArray(repo?.topics) || !repo.topics.includes('dsh-plugin')) continue
      items.push({
        key: `${login}/${repo.name}`,
        packageName: '',
        version: '',
        repoUrl: repo.html_url,
        repoName: repo.name,
        market: 'unknown',
        outcome: 'remote',
        lastAt: repo.pushed_at ?? repo.updated_at ?? repo.created_at ?? '',
        account: login,
        workspace: '',
        sources: ['github'],
      })
    }
  }
  return { items: items.slice(0, ROW_LIMIT), errors }
}

/**
 * Query every npm account in turn.
 * @param {object} input - `{logins, token, request}`.
 * @returns {Promise<{items: object[], errors: object[]}>} packages.
 */
export async function collectNpm({ logins, token, request = httpsJson }) {
  const headers = typeof token === 'string' && token !== '' ? { Authorization: `Bearer ${token}` } : {}
  const items = []
  const errors = []
  for (const login of (Array.isArray(logins) ? logins : []).slice(0, ACCOUNT_LIMIT)) {
    const response = await request(
      `https://registry.npmjs.org/-/v1/search?text=maintainer:${encodeURIComponent(login)}&size=250`,
      { headers },
    )
    if (response.status !== 200 || !Array.isArray(response.json?.objects)) {
      errors.push({ account: login, error: `status ${response.status}` })
      continue
    }
    for (const object of response.json.objects) {
      const pkg = object?.package
      if (typeof pkg?.name !== 'string' || !pkg.name.includes('dsh')) continue
      items.push({
        key: pkg.name,
        packageName: pkg.name,
        version: pkg.version ?? '',
        repoUrl: typeof pkg.links?.repository === 'string' ? pkg.links.repository : '',
        npmUrl: `https://www.npmjs.com/package/${pkg.name}`,
        market: 'unknown',
        outcome: 'remote',
        lastAt: pkg.date ?? '',
        account: login,
        workspace: '',
        sources: ['npm'],
      })
    }
  }
  return { items: items.slice(0, ROW_LIMIT), errors }
}

/**
 * Whether the market already lists one repository.
 *
 * The configured owner is often lowercase (`bswy-shuchi`) while the upstream
 * file uses the GitHub login's real casing (`Bswy-shuchi__…`). A 404 on the
 * first spelling is therefore retried with the canonical login from /users.
 * @param {object} input - `{owner, repo, token, request}`.
 * @returns {Promise<'listed'|'absent'|'unknown'>} market state.
 */
export async function marketState({ owner, repo, token, request = httpsJson }) {
  if (typeof token !== 'string' || token === '') return 'unknown'
  const headers = { Authorization: `Bearer ${token}` }
  const lookup = async (login) => {
    const path = `data/plugins/${login}__${repo}.yml`
    const response = await request(
      `https://api.github.com/repos/awesome-dsh-plugin/awesome-dsh-plugin/contents/${encodeURIComponent(path)}`,
      { headers },
    )
    return response?.status ?? 0
  }
  let status = await lookup(owner)
  if (status === 200) return 'listed'
  if (status !== 404) return 'unknown'
  const who = await request(`https://api.github.com/users/${encodeURIComponent(owner)}`, { headers })
  const canonical = who?.status === 200 && typeof who.json?.login === 'string' ? who.json.login : ''
  if (canonical === '' || canonical === owner) return 'absent'
  status = await lookup(canonical)
  if (status === 200) return 'listed'
  if (status === 404) return 'absent'
  return 'unknown'
}

/**
 * Merge local and remote rows into one list, newest first.
 *
 * The ledger is newest-first, so several runs for the same package must keep
 * the FIRST (newest) one — the old code let each subsequent older row overwrite
 * it, which is how a failed 07:41 run hid the successful 18:11 run.
 * @param {object[]} local - rows from the ledger.
 * @param {object[]} remote - rows from GitHub and npm.
 * @returns {object[]} merged rows.
 */
export function mergeRows(local, remote) {
  const byKey = new Map()
  const ordered = [...local].sort((left, right) => String(right.lastAt ?? '').localeCompare(String(left.lastAt ?? '')))
  for (const row of ordered) {
    if (byKey.has(row.key)) continue
    byKey.set(row.key, { ...row, sources: [...new Set(row.sources ?? ['local'])] })
  }
  for (const row of remote) {
    const existing = byKey.get(row.key)
    if (existing === undefined) {
      byKey.set(row.key, { ...row })
      continue
    }
    byKey.set(row.key, {
      ...existing,
      packageName: existing.packageName || row.packageName,
      version: existing.version || row.version,
      repoUrl: existing.repoUrl || row.repoUrl,
      npmUrl: existing.npmUrl || row.npmUrl,
      account: existing.account || row.account,
      market: existing.market === 'unknown' ? row.market : existing.market,
      lastAt: existing.lastAt > row.lastAt ? existing.lastAt : row.lastAt,
      sources: [...new Set([...(existing.sources ?? [existing.source]), ...(row.sources ?? [row.source])])].filter(Boolean),
    })
  }
  const rows = [...byKey.values()]
  rows.sort((left, right) => String(right.lastAt).localeCompare(String(left.lastAt)))
  return rows.slice(0, ROW_LIMIT)
}

/**
 * Build the whole history view.
 * @param {object} input - `{entries, githubLogins, npmLogins, tokens, request}`.
 * @returns {Promise<object>} rows plus per-source notes and totals.
 */
export async function buildHistory({ entries, githubLogins, npmLogins, tokens = {}, request = httpsJson }) {
  const localRows = entries.map(rowFromLocal)
  const github = await collectGithub({ logins: githubLogins, token: tokens.github, request })
  const npm = await collectNpm({ logins: npmLogins, token: tokens.npm, request })
  const rows = mergeRows(localRows, [...github.items, ...npm.items])

  const owners = new Map()
  for (const row of rows) {
    const owner = row.account !== '' ? row.account : (githubLogins ?? [])[0] ?? ''
    const repoName = typeof row.repoName === 'string' && row.repoName !== ''
      ? row.repoName
      : row.repoUrl.replace(/^https:\/\/github\.com\/[^/]+\//, '')
    if (owner === '' || repoName === '' || !/^[A-Za-z0-9._-]+$/.test(repoName)) continue
    const isLocal = Array.isArray(row.sources) && row.sources.includes('local')
    // Local rows keep their recorded state, except that a pending PR turns into
    // listed once upstream main actually contains the entry.
    if (row.market !== 'unknown' && !(isLocal && row.market !== 'listed')) continue
    const mapKey = `${owner}/${repoName}`
    if (!owners.has(mapKey)) {
      owners.set(mapKey, await marketState({ owner, repo: repoName, token: tokens.github, request }))
    }
    const state = owners.get(mapKey)
    if (state === 'unknown') continue
    if (isLocal && row.market === 'pending' && state === 'absent') continue
    row.market = state
  }

  const workspaces = [...new Set(rows.map((row) => row.workspace).filter((value) => value !== ''))]
  const accounts = [...new Set(rows.map((row) => row.account).filter((value) => value !== ''))]

  return {
    rows,
    meta: {
      workspaces,
      accounts,
      localCount: entries.length,
      githubErrors: github.errors,
      npmErrors: npm.errors,
      credentials: {
        github: typeof tokens.github === 'string' && tokens.github !== '',
        npm: typeof tokens.npm === 'string' && tokens.npm !== '',
      },
    },
  }
}
