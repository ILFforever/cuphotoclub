import { eq } from 'drizzle-orm'
import { canHaveSmallCopy, isSmallCopyWidth, smallCopyKey } from '~~/shared/smallCopies'

// Stores one small copy of a photo. The browser makes the copy (on upload, or
// in the one-time run on /admin/small-copies) and sends it here; copies are a
// few dozen KB, so they come through the Worker instead of a presigned PUT.
// Query: key=<original R2 key>&w=<400|800>. Body: the WebP or JPEG bytes.
const MAX_COPY_BYTES = 1_000_000

export default defineEventHandler(async (event) => {
  await requireAdmin(event)

  const query = getQuery(event)
  const key = normalizeR2Key(String(query.key || ''))
  const width = Number(query.w)
  if (!key || !canHaveSmallCopy(key)) throw createError({ statusCode: 400, message: 'This photo cannot have a small copy.' })
  if (!isSmallCopyWidth(width)) throw createError({ statusCode: 400, message: 'Unknown copy width.' })

  const body = await readRawBody(event, false)
  if (!body?.length) throw createError({ statusCode: 400, message: 'Empty copy.' })
  if (body.length > MAX_COPY_BYTES) throw createError({ statusCode: 413, message: 'Copy is too large.' })

  const bytes = new Uint8Array(body.buffer, body.byteOffset, body.length)
  const contentType = sniffCopyType(bytes)
  if (!contentType) throw createError({ statusCode: 415, message: 'A copy must be WebP or JPEG.' })

  // The original has to exist: a copy is never stored for a key nobody uploaded.
  const indexed = await db.select({ key: schema.r2Objects.key })
    .from(schema.r2Objects)
    .where(eq(schema.r2Objects.key, key))
    .limit(1)
  if (!indexed.length && !(await blob.head(key).catch(() => null))) {
    throw createError({ statusCode: 404, message: 'Original photo not found.' })
  }

  const copyKey = smallCopyKey(key, width)
  await putR2Object(copyKey, bytes, { contentType })
  return { key: copyKey, size: bytes.length }
})

function sniffCopyType(bytes: Uint8Array): string | null {
  const ascii = (start: number, end: number) => String.fromCharCode(...bytes.subarray(start, end))
  if (bytes.length > 12 && ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'image/webp'
  if (bytes.length > 3 && bytes[0] === 0xFF && bytes[1] === 0xD8 && bytes[2] === 0xFF) return 'image/jpeg'
  return null
}
