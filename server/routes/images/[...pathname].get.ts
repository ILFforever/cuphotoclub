import type { H3Event } from 'h3'
import { isPrivateR2Key } from '~~/shared/r2Prefixes'
import { isSmallCopyKey, parseSmallCopyKey } from '~~/shared/smallCopies'

// The private-prefix gate is a string comparison rather than a per-request
// lookup — which matters, because this route is immutable-cached at the edge and
// an auth *branch* here could hand out something already cached.

// Serves blobs from R2 (view-only). Public URL: /images/<r2Key>
export default defineEventHandler(async (event) => {
  const pathname = getRouterParam(event, 'pathname')
  if (!pathname) throw createError({ statusCode: 400, message: 'ไม่พบรูปภาพ' })

  // Same 404 as a missing object: no hint that the key exists. Contributors see
  // their own photos via /api/contribute/[token]/preview/[id], admins via the
  // pool's own preview route or /api/admin/r2-images/preview.
  if (isPrivateR2Key(pathname)) {
    throw createError({ statusCode: 404, message: 'ไม่พบรูปภาพ' })
  }

  // A small copy (shared/smallCopies.ts) is public exactly when its original
  // is. Until one exists, the original is served in its place.
  let fallbackKey: string | undefined
  if (isSmallCopyKey(decodeURIComponent(pathname))) {
    const copy = parseSmallCopyKey(decodeURIComponent(pathname))
    if (!copy || isPrivateR2Key(copy.original)) {
      throw createError({ statusCode: 404, message: 'ไม่พบรูปภาพ' })
    }
    fallbackKey = copy.original
  }

  setHeader(event, 'Cache-Control', 'public, max-age=31536000, immutable')

  // On Cloudflare, stream straight from the R2 binding and keep a copy in the
  // edge cache. blob.serve() reads the whole file into Worker memory and makes
  // a second R2 call for its metadata. With full-size photos and a page of
  // them loading at once, that buffering is what pushes an isolate past its
  // memory limit (Error 1102). Pages Function responses aren't cached by
  // Cloudflare on their own, so without the Cache API every view of every
  // photo was a fresh R2 read.
  const served = await serveFromR2(event, pathname, fallbackKey)
  if (served) return served

  if (shouldProxyRemoteImages()) {
    const remoteOrigin = getRemoteImageOrigin()
    if (remoteOrigin) {
      const response = await fetchRemoteImage(event, remoteOrigin, pathname)
      if (response) return response
    }
  }

  if (fallbackKey && !(await blob.head(decodeURIComponent(pathname)).catch(() => null))) {
    setHeader(event, 'Cache-Control', 'public, max-age=300')
    return blob.serve(event, fallbackKey)
  }
  return blob.serve(event, pathname)
})

function shouldProxyRemoteImages() {
  return process.env.NODE_ENV !== 'production' && realDataOnly()
}

function getRemoteImageOrigin() {
  const siteUrl = useRuntimeConfig().public.siteUrl
  if (typeof siteUrl !== 'string' || !siteUrl) return null

  try {
    const url = new URL(siteUrl)
    if (['localhost', '127.0.0.1', '0.0.0.0'].includes(url.hostname)) return null
    return url.origin
  }
  catch {
    return null
  }
}

async function fetchRemoteImage(event: H3Event, origin: string, pathname: string) {
  const remotePath = pathname.split('/').map(segment => encodeURIComponent(segment)).join('/')
  const remoteUrl = `${origin}/images/${remotePath}`

  try {
    const response = await fetch(remoteUrl, {
      headers: {
        accept: getHeader(event, 'accept') || '*/*'
      }
    })

    if (!response.ok || !response.body) return null

    const headers = new Headers(response.headers)
    headers.delete('connection')
    headers.delete('content-encoding')
    headers.delete('content-length')
    headers.delete('transfer-encoding')
    headers.set('cache-control', 'public, max-age=31536000, immutable')

    return new Response(response.body, {
      status: response.status,
      headers
    })
  }
  catch {
    return null
  }
}

interface R2ObjectBodyLike {
  body: ReadableStream
  size: number
  httpEtag: string
  writeHttpMetadata(headers: Headers): void
}
interface R2BucketLike {
  get(key: string): Promise<R2ObjectBodyLike | null>
}
interface CacheLike {
  match(request: Request): Promise<Response | undefined>
  put(request: Request, response: Response): Promise<void>
}

async function serveFromR2(event: H3Event, pathname: string, fallbackKey?: string): Promise<Response | null> {
  const bucket = (event.context.cloudflare?.env as { BLOB?: R2BucketLike } | undefined)?.BLOB
  if (!bucket) return null

  // caches.default exists on the custom domain; on *.pages.dev it's a no-op.
  const cache = (globalThis as { caches?: { default?: CacheLike } }).caches?.default
  const url = getRequestURL(event)
  const cacheKey = new Request(`${url.origin}${url.pathname}`, { method: 'GET' })

  if (cache) {
    const hit = await cache.match(cacheKey).catch(() => undefined)
    if (hit) return hit
  }

  let object = await bucket.get(decodeURIComponent(pathname))
  let isFallback = false
  if (!object && fallbackKey) {
    object = await bucket.get(fallbackKey)
    isFallback = true
  }
  if (!object) throw createError({ statusCode: 404, message: 'ไม่พบรูปภาพ' })

  const headers = new Headers()
  object.writeHttpMetadata(headers)
  if (!headers.has('content-type')) headers.set('content-type', contentTypeFor(isFallback ? fallbackKey! : pathname))
  headers.set('content-length', String(object.size))
  headers.set('etag', object.httpEtag)
  // A stand-in original is cached briefly and kept out of the edge cache, so
  // the copy shows up once it has been made.
  headers.set('cache-control', isFallback ? 'public, max-age=300' : 'public, max-age=31536000, immutable')
  headers.set('x-content-type-options', 'nosniff')

  const response = new Response(object.body, { headers })
  if (cache && !isFallback) {
    event.waitUntil(cache.put(cacheKey, response.clone()).catch(() => undefined))
  }
  return response
}

const CONTENT_TYPES: Record<string, string> = {
  webp: 'image/webp',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  gif: 'image/gif',
  avif: 'image/avif',
  svg: 'image/svg+xml'
}

function contentTypeFor(pathname: string) {
  const ext = pathname.split('.').pop()?.toLowerCase() || ''
  return CONTENT_TYPES[ext] || 'application/octet-stream'
}
