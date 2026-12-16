/**
 * Derive the two marketplace summaries from what the package already says.
 *
 * The console asks a human to write a Chinese line and an English line, but a
 * package that ships a README has already written both — the first paragraph is
 * the pitch, and `package.json#description` is the one-liner npm shows. So the
 * select step drafts them instead of leaving two empty boxes: the draft is a
 * suggestion the page puts in only when the field is blank, never an overwrite.
 *
 * Heuristics are deliberately shallow. Getting a *usable* first pass matters
 * more than being clever: every rule here can be explained in one clause, and a
 * wrong guess costs the user one edit. Two rules earn their keep —
 *  1. scripts are separated, not mixed: a bilingual description
 *     ("English · 中文") is split on `·`/`|`/`;` so the Chinese line never
 *     starts with an English sentence and vice versa;
 *  2. a clipped English line never ends on a dangling "the"/"for".
 */

const CJK_RE = /[\u3040-\u30ff\u3400-\u9fff]/g
const LATIN_RE = /[A-Za-z]/g
const FRONTMATTER_RE = /^---\r?\n[\s\S]*?\r?\n---\r?\n/
const FENCE_RE = /```[\s\S]*?```/g
const COMMENT_RE = /<!--[\s\S]*?-->/g
/**
 * Marker `lib/inspect.js` puts in the README skeleton it writes for packages
 * that have none. Summarising that file produced a Chinese line telling the
 * user to write a line — an instruction dressed up as a pitch. A README that
 * still carries the marker is treated as having no text at all.
 */
const SKELETON_RE = /dsh-publish-console:\s*readme-skeleton/

/** Words an English line must not end on after being clipped. */
const TAIL_WORDS = /(?:\s+(?:the|a|an|and|or|of|to|in|on|for|with|by|from|its|their|as|at|that|which|who|is|are|was|were|it|this|these|those|your|our))+\s*$/i

/**
 * Share of letters that are CJK. Empty text counts as 0.
 * @param {string} text - any string.
 * @returns {number} between 0 and 1.
 */
function cjkRatio(text) {
  const cjk = (String(text).match(CJK_RE) ?? []).length
  const latin = (String(text).match(LATIN_RE) ?? []).length
  const total = cjk + latin
  return total === 0 ? 0 : cjk / total
}

/**
 * Remove the scaffolding a README uses and keep readable lines.
 * @param {string} text - raw markdown.
 * @returns {string[]} lines, blank ones preserved as paragraph separators.
 */
function readableLines(text) {
  const body = String(text ?? '')
    .replace(FRONTMATTER_RE, '')
    .replace(FENCE_RE, '')
    .replace(COMMENT_RE, '')
  const lines = []
  for (const raw of body.split(/\r?\n/)) {
    const line = raw.trim()
    if (line === '') {
      lines.push('')
      continue
    }
    if (/^#{1,6}\s/.test(line)) continue
    if (/^!\[|^\[!\[/.test(line)) continue
    if (/^<[^>]+>$/.test(line)) continue
    if (/^\|/.test(line)) continue
    lines.push(line)
  }
  return lines
}

/**
 * Strip the inline markup that would leak into a one-line description.
 * @param {string} line - one markdown line.
 * @returns {string} plain text.
 */
function plain(line) {
  return line
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * Split a paragraph into sentences, keeping the terminator.
 * @param {string} text - plain paragraph.
 * @returns {string[]} sentences.
 */
function sentences(text) {
  return String(text)
    .split(/(?<=[。！？!?])\s*/)
    .flatMap((part) => part.split(/(?<=[.!?])\s+(?=[A-Z"'(])/))
    .map((part) => part.trim())
    .filter((part) => part !== '')
}

/**
 * Split a description that may hold both languages into one script's part.
 * @param {string} text - description.
 * @param {'cjk'|'latin'} kind - which script to keep.
 * @returns {string} the best matching segment, or an empty string.
 */
function pickSegment(text, kind) {
  const segments = String(text)
    .split(/[·•|;]/)
    .map((part) => part.trim())
    .filter((part) => part !== '')
  const scored = segments
    .map((segment) => ({ segment, score: kind === 'cjk' ? cjkRatio(segment) : 1 - cjkRatio(segment) }))
    .filter((entry) => entry.score >= 0.5)
    .sort((a, b) => b.score - a.score)
  return scored.length === 0 ? '' : scored[0].segment
}

/**
 * Split readable lines into blank-line separated paragraphs.
 * @param {string[]} lines - readable lines.
 * @returns {string[]} plain paragraphs.
 */
function paragraphsOf(lines) {
  const paragraphs = []
  let current = []
  for (const line of lines) {
    if (line === '') {
      if (current.length > 0) paragraphs.push(plain(current.join(' ')))
      current = []
      continue
    }
    current.push(line)
  }
  if (current.length > 0) paragraphs.push(plain(current.join(' ')))
  return paragraphs.filter((paragraph) => paragraph !== '')
}

/**
 * First paragraph written in one script. A bilingual README usually carries the
 * pitch twice — once per language — so the two summaries must not both be read
 * from whichever paragraph happens to come first.
 * @param {string[]} paragraphs - plain paragraphs.
 * @param {'cjk'|'latin'} kind - which script to keep.
 * @returns {string} the paragraph, or an empty string.
 */
function pickParagraph(paragraphs, kind) {
  const usable = paragraphs.filter((paragraph) => paragraph.length >= 16)
  if (kind === 'cjk') return usable.find((paragraph) => cjkRatio(paragraph) >= 0.3) ?? ''
  // Pure English first; a Chinese paragraph that merely quotes one English
  // sentence still counts as the second choice.
  return (
    usable.find((paragraph) => cjkRatio(paragraph) < 0.4 && /[.!?]/.test(paragraph)) ??
    usable.find((paragraph) => cjkRatio(paragraph) < 0.75 && /[.!?]/.test(paragraph)) ??
    ''
  )
}

/**
 * First paragraph that carries a sentence rather than a list or a stub.
 * @param {string[]} lines - readable lines.
 * @returns {string} plain paragraph, or an empty string.
 */
function firstParagraph(lines) {
  const paragraphs = paragraphsOf(lines)
  return (
    paragraphs.find((paragraph) => paragraph.length >= 16 && /[。.!?！？]/.test(paragraph)) ??
    paragraphs.find((paragraph) => paragraph.length >= 16) ??
    ''
  )
}

/**
 * Cut a paragraph down to one sentence that fits a length budget.
 * @param {string} text - plain paragraph.
 * @param {number} limit - maximum characters.
 * @param {'cjk'|'latin'} [kind] - pick the first sentence of this script.
 * @returns {string} one line.
 */
function sentence(text, limit, kind) {
  const parts = sentences(text)
  const chosen =
    kind === undefined
      ? (parts[0] ?? text)
      : (parts.find((part) => (kind === 'cjk' ? cjkRatio(part) >= 0.3 : 1 - cjkRatio(part) >= 0.6)) ?? '')
  if (chosen === '') return ''
  if (chosen.length <= limit) return chosen.trim()
  const clipped = chosen.slice(0, limit)
  const lastBreak = Math.max(clipped.lastIndexOf('。'), clipped.lastIndexOf('；'), clipped.lastIndexOf(' '))
  return (lastBreak > limit * 0.6 ? clipped.slice(0, lastBreak) : clipped).trim()
}

/**
 * Make an English line obey the market rule: one line, ends with a full stop,
 * and never on a dangling article after clipping.
 * @param {string} text - candidate sentence.
 * @param {number} limit - maximum characters.
 * @returns {string} one line, or an empty string.
 */
function englishLine(text, limit) {
  const flat = String(text ?? '').replace(/\s+/g, ' ').trim()
  if (flat === '') return ''
  if (flat.length > limit - 1) {
    let out = flat.slice(0, limit - 1)
    const lastSpace = out.lastIndexOf(' ')
    if (lastSpace > limit * 0.5) out = out.slice(0, lastSpace)
    out = out.replace(/[,\s]+$/, '').replace(TAIL_WORDS, '')
    out = out.replace(/[.。!！?？,;:：、\s]+$/, '')
    return out === '' ? '' : `${out}.`
  }
  return `${flat.replace(/[.。!！?？]+$/, '')}.`
}

/**
 * Draft both summaries from a README and a manifest.
 * @param {string} readme - README.md contents, or an empty string.
 * @param {object|null} manifest - package.json.
 * @returns {{zh: string, en: string, sources: {zh: string, en: string}}} drafts.
 */
export function summarizeReadme(readme, manifest) {
  const raw = String(readme ?? '')
  const text = SKELETON_RE.test(raw) ? '' : raw
  const lines = readableLines(text)
  const paragraphs = paragraphsOf(lines)
  const paragraphZh = pickParagraph(paragraphs, 'cjk')
  const paragraphEn = pickParagraph(paragraphs, 'latin')
  const description = typeof manifest?.description === 'string' ? manifest.description.trim() : ''
  const descriptionZh = pickSegment(description, 'cjk')
  const descriptionEn = pickSegment(description, 'latin')

  let zh = ''
  let zhSource = 'none'
  const readmeZh = paragraphZh === '' ? '' : sentence(paragraphZh, 78, 'cjk')
  // A package.json description of three words ("manage skills on dsh.") is a
  // name, not a pitch; the README paragraph is the better draft when there is one.
  const thinZh = descriptionZh.length < 20
  if (descriptionZh !== '' && !(thinZh && readmeZh !== '')) {
    zh = sentence(descriptionZh, 78, 'cjk')
    if (zh !== '') zhSource = 'package.json'
  }
  if (zh === '' && readmeZh !== '') {
    zh = readmeZh
    zhSource = 'readme'
  }

  // Each language reads its own paragraph, so a README that keeps a Chinese
  // pitch and an English one — in either order — fills both fields.
  const readmeEn = paragraphEn === '' ? '' : englishLine(sentence(paragraphEn, 196, 'latin'), 198)
  const thinEn = descriptionEn.length < 30
  let en = ''
  let enSource = 'none'
  if (descriptionEn !== '' && !(thinEn && readmeEn !== '')) {
    en = englishLine(sentence(descriptionEn, 196, 'latin'), 198)
    if (en !== '') enSource = 'package.json'
  }
  if (en === '' && readmeEn !== '') {
    en = readmeEn
    enSource = 'readme'
  }

  return { zh, en, sources: { zh: zhSource, en: enSource } }
}
