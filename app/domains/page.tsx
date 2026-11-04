import { redirect } from 'next/navigation'
import { headers } from 'next/headers'
import { auth } from '@/lib/auth'
import { db } from '@/lib/db'
import { verifiedDomain } from '@/lib/db/schema'
import { eq } from 'drizzle-orm'
import { AppShell } from '@/components/app-shell'

export default async function DomainsPage() { const session = await auth.api.getSession({ headers: await headers() }); if (!session?.user) redirect('/sign-in'); const domains = await db.select().from(verifiedDomain).where(eq(verifiedDomain.userId, session.user.id)); return <AppShell name={session.user.name}><div className="page-stack"><header className="page-header compact"><div><p className="eyebrow">OWNERSHIP / TRUSTED SURFACES</p><h1>Verified domains.</h1><p className="hero-copy">Ownership proof unlocks deeper checks. Manage the surfaces you have authorized here.</p></div></header><div className="assessment-list">{domains.length ? domains.map((domain) => <div className="domain-row" key={domain.id}><span className="status-dot good" /><strong>{domain.hostname}</strong><span>{domain.status}</span></div>) : <div className="empty-state">No verified domains yet. Start a scan and choose verified mode.</div>}</div></div></AppShell> }
