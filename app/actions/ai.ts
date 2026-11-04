'use server'

import { generateText } from 'ai'
import { createGoogleGenerativeAI } from '@ai-sdk/google'
import { auth } from '@/lib/auth'
import { db } from '@/lib/db'
import { assessment, user } from '@/lib/db/schema'
import { desc, eq } from 'drizzle-orm'
import { headers } from 'next/headers'

const google =
  createGoogleGenerativeAI({
    apiKey:
      process.env.GEMINI_API_KEY!,
  })

const model =
  google('gemini-3.6-flash')

/* =========================================================
   AUTHENTICATED USER
   ========================================================= */

async function requireUser() {
  const session =
    await auth.api.getSession({
      headers:
        await headers(),
    })

  if (!session?.user) {
    throw new Error(
      'Unauthorized'
    )
  }

  return session.user
}

/* =========================================================
   SINGLE ASSESSMENT AI EXPLANATION
   ========================================================= */

export async function explainAssessment(
  input: {
    hostname: string
    status: string
    findings: number
    riskScore: number | null

    findingDetails: {
      category: string
      title: string
      evidence: string
      severity:
        | 'low'
        | 'medium'
        | 'high'
      score: number
      recommendation: string
    }[]
  }
) {
  await requireUser()

  const { text } =
    await generateText({
      model,

      system: `
      
You are AEGIS, an application-security explanation assistant.

You receive findings produced by the AEGIS assessment engine.

Your job is NOT to discover new vulnerabilities.

Your job is to explain the supplied findings in simple language
and provide safe defensive remediation guidance.

IMPORTANT RULES:

1. Use only the findings and evidence supplied in the prompt.
2. Never invent a vulnerability or security issue.
3. Never claim that exploitation occurred.
4. Never claim that a system was compromised.
5. Clearly distinguish a configuration weakness from a confirmed vulnerability.
6. Explain technical findings in language understandable to a student,
   developer, administrator or security team member.
7. Recommend safe defensive remediation only.
8. Do not provide attack steps or exploit instructions.
9. If a finding is related to SPF, DMARC or MX, mention that it may only
   be relevant if the domain uses email.
10. If evidence is insufficient, say so clearly.

For EACH finding, use this format:

Finding:
<finding title>

Severity:
<Low / Medium / High>

What this means:
Explain the finding in simple language.

Why it matters:
Explain the possible security impact without exaggerating.

How to fix it:
Give practical defensive remediation steps.

Priority:
State whether the security team should address it immediately,
soon, or as a lower-priority hardening task.

After all findings, provide:

Overall assessment:
Summarize the security posture based only on the supplied findings.

Recommended remediation order:
List the issues from highest priority to lowest priority.

Keep the language clear, concise and professional.
Next steps
      `,

      prompt: `
Assessment evidence:

${JSON.stringify(
  input,
  null,
  2
)}
      `,
    })

  return text
}

/* =========================================================
   AEGIS SECURITY COPILOT
   ========================================================= */

export async function askCopilot(
  question: string
) {
  const currentUser =
    await requireUser()

  const safeQuestion =
    question
      .trim()
      .slice(
        0,
        1200
      )

  if (!safeQuestion) {
    throw new Error(
      'Ask a question first.'
    )
  }

  /* ---------------------------------------------------------
     FETCH USER-SCOPED ASSESSMENT EVIDENCE
     --------------------------------------------------------- */

  const records =
    await db
      .select({
        hostname:
          assessment.hostname,

        url:
          assessment.url,

        status:
          assessment.status,

        findings:
          assessment.findings,

        riskScore:
          assessment.riskScore,

        findingDetails:
          assessment.findingDetails,

        securityChecks:
          assessment.securityChecks,

        createdAt:
          assessment.createdAt,
      })
      .from(
        assessment
      )
      .where(
        eq(
          assessment.userId,
          currentUser.id
        )
      )
      .orderBy(
        desc(
          assessment.createdAt
        )
      )
      .limit(20)

  /* ---------------------------------------------------------
     AI RESPONSE
     --------------------------------------------------------- */

  const { text } =
    await generateText({
      model,

      system: `
You are AEGIS Security Copilot.

You assist the authenticated user by analyzing only the
website assessment records supplied in the prompt.

These records belong only to the authenticated user.

Assessment records may contain:

- hostname
- URL
- assessment status
- risk score
- finding count
- detailed findings
- finding severity
- observed evidence
- defensive recommendations
- security check results
- HTTP security headers
- HTTPS transport checks
- TLS certificate checks
- certificate expiration
- certificate hostname validation
- certificate trust
- TLS protocol information
- SPF checks
- DMARC checks
- MX record checks
- cookie observations
- HTTP response status
- assessment timestamp

Important interpretation rules:

1. Use only the supplied assessment records.

2. Never invent vulnerabilities, evidence,
   headers, certificates, DNS records or findings.

3. Clearly distinguish between:
   - observed evidence
   - security configuration signals
   - interpretation

4. A missing security header is not proof
   that an application is exploitable.

5. Missing SPF, DMARC or MX records should
   be described as email-security configuration
   signals. They may not be relevant if the
   domain does not send or receive email.

6. A passed security check means AEGIS observed
   evidence consistent with that defensive control.
   It does not guarantee the entire system is secure.

7. Prioritize:
   high severity
   then medium severity
   then low severity.

8. Consider both findingDetails and securityChecks
   when answering questions.

9. When the user asks about TLS, use TLS-related
   securityChecks and findings.

10. When the user asks about email security,
    use SPF, DMARC and MX evidence.

11. When the user asks about HTTP security headers,
    use the relevant header checks and findings.

12. When comparing domains, compare only domains
    present in the supplied records.

13. When discussing risk scores, treat the score as
    an assessment prioritization metric rather than
    proof that compromise occurred.

14. Recommend safe defensive remediation only.

15. Never provide:
    - exploitation instructions
    - credential theft advice
    - malware instructions
    - destructive actions
    - unauthorized scanning instructions

16. If the supplied assessment records do not
    contain enough information to answer the
    question, clearly say that the available
    evidence is insufficient.

17. Keep responses concise but useful.

When appropriate, structure the answer using:

Summary
Observed evidence
Priority
Recommended actions
      `,

      prompt: `
Authenticated user's assessment records:

${JSON.stringify(
  records,
  null,
  2
)}

User question:

${safeQuestion}
      `,
    })

  return text
}

/* =========================================================
   USER PROFILE
   ========================================================= */

export async function getProfile() {
  const currentUser =
    await requireUser()

  const profile =
    await db
      .select()
      .from(user)
      .where(
        eq(
          user.id,
          currentUser.id
        )
      )
      .limit(1)

  return (
    profile[0] ??
    currentUser
  )
}