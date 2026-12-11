// Browser side of shared/smallCopies.ts: makes a photo's small copies from its
// bytes and stores them through PUT /api/admin/small-copies.
//
// A copy's width label is its SHORT side, not its width: a w400 copy of a
// landscape photo is 600×400, of a portrait 400×600. Grid cells crop photos to
// squares and the contact sheet sets a row height, so the short side is what
// has to cover the cell. Labelling by width would leave landscape photos soft.
import { SMALL_COPY_WIDTHS, canHaveSmallCopy, type SmallCopyWidth } from '~~/shared/smallCopies'

// Tuned for small display: visually the same as the original at grid size.
const COPY_QUALITY = 0.82

let webpProbe: Promise<boolean> | null = null
function canEncodeWebp() {
  if (!webpProbe) {
    webpProbe = new Promise<boolean>((resolve) => {
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = 1
      canvas.toBlob(blob => resolve(blob?.type === 'image/webp'), 'image/webp', 0.9)
    })
  }
  return webpProbe
}

function scaledSize(width: number, height: number, shortSide: number) {
  const short = Math.min(width, height)
  if (short <= shortSide) return { width, height }
  const scale = shortSide / short
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) }
}

// Halving in steps before the last resize keeps fine detail (hair, leaves,
// text) from aliasing, which a single large downscale does in most browsers.
function drawScaled(source: CanvasImageSource, sourceWidth: number, sourceHeight: number, width: number, height: number) {
  let current: CanvasImageSource = source
  let curW = sourceWidth
  let curH = sourceHeight
  while (curW / 2 >= width * 1.5 && curH / 2 >= height * 1.5) {
    const step = document.createElement('canvas')
    step.width = Math.round(curW / 2)
    step.height = Math.round(curH / 2)
    const ctx = step.getContext('2d')!
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(current, 0, 0, step.width, step.height)
    current = step
    curW = step.width
    curH = step.height
  }
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')!
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(current, 0, 0, width, height)
  return canvas
}

function encode(canvas: HTMLCanvasElement, type: string) {
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Could not encode the small copy.')), type, COPY_QUALITY))
}

export async function makeSmallCopies(source: Blob): Promise<Array<{ width: SmallCopyWidth, blob: Blob }>> {
  const type = (await canEncodeWebp()) ? 'image/webp' : 'image/jpeg'
  const bitmap = await createImageBitmap(source)
  try {
    const copies: Array<{ width: SmallCopyWidth, blob: Blob }> = []
    // Largest first; each smaller copy is made from the one before it.
    let from: CanvasImageSource = bitmap
    let fromW = bitmap.width
    let fromH = bitmap.height
    for (const width of [...SMALL_COPY_WIDTHS].sort((a, b) => b - a)) {
      const size = scaledSize(fromW, fromH, width)
      const canvas = drawScaled(from, fromW, fromH, size.width, size.height)
      if (type === 'image/jpeg') {
        // JPEG has no transparency; put a PNG's clear areas on white, not black.
        const ctx = canvas.getContext('2d')!
        ctx.globalCompositeOperation = 'destination-over'
        ctx.fillStyle = '#fff'
        ctx.fillRect(0, 0, canvas.width, canvas.height)
      }
      copies.push({ width, blob: await encode(canvas, type) })
      from = canvas
      fromW = canvas.width
      fromH = canvas.height
    }
    return copies
  }
  finally {
    bitmap.close()
  }
}

// Makes and stores both copies of one photo. Throws on failure; callers that
// must not fail (the uploader) catch it, and the one-time run retries later.
export async function storeSmallCopies(key: string, source: Blob, signal?: AbortSignal) {
  if (!canHaveSmallCopy(key)) return 0
  const copies = await makeSmallCopies(source)
  let bytes = 0
  for (const copy of copies) {
    await $fetch('/api/admin/small-copies', {
      method: 'PUT',
      query: { key, w: copy.width },
      body: copy.blob,
      headers: { 'content-type': copy.blob.type },
      signal
    })
    bytes += copy.blob.size
  }
  return bytes
}
