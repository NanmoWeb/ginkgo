import * as React from 'react'
import { cn } from '@/lib/utils'

export const Textarea = React.forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(
  function Textarea({ className, ...props }, ref) {
    return (
      <textarea
        ref={ref}
        className={cn(
          'flex min-h-[74px] w-full rounded-sm border border-border bg-card px-3 py-2 text-sm text-foreground transition-[border-color,box-shadow] resize-y',
          'focus-visible:outline-none focus-visible:border-primary focus-visible:ring-3 focus-visible:ring-red-soft',
          'disabled:cursor-not-allowed disabled:opacity-60',
          className,
        )}
        {...props}
      />
    )
  },
)
