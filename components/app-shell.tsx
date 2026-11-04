'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Activity, Bot, FileSearch, Globe2, LayoutDashboard, LogOut, Radar, Settings2 } from 'lucide-react'
import { authClient } from '@/lib/auth-client'

const links = [
  { href: '/', label: 'Overview', icon: LayoutDashboard },
  { href: '/scan', label: 'New scan', icon: Radar },
  { href: '/assessments', label: 'Assessments', icon: FileSearch },
  { href: '/domains', label: 'Verified domains', icon: Globe2 },
  { href: '/copilot', label: 'Security copilot', icon: Bot },
]

export function AppShell({ children, name }: { children: React.ReactNode; name: string }) {
  const pathname = usePathname()
  return <div className="app-frame"><aside className="side-rail"><Link href="/" className="brand-mark"><Radar size={20} /> AEGIS<span>˚</span></Link><p className="rail-label">WORKSPACE</p><nav className="side-nav">{links.map(({ href, label, icon: Icon }) => <Link key={href} className={pathname === href || (href !== '/' && pathname.startsWith(href)) ? 'active' : ''} href={href}><Icon size={17} />{label}</Link>)}</nav><div className="rail-bottom"><Link href="/settings"><Settings2 size={16} /> Settings</Link><button onClick={async () => {
  await authClient.signOut()
  window.location.href = '/sign-in'
}}><LogOut size={16} /> Sign out</button><div className="user-chip"><span className="operator-dot" /><span>{name}</span></div></div></aside><main className="app-main">{children}</main></div>
}
