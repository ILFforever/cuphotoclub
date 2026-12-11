// One page of photos that still need small copies, for the one-time run on
// /admin/small-copies. Paged by key so a paused run resumes where it stopped.
export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  const query = getQuery(event)
  const after = String(query.after || '')
  const limit = Math.min(Math.max(Number(query.limit) || 40, 1), 100)
  const items = await listMissingSmallCopies(after, limit)
  return { items, next: items.length === limit ? items[items.length - 1]!.key : null }
})
