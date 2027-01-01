import * as React from 'react'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '@/lib/utils'

const badgeVariants = cva('inline-flex items-center rounded-full px-2 py-0.5 text-[11px] leading-tight whitespace-nowrap', {
  variants: {
    variant: {
      default: 'bg-secondary text-muted-foreground',
      red: 'bg-red-soft text-primary font-medium',
      gold: 'bg-ginkgo-soft text-ginkgo font-medium',
      green: 'bg-green-soft text-green-ink font-medium',
      warn: 'bg-warn-soft text-warn-ink',
      outline: 'border border-border text-muted-foreground',
      gray: 'bg-line-soft text-muted-foreground',
    },
  },
  defaultVariants: { variant: 'default' },
})
export function Badge({ className, variant, ...props }: React.HTMLAttributes<HTMLSpanElement> & VariantProps<typeof badgeVariants>) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />
}
