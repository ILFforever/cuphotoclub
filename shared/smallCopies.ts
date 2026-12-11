// Small copies: stored, downsized WebP versions of a photo for surfaces that
// only ever show it small (the home grid, album grid cells, filmstrips). The
// original stays untouched at its own key and is still what every full-size
// view, lightbox and download uses.
//
// A copy lives at thumbs/w<width>/<original key>, so it can be found from the
// original's key alone, with no lookup. Copies are made in the browser (on
// upload, and by the one-time run on /admin/small-copies) because Workers
// cannot resize images and Cloudflare's transform service has a monthly quota.
import { isPrivateR2Key } from './r2Prefixes'

export const SMALL_COPY_PREFIX = 'thumbs/'
export const SMALL_COPY_WIDTHS = [400, 800] as const
export type SmallCopyWidth = typeof SMALL_COPY_WIDTHS[number]

// Content types a copy is made for. GIF is left out so an animation is never
// shown frozen, SVG because it is already resolution-free.
export const SMALL_COPY_SOURCE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/avif'] as const

export function isSmallCopyKey(key: string): boolean {
  return key.replace(/^\/+/, '').startsWith(SMALL_COPY_PREFIX)
}

export function isSmallCopyWidth(value: number): value is SmallCopyWidth {
  return (SMALL_COPY_WIDTHS as readonly number[]).includes(value)
}

// Whether an original key may have small copies at all. Private keys never get
// one: a copy under thumbs/ would sit outside the private prefix and be public.
export function canHaveSmallCopy(key: string): boolean {
  const clean = key.replace(/^\/+/, '')
  return !!clean && !isSmallCopyKey(clean) && !isPrivateR2Key(clean) && !/\.(gif|svg)$/i.test(clean)
}

export function smallCopyKey(key: string, width: SmallCopyWidth): string {
  return `${SMALL_COPY_PREFIX}w${width}/${key.replace(/^\/+/, '')}`
}

// For a thumbs/w<width>/<key> path, the original key and width; null otherwise.
export function parseSmallCopyKey(key: string): { width: SmallCopyWidth, original: string } | null {
  const match = /^thumbs\/w(\d+)\/(.+)$/.exec(key.replace(/^\/+/, ''))
  if (!match) return null
  const width = Number(match[1])
  if (!isSmallCopyWidth(width)) return null
  return { width, original: match[2]! }
}

// /images/<key> → /images/thumbs/w<width>/<key>. Anything else (an external
// URL, a private key, an existing copy) comes back unchanged.
export function smallCopySrc(src: string, width: SmallCopyWidth): string {
  if (!src.startsWith('/images/')) return src
  const key = src.slice('/images/'.length)
  return canHaveSmallCopy(safeDecode(key)) ? `/images/${SMALL_COPY_PREFIX}w${width}/${key}` : src
}

function safeDecode(value: string) {
  try {
    return decodeURIComponent(value)
  }
  catch {
    return value
  }
}

export function smallCopySrcset(src: string): string | undefined {
  if (!src.startsWith('/images/')) return undefined
  if (smallCopySrc(src, SMALL_COPY_WIDTHS[0]) === src) return undefined
  return SMALL_COPY_WIDTHS.map(width => `${smallCopySrc(src, width)} ${width}w`).join(', ')
}
