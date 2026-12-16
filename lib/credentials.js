/**
 * Credential storage for the publish console.
 *
 * Two tokens, one file, and three rules that the code enforces rather than
 * documents:
 *
 *   1. the file is never returned in full — reads answer with `last4` only
 *   2. nothing here is copied into an export, a prefill or the prompt, so the
 *      four handoff files stay shareable
 *   3. deleting means deleting: the caller verifies the old token now fails,
 *      because dropping a local file does not revoke anything upstream
 */

import { chmod, readFile, unlink, writeFile, mkdir } from 'node:fs/promises'
import { dirname, join } from 'node:path'

import { httpsJson } from './probe.js'

/** Header GitHub and the npm registry both accept. */
function bearer(token) {
  return { authorization: `Bearer ${token}` }
}

/**
 * Where the tokens live.
 * @param {string} profileDir - DSH profile directory.
 * @returns {string} absolute path.
 */
export function credentialsFile(profileDir) {
  return join(profileDir, 'publish-console', 'credentials.json')
}

/**
 * Last four characters of a secret, for display only.
 * @param {string} token - secret.
 * @returns {string} masked tail.
 */
export function mask(token) {
  if (typeof token !== 'string' || token === '') return ''
  return `…${token.slice(-4)}`
}

/**
 * Read stored credentials.
 * @param {string} file - credentials path.
 * @returns {Promise<{github: object|null, npm: object|null}>} channels.
 */
export async function readCredentials(file) {
  try {
    const text = await readFile(file, 'utf8')
    const parsed = JSON.parse(text)
    const channel = (value) => {
      if (value === null || typeof value !== 'object') return null
      const token = typeof value.token === 'string' ? value.token : ''
      const login = typeof value.login === 'string' ? value.login : ''
      if (token === '' && login === '') return null
      return { token, login, savedAt: typeof value.savedAt === 'string' ? value.savedAt : null }
    }
    return { github: channel(parsed?.github), npm: channel(parsed?.npm) }
  } catch {
    return { github: null, npm: null }
  }
}

/**
 * The shape the page is allowed to see.
 * @param {{github: object|null, npm: object|null}} credentials - stored channels.
 * @returns {{github: object, npm: object}} redacted view.
 */
export function publicView(credentials) {
  const one = (value) => {
    if (value === null) return { present: false, last4: '', login: '', savedAt: null }
    const token = typeof value.token === 'string' ? value.token : ''
    return {
      present: token !== '',
      last4: mask(token),
      login: typeof value.login === 'string' ? value.login : '',
      savedAt: value.savedAt ?? null,
    }
  }
  return { github: one(credentials.github), npm: one(credentials.npm) }
}

/**
 * Store one or both channels, keeping the ones not mentioned. A channel given
 * without a token keeps the stored token and only updates the login, so the
 * account name can be edited on its own; clearing a channel needs an explicit
 * `null`.
 * @param {string} file - credentials path.
 * @param {{github?: {token?: string, login?: string}, npm?: {token?: string, login?: string}}} input - new values.
 * @returns {Promise<{github: object, npm: object}>} redacted view.
 */
export async function writeCredentials(file, input) {
  const current = await readCredentials(file)
  const next = { github: current.github, npm: current.npm }
  for (const channel of ['github', 'npm']) {
    const value = input?.[channel]
    if (value === undefined) continue
    if (value === null) {
      next[channel] = null
      continue
    }
    const previous = current[channel]
    const token = String(value.token ?? '').trim() !== '' ? String(value.token).trim() : (previous?.token ?? '')
    const login = String(value.login ?? '').trim() !== '' ? String(value.login).trim() : (previous?.login ?? '')
    next[channel] = token === '' && login === '' ? null : { token, login, savedAt: new Date().toISOString() }
  }
  await mkdir(dirname(file), { recursive: true })
  await writeFile(file, `${JSON.stringify(next, null, 2)}\n`, 'utf8')
  try {
    await chmod(file, 0o600)
  } catch {
    // Windows ignores the mode; the file still lives in the profile directory.
  }
  return publicView(next)
}

/**
 * Drop the tokens but keep the account names, so they never need retyping.
 * The file is removed only when nothing is left to remember.
 * @param {string} file - credentials path.
 * @returns {Promise<{cleared: boolean, missing: boolean, kept: {github: string, npm: string}}>} what remained.
 */
export async function clearCredentials(file) {
  let current
  try {
    current = await readCredentials(file)
  } catch (error) {
    return { cleared: false, missing: error?.code === 'ENOENT', kept: { github: '', npm: '' } }
  }
  const kept = {
    github: current.github?.login ?? '',
    npm: current.npm?.login ?? '',
  }
  const next = {
    github: kept.github === '' ? null : { token: '', login: kept.github, savedAt: null },
    npm: kept.npm === '' ? null : { token: '', login: kept.npm, savedAt: null },
  }
  if (next.github === null && next.npm === null) {
    try {
      await unlink(file)
    } catch {
      // Already gone.
    }
    return { cleared: true, missing: false, kept }
  }
  await writeFile(file, `${JSON.stringify(next, null, 2)}\n`, 'utf8')
  try {
    await chmod(file, 0o600)
  } catch {
    // Windows ignores the mode.
  }
  return { cleared: true, missing: false, kept }
}

/**
 * Ask the provider whether a token still works.
 * @param {'github'|'npm'} channel - which provider.
 * @param {string} token - secret to test.
 * @param {{request?: Function}} [options] - injectable transport.
 * @returns {Promise<{status: number, ok: boolean, error?: string}>} probe result.
 */
export async function verifyToken(channel, token, { request = httpsJson } = {}) {
  if (typeof token !== 'string' || token === '') return { status: 0, ok: false, error: 'no-token' }
  const url = channel === 'npm' ? 'https://registry.npmjs.org/-/whoami' : 'https://api.github.com/user'
  const response = await request(url, { headers: bearer(token), timeoutMs: 8000 })
  const status = Number(response?.status ?? 0)
  return { status, ok: status === 200, ...(response?.error === undefined ? {} : { error: String(response.error) }) }
}

