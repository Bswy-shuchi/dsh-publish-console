/**
 * Candidate scanner for the publish console.
 *
 * Three kinds of thing can become a market entry, and they are not the same:
 *
 *   installed  a bundle already enabled in the profile (readable, but the
 *              profile copy is a linked package 閳?publish from the source dir)
 *   workspace  a package directory under a scanned root that declares
 *              `dsh.bundle` or `dsh.client`
 *   skill      a directory with SKILL.md and no package.json: publishing it
 *              requires wrapping it in a bundle first, so it is listed but not
 *              selectable
 *
 * Scanning is read-only and total: one unreadable directory becomes a warning,
 * never an exception, because this runs on a button click over the user's own
 * folders.
 */

import { readdir, readFile, realpath, stat } from 'node:fs/promises'
import { join, resolve } from 'node:path'

/** Directories never worth descending into. */
const SKIP_DIRS = new Set([
  'node_modules',
  '.git',
  'dist',
  'build',
  'out',
  'coverage',
  '.next',
  '.turbo',
  '.verify',
  '.cache',
  // 归档/备份目录不算候选：它们通常是同一包的旧副本，列出来只会让人选错
  '_releases',
  '_archive',
  '_backup',
])

/** Hard cap on returned candidates; the dialog is not a file browser. */
export const MAX_CANDIDATES = 80

/** How deep below a scanned root a package may sit. */
const DEFAULT_DEPTH = 3

/**
 * Read and parse a package.json.
 * @param {string} dir - directory expected to hold one.
 * @returns {Promise<object|null>} parsed manifest, or null.
 */
async function readManifest(dir) {
  try {
    const text = await readFile(join(dir, 'package.json'), 'utf8')
    const parsed = JSON.parse(text)
    return parsed !== null && typeof parsed === 'object' ? parsed : null
  } catch {
    return null
  }
}

/**
 * Does this manifest describe something DSH can install?
 * @param {object|null} manifest - parsed package.json.
 * @returns {{hasBundle: boolean, hasClient: boolean}} what it declares.
 */
export function classify(manifest) {
  const bundle = manifest?.dsh?.bundle
  const client = manifest?.dsh?.client
  return {
    hasBundle: bundle !== undefined && bundle !== null,
    hasClient: client !== undefined && client !== null,
  }
}

/**
 * Is this directory a skill (SKILL.md, no manifest)?
 * @param {string} dir - candidate directory.
 * @returns {Promise<boolean>} true when the directory holds a SKILL.md.
 */
async function hasSkillFile(dir) {
  try {
    const info = await stat(join(dir, 'SKILL.md'))
    return info.isFile()
  } catch {
    return false
  }
}

/**
 * Build one candidate row.
 * @param {object} input - raw facts.
 * @returns {object} candidate.
 */
function makeItem({ kind, dir, manifest, skillFile }) {
  const { hasBundle, hasClient } = classify(manifest)
  const publishable = kind !== 'skill'
  return {
    id: resolve(dir),
    kind,
    dir: resolve(dir),
    name: typeof manifest?.name === 'string' ? manifest.name : '',
    version: typeof manifest?.version === 'string' ? manifest.version : '',
    description: typeof manifest?.description === 'string' ? manifest.description : '',
    hasBundle,
    hasClient,
    publishable,
    reason: publishable ? null : 'needs-bundle',
    skillFile: skillFile === true ? join(dir, 'SKILL.md') : '',
  }
}

/**
 * Walk one root looking for packages and skills.
 * @param {string} root - absolute directory.
 * @param {object} options - walk options.
 * @returns {Promise<{items: object[], warnings: string[]}>} what was found.
 */
async function walk(root, { depth, warnings, seen }) {
  const items = []
  if (depth < 0) return { items, warnings }

  let entries
  try {
    entries = await readdir(root, { withFileTypes: true })
  } catch (error) {
    warnings.push(`${root}: ${String(error?.code ?? error?.message ?? error)}`)
    return { items, warnings }
  }

  const isSelf = await hasSkillFile(root)
  const manifest = entries.some((entry) => entry.isFile() && entry.name === 'package.json')
    ? await readManifest(root)
    : null

  if (manifest !== null) {
    const { hasBundle, hasClient } = classify(manifest)
    if (hasBundle || hasClient) {
      let key = resolve(root)
      try {
        key = await realpath(root)
      } catch {
        // Keep the unresolved path as the key.
      }
      if (!seen.has(key)) {
        seen.add(key)
        items.push(makeItem({ kind: 'workspace', dir: root, manifest, skillFile: isSelf }))
      }
      return { items, warnings }
    }
    if (isSelf && !seen.has(resolve(root))) {
      seen.add(resolve(root))
      items.push(makeItem({ kind: 'skill', dir: root, manifest, skillFile: true }))
      return { items, warnings }
    }
    // A plain package: keep walking, it may hold sibling plugins.
  } else if (isSelf) {
    const key = resolve(root)
    if (!seen.has(key)) {
      seen.add(key)
      items.push(makeItem({ kind: 'skill', dir: root, manifest: null, skillFile: true }))
    }
    return { items, warnings }
  }

  for (const entry of entries) {
    if (!entry.isDirectory() || SKIP_DIRS.has(entry.name) || entry.name.startsWith('.')) continue
    const found = await walk(join(root, entry.name), { depth: depth - 1, warnings, seen })
    items.push(...found.items)
    if (items.length >= MAX_CANDIDATES) break
  }
  return { items, warnings }
}

/**
 * Packages enabled in the profile's node_modules.
 * @param {string} profileDir - profile root.
 * @param {object} seen - dedupe set.
 * @param {string[]} warnings - collected warnings.
 * @returns {Promise<object[]>} candidates.
 */
async function fromProfile(profileDir, seen, warnings) {
  const items = []
  const root = join(profileDir, 'node_modules')
  let entries
  try {
    entries = await readdir(root, { withFileTypes: true })
  } catch {
    return items
  }

  const dirs = []
  for (const entry of entries) {
    if (!entry.isDirectory() && !entry.isSymbolicLink()) continue
    if (entry.name.startsWith('.')) continue
    if (entry.name.startsWith('@')) {
      let scoped = []
      try {
        scoped = await readdir(join(root, entry.name), { withFileTypes: true })
      } catch {
        continue
      }
      for (const inner of scoped) {
        if (inner.isDirectory() || inner.isSymbolicLink()) dirs.push(join(root, entry.name, inner.name))
      }
      continue
    }
    dirs.push(join(root, entry.name))
  }

  for (const dir of dirs) {
    const manifest = await readManifest(dir)
    if (manifest === null) continue
    const { hasBundle, hasClient } = classify(manifest)
    if (!hasBundle && !hasClient) continue
    let key = resolve(dir)
    try {
      key = await realpath(dir)
    } catch {
      // Keep unresolved.
    }
    if (seen.has(key)) continue
    seen.add(key)
    items.push({ ...makeItem({ kind: 'installed', dir, manifest, skillFile: false }), installedAt: dir })
  }
  return items
}

/**
 * Skill directories directly under a skills root.
 * @param {string} root - `~/.agents/skills` and friends.
 * @param {object} seen - dedupe set.
 * @param {string[]} warnings - collected warnings.
 * @returns {Promise<object[]>} candidates.
 */
async function fromSkillsRoot(root, seen, warnings) {
  const items = []
  let entries
  try {
    entries = await readdir(root, { withFileTypes: true })
  } catch {
    return items
  }
  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name.startsWith('.')) continue
    const dir = join(root, entry.name)
    if (!(await hasSkillFile(dir))) continue
    const key = resolve(dir)
    if (seen.has(key)) continue
    seen.add(key)
    items.push(makeItem({ kind: 'skill', dir, manifest: await readManifest(dir), skillFile: true }))
  }
  return items
}

/**
 * List every publishable candidate.
 * @param {object} input - scan input.
 * @param {string[]} [input.roots] - workspace roots to walk.
 * @param {string} input.profileDir - DSH profile directory.
 * @param {string} [input.skillsDir] - user skills directory.
 * @param {number} [input.depth] - walk depth below each root.
 * @returns {Promise<{items: object[], warnings: string[], scannedAt: string}>} candidates.
 */
export async function listCandidates({ roots = [], profileDir, skillsDir, depth = DEFAULT_DEPTH }) {
  const warnings = []
  const seen = new Set()
  const items = []

  // Workspace roots first: a linked plugin then shows up as its own source
  // directory instead of the node_modules junction that points back to it.
  for (const root of roots) {
    if (typeof root !== 'string' || root.trim() === '') continue
    const found = await walk(resolve(root.trim()), { depth, warnings: [], seen })
    items.push(...found.items)
    warnings.push(...found.warnings)
  }
  if (typeof profileDir === 'string' && profileDir !== '') {
    items.push(...(await fromProfile(profileDir, seen, warnings)))
  }
  if (typeof skillsDir === 'string' && skillsDir !== '') {
    items.push(...(await fromSkillsRoot(skillsDir, seen, warnings)))
  }

  const order = { workspace: 0, installed: 1, skill: 2 }
  items.sort((left, right) => {
    const byKind = order[left.kind] - order[right.kind]
    if (byKind !== 0) return byKind
    return left.name.localeCompare(right.name)
  })

  return {
    items: items.slice(0, MAX_CANDIDATES),
    warnings: warnings.slice(0, 20),
    scannedAt: new Date().toISOString(),
  }
}


