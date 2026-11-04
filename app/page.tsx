import { redirect } from 'next/navigation'
import { headers } from 'next/headers'
import { auth } from '@/lib/auth'
import { db } from '@/lib/db'
import { assessment, user, verifiedDomain } from '@/lib/db/schema'
import { desc, eq } from 'drizzle-orm'
import { AppShell } from '@/components/app-shell'
import { Overview } from '@/components/overview'

export default async function Page() {
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session?.user) redirect('/sign-in')
  const [records, domains, profile] = await Promise.all([
    db.select().from(assessment).where(eq(assessment.userId, session.user.id)).orderBy(desc(assessment.createdAt)).limit(8),
    db.select().from(verifiedDomain).where(eq(verifiedDomain.userId, session.user.id)),
    db.select().from(user).where(eq(user.id, session.user.id)).limit(1),
  ])
  return <AppShell name={profile[0]?.name ?? session.user.name}><Overview user={profile[0] ?? session.user} initialAssessments={records} domains={domains} /></AppShell>
}
