import * as React from 'react'
import { cn } from '@/lib/utils'

export function Card({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('rounded-lg border border-border bg-card p-[22px] shadow-[0_1px_2px_rgba(16,24,40,.03),0_1px_3px_rgba(16,24,40,.04)] max-sm:p-4', className)} {...props} />
}
export function CardTitle({ className, ...props }: React.HTMLAttributes<HTMLHeadingElement>) {
  return <h2 className={cn('m-0 mb-4 text-[15px] font-semibold tracking-[-.1px]', className)} {...props} />
}
