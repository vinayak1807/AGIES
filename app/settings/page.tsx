import { redirect } from 'next/navigation'
import { headers } from 'next/headers'
import { auth } from '@/lib/auth'
import { AppShell } from '@/components/app-shell'

export default async function SettingsPage() { const session = await auth.api.getSession({ headers: await headers() }); if (!session?.user) redirect('/sign-in'); return <AppShell name={session.user.name}><div className="page-stack"><header className="page-header compact"><div><p className="eyebrow">WORKSPACE / CONFIGURATION</p><h1>Settings.</h1><p className="hero-copy">Your account is protected by Better Auth. AI analysis runs server-side with your configured OpenAI connection.</p></div></header><section className="settings-card"><div><span className="eyebrow">ACCOUNT</span><h2>{session.user.name}</h2><p>{session.user.email}</p></div><div className="settings-status"><span className="operator-dot" /> AUTHENTICATED</div></section></div></AppShell> }
