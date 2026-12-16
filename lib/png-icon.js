/**
 * Tiny PNG writer for the publish console's icon fix.
 *
 * The console cannot shell out to ImageMagick or Pillow (the sandbox forbids
 * subprocesses), so the one thing it must generate itself — a 180×180 market
 * icon — is drawn here pixel by pixel and encoded with the zlib the runtime
 * already ships. No fonts, no SVG rasteriser: the mark is three shapes, which
 * is enough for a market thumbnail and honest about being generated.
 */

import { deflateSync } from 'node:zlib'

/** Default palette: the same warm paper + deep green as the console icon. */
export const ICON_COLORS = { background: [243, 241, 236], ink: [47, 93, 80] }

const CRC_TABLE = (() => {
  const table = new Int32Array(256)
  for (let index = 0; index < 256; index += 1) {
    let value = index
    for (let bit = 0; bit < 8; bit += 1) {
      value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1
    }
    table[index] = value
  }
  return table
})()

/**
 * CRC-32 of a buffer, as PNG requires.
 * @param {Buffer} buffer - bytes.
 * @returns {number} unsigned crc.
 */
function crc32(buffer) {
  let crc = -1
  for (const byte of buffer) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8)
  return (crc ^ -1) >>> 0
}

/**
 * Build one PNG chunk.
 * @param {string} type - four ASCII letters.
 * @param {Buffer} data - payload.
 * @returns {Buffer} chunk bytes.
 */
function chunk(type, data) {
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length, 0)
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(body), 0)
  return Buffer.concat([length, body, crc])
}

/**
 * Fill a rounded rectangle on an RGBA canvas.
 * @param {Buffer} canvas - raw RGBA.
 * @param {number} size - square edge.
 * @param {number} left - x of the box.
 * @param {number} top - y of the box.
 * @param {number} right - x of the far edge.
 * @param {number} bottom - y of the far edge.
 * @param {number} radius - corner radius.
 * @param {number[]} color - [r, g, b].
 * @returns {void}
 */
function roundRect(canvas, size, left, top, right, bottom, radius, color) {
  const [red, green, blue] = color
  for (let y = top; y < bottom; y += 1) {
    for (let x = left; x < right; x += 1) {
      const dx = x < left + radius ? left + radius - x : x >= right - radius ? x - (right - radius) + 1 : 0
      const dy = y < top + radius ? top + radius - y : y >= bottom - radius ? y - (bottom - radius) + 1 : 0
      if (dx * dx + dy * dy > radius * radius) continue
      const offset = (y * size + x) * 4
      canvas[offset] = red
      canvas[offset + 1] = green
      canvas[offset + 2] = blue
      canvas[offset + 3] = 255
    }
  }
}

/**
 * Fill a triangle given three vertices (any winding).
 * @param {Buffer} canvas - raw RGBA.
 * @param {number} size - square edge.
 * @param {number[]} a - [x, y].
 * @param {number[]} b - [x, y].
 * @param {number[]} c - [x, y].
 * @param {number[]} color - [r, g, b].
 * @returns {void}
 */
function triangle(canvas, size, a, b, c, color) {
  const [red, green, blue] = color
  const minX = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0])))
  const maxX = Math.min(size - 1, Math.ceil(Math.max(a[0], b[0], c[0])))
  const minY = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1])))
  const maxY = Math.min(size - 1, Math.ceil(Math.max(a[1], b[1], c[1])))
  const sign = (p1, p2, p3) => (p1[0] - p3[0]) * (p2[1] - p3[1]) - (p2[0] - p3[0]) * (p1[1] - p3[1])
  for (let y = minY; y <= maxY; y += 1) {
    for (let x = minX; x <= maxX; x += 1) {
      const p = [x + 0.5, y + 0.5]
      const d1 = sign(p, a, b)
      const d2 = sign(p, b, c)
      const d3 = sign(p, c, a)
      const hasNeg = d1 < 0 || d2 < 0 || d3 < 0
      const hasPos = d1 > 0 || d2 > 0 || d3 > 0
      if (hasNeg && hasPos) continue
      const offset = (y * size + x) * 4
      canvas[offset] = red
      canvas[offset + 1] = green
      canvas[offset + 2] = blue
      canvas[offset + 3] = 255
    }
  }
}

/**
 * Render the generated icon.
 * @param {number} size - square edge, defaults to 180.
 * @param {object} colors - {background, ink} as [r,g,b] triplets.
 * @returns {Buffer} PNG bytes.
 */
export function makeIconPng(size = 180, colors = ICON_COLORS) {
  const canvas = Buffer.alloc(size * size * 4, 0)
  const scale = size / 180
  const px = (value) => Math.round(value * scale)
  roundRect(canvas, size, 0, 0, size, size, px(40), colors.background)
  roundRect(canvas, size, px(84), px(78), px(96), px(124), px(4), colors.ink)
  triangle(canvas, size, [px(58), px(80)], [px(122), px(80)], [px(90), px(38)], colors.ink)
  roundRect(canvas, size, px(56), px(128), px(124), px(140), px(6), colors.ink)

  const header = Buffer.alloc(13)
  header.writeUInt32BE(size, 0)
  header.writeUInt32BE(size, 4)
  header[8] = 8
  header[9] = 6
  header[10] = 0
  header[11] = 0
  header[12] = 0

  const raw = Buffer.alloc((size * 4 + 1) * size)
  for (let y = 0; y < size; y += 1) {
    raw[y * (size * 4 + 1)] = 0
    canvas.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4)
  }

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

/**
 * Pull the first two hex colours out of an SVG, so a generated PNG keeps the
 * package's own palette when it has one.
 * @param {string} svg - SVG source.
 * @returns {{background: number[], ink: number[]}} colours (falls back to defaults).
 */
export function colorsFromSvg(svg) {
  const found = [...String(svg).matchAll(/#([0-9a-fA-F]{6})\b/g)].map((match) => [
    parseInt(match[1].slice(0, 2), 16),
    parseInt(match[1].slice(2, 4), 16),
    parseInt(match[1].slice(4, 6), 16),
  ])
  if (found.length === 0) return { ...ICON_COLORS }
  const background = found[0]
  const ink = found[1] ?? ICON_COLORS.ink
  return { background, ink }
}
