import * as React from 'react'
import { cn } from '@/lib/utils'

/** 原生 select（外观套用 shadcn 输入框样式），移动端保持系统选择器，体验更稳 */
export const Select = React.forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(
  function Select({ className, children, ...props }, ref) {
    return (
      <select
        ref={ref}
        className={cn(
          'h-9 rounded-sm border border-border bg-card px-2.5 text-sm text-foreground',
          'focus-visible:outline-none focus-visible:border-primary focus-visible:ring-3 focus-visible:ring-red-soft',
          className,
        )}
        {...props}
      >
        {children}
      </select>
    )
  },
)
