import { sql } from 'drizzle-orm'
import {
  SMALL_COPY_PREFIX,
  SMALL_COPY_SOURCE_TYPES,
  SMALL_COPY_WIDTHS,
  canHaveSmallCopy,
  smallCopyKey
} from '~~/shared/smallCopies'

// Server side of shared/smallCopies.ts: which originals still need copies, and
// removing an original's copies when the original is deleted for good.

const SOURCE_TYPES_SQL = sql.join(SMALL_COPY_SOURCE_TYPES.map(type => sql`${type}`), sql`, `)

// Album photos are the only ones shown through small copies: album cells,
// filmstrips and the home grid all draw from albums. Everything else in the
// bucket (unused uploads, hero and member images) never needs one, so the
// one-time run skips it. Srcs are stored as /images/<key> or a bare key.
function albumSrcToKeySql(src: ReturnType<typeof sql>) {
  return sql`
    CASE
      WHEN trim(${src}) LIKE '/images/%' THEN substr(trim(${src}), 9)
      WHEN trim(${src}) NOT LIKE '/%' AND trim(${src}) NOT LIKE '%:%' THEN trim(${src})
    END
  `
}

function albumPhotoKeysSql() {
  const cellSrc = sql`c.value ->> '$.src'`
  return sql`
    SELECT ${albumSrcToKeySql(cellSrc)} AS key
    FROM content_albums AS a,
         json_each(a.rows_json) AS r,
         json_each(r.value -> '$.cells') AS c
    WHERE c.value ->> '$.type' = 'image'
    UNION
    SELECT ${albumSrcToKeySql(sql`a.cover_src`)} FROM content_albums AS a
    UNION
    SELECT ${albumSrcToKeySql(sql`a.auto_cover_src`)} FROM content_albums AS a
  `
}

// Originals that get copies: album photos of a type we resize, outside thumbs/
// and the private prefix, and not in the trash.
function eligibleOriginalsWhere() {
  return sql`
    o.content_type IN (${SOURCE_TYPES_SQL})
    AND o.object_key NOT LIKE ${`${SMALL_COPY_PREFIX}%`}
    AND o.object_key NOT LIKE 'contributions/%'
    AND o.object_key NOT IN (SELECT object_key FROM r2_trash)
    AND o.object_key IN (${albumPhotoKeysSql()})
  `
}

function missingAnyCopySql() {
  return sql.join(SMALL_COPY_WIDTHS.map(width => sql`
    NOT EXISTS (SELECT 1 FROM r2_objects t WHERE t.object_key = ${`${SMALL_COPY_PREFIX}w${width}/`} || o.object_key)
  `), sql` OR `)
}

export async function smallCopyStatus() {
  const rows = await db.all<{ total: number, missing: number }>(sql`
    SELECT
      count(*) AS total,
      coalesce(sum(CASE WHEN ${missingAnyCopySql()} THEN 1 ELSE 0 END), 0) AS missing
    FROM r2_objects o
    WHERE ${eligibleOriginalsWhere()}
  `)
  const copies = await db.all<{ bytes: number, count: number }>(sql`
    SELECT coalesce(sum(size), 0) AS bytes, count(*) AS count
    FROM r2_objects
    WHERE object_key >= ${SMALL_COPY_PREFIX} AND object_key < 'thumbs0'
  `)
  const total = Number(rows[0]?.total ?? 0)
  const missing = Number(rows[0]?.missing ?? 0)
  return {
    total,
    missing,
    done: total - missing,
    copyBytes: Number(copies[0]?.bytes ?? 0),
    copyCount: Number(copies[0]?.count ?? 0)
  }
}

// One page of originals that lack at least one copy, in key order. `after` is
// the last key of the previous page, so a run can stop and pick up again.
export async function listMissingSmallCopies(after: string, limit: number) {
  const rows = await db.all<{ key: string, contentType: string, size: number }>(sql`
    SELECT o.object_key AS key, o.content_type AS contentType, o.size AS size
    FROM r2_objects o
    WHERE ${eligibleOriginalsWhere()}
      AND o.object_key > ${after}
      AND (${missingAnyCopySql()})
    ORDER BY o.object_key
    LIMIT ${limit}
  `)
  return rows.map(row => ({ key: row.key, contentType: row.contentType, size: Number(row.size) }))
}

// Deletes the small copies of these originals, if any were made. Used wherever
// an original is deleted for good, so copies don't outlive the photo.
export async function deleteSmallCopies(originalKeys: string[]) {
  const candidates = [...new Set(originalKeys
    .map(key => normalizeR2Key(key))
    .filter((key): key is string => !!key && canHaveSmallCopy(key))
    .flatMap(key => SMALL_COPY_WIDTHS.map(width => smallCopyKey(key, width))))]
  if (!candidates.length) return

  const existing: string[] = []
  for (let i = 0; i < candidates.length; i += 200) {
    const batch = candidates.slice(i, i + 200)
    const rows = await db.all<{ key: string }>(sql`
      SELECT object_key AS key FROM r2_objects
      WHERE object_key IN (SELECT value FROM json_each(${JSON.stringify(batch)}))
    `)
    existing.push(...rows.map(row => row.key))
  }
  if (!existing.length) return

  // One R2 call per 1,000 keys. This is deleteR2Object's job done in bulk: the
  // delete and the index update stay together (see server/utils/r2Objects.ts).
  for (let i = 0; i < existing.length; i += 1000) {
    const batch = existing.slice(i, i + 1000)
    await blob.delete(batch)
    await forgetR2Objects(batch)
  }
}
