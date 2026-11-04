import { boolean, integer, jsonb, pgTable, text, timestamp } from 'drizzle-orm/pg-core'

export const user = pgTable('user', {
  id: text('id').primaryKey(), name: text('name').notNull(), email: text('email').notNull().unique(), emailVerified: boolean('emailVerified').notNull().default(false), image: text('image'), createdAt: timestamp('createdAt').notNull(), updatedAt: timestamp('updatedAt').notNull(),
})
export const session = pgTable('session', { id: text('id').primaryKey(), expiresAt: timestamp('expiresAt').notNull(), token: text('token').notNull().unique(), createdAt: timestamp('createdAt').notNull(), updatedAt: timestamp('updatedAt').notNull(), ipAddress: text('ipAddress'), userAgent: text('userAgent'), userId: text('userId').notNull() })
export const account = pgTable('account', { id: text('id').primaryKey(), accountId: text('accountId').notNull(), providerId: text('providerId').notNull(), userId: text('userId').notNull(), accessToken: text('accessToken'), refreshToken: text('refreshToken'), idToken: text('idToken'), accessTokenExpiresAt: timestamp('accessTokenExpiresAt'), refreshTokenExpiresAt: timestamp('refreshTokenExpiresAt'), scope: text('scope'), password: text('password'), createdAt: timestamp('createdAt').notNull(), updatedAt: timestamp('updatedAt').notNull() })
export const verification = pgTable('verification', { id: text('id').primaryKey(), identifier: text('identifier').notNull(), value: text('value').notNull(), expiresAt: timestamp('expiresAt').notNull(), createdAt: timestamp('createdAt'), updatedAt: timestamp('updatedAt') })
export type AssessmentFinding = {
  category: string
  title: string
  evidence: string
  severity: 'low' | 'medium' | 'high'
  score: number
  recommendation: string
}
export const assessment = pgTable('assessment', {
  id: text('id').primaryKey(),
  userId: text('userId').notNull(),
  url: text('url').notNull(),
  hostname: text('hostname').notNull(),
  status: text('status').notNull().default('queued'),
  riskScore: integer('riskScore'),
  findings: integer('findings').notNull().default(0),

  findingDetails: jsonb('findingDetails')
    .$type<AssessmentFinding[]>()
    .notNull()
    .default([]),
    securityChecks: jsonb('securityChecks')
  .$type<AssessmentCheck[]>()
  .notNull()
  .default([]),

  createdAt: timestamp('createdAt').notNull(),
  updatedAt: timestamp('updatedAt').notNull(),
})
export type AssessmentCheck = {
  category: string
  title: string
  status: 'passed' | 'warning' | 'info'
  detail: string
}
export const verifiedDomain = pgTable('verified_domain', { id: text('id').primaryKey(), userId: text('userId').notNull(), hostname: text('hostname').notNull(), token: text('token').notNull(), method: text('method').notNull().default('dns'), status: text('status').notNull().default('pending'), createdAt: timestamp('createdAt').notNull(), verifiedAt: timestamp('verifiedAt') })

export type Assessment = typeof assessment.$inferSelect
export type VerifiedDomain = typeof verifiedDomain.$inferSelect
export type User = typeof user.$inferSelect

