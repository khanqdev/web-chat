import { z } from 'zod'

export const NAME_MIN = 2
export const NAME_MAX = 50
export const BIO_MAX = 160

// Thông báo lỗi là khoá i18n trong namespace `profile`
export const profileSchema = z.object({
  displayName: z
    .string()
    .trim()
    .min(1, 'validation.displayNameRequired')
    .min(NAME_MIN, 'validation.displayNameLength')
    .max(NAME_MAX, 'validation.displayNameLength'),
  bio: z.string().max(BIO_MAX, 'validation.bioMax'),
})

export type ProfileInput = z.infer<typeof profileSchema>
