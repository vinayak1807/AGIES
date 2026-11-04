import { notFound, redirect } from 'next/navigation'
import { headers } from 'next/headers'
import { auth } from '@/lib/auth'
import { db } from '@/lib/db'
import { assessment } from '@/lib/db/schema'
import { and, eq } from 'drizzle-orm'
import { AppShell } from '@/components/app-shell'
import { Report } from '@/components/report'

export default async function ReportPage({ params }: { params: Promise<{ id: string }> }) { const session = await auth.api.getSession({ headers: await headers() }); if (!session?.user) redirect('/sign-in'); const { id } = await params; const rows = await db.select().from(assessment).where(and(eq(assessment.id, id), eq(assessment.userId, session.user.id))).limit(1); if (!rows[0]) notFound(); return <AppShell name={session.user.name}><Report record={rows[0]} /></AppShell> }
