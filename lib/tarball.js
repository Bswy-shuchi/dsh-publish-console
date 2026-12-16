/**
 * Minimal npm-compatible tarball writer.
 *
 * npm wants a gzipped ustar archive whose entries all live under "package/".
 * We only need this for small text/icon files, so the writer stays tiny:
 * 512-byte headers, 512-byte padding, two zero blocks at the end, gzip last.
 */

import { gzipSync } from 'node:zlib'

const BLOCK = 512

function octal(value, width) {
  const text = Math.max(0, Math.floor(value)).toString(8)
  const body = text.length >= width ? text.slice(-width + 1) : text
  return `${'0'.repeat(width - 1 - body.length)}${body}\0`
}

function header(name, size, mtime) {
  const buf = Buffer.alloc(BLOCK, 0)
  buf.write(name.slice(0, 100), 0, 'utf8')
  buf.write(octal(0o644, 8), 100, 'utf8')
  buf.write(octal(0, 8), 108, 'utf8')
  buf.write(octal(0, 8), 116, 'utf8')
  buf.write(octal(size, 12), 124, 'utf8')
  buf.write(octal(mtime, 12), 136, 'utf8')
  buf.write(' '.repeat(8), 148, 'utf8')
  buf.write('0', 156, 'utf8')
  buf.write('ustar', 257, 'utf8')
  buf.write('00', 263, 'utf8')
  buf.write('root', 265, 'utf8')
  buf.write('root', 297, 'utf8')
  let sum = 0
  for (const byte of buf) sum += byte
  buf.write(`${sum.toString(8).padStart(6, '0')}\0 `, 148, 'utf8')
  return buf
}

/**
 * @param {Array<{path: string, data: Buffer | string}>} entries
 * @param {{ prefix?: string, mtime?: Date }} [options]
 * @returns {Buffer} gzipped tarball
 */
export function makeTarball(entries, options = {}) {
  const prefix = options.prefix ?? 'package/'
  const mtime = Math.floor((options.mtime ?? new Date()).getTime() / 1000)
  const parts = []
  for (const entry of entries) {
    const data = Buffer.isBuffer(entry.data) ? entry.data : Buffer.from(entry.data, 'utf8')
    const name = `${prefix}${entry.path.replace(/\\/g, '/')}`
    parts.push(header(name, data.length, mtime), data, Buffer.alloc((BLOCK - (data.length % BLOCK)) % BLOCK, 0))
  }
  parts.push(Buffer.alloc(BLOCK * 2, 0))
  return gzipSync(Buffer.concat(parts), { level: 9 })
}
