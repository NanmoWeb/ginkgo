import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react'
import { Modal } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'

interface ConfirmOpts {
  title?: string
  body?: ReactNode
  confirmText?: string
  danger?: boolean
}

const ConfirmCtx = createContext<(opts: ConfirmOpts) => Promise<boolean>>(async () => false)

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false)
  const [opts, setOpts] = useState<ConfirmOpts>({})
  const resolver = useRef<((v: boolean) => void) | null>(null)

  const confirm = useCallback((o: ConfirmOpts) => {
    setOpts(o)
    setOpen(true)
    return new Promise<boolean>(resolve => { resolver.current = resolve })
  }, [])

  const done = (v: boolean) => {
    setOpen(false)
    resolver.current?.(v)
    resolver.current = null
  }

  return (
    <ConfirmCtx.Provider value={confirm}>
      {children}
      <Modal
        open={open}
        onOpenChange={(v) => { if (!v) done(false) }}
        title={opts.title || '确认操作'}
        className="max-w-[400px]"
        footer={
          <>
            <Button size="sm" onClick={() => done(false)}>取消</Button>
            <Button size="sm" variant={opts.danger ? 'destructive' : 'primary'} onClick={() => done(true)}>{opts.confirmText || '确认'}</Button>
          </>
        }
      >
        <p className="m-0 text-[13px] leading-[1.8] text-muted-foreground">{opts.body}</p>
      </Modal>
    </ConfirmCtx.Provider>
  )
}

export function useConfirm() {
  return useContext(ConfirmCtx)
}
