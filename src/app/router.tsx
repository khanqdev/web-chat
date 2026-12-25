import { createBrowserRouter, redirect, type LoaderFunctionArgs } from 'react-router'

import { ForgotPasswordPage, LoginPage, RegisterPage, ResetPasswordPage, VerifyOtpPage } from '@/features/auth'
import { ChatPage } from '@/features/chat'
import { ContactsPage } from '@/features/friends'
import { ProfilePage } from '@/features/profile'
import { refreshSession } from '@/lib/http'
import { useSession } from '@/stores/session'

import { AppShell } from './AppShell'

// Chưa có phiên → thử /auth/refresh (cookie httpOnly), lỗi thì về /login
async function requireAuth({ request }: LoaderFunctionArgs) {
  if (useSession.getState().accessToken) return null
  try {
    await refreshSession()
    return null
  } catch {
    const { pathname, search } = new URL(request.url)
    const from = pathname === '/' ? '' : `?from=${encodeURIComponent(pathname + search)}`
    return redirect(`/login${from}`)
  }
}

function guestOnly() {
  return useSession.getState().accessToken ? redirect('/') : null
}

// Tạo router sau khi MSW khởi động: createBrowserRouter chạy loader ngay khi được tạo
export const createAppRouter = () =>
  createBrowserRouter([
    {
      loader: guestOnly,
      children: [
        { path: '/login', element: <LoginPage /> },
        { path: '/register', element: <RegisterPage /> },
        { path: '/register/verify', element: <VerifyOtpPage /> },
        { path: '/forgot-password', element: <ForgotPasswordPage /> },
        { path: '/forgot-password/reset', element: <ResetPasswordPage /> },
      ],
    },
    {
      loader: requireAuth,
      element: <AppShell />,
      children: [
        { path: '/', element: <ChatPage /> },
        { path: '/c/:conversationId', element: <ChatPage /> },
        { path: '/contacts/:tab?', element: <ContactsPage /> },
        { path: '/settings', loader: () => redirect('/settings/profile') },
        { path: '/settings/profile', element: <ProfilePage /> },
      ],
    },
    { path: '*', loader: () => redirect('/') },
  ])
