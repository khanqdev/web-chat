import { delay, http, HttpResponse } from 'msw'

import type { Attachment, UploadPurpose } from '@/types/api'

import { BASE, error, sessionUser } from './util'

// Object storage giả: giữ file trong bộ nhớ, url là object URL (tải lại trang là mất)
type Upload = { owner: string; purpose: UploadPurpose; name: string; mimeType: string; size: number; blob?: Blob; done?: Attachment; used?: boolean }

const uploads = new Map<string, Upload>()
const BLOCKED = /\.(exe|bat|msi|apk|cmd|scr)\.*$/i

/** Lấy file để gắn vào tin/ảnh nhóm: đúng người tải, đúng mục đích, chỉ một lần */
export function takeUpload(fileId: string, userId: string, purpose: UploadPurpose): Attachment | null {
  const upload = uploads.get(fileId)
  if (!upload?.done || upload.used || upload.owner !== userId || upload.purpose !== purpose) return null
  upload.used = true
  return upload.done
}

export const uploadHandlers = [
  http.post(`${BASE}/uploads`, async ({ request }) => {
    await delay(200)
    const me = sessionUser(request)
    if (!me) return error(401, 'UNAUTHORIZED')
    const { fileName, mimeType, size, purpose } = (await request.json()) as {
      fileName: string
      mimeType: string
      size: number
      purpose: UploadPurpose
    }
    const avatar = purpose === 'group_avatar'
    if (size > (avatar ? 5 : 100) * 1024 * 1024) return error(413, 'FILE_TOO_LARGE')
    if (BLOCKED.test(fileName) || (avatar && !mimeType.startsWith('image/'))) return error(422, 'FILE_TYPE_BLOCKED')
    const fileId = crypto.randomUUID().replaceAll('-', '').slice(0, 24)
    uploads.set(fileId, { owner: me.id, purpose, name: fileName, mimeType, size })
    return HttpResponse.json(
      {
        fileId,
        uploadUrl: `${BASE}/mock-storage/${fileId}`,
        method: 'PUT',
        headers: { 'Content-Type': mimeType },
        expiresAt: new Date(Date.now() + 15 * 60_000).toISOString(),
      },
      { status: 201 },
    )
  }),

  http.put(`${BASE}/mock-storage/:id`, async ({ request, params }) => {
    const upload = uploads.get(String(params.id))
    if (!upload) return error(404, 'NOT_FOUND')
    upload.blob = await request.blob()
    // Chậm theo dung lượng để kịp thử nút Huỷ
    await delay(Math.min(500 + upload.size / 2000, 4000))
    return new HttpResponse(null, { status: 200 })
  }),

  http.post(`${BASE}/uploads/:id/complete`, async ({ request, params }) => {
    await delay(200)
    const me = sessionUser(request)
    const fileId = String(params.id)
    const upload = uploads.get(fileId)
    if (!me) return error(401, 'UNAUTHORIZED')
    if (!upload?.blob || upload.owner !== me.id) return error(422, 'UPLOAD_NOT_FOUND')
    const { name, mimeType, size, blob } = upload
    upload.done = { fileId, name, mimeType, size, url: URL.createObjectURL(blob), thumbUrl: null, width: null, height: null, durationSec: null }
    return HttpResponse.json(upload.done)
  }),
]
