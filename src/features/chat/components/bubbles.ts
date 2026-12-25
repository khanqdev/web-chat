import { cn } from '@/lib/utils'

const bubble = 'max-w-full px-3.5 py-2.5 text-sm break-words whitespace-pre-wrap'
export const mineBubble = cn(bubble, 'rounded-[1.25rem] rounded-br-md bg-accent-gradient text-white')
export const theirBubble = cn(bubble, 'rounded-[1.25rem] rounded-bl-md border border-line bg-glass-strong')
