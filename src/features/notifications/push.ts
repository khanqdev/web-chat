import { http } from '@/lib/http'
import { useSession } from '@/stores/session'

// Scope riêng: mockServiceWorker.js đã giữ scope "/"
const SCOPE = '/push/'
// Người dùng đã bật thông báo trên trình duyệt này
const OWNER_KEY = 'push-owner'

export const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window

function owner(value?: string | null) {
  try {
    if (value) localStorage.setItem(OWNER_KEY, value)
    else if (value === null) localStorage.removeItem(OWNER_KEY)
    return localStorage.getItem(OWNER_KEY)
  } catch {
    return null
  }
}

async function registration() {
  const reg = await navigator.serviceWorker.register('/sw.js', { scope: SCOPE })
  const worker = reg.installing ?? reg.waiting
  if (!reg.active && worker) {
    await new Promise<void>((resolve, reject) =>
      worker.addEventListener('statechange', () => {
        if (worker.state === 'activated') resolve()
        if (worker.state === 'redundant') reject(new Error('service worker redundant'))
      }),
    )
  }
  return reg
}

/** Huỷ đăng ký trong trình duyệt và gỡ thông báo đang hiện; trả về endpoint đã huỷ */
async function unsubscribeBrowser() {
  const reg = await navigator.serviceWorker.getRegistration(SCOPE)
  if (!reg) return
  for (const notification of await reg.getNotifications()) notification.close()
  const subscription = await reg.pushManager.getSubscription()
  await subscription?.unsubscribe()
  return subscription?.endpoint
}

/** Đăng ký trình duyệt này cho `userId` (đã có quyền thông báo) */
export async function subscribe(publicKey: string, userId: string) {
  const reg = await registration()
  const create = () => reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: publicKey })
  // Đăng ký cũ theo khoá VAPID khác thì subscribe() lỗi: bỏ nó rồi đăng ký lại
  const subscription = await create().catch(async () => {
    await unsubscribeBrowser()
    return create()
  })
  // Đã đăng xuất hoặc đổi tài khoản trong lúc chờ
  if (useSession.getState().user?.id !== userId) return void (await subscription.unsubscribe())
  const { endpoint, keys } = subscription.toJSON()
  await http<void>('/push/subscriptions', { method: 'POST', body: { endpoint, keys } })
  owner(userId)
}

/** Chạy sau khi đăng nhập: bỏ đăng ký của người khác, khôi phục đăng ký của chính mình */
export async function syncPush(userId: string) {
  // Phải bỏ đăng ký cũ trước, kể cả khi server không bật push
  if (owner() !== userId) await unsubscribeBrowser()
  const { publicKey } = await http<{ publicKey: string }>('/push/vapid-public-key')
  let subscribed = false
  if (owner() === userId && Notification.permission === 'granted') {
    // Lỗi (vd. Safari đòi thao tác bấm) thì hiện lại lời mời
    subscribed = await subscribe(publicKey, userId).then(
      () => true,
      () => false,
    )
  }
  return { publicKey, subscribed }
}

/** Đăng xuất chủ động: gọi khi còn token. Không bao giờ ném lỗi để không chặn đăng xuất */
export async function disablePush() {
  if (!pushSupported()) return
  owner(null)
  try {
    const endpoint = await unsubscribeBrowser()
    if (endpoint) await http<void>('/push/subscriptions', { method: 'DELETE', body: { endpoint } })
  } catch {
    // Trình duyệt đã huỷ đăng ký thì server sẽ xoá khi gửi gặp 404/410
  }
}

// Phiên mất vì lý do khác (refresh thất bại): không còn token để gọi server, chỉ huỷ ở trình duyệt
useSession.subscribe((state) => {
  if (!state.accessToken && pushSupported()) void unsubscribeBrowser().catch(() => undefined)
})
