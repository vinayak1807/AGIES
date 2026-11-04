import { redirect } from 'next/navigation'
import { headers } from 'next/headers'
import { auth } from '@/lib/auth'
import { db } from '@/lib/db'
import { assessment } from '@/lib/db/schema'
import { desc, eq } from 'drizzle-orm'
import { AppShell } from '@/components/app-shell'
import { AssessmentsList } from '@/components/assessments-list'

export default async function AssessmentsPage() { const session = await auth.api.getSession({ headers: await headers() }); if (!session?.user) redirect('/sign-in'); const records = await db.select().from(assessment).where(eq(assessment.userId, session.user.id)).orderBy(desc(assessment.createdAt)); return <AppShell name={session.user.name}><AssessmentsList records={records} /></AppShell> }
