import { lazy, Suspense } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { Toaster } from 'sonner'
import { AuthProvider } from '@/lib/auth'
import { AppShell } from '@/components/AppShell'
import { ConfirmProvider } from '@/components/confirm'
import { RequireLogin } from '@/components/RequireLogin'
import { BASE } from '@/lib/base'
import Home from '@/pages/Home'
const Login = lazy(() => import('@/pages/Login'))
const Register = lazy(() => import('@/pages/Register'))
const Dashboard = lazy(() => import('@/pages/Dashboard'))
const Users = lazy(() => import('@/pages/Users'))
const Profile = lazy(() => import('@/pages/Profile'))
const Follows = lazy(() => import('@/pages/Follows'))
const Settings = lazy(() => import('@/pages/Settings'))
const Files = lazy(() => import('@/pages/Files'))
const Notifications = lazy(() => import('@/pages/Notifications'))
const Ticket = lazy(() => import('@/pages/Ticket'))
const Admin = lazy(() => import('@/pages/Admin'))
import { Container } from '@/components/AppShell'
import { Loading } from '@/components/bits'

export default function App() {
  return (
    <BrowserRouter basename={BASE}>
      <AuthProvider>
        <ConfirmProvider>
          <Suspense fallback={<Container><Loading /></Container>}>
          <Routes>
            <Route element={<AppShell />}>
              <Route path="/" element={<Home />} />
              <Route path="/login" element={<Login />} />
              <Route path="/register" element={<Register />} />
              <Route path="/dashboard" element={<RequireLogin><Dashboard /></RequireLogin>} />
              <Route path="/users" element={<RequireLogin><Users /></RequireLogin>} />
              <Route path="/profile" element={<RequireLogin><Profile /></RequireLogin>} />
              <Route path="/follows" element={<RequireLogin><Follows /></RequireLogin>} />
              <Route path="/settings" element={<RequireLogin><Settings /></RequireLogin>} />
              <Route path="/files" element={<RequireLogin><Files /></RequireLogin>} />
              <Route path="/notifications" element={<RequireLogin><Notifications /></RequireLogin>} />
              <Route path="/ticket" element={<Ticket />} />
              <Route path="/admin" element={<RequireLogin><Admin /></RequireLogin>} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Route>
          </Routes>
          </Suspense>
          <Toaster
            position="top-center"
            offset={74}
            toastOptions={{ classNames: { toast: 'text-[13px] rounded-lg bg-foreground text-background border-border' } }}
          />
        </ConfirmProvider>
      </AuthProvider>
    </BrowserRouter>
  )
}
