'use server'

import { promises as dns } from 'dns'
import {
  checkServerIdentity,
  connect as tlsConnect,
  type PeerCertificate,
} from 'tls'

import { auth } from '@/lib/auth'
import { db } from '@/lib/db'

import {
  assessment,
  type AssessmentFinding,
  type AssessmentCheck,
} from '@/lib/db/schema'

import {
  and,
  desc,
  eq,
} from 'drizzle-orm'

import { headers } from 'next/headers'
import { revalidatePath } from 'next/cache'
import { isDomainVerified } from './domains'

/* =========================================================
   AUTHENTICATION
   ========================================================= */

async function getUserId() {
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

  return session.user.id
}

/* =========================================================
   GET ASSESSMENTS
   ========================================================= */

export async function getAssessments() {
  const userId =
    await getUserId()

  return db
    .select()
    .from(assessment)
    .where(
      eq(
        assessment.userId,
        userId
      )
    )
    .orderBy(
      desc(
        assessment.createdAt
      )
    )
    .limit(8)
}

/* =========================================================
   URL VALIDATION
   ========================================================= */

function parseUrl(
  rawUrl: string
) {
  let parsed: URL

  try {
    parsed = new URL(
      rawUrl.startsWith(
        'http://'
      ) ||
        rawUrl.startsWith(
          'https://'
        )
        ? rawUrl
        : `https://${rawUrl}`
    )
  } catch {
    throw new Error(
      'Enter a valid public website URL'
    )
  }

  if (
    ![
      'http:',
      'https:',
    ].includes(
      parsed.protocol
    ) ||
    !parsed.hostname.includes(
      '.'
    ) ||
    parsed.username ||
    parsed.password
  ) {
    throw new Error(
      'Enter a valid public website URL'
    )
  }

  return parsed
}

/* =========================================================
   SECURITY HEADER CONFIGURATION
   ========================================================= */

type HeaderCheck = {
  header: string
  title: string
  severity:
    | 'low'
    | 'medium'
    | 'high'
  score: number
  recommendation: string
}

const securityHeaderChecks: HeaderCheck[] =
  [
    {
      header:
        'content-security-policy',

      title:
        'Content Security Policy',

      severity: 'high',

      score: 18,

      recommendation:
        'Configure a Content-Security-Policy to restrict trusted sources of scripts, styles, frames and other resources.',
    },

    {
      header:
        'strict-transport-security',

      title:
        'HTTP Strict Transport Security',

      severity: 'high',

      score: 16,

      recommendation:
        'Enable Strict-Transport-Security after confirming that the site is fully available over HTTPS.',
    },

    {
      header:
        'x-frame-options',

      title:
        'Frame Protection',

      severity: 'medium',

      score: 10,

      recommendation:
        'Configure X-Frame-Options or an appropriate Content-Security-Policy frame-ancestors directive.',
    },

    {
      header:
        'x-content-type-options',

      title:
        'MIME Sniffing Protection',

      severity: 'medium',

      score: 8,

      recommendation:
        'Configure X-Content-Type-Options with the value nosniff.',
    },

    {
      header:
        'referrer-policy',

      title:
        'Referrer Policy',

      severity: 'low',

      score: 6,

      recommendation:
        'Configure an appropriate Referrer-Policy to limit unnecessary referrer information.',
    },

    {
      header:
        'permissions-policy',

      title:
        'Permissions Policy',

      severity: 'low',

      score: 5,

      recommendation:
        'Configure Permissions-Policy to restrict browser features that are not required.',
    },
  ]

/* =========================================================
   TLS CERTIFICATE HELPER
   ========================================================= */

type TlsResult = {
  certificate:
    | PeerCertificate
    | null

  authorized: boolean

  authorizationError:
    | Error
    | null

  protocol:
    | string
    | null
}

async function inspectTls(
  hostname: string
): Promise<TlsResult> {
  return new Promise(
    (
      resolve,
      reject
    ) => {
      const socket =
        tlsConnect({
          host: hostname,

          port: 443,

          servername:
            hostname,

          rejectUnauthorized:
            false,
        })

      const timeout =
        setTimeout(
          () => {
            socket.destroy()

            reject(
              new Error(
                'TLS connection timed out'
              )
            )
          },
          7000
        )

      socket.once(
        'secureConnect',
        () => {
          clearTimeout(
            timeout
          )

          const certificate =
            socket.getPeerCertificate(
              true
            )

          const result: TlsResult =
            {
              certificate:
                certificate &&
                Object.keys(
                  certificate
                ).length >
                  0
                  ? certificate
                  : null,

              authorized:
                socket.authorized,

              authorizationError:
                socket.authorizationError,

              protocol:
                socket.getProtocol(),
            }

          socket.end()

          resolve(result)
        }
      )

      socket.once(
        'error',
        (error) => {
          clearTimeout(
            timeout
          )

          reject(error)
        }
      )
    }
  )
}

/* =========================================================
   RISK SCORING ENGINE
   ========================================================= */

function calculateRiskScore(
  findings: AssessmentFinding[],
  httpStatus: number
) {
  let severityPoints = 0

  for (const finding of findings) {
    if (finding.severity === 'high') {
      severityPoints += 22
    } else if (finding.severity === 'medium') {
      severityPoints += 10
    } else {
      severityPoints += 4
    }
  }

  const categories = new Set(
    findings.map((finding) => finding.category)
  )

  const categoryBonus = Math.min(
    12,
    Math.max(0, categories.size - 1) * 3
  )

  let responsePenalty = 0

  if (httpStatus >= 500) {
    responsePenalty = 8
  } else if (httpStatus >= 400) {
    responsePenalty = 4
  }

  const weightedTotal =
    severityPoints +
    categoryBonus +
    responsePenalty

  const normalizedScore = Math.round(
    100 * (1 - Math.exp(-weightedTotal / 85))
  )

  return Math.min(
    100,
    Math.max(0, normalizedScore)
  )
}

/* =========================================================
   RISK BAND
   ========================================================= */

function getRiskBand(
  score: number | null
) {
  if (score === null) {
    return 'Unknown'
  }

  if (score >= 75) {
    return 'Critical'
  }

  if (score >= 50) {
    return 'High'
  }

  if (score >= 25) {
    return 'Moderate'
  }

  return 'Low'
}

/* =========================================================
   CREATE ASSESSMENT
   ========================================================= */

export async function createAssessment(
  rawUrl: string,

  mode:
    | 'passive'
    | 'verified' =
    'passive'
) {
  const userId =
    await getUserId()

  const parsed =
    parseUrl(rawUrl)

  const hostname =
    parsed.hostname.toLowerCase()

  const verified =
    await isDomainVerified(
      hostname,
      userId
    )

  if (
    mode ===
      'verified' &&
    !verified
  ) {
    throw new Error(
      'Verify this domain before running a deeper assessment.'
    )
  }

  const id =
    crypto.randomUUID()

  const now =
    new Date()

  /* =========================================================
     INITIAL DATABASE RECORD
     ========================================================= */

  await db
    .insert(assessment)
    .values({
      id,

      userId,

      url:
        parsed.toString(),

      hostname,

      status:
        'running',

      riskScore:
        null,

      findings:
        0,

      findingDetails:
        [],

      securityChecks:
        [],

      createdAt:
        now,

      updatedAt:
        now,
    })

  /* =========================================================
     FETCH WEBSITE
     ========================================================= */

  let response: Response

  try {
    response =
      await fetch(
        parsed.toString(),
        {
          method:
            'GET',

          redirect:
            'follow',

          signal:
            AbortSignal.timeout(
              10000
            ),

          headers: {
            'User-Agent':
              'Aegis-Passive-Check/1.0',

            Accept:
              'text/html,application/xhtml+xml',
          },

          cache:
            'no-store',
        }
      )
  } catch {
    await db
      .update(
        assessment
      )
      .set({
        status:
          'unreachable',

        updatedAt:
          new Date(),
      })
      .where(
        eq(
          assessment.id,
          id
        )
      )

    revalidatePath(
      '/'
    )

    revalidatePath(
      '/scan'
    )

    revalidatePath(
      '/assessments'
    )

    return {
      id,

      hostname,

      status:
        'unreachable',

      riskScore:
        null,

      findings:
        0,

      findingDetails:
        [],

      securityChecks:
        [],

      verified,

      httpStatus:
        null,

      detail:
        'The public host did not respond within 10 seconds.',
    }
  }

  /* =========================================================
     RESULT ARRAYS
     ========================================================= */

  const findingDetails:
    AssessmentFinding[] =
    []

  const securityChecks:
    AssessmentCheck[] =
    []

  let riskScore = 0

  /* =========================================================
     HTTP SECURITY HEADERS
     ========================================================= */

  for (
    const check of
    securityHeaderChecks
  ) {
    const present =
      response.headers.has(
        check.header
      )

    if (present) {
      securityChecks.push({
        category:
          'HTTP Security Headers',

        title:
          check.title,

        status:
          'passed',

        detail:
          `${check.header} header was detected.`,
      })
    } else {
      securityChecks.push({
        category:
          'HTTP Security Headers',

        title:
          check.title,

        status:
          'warning',

        detail:
          `${check.header} header was not detected.`,
      })

      findingDetails.push({
        category:
          'HTTP Security Headers',

        title:
          check.title,

        evidence:
          `${check.header} header was not detected in the public HTTP response.`,

        severity:
          check.severity,

        score:
          check.score,

        recommendation:
          check.recommendation,
      })

      riskScore +=
        check.score
    }
  }

  /* =========================================================
     HTTPS TRANSPORT
     ========================================================= */

  const insecureTransport =
    parsed.protocol !==
    'https:'

  if (
    insecureTransport
  ) {
    securityChecks.push({
      category:
        'Transport Security',

      title:
        'HTTPS Transport',

      status:
        'warning',

      detail:
        'The submitted website URL uses HTTP instead of HTTPS.',
    })

    findingDetails.push({
      category:
        'Transport Security',

      title:
        'Insecure HTTP Transport',

      evidence:
        'The submitted website URL uses HTTP instead of HTTPS.',

      severity:
        'high',

      score:
        20,

      recommendation:
        'Serve the application over HTTPS and redirect HTTP requests to HTTPS.',
    })

    riskScore += 20
  } else {
    securityChecks.push({
      category:
        'Transport Security',

      title:
        'HTTPS Transport',

      status:
        'passed',

      detail:
        'The submitted website uses HTTPS.',
    })
  }

  /* =========================================================
     TLS CERTIFICATE ANALYSIS
     ========================================================= */

  if (
    parsed.protocol ===
    'https:'
  ) {
    try {
      const tlsResult =
        await inspectTls(
          hostname
        )

      const certificate =
        tlsResult.certificate

      /* -------------------------------------------------------
         TLS HANDSHAKE
         ------------------------------------------------------- */

      securityChecks.push({
        category:
          'TLS Certificate',

        title:
          'TLS Connection',

        status:
          'passed',

        detail:
          `TLS handshake completed${
            tlsResult.protocol
              ? ` using ${tlsResult.protocol}`
              : ''
          }.`,
      })

      if (certificate) {
        /* -----------------------------------------------------
           CERTIFICATE ISSUER
           ----------------------------------------------------- */

        const issuer =
          certificate.issuer
            ?.CN ||
          certificate.issuer
            ?.O ||
          'Unknown issuer'

        securityChecks.push({
          category:
            'TLS Certificate',

          title:
            'Certificate Issuer',

          status:
            'info',

          detail:
            `Certificate issuer: ${issuer}.`,
        })

        /* -----------------------------------------------------
           CERTIFICATE EXPIRATION
           ----------------------------------------------------- */

        const validFrom =
          new Date(
            certificate.valid_from
          )

        const validTo =
          new Date(
            certificate.valid_to
          )

        const currentTime =
          Date.now()

        const millisecondsPerDay =
          1000 *
          60 *
          60 *
          24

        const daysRemaining =
          Math.ceil(
            (validTo.getTime() -
              currentTime) /
              millisecondsPerDay
          )

        if (
          validTo.getTime() <
          currentTime
        ) {
          securityChecks.push({
            category:
              'TLS Certificate',

            title:
              'Certificate Validity',

            status:
              'warning',

            detail:
              `The certificate expired on ${validTo.toISOString().slice(0, 10)}.`,
          })

          findingDetails.push({
            category:
              'TLS Certificate',

            title:
              'TLS Certificate Expired',

            evidence:
              `The certificate validity period ended on ${validTo.toISOString().slice(0, 10)}.`,

            severity:
              'high',

            score:
              20,

            recommendation:
              'Renew and deploy a valid TLS certificate for this hostname.',
          })

          riskScore += 20
        } else if (
          validFrom.getTime() >
          currentTime
        ) {
          securityChecks.push({
            category:
              'TLS Certificate',

            title:
              'Certificate Validity',

            status:
              'warning',

            detail:
              `The certificate is not valid until ${validFrom.toISOString().slice(0, 10)}.`,
          })

          findingDetails.push({
            category:
              'TLS Certificate',

            title:
              'TLS Certificate Not Yet Valid',

            evidence:
              `The certificate validity period begins on ${validFrom.toISOString().slice(0, 10)}.`,

            severity:
              'high',

            score:
              20,

            recommendation:
              'Review the deployed certificate and server clock before relying on this TLS configuration.',
          })

          riskScore += 20
        } else if (
          daysRemaining <=
          14
        ) {
          securityChecks.push({
            category:
              'TLS Certificate',

            title:
              'Certificate Expiration',

            status:
              'warning',

            detail:
              `Certificate expires in approximately ${daysRemaining} day${
                daysRemaining ===
                1
                  ? ''
                  : 's'
              }.`,
          })

          findingDetails.push({
            category:
              'TLS Certificate',

            title:
              'TLS Certificate Expiring Soon',

            evidence:
              `The certificate expires on ${validTo.toISOString().slice(0, 10)}, approximately ${daysRemaining} days from now.`,

            severity:
              'medium',

            score:
              10,

            recommendation:
              'Renew the TLS certificate before its expiration date and confirm automatic renewal is functioning.',
          })

          riskScore += 10
        } else if (
          daysRemaining <=
          30
        ) {
          securityChecks.push({
            category:
              'TLS Certificate',

            title:
              'Certificate Expiration',

            status:
              'warning',

            detail:
              `Certificate expires in approximately ${daysRemaining} days.`,
          })

          findingDetails.push({
            category:
              'TLS Certificate',

            title:
              'TLS Certificate Renewal Approaching',

            evidence:
              `The certificate expires on ${validTo.toISOString().slice(0, 10)}.`,

            severity:
              'low',

            score:
              5,

            recommendation:
              'Confirm certificate renewal is scheduled before the expiration date.',
          })

          riskScore += 5
        } else {
          securityChecks.push({
            category:
              'TLS Certificate',

            title:
              'Certificate Expiration',

            status:
              'passed',

            detail:
              `Certificate is valid until ${validTo.toISOString().slice(0, 10)} (${daysRemaining} days remaining).`,
          })
        }

        /* -----------------------------------------------------
           HOSTNAME MATCH
           ----------------------------------------------------- */

        const identityError =
          checkServerIdentity(
            hostname,
            certificate
          )

        if (
          identityError
        ) {
          securityChecks.push({
            category:
              'TLS Certificate',

            title:
              'Certificate Hostname',

            status:
              'warning',

            detail:
              'The certificate identity does not match the requested hostname.',
          })

          findingDetails.push({
            category:
              'TLS Certificate',

            title:
              'TLS Certificate Hostname Mismatch',

            evidence:
              `The certificate presented by ${hostname} did not pass hostname identity validation.`,

            severity:
              'high',

            score:
              18,

            recommendation:
              'Deploy a certificate whose Subject Alternative Name includes the requested hostname.',
          })

          riskScore += 18
        } else {
          securityChecks.push({
            category:
              'TLS Certificate',

            title:
              'Certificate Hostname',

            status:
              'passed',

            detail:
              `The certificate matches ${hostname}.`,
          })
        }

        /* -----------------------------------------------------
           TRUST / AUTHORIZATION
           ----------------------------------------------------- */

        if (
          tlsResult.authorized
        ) {
          securityChecks.push({
            category:
              'TLS Certificate',

            title:
              'Certificate Trust',

            status:
              'passed',

            detail:
              'The certificate chain was accepted by the local TLS trust store.',
          })
        } else {
          securityChecks.push({
            category:
              'TLS Certificate',

            title:
              'Certificate Trust',

            status:
              'warning',

            detail:
              tlsResult.authorizationError
                ? `TLS trust validation reported: ${tlsResult.authorizationError.message}.`
                : 'The certificate chain was not accepted by the local TLS trust store.',
          })

          findingDetails.push({
            category:
              'TLS Certificate',

            title:
              'TLS Certificate Trust Issue',

            evidence:
              tlsResult.authorizationError
                ? `TLS trust validation reported: ${tlsResult.authorizationError.message}.`
                : 'The certificate chain was not accepted by the local TLS trust store.',

            severity:
              'high',

            score:
              15,

            recommendation:
              'Review the certificate chain, intermediate certificates and certificate authority configuration.',
          })

          riskScore += 15
        }
      } else {
        securityChecks.push({
          category:
            'TLS Certificate',

          title:
            'Certificate Availability',

          status:
            'warning',

          detail:
            'No peer certificate details were available from the TLS connection.',
        })
      }
    } catch {
      securityChecks.push({
        category:
          'TLS Certificate',

        title:
          'TLS Certificate Inspection',

        status:
          'warning',

        detail:
          'AEGIS could not complete the passive TLS certificate inspection.',
      })

      findingDetails.push({
        category:
          'TLS Certificate',

        title:
          'TLS Certificate Inspection Failed',

        evidence:
          'A passive TLS connection to port 443 could not be completed for certificate inspection.',

        severity:
          'medium',

        score:
          8,

        recommendation:
          'Review HTTPS availability and the TLS configuration for this hostname.',
      })

      riskScore += 8
    }
  }

  /* =========================================================
     SPF
     ========================================================= */

  try {
    const txtRecords =
      await dns.resolveTxt(
        hostname
      )

    const flatRecords =
      txtRecords.map(
        (record) =>
          record.join('')
      )

    const spfRecord =
      flatRecords.find(
        (record) =>
          record
            .toLowerCase()
            .startsWith(
              'v=spf1'
            )
      )

    if (spfRecord) {
      securityChecks.push({
        category:
          'DNS / Email Security',

        title:
          'SPF',

        status:
          'passed',

        detail:
          'An SPF TXT record was detected.',
      })
    } else {
      securityChecks.push({
        category:
          'DNS / Email Security',

        title:
          'SPF',

        status:
          'warning',

        detail:
          'No SPF TXT record was detected.',
      })

      findingDetails.push({
        category:
          'DNS / Email Security',

        title:
          'SPF Record Not Detected',

        evidence:
          'No TXT record beginning with v=spf1 was detected for this domain.',

        severity:
          'medium',

        score:
          8,

        recommendation:
          'If this domain sends email, publish an SPF record identifying authorized mail senders.',
      })

      riskScore += 8
    }
  } catch {
    securityChecks.push({
      category:
        'DNS / Email Security',

      title:
        'SPF',

      status:
        'warning',

      detail:
        'No readable SPF TXT record was detected.',
    })

    findingDetails.push({
      category:
        'DNS / Email Security',

      title:
        'SPF Record Not Detected',

      evidence:
        'No readable SPF TXT record was detected for this domain.',

      severity:
        'medium',

      score:
        8,

      recommendation:
        'If this domain sends email, review and configure SPF.',
    })

    riskScore += 8
  }

  /* =========================================================
     DMARC
     ========================================================= */

  try {
    const records =
      await dns.resolveTxt(
        `_dmarc.${hostname}`
      )

    const flatRecords =
      records.map(
        (record) =>
          record.join('')
      )

    const dmarcRecord =
      flatRecords.find(
        (record) =>
          record
            .toLowerCase()
            .startsWith(
              'v=dmarc1'
            )
      )

    if (dmarcRecord) {
      securityChecks.push({
        category:
          'DNS / Email Security',

        title:
          'DMARC',

        status:
          'passed',

        detail:
          'A DMARC TXT record was detected.',
      })
    } else {
      securityChecks.push({
        category:
          'DNS / Email Security',

        title:
          'DMARC',

        status:
          'warning',

        detail:
          'No valid DMARC record was detected.',
      })

      findingDetails.push({
        category:
          'DNS / Email Security',

        title:
          'DMARC Record Not Detected',

        evidence:
          `No valid DMARC TXT record was detected at _dmarc.${hostname}.`,

        severity:
          'medium',

        score:
          10,

        recommendation:
          'If this domain sends email, configure DMARC after confirming SPF and DKIM alignment.',
      })

      riskScore += 10
    }
  } catch {
    securityChecks.push({
      category:
        'DNS / Email Security',

      title:
        'DMARC',

      status:
        'warning',

      detail:
        `No readable DMARC record was detected at _dmarc.${hostname}.`,
    })

    findingDetails.push({
      category:
        'DNS / Email Security',

      title:
        'DMARC Record Not Detected',

      evidence:
        `No readable DMARC TXT record was detected at _dmarc.${hostname}.`,

      severity:
        'medium',

      score:
        10,

      recommendation:
        'If this domain sends email, configure DMARC after confirming SPF and DKIM alignment.',
    })

    riskScore += 10
  }

  /* =========================================================
     MX RECORDS
     ========================================================= */

  try {
    const mxRecords =
      await dns.resolveMx(
        hostname
      )

    if (
      mxRecords.length >
      0
    ) {
      securityChecks.push({
        category:
          'DNS / Email Security',

        title:
          'MX Records',

        status:
          'passed',

        detail:
          `${mxRecords.length} MX record${
            mxRecords.length ===
            1
              ? ''
              : 's'
          } detected.`,
      })
    } else {
      securityChecks.push({
        category:
          'DNS / Email Security',

        title:
          'MX Records',

        status:
          'warning',

        detail:
          'No MX records were detected.',
      })

      findingDetails.push({
        category:
          'DNS / Email Security',

        title:
          'No MX Records Detected',

        evidence:
          'No mail exchange records were detected for this domain.',

        severity:
          'low',

        score:
          3,

        recommendation:
          'If this domain is intended to receive email, configure appropriate MX records.',
      })

      riskScore += 3
    }
  } catch {
    securityChecks.push({
      category:
        'DNS / Email Security',

      title:
        'MX Records',

      status:
        'warning',

      detail:
        'No readable MX records were detected.',
    })

    findingDetails.push({
      category:
        'DNS / Email Security',

      title:
        'MX Records Not Detected',

      evidence:
        'No readable MX records were detected for this domain.',

      severity:
        'low',

      score:
        3,

      recommendation:
        'If this domain is intended to receive email, review its MX configuration.',
    })

    riskScore += 3
  }

  /* =========================================================
     VERIFIED COOKIE CHECK
     ========================================================= */

  if (
    mode ===
    'verified'
  ) {
    const cookieHeader =
      response.headers.get(
        'set-cookie'
      )

    if (cookieHeader) {
      const secure =
        cookieHeader
          .toLowerCase()
          .includes(
            'secure'
          )

      if (secure) {
        securityChecks.push({
          category:
            'Cookie Security',

          title:
            'Secure Cookie Attribute',

          status:
            'passed',

          detail:
            'Observed cookies include the Secure attribute.',
        })
      } else {
        securityChecks.push({
          category:
            'Cookie Security',

          title:
            'Secure Cookie Attribute',

          status:
            'warning',

          detail:
            'An observed cookie did not include the Secure attribute.',
        })

        findingDetails.push({
          category:
            'Cookie Security',

          title:
            'Cookie Missing Secure Attribute',

          evidence:
            'A Set-Cookie response was observed without the Secure attribute.',

          severity:
            'medium',

          score:
            8,

          recommendation:
            'Use the Secure attribute for cookies that should only be transmitted over HTTPS.',
        })

        riskScore += 8
      }
    } else {
      securityChecks.push({
        category:
          'Cookie Security',

        title:
          'Cookie Observation',

        status:
          'info',

        detail:
          'No Set-Cookie header was observed in this response.',
      })
    }
  }

  /* =========================================================
     HTTP STATUS
     ========================================================= */

  securityChecks.push({
    category:
      'HTTP Response',

    title:
      'HTTP Response Status',

    status:
      response.status <
      400
        ? 'passed'
        : 'warning',

    detail:
      `Server returned HTTP ${response.status}.`,
  })

  if (
    response.status >=
    400
  ) {
    riskScore += 10
  }

  /* =========================================================
     FINAL RESULT
     ========================================================= */

  const findings =
    findingDetails.length

  riskScore =
    calculateRiskScore(
      findingDetails,
      response.status
    )

  const riskBand =
    getRiskBand(
      riskScore
    )

  const status =
    findings === 0
      ? 'clear'
      : 'findings'

  await db
    .update(assessment)
    .set({
      status,

      riskScore,

      findings,

      findingDetails,

      securityChecks,

      updatedAt:
        new Date(),
    })
    .where(
      eq(
        assessment.id,
        id
      )
    )

  revalidatePath(
    '/'
  )

  revalidatePath(
    '/scan'
  )

  revalidatePath(
    '/assessments'
  )

  return {
    id,

    hostname,

    status,

    riskScore,

    riskBand,

    findings,

    findingDetails,

    securityChecks,

    verified,

    httpStatus:
      response.status,

    detail: `${
      mode ===
      'verified'
        ? 'Verified-domain assessment'
        : 'Passive public assessment'
    } complete: ${
      findings === 0
        ? 'no baseline issues detected'
        : `${findings} review signal${
            findings ===
            1
              ? ''
              : 's'
          } found`
    }.`,
  }
}

/* =========================================================
   DELETE ASSESSMENT
   ========================================================= */

export async function deleteAssessment(
  id: string
) {
  const userId =
    await getUserId()

  if (!id) {
    throw new Error(
      'Assessment ID is required.'
    )
  }

  await db
    .delete(
      assessment
    )
    .where(
      and(
        eq(
          assessment.id,
          id
        ),

        eq(
          assessment.userId,
          userId
        )
      )
    )

  revalidatePath(
    '/assessments'
  )

  revalidatePath(
    '/scan'
  )

  return {
    success: true,
  }
}