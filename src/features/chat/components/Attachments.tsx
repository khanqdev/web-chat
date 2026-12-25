import { Download, FileText, X } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'

import { cn } from '@/lib/utils'
import type { Attachment } from '@/types/api'

import { formatSize, isImage } from '../logic'

const focusRing = 'outline-none focus-visible:ring-3 focus-visible:ring-ring'

// shortcut: URL presigned hết hạn sau 1 giờ, được làm mới khi refetch (quay lại tab); thêm làm mới khi lỗi nếu người dùng gặp ảnh vỡ
export function Attachments({ items, mine }: { items: Attachment[]; mine: boolean }) {
  const { t, i18n } = useTranslation('chat')
  const images = items.filter((a) => isImage({ type: a.mimeType }))
  const files = items.filter((a) => !images.includes(a))
  const single = images.length === 1

  return (
    <div className="flex flex-col gap-1.5">
      {images.length > 0 && (
        <ul className={cn('grid gap-1', !single && 'grid-cols-[repeat(2,7rem)] sm:grid-cols-[repeat(3,7rem)]')}>
          {images.map((a) => (
            <li key={a.fileId}>
              <a href={a.url} target="_blank" rel="noopener noreferrer" aria-label={t('attach.open', { name: a.name })} className={cn('block rounded-xl', focusRing)}>
                {/* Kích thước cố định từ trước để ảnh tải xong không làm nhảy vị trí cuộn */}
                <img
                  src={a.thumbUrl ?? a.url}
                  alt={a.name}
                  loading="lazy"
                  className={cn('rounded-xl object-cover', single ? 'w-60 max-w-full' : 'size-28')}
                  style={single ? { aspectRatio: a.width && a.height ? Math.min(Math.max(a.width / a.height, 0.5), 2) : 1 } : undefined}
                />
              </a>
            </li>
          ))}
        </ul>
      )}
      {files.map((a) => (
        <a
          key={a.fileId}
          href={a.url}
          download={a.name}
          rel="noopener noreferrer"
          aria-label={t('attach.download', { name: a.name, size: formatSize(a.size, i18n.language) })}
          className={cn('flex items-center gap-2.5 rounded-xl p-2', mine ? 'bg-white/20' : 'bg-accent', focusRing)}
        >
          <FileText className="size-5 shrink-0" aria-hidden="true" />
          <span className="min-w-0 grow">
            <span className="block truncate font-semibold">{a.name}</span>
            <span className="block text-xs opacity-80">{formatSize(a.size, i18n.language)}</span>
          </span>
          <Download className="size-4 shrink-0" aria-hidden="true" />
        </a>
      ))}
    </div>
  )
}

function LocalThumb({ file }: { file: File }) {
  const img = useRef<HTMLImageElement>(null)
  useEffect(() => {
    const url = URL.createObjectURL(file)
    img.current!.src = url
    return () => URL.revokeObjectURL(url)
  }, [file])
  return <img ref={img} alt={file.name} className="size-16 rounded-xl object-cover" />
}

/** File chưa gửi: ảnh hiện thumbnail, file khác hiện tên và dung lượng */
export function LocalFiles({ files, onRemove }: { files: File[]; onRemove?: (index: number) => void }) {
  const { t, i18n } = useTranslation('chat')
  return (
    <ul className="flex flex-wrap gap-2">
      {files.map((file, i) => (
        <li key={i} className="relative max-w-full">
          {isImage(file) ? (
            <LocalThumb file={file} />
          ) : (
            <span className={cn('flex h-16 max-w-56 items-center gap-2 rounded-xl border border-line bg-popover px-3 text-foreground', onRemove && 'pr-10')}>
              <FileText className="size-5 shrink-0" aria-hidden="true" />
              <span className="min-w-0">
                <span className="block truncate text-[0.8125rem] font-semibold">{file.name}</span>
                <span className="block text-xs text-muted-foreground">{formatSize(file.size, i18n.language)}</span>
              </span>
            </span>
          )}
          {onRemove && (
            <button
              type="button"
              aria-label={t('attach.remove', { name: file.name })}
              onClick={() => onRemove(i)}
              className={cn('absolute top-0 right-0 grid size-8 cursor-pointer place-items-center rounded-full border border-line bg-popover text-foreground', focusRing)}
            >
              <X className="size-4" />
            </button>
          )}
        </li>
      ))}
    </ul>
  )
}
