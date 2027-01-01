import { Link } from 'react-router-dom'
import { useAuth } from '@/lib/auth'
import { useTitle } from '@/lib/hooks'
import { Container } from '@/components/AppShell'
import { Avatar, EmptyBox, PageHead } from '@/components/bits'
import { Card } from '@/components/ui/card'

export default function Files() {
  useTitle('文件')
  const { me } = useAuth()
  return (
    <Container>
      <PageHead title="文件" description="你上传的头像文件" />
      <Card>
        {!me?.avatar ? (
          <EmptyBox title="还没有上传任何文件" action={<Link to="/settings"><span className="text-[13px] font-medium text-primary hover:underline">去设置页上传</span></Link>}>
            头像和主页背景图会保存在这里。
          </EmptyBox>
        ) : (
          <div className="flex items-center gap-2.5">
            <Avatar user={me} size={64} className="rounded-2xl" />
            <div>
              <div className="font-semibold">{me.avatar}</div>
              <div className="text-[13px] text-muted-foreground">类型：头像图片</div>
            </div>
          </div>
        )}
      </Card>
    </Container>
  )
}
