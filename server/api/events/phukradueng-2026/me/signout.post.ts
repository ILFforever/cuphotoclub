export default defineEventHandler(async (event) => {
  setHeader(event, 'cache-control', 'private, no-store')
  await campSignOut(event)
  return { ok: true }
})
