export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  const [indexReady, status] = await Promise.all([r2IndexReady(), smallCopyStatus()])
  return { indexReady, ...status }
})
