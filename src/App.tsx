import { useEffect, useState } from 'react'
import { AdminApp } from './admin/AdminApp'
import { CognitoOverview } from './admin/CognitoOverview'
import { isStaffPilotCallback, staffPilotEnabled } from './lib/staffCognito'
import { StoreProvider } from './store'
import { Landing } from './landing/Landing'
import { ThemeToggle } from './components/ThemeToggle'

type View = 'home' | 'admin' | 'staff-pilot'

export default function App() {
  return (
    <StoreProvider>
      <Shell />
    </StoreProvider>
  )
}

function useHashView(): [View, (v: View) => void] {
  const read = (): View => {
    if (staffPilotEnabled && (location.hash === '#staff-pilot' || isStaffPilotCallback())) return 'staff-pilot'
    return location.hash === '#admin' ? 'admin' : 'home'
  }
  const [v, setV] = useState<View>(read)
  useEffect(() => {
    const fn = () => setV(read())
    window.addEventListener('hashchange', fn)
    return () => window.removeEventListener('hashchange', fn)
  }, [])
  return [v, (nv) => (location.hash = nv === 'home' ? '' : nv)]
}

function Shell() {
  const [view, setView] = useHashView()
  if (view === 'staff-pilot') return <CognitoOverview onBack={() => setView('admin')} themeToggle={<ThemeToggle compact />} />
  if (view === 'admin') return <AdminApp onExit={() => setView('home')} />
  return <Landing onAdmin={() => setView('admin')} themeToggle={<ThemeToggle />} />
}
