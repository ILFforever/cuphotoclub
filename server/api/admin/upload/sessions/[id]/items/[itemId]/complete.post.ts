export default defineEventHandler(async (event) => {
  const actor = await requireAdmin(event)
  const id = getRouterParam(event, 'id') || ''
  const itemId = decodeUploadItemId(getRouterParam(event, 'itemId') || '')
  const session = await getUploadSession(id)

  if (!session) throw createError({ statusCode: 404, message: 'Upload session not found.' })
  if (session.kind !== 'admin' || session.actorId !== actor.id) {
    throw createError({ statusCode: 403, message: 'This upload session belongs to another admin.' })
  }

  const item = session.items.find(entry => entry.id === itemId)
  if (!item) throw createError({ statusCode: 404, message: 'Upload item not found.' })
  if (item.status === 'exists' || item.status === 'uploaded') {
    return { key: item.key, status: item.status, duplicate: item.status === 'exists' }
  }

  const uploaded = await headUploadedObject(item.key)
  if (!uploaded) {
    item.status = 'failed'
    item.error = 'Direct upload did not create the expected R2 object.'
    await saveUploadSessionItem(session, item)
    throw createError({ statusCode: 409, message: item.error })
  }
  if (!uploaded.contentType?.startsWith('image/')) {
    await deleteR2Object(item.key).catch(() => {})
    item.status = 'failed'
    item.error = 'Uploaded object is not an image.'
    await saveUploadSessionItem(session, item)
    throw createError({ statusCode: 400, message: item.error })
  }
  if ((uploaded.size || 0) > MAX_UPLOAD_BYTES) {
    await deleteR2Object(item.key).catch(() => {})
    item.status = 'failed'
    item.error = 'Uploaded object is too large.'
    await saveUploadSessionItem(session, item)
    throw createError({ statusCode: 413, message: item.error })
  }
  if (uploaded.customMetadata?.hash !== item.hash) {
    await deleteR2Object(item.key).catch(() => {})
    item.status = 'failed'
    item.error = 'Uploaded object hash metadata did not match the manifest.'
    await saveUploadSessionItem(session, item)
    throw createError({ statusCode: 400, message: item.error })
  }

  // The browser uploaded straight to R2, so this is where the object gets
  // indexed (see server/utils/r2Objects.ts).
  await recordR2Objects([uploaded])

  item.status = 'uploaded'
  item.error = undefined
  await saveUploadSessionItem(session, item)

  await recordAdminAudit(actor, {
    action: 'create',
    entityType: 'media',
    entityId: item.key,
    entityTitle: item.name,
    metadata: {
      prefix: session.prefix,
      contentType: uploaded.contentType || item.type,
      size: uploaded.size || item.size,
      sessionId: session.id,
      itemId: item.id,
      direct: true
    }
  })

  invalidateR2Inventory()
  return { key: item.key, status: item.status }
})
