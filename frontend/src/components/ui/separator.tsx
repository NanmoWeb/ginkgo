import { cn } from '@/lib/utils'

export function Separator({ className }: { className?: string }) {
  return (
    <div className={cn('my-5 flex items-center gap-3 text-xs text-faint', className)}>
      <span className="h-px flex-1 bg-border" />
      <span className="empty:hidden" />
      <span className="h-px flex-1 bg-border" />
    </div>
  )
}
