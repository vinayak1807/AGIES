import { redirect } from 'next/navigation'
import { headers } from 'next/headers'
import { auth } from '@/lib/auth'
import { AppShell } from '@/components/app-shell'
import { Dashboard } from '@/components/dashboard'

export default async function ScanPage() {
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session?.user) redirect('/sign-in')
  return <AppShell name={session.user.name}><Dashboard user={session.user} initialAssessments={[]} initialDomains={[]} /></AppShell>
}
