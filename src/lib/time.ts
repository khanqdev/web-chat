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
