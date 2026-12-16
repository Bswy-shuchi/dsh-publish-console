/**
 * Copy the project's publish prompt into `assets/flow.md`.
 *
 * The knowledge base stays the single source of truth; this script strips the
 * two blockquote locator lines that only make sense inside the note, and
 * writes the rest where the Host half can embed it into an export.
 *
 *   node scripts/sync-flow.mjs
 */

import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)))
const SOURCE = join(ROOT, '..', '发布流程', '10. 提示词：发布全流程系统提示词.md')
const TARGET = join(ROOT, 'assets', 'flow.md')
const BANNER = '<!-- 由 scripts/sync-flow.mjs 从「发布流程/10. 提示词：发布全流程系统提示词.md」生成，勿手改。 -->\n\n'

const text = await readFile(SOURCE, 'utf8')
const lines = text.split('\n').filter((line) => !line.startsWith('> 文档定位：') && !line.startsWith('> 一句话结论：'))
const body = lines.join('\n').replace(/^\n+/, '').trimEnd()

await mkdir(dirname(TARGET), { recursive: true })
await writeFile(TARGET, `${BANNER}${body}\n`, 'utf8')
console.log(`wrote ${relative(ROOT, TARGET)}: ${body.length} characters from ${relative(ROOT, SOURCE)}`)
