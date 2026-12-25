// Tải file thẳng lên object storage: xin URL -> PUT -> complete (contract mục 2.6)
import { ApiError, http } from '@/lib/http'
import type { Attachment, UploadPurpose, UploadTicket } from '@/types/api'

import { isImage, MAX_AVATAR_SIZE, MAX_FILE_SIZE } from './logic'

const MAX_EDGE = 2048

/** Thu nhỏ ảnh quá lớn trước khi gửi; gif giữ nguyên để không mất chuyển động */
async function downscale(file: File): Promise<Blob> {
  if (!isImage(file) || file.type === 'image/gif') return file
  try {
    const bitmap = await createImageBitmap(file)
    const scale = MAX_EDGE / Math.max(bitmap.width, bitmap.height)
    if (scale >= 1) return file
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(bitmap.width * scale)
    canvas.height = Math.round(bitmap.height * scale)
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    bitmap.close()
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, file.type, 0.9))
    // Trình duyệt không xuất được đúng loại (vd. webp) thì gửi ảnh gốc
    return blob?.type === file.type ? blob : file
  } catch {
    return file
  }
}

// XHR vì fetch không báo tiến trình tải lên
function put(ticket: UploadTicket, body: Blob, signal?: AbortSignal, onProgress?: (fraction: number) => void) {
  return new Promise<void>((resolve, reject) => {
    signal?.throwIfAborted()
    const xhr = new XMLHttpRequest()
    xhr.open('PUT', ticket.uploadUrl)
    for (const [name, value] of Object.entries(ticket.headers)) xhr.setRequestHeader(name, value)
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress?.(e.loaded / e.total)
    xhr.onload = () => (xhr.status < 300 ? resolve() : reject(new ApiError(xhr.status, 'INTERNAL_ERROR')))
    xhr.onerror = () => reject(new ApiError(0, 'NETWORK_ERROR'))
    xhr.onabort = () => reject(new DOMException('Aborted', 'AbortError'))
    signal?.addEventListener('abort', () => xhr.abort())
    xhr.send(body)
  })
}

/** API giới hạn 60 request/phút mỗi IP, mỗi file tốn 2 request: gặp 429 thì chờ đúng Retry-After rồi gọi lại */
async function api<T>(path: string, options: Parameters<typeof http>[1] & { signal?: AbortSignal }): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await http<T>(path, options)
    } catch (error) {
      if (!(error instanceof ApiError && error.status === 429) || attempt >= 5) throw error
      await sleep((Number(error.details.retryAfterSec) || 5) * 1000, options.signal)
    }
  }
}

const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    signal?.throwIfAborted()
    const timer = setTimeout(resolve, ms)
    signal?.addEventListener('abort', () => {
      clearTimeout(timer)
      reject(new DOMException('Aborted', 'AbortError'))
    })
  })

export async function uploadFile(
  file: File,
  purpose: UploadPurpose,
  signal?: AbortSignal,
  onProgress?: (fraction: number) => void,
): Promise<Attachment> {
  const body = await downscale(file)
  if (body.size > (purpose === 'group_avatar' ? MAX_AVATAR_SIZE : MAX_FILE_SIZE)) throw new ApiError(413, 'FILE_TOO_LARGE')
  const ticket = await api<UploadTicket>('/uploads', {
    method: 'POST',
    body: { fileName: file.name, mimeType: file.type || 'application/octet-stream', size: body.size, purpose },
    signal,
  })
  await put(ticket, body, signal, onProgress)
  return api<Attachment>(`/uploads/${ticket.fileId}/complete`, { method: 'POST', signal })
}
