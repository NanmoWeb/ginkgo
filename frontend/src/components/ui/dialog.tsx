import * as React from 'react'
import * as DialogPrimitive from '@radix-ui/react-dialog'
import { cn } from '@/lib/utils'

export const Dialog = DialogPrimitive.Root
export const DialogTrigger = DialogPrimitive.Trigger
export const DialogClose = DialogPrimitive.Close

export const DialogOverlay = React.forwardRef<
  React.ComponentRef<typeof DialogPrimitive.Overlay>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Overlay>
>(function DialogOverlay({ className, ...props }, ref) {
  return (
    <DialogPrimitive.Overlay
      ref={ref}
      className={cn(
        'fixed inset-0 z-50 bg-[var(--overlay)] backdrop-blur-[2px]',
        'data-[state=open]:animate-[overlay-in_.16s_ease]',
        className,
      )}
      {...props}
    />
  )
})

export const DialogContent = React.forwardRef<
  React.ComponentRef<typeof DialogPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content> & { hideClose?: boolean }
>(function DialogContent({ className, children, hideClose, ...props }, ref) {
  return (
    <DialogPrimitive.Portal>
      <DialogOverlay />
      <DialogPrimitive.Content
        ref={ref}
        className={cn(
          'fixed left-1/2 top-1/2 z-50 flex max-h-[min(86vh,720px)] w-[calc(100%-40px)] max-w-[560px] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-xl border border-border bg-card shadow-[0_20px_50px_rgba(16,24,40,.18)]',
          'data-[state=open]:animate-[dialog-in_.18s_cubic-bezier(.2,.8,.2,1)]',
          'max-sm:bottom-0 max-sm:top-auto max-sm:max-h-[92vh] max-sm:w-full max-sm:max-w-none max-sm:translate-y-0 max-sm:rounded-b-none',
          className,
        )}
        {...props}
      >
        {children}
        {!hideClose && (
          <DialogPrimitive.Close
            aria-label="关闭"
            className="absolute right-3 top-3 inline-flex h-8 w-8 items-center justify-center rounded-sm text-muted-foreground hover:bg-secondary hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
          >
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12" /></svg>
          </DialogPrimitive.Close>
        )}
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  )
})

export const DialogTitle = React.forwardRef<
  React.ComponentRef<typeof DialogPrimitive.Title>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Title>
>(function DialogTitle({ className, ...props }, ref) {
  return <DialogPrimitive.Title ref={ref} className={cn('m-0 min-w-0 pr-8 text-[15px] font-semibold', className)} {...props} />
})

export const DialogDescription = React.forwardRef<
  React.ComponentRef<typeof DialogPrimitive.Description>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Description>
>(function DialogDescription({ className, ...props }, ref) {
  return <DialogPrimitive.Description ref={ref} className={cn('m-0 text-[13px] leading-[1.8] text-muted-foreground', className)} {...props} />
})

/** 统一弹窗外壳：头（标题+关闭）/ 可滚动内容 / 底部操作区 */
export function Modal({
  open, onOpenChange, title, children, footer, className, hideClose, dismissable = true,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  title?: React.ReactNode
  children: React.ReactNode
  footer?: React.ReactNode
  className?: string
  hideClose?: boolean
  dismissable?: boolean
}) {
  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v && !dismissable) return; onOpenChange(v) }}>
      <DialogContent className={className} hideClose
        onEscapeKeyDown={(e) => { if (!dismissable) e.preventDefault() }}
        onPointerDownOutside={(e) => { if (!dismissable) e.preventDefault() }}>
        <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-4">
          <DialogTitle>{title}</DialogTitle>
          {!hideClose && (
            <DialogPrimitive.Close
              aria-label="关闭"
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-sm text-muted-foreground hover:bg-secondary hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
            >
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12" /></svg>
            </DialogPrimitive.Close>
          )}
        </div>
        <div className="overflow-y-auto px-5 py-[18px]">{children}</div>
        {footer && <div className="flex items-center justify-end gap-2 border-t border-border bg-secondary px-5 py-3">{footer}</div>}
      </DialogContent>
    </Dialog>
  )
}
