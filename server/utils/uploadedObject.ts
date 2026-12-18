// Read one browser-uploaded object back, with its custom metadata.
//
// The complete endpoints used blob.list({ prefix: key }) for this, but since
// the site moved to the Oracle server, hub:blob runs the S3 driver there, and
// S3's ListObjectsV2 never returns user metadata: every object came back with
// customMetadata {}, so every hash check failed ("ไฟล์ไม่ตรงกับข้อมูลที่ส่งมา")
// and the just-uploaded photo was deleted. head() reads the x-amz-meta-*
// headers on the S3 driver and the R2 binding alike.
export async function headUploadedObject(key: string) {
  try {
    return await blob.head(key)
  } catch (error) {
    if ((error as { statusCode?: number } | null)?.statusCode === 404) return null
    throw error
  }
}
