import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router'

import { Input } from '@/components/ui/input'
import { errorMessage } from '@/lib/errors'

import { useLogin } from '../api'
import { AuthLayout, BrandMark } from '../components/AuthLayout'
import { FormAlert, FormField, SubmitButton } from '@/components/common/FormParts'
import { AuthTitle, OrDivider } from '../components/AuthParts'
import { fieldAria, fieldClass } from '../components/form-utils'
import { GoogleSignInButton } from '../components/GoogleSignInButton'
import { StatusNote } from '../components/OtpParts'
import { PasswordInput } from '../components/PasswordInput'
import { loginSchema, type LoginInput } from '../schema'
import { useGoogleAuth } from '../use-google-auth'

export function LoginPage() {
  const { t } = useTranslation('auth')
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const location = useLocation()
  const login = useLogin()
  const navState = location.state as { email?: string; notice?: 'passwordReset' } | null

  // Chỉ nhận đường dẫn nội bộ để tránh open redirect
  const redirectTo = () => {
    const from = searchParams.get('from')
    return from?.startsWith('/') && !from.startsWith('//') ? from : '/'
  }

  const {
    register,
    handleSubmit,
    getValues,
    setValue,
    setFocus,
    formState: { errors },
  } = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
    // Điền sẵn email khi chuyển từ trang đăng ký / đặt lại mật khẩu; dùng state để email không nằm trên URL
    defaultValues: { email: navState?.email ?? '', password: '' },
  })

  const google = useGoogleAuth({
    redirectTo,
    // Email Google đã đăng ký bằng mật khẩu: điền sẵn email để đăng nhập mật khẩu trước
    onLinkRequired: (email) => {
      setValue('email', email)
      setFocus('password')
    },
  })

  const onSubmit = handleSubmit((values) => {
    google.reset()
    login.mutate(values, {
      onSuccess: () => void navigate(redirectTo(), { replace: true }),
    })
  })

  const onGoogleCredential = (idToken: string) => {
    login.reset()
    google.signIn(idToken)
  }

  const formError = login.isError ? errorMessage(login.error) : google.error

  return (
    <AuthLayout>
      <BrandMark />
      <AuthTitle>{t('login.title')}</AuthTitle>

      <GoogleSignInButton
        onCredential={onGoogleCredential}
        onError={google.showError}
        disabled={google.isPending || login.isPending}
      />
      <OrDivider />

      <form noValidate onSubmit={onSubmit} className="flex flex-col gap-3.5">
        <FormField id="email" label={t('login.email')} error={errors.email?.message}>
          <Input
            type="email"
            autoComplete="email"
            placeholder={t('login.emailPlaceholder')}
            className={fieldClass}
            {...fieldAria('email', errors.email?.message)}
            {...register('email')}
          />
        </FormField>

        <FormField id="password" label={t('login.password')} error={errors.password?.message}>
          <PasswordInput
            autoComplete="current-password"
            placeholder={t('login.passwordPlaceholder')}
            className={fieldClass}
            {...fieldAria('password', errors.password?.message)}
            {...register('password')}
          />
        </FormField>

        <div className="flex justify-end text-[13px]">
          <Link
            to="/forgot-password"
            // Mang email đang nhập sang trang quên mật khẩu (đọc lúc bấm vì input không điều khiển)
            onClick={(e) => {
              e.preventDefault()
              void navigate('/forgot-password', { state: { email: getValues('email') } })
            }}
            className="text-accent-ink hover:underline"
          >
            {t('login.forgotPassword')}
          </Link>
        </div>

        <FormAlert>{formError}</FormAlert>
        {!formError && navState?.notice === 'passwordReset' && <StatusNote>{t('reset.success')}</StatusNote>}

        <SubmitButton pending={login.isPending} label={t('login.submit')} pendingLabel={t('login.submitting')} />
      </form>

      <p className="text-center text-sm text-muted-foreground">
        {t('login.noAccount')}{' '}
        <Link to="/register" className="font-semibold text-accent-ink hover:underline">
          {t('login.register')}
        </Link>
      </p>
    </AuthLayout>
  )
}
