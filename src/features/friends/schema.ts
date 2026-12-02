import { z } from 'zod'

// Thông báo lỗi là khoá i18n trong namespace `friends`
export const searchSchema = z.object({
  email: z.string().trim().pipe(z.email('search.validation.emailInvalid')),
})

export type SearchInput = z.infer<typeof searchSchema>
