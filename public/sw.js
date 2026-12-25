// Service worker của web push (M6-01). Đăng ký với scope /push/ để không thay thế mockServiceWorker ở scope "/".

const TEXT = {
  vi: { image: '[Ảnh]', file: '[File]', fallback: 'Tin nhắn mới' },
  en: { image: '[Photo]', file: '[File]', fallback: 'New message' },
}

// id chỉ gồm chữ, số, "_" và "-": đường dẫn mở ra luôn nằm trong app, không lấy URL nào từ payload
const conversationId = (value) => (typeof value === 'string' && /^[\w-]+$/.test(value) ? value : null)

self.addEventListener('install', () => self.skipWaiting())

self.addEventListener('push', (event) => {
  let data = {}
  try {
    data = event.data.json() ?? {}
  } catch {
    // payload hỏng vẫn phải hiện thông báo (userVisibleOnly)
  }
  const text = TEXT[self.navigator.language.startsWith('vi') ? 'vi' : 'en']
  const id = conversationId(data.conversationId)
  const body = [text[data.messageType], data.body].filter(Boolean).join(' ')
  event.waitUntil(
    self.registration.showNotification(data.title || 'Web Chat', {
      body: body || text.fallback,
      icon: '/favicon.svg',
      data: { conversationId: id },
      ...(id ? { tag: id, renotify: true } : {}),
    }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const id = conversationId(event.notification.data?.conversationId)
  const path = id ? `/c/${id}` : '/'
  event.waitUntil(
    (async () => {
      // Chỉ trả về cửa sổ cùng origin
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      const target = windows.find((w) => new URL(w.url).pathname === path) ?? windows[0]
      if (!target) return self.clients.openWindow(path)
      // Cửa sổ không do worker này điều khiển nên không navigate() được: nhắn để app tự chuyển trang
      if (id) target.postMessage({ type: 'open-conversation', conversationId: id })
      return target.focus()
    })(),
  )
})
