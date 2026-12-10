function normalizeImageSrc(value: string | null | undefined): string | null {
  if (!value) return null
  const trimmed = value.trim()
  if (!trimmed) return null
  if (/^(https?:)?\/\//.test(trimmed) || trimmed.startsWith('/') || trimmed.startsWith('data:') || trimmed.startsWith('blob:')) {
    return trimmed
  }
  return `/images/${trimmed.replace(/^\/+/, '')}`
}

export interface PhotoGridImage {
  src: string
  albumId: string
  albumTitle: string
  albumCover: string
  albumDate: string
  albumDateEnd?: string
  photoCount: number
}

// The grid shows each photo through a Cloudflare resize (/cdn-cgi/image,
// width=400). The free plan allows 5,000 unique resizes a month, and sampling
// the whole library (~8k photos) used them up, after which the hero and album
// covers fell back to full-size originals too. So the grid draws from a fixed
// pool instead of everything: the cover plus the first photos of each album,
// newest albums first. The pool is the same on every request, so each photo is
// resized once a month at most.
const GRID_PHOTOS_PER_ALBUM = 30
const GRID_POOL_LIMIT = 3000

export default defineEventHandler(async (event) => {
  const query = getQuery(event)
  const count = Math.min(Math.max(Number(query.count) || 250, 1), 500)

  // Srcs only — the grid never renders an album's layout, so pulling every
  // album's full rows_json here is what used to stall this endpoint.
  const albums = await albumStore.listPhotoGrid()

  // Build enriched image entries with album association
  const pool: PhotoGridImage[] = []
  const seen = new Set<string>()

  for (const album of albums) {
    const albumCover = normalizeImageSrc(album.coverSrc) || ''
    const albumMeta = {
      albumId: album.id,
      albumTitle: album.title,
      albumCover,
      albumDate: album.date,
      albumDateEnd: album.dateEnd,
      photoCount: album.photoCount
    }

    let taken = 0
    if (albumCover && !seen.has(albumCover)) {
      seen.add(albumCover)
      pool.push({ src: albumCover, ...albumMeta })
      taken++
    }
    for (const raw of album.srcs) {
      if (taken >= GRID_PHOTOS_PER_ALBUM || pool.length >= GRID_POOL_LIMIT) break
      const src = normalizeImageSrc(raw)
      if (src && !seen.has(src)) {
        seen.add(src)
        pool.push({ src, ...albumMeta })
        taken++
      }
    }
    if (pool.length >= GRID_POOL_LIMIT) break
  }

  // Partial Fisher-Yates: only shuffle as many slots as we need to sample.
  const take = Math.min(count, pool.length)
  for (let i = 0; i < take; i++) {
    const j = i + Math.floor(Math.random() * (pool.length - i))
    ;[pool[i], pool[j]] = [pool[j]!, pool[i]!]
  }

  return { images: pool.slice(0, take) }
})
