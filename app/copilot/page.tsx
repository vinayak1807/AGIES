import { redirect } from 'next/navigation'
import { headers } from 'next/headers'
import { auth } from '@/lib/auth'
import { AppShell } from '@/components/app-shell'
import { Copilot } from '@/components/copilot'

export default async function CopilotPage() { const session = await auth.api.getSession({ headers: await headers() }); if (!session?.user) redirect('/sign-in'); return <AppShell name={session.user.name}><Copilot /></AppShell> }
