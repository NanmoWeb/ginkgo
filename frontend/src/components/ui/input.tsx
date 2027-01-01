import * as React from 'react'
import { cn } from '@/lib/utils'

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  function Input({ className, type, ...props }, ref) {
    return (
      <input
        ref={ref}
        type={type}
        className={cn(
          'flex h-9 w-full rounded-sm border border-border bg-card px-3 py-1 text-sm text-foreground transition-[border-color,box-shadow]',
          'focus-visible:outline-none focus-visible:border-primary focus-visible:ring-3 focus-visible:ring-red-soft',
          'disabled:cursor-not-allowed disabled:opacity-60',
          className,
        )}
        {...props}
      />
    )
  },
)
