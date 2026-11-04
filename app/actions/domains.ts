'use server'

import { auth } from '@/lib/auth'
import { db } from '@/lib/db'
import { verifiedDomain } from '@/lib/db/schema'
import { and, eq } from 'drizzle-orm'
import { headers } from 'next/headers'
import { revalidatePath } from 'next/cache'
import { promises as dns } from 'node:dns'

async function getUserId() {
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session?.user) throw new Error('Unauthorized')
  return session.user.id
}

function hostnameFromInput(rawUrl: string) {
  let parsed: URL
  try { parsed = new URL(rawUrl.startsWith('http') ? rawUrl : `https://${rawUrl}`) } catch { throw new Error('Enter a valid public website URL') }
  if (!['http:', 'https:'].includes(parsed.protocol) || parsed.hostname.includes('.') === false || parsed.username || parsed.password) throw new Error('Enter a valid public website URL')
  return parsed.hostname.toLowerCase()
}

export async function requestDomainVerification(rawUrl: string) {
  const userId = await getUserId()
  const hostname = hostnameFromInput(rawUrl)
  const token = `aegis-verify=${crypto.randomUUID()}`
  const record = { id: crypto.randomUUID(), userId, hostname, token, method: 'dns', status: 'pending', createdAt: new Date(), verifiedAt: null }
  await db.insert(verifiedDomain).values(record)
  revalidatePath('/')
  return { hostname, token, recordId: record.id, instructions: `Create a TXT record at _aegis.${hostname} with this exact value: ${token}` }
}

export async function verifyDomain(recordId: string) {
  const userId = await getUserId()
  const records = await db.select().from(verifiedDomain).where(and(eq(verifiedDomain.id, recordId), eq(verifiedDomain.userId, userId))).limit(1)
  const record = records[0]
  if (!record) throw new Error('Verification request not found')
  const answers = await dns.resolveTxt(`_aegis.${record.hostname}`)
  const values = answers.flat()
  if (!values.includes(record.token)) throw new Error('TXT record not found yet. DNS changes can take a few minutes.')
  await db.update(verifiedDomain).set({ status: 'verified', verifiedAt: new Date() }).where(and(eq(verifiedDomain.id, recordId), eq(verifiedDomain.userId, userId)))
  revalidatePath('/')
  return { hostname: record.hostname, status: 'verified' }
}

export async function getVerifiedDomains() {
  const userId = await getUserId()
  return db.select().from(verifiedDomain).where(eq(verifiedDomain.userId, userId))
}

export async function isDomainVerified(hostname: string, userId: string) {
  const records = await db.select().from(verifiedDomain).where(and(eq(verifiedDomain.userId, userId), eq(verifiedDomain.hostname, hostname.toLowerCase()), eq(verifiedDomain.status, 'verified'))).limit(1)
  return Boolean(records[0])
}
