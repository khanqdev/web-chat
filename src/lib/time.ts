/** "5 phút trước" / "5 minutes ago" theo ngôn ngữ hiện tại */
export function timeAgo(iso: string, lang: string): string {
  const sec = Math.round((new Date(iso).getTime() - Date.now()) / 1000)
  const rtf = new Intl.RelativeTimeFormat(lang, { numeric: 'auto' })
  const units: [Intl.RelativeTimeFormatUnit, number][] = [
    ['day', 86400],
    ['hour', 3600],
    ['minute', 60],
  ]
  for (const [unit, size] of units) if (Math.abs(sec) >= size) return rtf.format(Math.trunc(sec / size), unit)
  return rtf.format(Math.min(sec, 0), 'second')
}

const dayOffset = (date: Date) => Math.round((new Date(date).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / 86_400_000)

export const clockTime = (iso: string, lang: string) =>
  new Intl.DateTimeFormat(lang, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(iso))

/** "Hôm nay", "Hôm qua", còn lại là ngày/tháng */
export function dayLabel(iso: string, lang: string): string {
  const date = new Date(iso)
  const offset = dayOffset(date)
  if (offset >= -1) {
    const label = new Intl.RelativeTimeFormat(lang, { numeric: 'auto' }).format(Math.min(offset, 0), 'day')
    return label.charAt(0).toUpperCase() + label.slice(1)
  }
  const year = date.getFullYear() === new Date().getFullYear() ? undefined : 'numeric'
  return new Intl.DateTimeFormat(lang, { day: '2-digit', month: '2-digit', year }).format(date)
}

/** Giờ nếu là hôm nay, ngược lại là ngày */
export const listTime = (iso: string, lang: string) => (dayOffset(new Date(iso)) >= 0 ? clockTime(iso, lang) : dayLabel(iso, lang))
