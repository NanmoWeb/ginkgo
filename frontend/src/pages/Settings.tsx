import { useCallback, useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { api } from '@/lib/api'
import { useAuth, type Me } from '@/lib/auth'
import { useTitle } from '@/lib/hooks'
import { Container } from '@/components/AppShell'
import { Avatar, Field, PageHead, PasswordInput } from '@/components/bits'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Modal } from '@/components/ui/dialog'
import { Skeleton } from '@/components/ui/skeleton'

const LOCKED: [string, string][] = [
  ['studentNo', '学号'], ['realName', '真实姓名'], ['gradYear', '毕业届'], ['className', '班级'], ['campus', '分校'],
]
const FIELD_LABELS: Record<string, string> = Object.fromEntries(LOCKED)
const STATUS_TEXT: Record<string, string> = { pending: '待审核', approved: '已通过', rejected: '已驳回' }
const STATUS_VARIANT: Record<string, 'warn' | 'green' | 'red'> = { pending: 'warn', approved: 'green', rejected: 'red' }
const MAX_IMG = 10 * 1024 * 1024

interface ChangeReq { id?: string; field: string; oldValue?: string; newValue: string; reason?: string; reviewNote?: string; status: string; createdAt: string }

export default function Settings() {
  useTitle('设置')
  const { me, refreshMe } = useAuth()
  const [nickname, setNickname] = useState('')
  const [handle, setHandle] = useState('')
  const [signature, setSignature] = useState('')
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState<'' | 'avatar' | 'banner' | 'removeAvatar' | 'removeBanner'>('')
  const [reqs, setReqs] = useState<ChangeReq[] | null>(null)
  const [reqField, setReqField] = useState<{ field: string; label: string } | null>(null)
  const [reqNew, setReqNew] = useState('')
  const [reqReason, setReqReason] = useState('')
  const [reqBusy, setReqBusy] = useState(false)
  const [pwdOpen, setPwdOpen] = useState(false)
  const [oldPwd, setOldPwd] = useState('')
  const [newPwd, setNewPwd] = useState('')
  const [confirmPwd, setConfirmPwd] = useState('')
  const [pwdBusy, setPwdBusy] = useState(false)
  const filled = useRef(false)

  useEffect(() => {
    if (me && !filled.current) {
      filled.current = true
      setNickname(me.nickname || '')
      setHandle(me.handle || '')
      setSignature(me.signature || '')
    }
  }, [me])

  const loadReqs = useCallback(async () => {
    try { setReqs(await api<ChangeReq[]>('/api/change-requests')) } catch { setReqs([]) }
  }, [])
  useEffect(() => { loadReqs() }, [loadReqs])

  if (!me) return null

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    try {
      await api('/api/profile', { method: 'PUT', json: { nickname: nickname.trim(), handle: handle.trim(), signature: signature.trim() } })
      await refreshMe()
      toast('资料已保存')
    } catch (err) { toast((err as Error).message) }
    setSaving(false)
  }

  const upload = async (kind: 'avatar' | 'banner', file: File) => {
    if (file.size > MAX_IMG) {
      toast(kind === 'avatar' ? '头像超过 10MB，请换一张小一些的图' : '背景图超过 10MB，请换一张小一些的图')
      return
    }
    setUploading(kind)
    const fd = new FormData()
    fd.append(kind, file)
    try {
      await api(kind === 'avatar' ? '/api/avatar' : '/api/banner', { method: 'POST', body: fd })
      await refreshMe()
      toast(kind === 'avatar' ? '头像已更新' : '背景图已更新，可在个人页查看')
    } catch (err) { toast((err as Error).message) }
    setUploading('')
  }

  const remove = async (kind: 'avatar' | 'banner') => {
    setUploading(kind === 'avatar' ? 'removeAvatar' : 'removeBanner')
    try {
      await api(kind === 'avatar' ? '/api/avatar' : '/api/banner', { method: 'DELETE' })
      await refreshMe()
      toast(kind === 'avatar' ? '已恢复默认头像' : '已恢复默认背景图')
    } catch (err) { toast((err as Error).message) }
    setUploading('')
  }

  const submitReq = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!reqField) return
    if (!reqNew.trim()) { toast('请填写新值'); return }
    setReqBusy(true)
    try {
      await api('/api/change-requests', { method: 'POST', json: { field: reqField.field, value: reqNew.trim(), reason: reqReason.trim() } })
      setReqField(null)
      toast('申请已提交，等待管理员审核')
      await loadReqs()
    } catch (err) { toast((err as Error).message) }
    setReqBusy(false)
  }

  const submitPwd = async (e: React.FormEvent) => {
    e.preventDefault()
    if (newPwd !== confirmPwd) { toast('两次输入的新密码不一致'); return }
    setPwdBusy(true)
    try {
      await api('/api/password', { method: 'PUT', json: { oldPassword: oldPwd, newPassword: newPwd } })
      setPwdOpen(false)
      toast('密码已修改')
    } catch (err) { toast((err as Error).message) }
    setPwdBusy(false)
  }

  return (
    <Container>
      <PageHead title="设置" description="自定义你的个人资料" />
      <div className="grid grid-cols-2 gap-[18px] max-md:grid-cols-1">
        <Card>
          <CardTitle>个人资料</CardTitle>
          <div className="mb-[18px] flex items-center gap-3">
            <Avatar user={me} size={64} className="rounded-xl" />
            <div>
              <div className="flex gap-1.5">
                <Button asChild size="sm" disabled={uploading === 'avatar'}>
                  <label htmlFor="avatarInput" className={uploading === 'avatar' ? 'pointer-events-none opacity-60' : 'cursor-pointer'}>
                    {uploading === 'avatar' ? '上传中…' : '上传头像'}
                  </label>
                </Button>
                <input id="avatarInput" type="file" accept="image/png,image/jpeg,image/gif,image/webp" className="hidden"
                  onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) upload('avatar', f) }} />
                <Button size="sm" onClick={() => remove('avatar')} disabled={uploading === 'removeAvatar'}>
                  {uploading === 'removeAvatar' ? '移除中…' : '移除'}
                </Button>
              </div>
              <div className="mt-[5px] text-xs text-muted-foreground">PNG/JPG/GIF/WebP，≤10MB</div>
            </div>
          </div>

          <Field label="个人主页背景图" hint="展示在个人页顶部横幅，PNG/JPG/GIF/WebP，≤10MB">
            <div className="flex gap-1.5">
              <Button asChild size="sm" disabled={uploading === 'banner'}>
                <label htmlFor="bannerInput" className={uploading === 'banner' ? 'pointer-events-none opacity-60' : 'cursor-pointer'}>
                  {uploading === 'banner' ? '上传中…' : '上传背景图'}
                </label>
              </Button>
              <input id="bannerInput" type="file" accept="image/png,image/jpeg,image/gif,image/webp" className="hidden"
                onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) upload('banner', f) }} />
              <Button size="sm" onClick={() => remove('banner')} disabled={uploading === 'removeBanner'}>
                {uploading === 'removeBanner' ? '移除中…' : '移除'}
              </Button>
            </div>
          </Field>

          <form onSubmit={saveProfile}>
            <Field label="昵称" htmlFor="nickname" hint="1–20 字符">
              <Input id="nickname" maxLength={20} value={nickname} onChange={e => setNickname(e.target.value)} />
            </Field>
            <Field label="@handle" htmlFor="handle" hint="≤30 字符，全局唯一，可留空">
              <Input id="handle" maxLength={30} value={handle} onChange={e => setHandle(e.target.value)} />
            </Field>
            <Field label="个性签名" htmlFor="signature" hint="≤80 字符">
              <Textarea id="signature" maxLength={80} value={signature} onChange={e => setSignature(e.target.value)} />
            </Field>
            <Button variant="primary" type="submit" disabled={saving}>{saving ? '保存中…' : '保存资料'}</Button>
          </form>
        </Card>

        <div className="grid content-start gap-[18px]">
          <Card>
            <CardTitle>资料字段申请修改</CardTitle>
            <p className="-mt-2 text-[12.5px] text-muted-foreground">以下字段注册后锁定，如需变更请提交申请，由管理员审核。</p>
            <div>
              {LOCKED.map(([field, label]) => (
                <div key={field} className="flex items-center justify-between gap-2.5 border-b border-border py-[7px]">
                  <div>
                    <div className="text-[12.5px] text-muted-foreground">{label}</div>
                    <div>{me[field as keyof Me] as string || '未填写'}</div>
                  </div>
                  <Button size="sm" onClick={() => { setReqField({ field, label }); setReqNew(''); setReqReason('') }}>申请修改</Button>
                </div>
              ))}
            </div>
            <div className="my-5 flex items-center gap-3 text-xs text-faint">
              <span className="h-px flex-1 bg-border" />我的申请<span className="h-px flex-1 bg-border" />
            </div>
            <ul>
              {!reqs ? [0, 1].map(i => (
                <li key={i} className="py-[13px]"><Skeleton className="h-3.5 w-[38%]" /><Skeleton className="mt-2 h-3 w-[61%]" /></li>
              )) : reqs.length === 0 ? <li className="py-3 text-[13px] text-muted-foreground">暂无申请</li>
                : reqs.map((r, i) => (
                  <li key={i} className="border-b border-line-soft py-[13px] last:border-0">
                    <div className="font-semibold">
                      {FIELD_LABELS[r.field] || r.field}{' '}
                      <Badge variant={STATUS_VARIANT[r.status] || 'default'}>{STATUS_TEXT[r.status] || r.status}</Badge>
                    </div>
                    <div className="text-[13px] text-muted-foreground">
                      {r.oldValue || '（空）'} → {r.newValue}{r.reason ? ` · ${r.reason}` : ''}
                    </div>
                    {r.reviewNote && <div className="text-[13px] text-muted-foreground">审核备注：{r.reviewNote}</div>}
                  </li>
                ))}
            </ul>
          </Card>

          <Card>
            <CardTitle>账号安全</CardTitle>
            <Field label="密码">
              <Input type="password" value="********" disabled />
            </Field>
            <Button onClick={() => { setOldPwd(''); setNewPwd(''); setConfirmPwd(''); setPwdOpen(true) }}>修改密码</Button>
            <p className="mt-4 mb-0 text-xs text-muted-foreground">等级 / 经验 / 在线状态由系统自动维护。</p>
          </Card>
        </div>
      </div>

      {/* 申请修改弹窗 */}
      <Modal
        open={!!reqField}
        onOpenChange={v => { if (!v) setReqField(null) }}
        title={`申请修改 · ${reqField?.label || ''}`}
        className="max-w-[420px]"
        footer={
          <>
            <Button size="sm" onClick={() => setReqField(null)}>取消</Button>
            <Button size="sm" variant="primary" type="submit" form="reqForm" disabled={reqBusy}>{reqBusy ? '提交中…' : '提交申请'}</Button>
          </>
        }
      >
        <form id="reqForm" onSubmit={submitReq}>
          <Field label="当前值">
            <Input value={(reqField ? (me[reqField.field as keyof Me] as string) : '') || '（空）'} disabled />
          </Field>
          <Field label="申请新值" required>
            <Input maxLength={40} value={reqNew} onChange={e => setReqNew(e.target.value)} required />
          </Field>
          <Field label="申请理由">
            <Textarea maxLength={200} placeholder="简要说明为什么需要修改（≤200 字符）" value={reqReason} onChange={e => setReqReason(e.target.value)} />
          </Field>
        </form>
      </Modal>

      {/* 修改密码弹窗 */}
      <Modal
        open={pwdOpen}
        onOpenChange={setPwdOpen}
        title="修改密码"
        className="max-w-[400px]"
        footer={
          <>
            <Button size="sm" onClick={() => setPwdOpen(false)}>取消</Button>
            <Button size="sm" variant="primary" type="submit" form="pwdForm" disabled={pwdBusy}>{pwdBusy ? '提交中…' : '确认修改'}</Button>
          </>
        }
      >
        <form id="pwdForm" onSubmit={submitPwd}>
          <Field label="原密码">
            <PasswordInput autoComplete="current-password" value={oldPwd} onChange={e => setOldPwd(e.target.value)} required />
          </Field>
          <Field label="新密码" hint="至少 6 位">
            <PasswordInput autoComplete="new-password" value={newPwd} onChange={e => setNewPwd(e.target.value)} required />
          </Field>
          <Field label="确认新密码">
            <PasswordInput autoComplete="new-password" value={confirmPwd} onChange={e => setConfirmPwd(e.target.value)} required />
          </Field>
        </form>
      </Modal>
    </Container>
  )
}

