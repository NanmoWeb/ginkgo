import * as React from 'react'
import { Slot } from '@radix-ui/react-slot'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '@/lib/utils'

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-md text-[13px] font-medium transition-colors cursor-pointer disabled:opacity-50 disabled:pointer-events-none focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-2 active:translate-y-px [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        outline: 'border border-border bg-card text-foreground hover:bg-secondary hover:border-line-strong',
        primary: 'border border-primary bg-primary text-primary-foreground shadow-sm hover:bg-red-dark hover:border-red-dark',
        ink: 'border border-foreground bg-foreground text-background hover:opacity-90',
        destructive: 'border border-red-line bg-red-soft text-primary hover:bg-red-hover',
        ghost: 'text-muted-foreground hover:bg-secondary hover:text-foreground',
        link: 'text-primary hover:underline underline-offset-4',
      },
      size: {
        default: 'h-9 px-4 [&_svg]:size-[15px]',
        sm: 'h-8 px-3 text-xs [&_svg]:size-[15px]',
        icon: 'h-9 w-9 [&_svg]:size-[18px]',
        iconSm: 'h-8 w-8 [&_svg]:size-[16px]',
      },
    },
    defaultVariants: { variant: 'outline', size: 'default' },
  },
)

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  asChild?: boolean
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { className, variant, size, asChild = false, ...props }, ref,
) {
  const Comp = asChild ? Slot : 'button'
  return <Comp ref={ref} className={cn(buttonVariants({ variant, size }), className)} {...props} />
})
export { buttonVariants }
