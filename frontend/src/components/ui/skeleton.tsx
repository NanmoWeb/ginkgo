import { cn } from '@/lib/utils'

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('animate-[ginkgo-skeleton_1.6s_ease-in-out_infinite] rounded-md bg-secondary', className)} />
}
