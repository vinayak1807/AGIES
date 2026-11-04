'use client'

import { FormEvent, useState } from 'react'
import { createAssessment } from '@/app/actions/assessments'
import { explainAssessment } from '@/app/actions/ai'
import {
  requestDomainVerification,
  verifyDomain,
} from '@/app/actions/domains'
import { authClient } from '@/lib/auth-client'

import {
  Activity,
  ArrowUpRight,
  Bot,
  CheckCircle2,
  Download,
  Globe2,
  LoaderCircle,
  LogOut,
  Radar,
  ShieldCheck,
  TriangleAlert,
} from 'lucide-react'

import type {
  Assessment,
  AssessmentFinding,
  AssessmentCheck,
  User,
  VerifiedDomain,
} from '@/lib/db/schema'

type ScanMode = 'passive' | 'verified'

type ScanResult = {
  id: string
  hostname: string
  status: string
  riskScore: number | null
  riskBand: 'Low' | 'Moderate' | 'High' | 'Critical' | 'Unknown'
  findings: number
  findingDetails: AssessmentFinding[]
  securityChecks: AssessmentCheck[]
  verified?: boolean
  httpStatus?: number
  detail: string
}

function getRiskBand(
  score: number | null
): 'Low' | 'Moderate' | 'High' | 'Critical' | 'Unknown' {
  if (score === null) return 'Unknown'
  if (score >= 75) return 'Critical'
  if (score >= 50) return 'High'
  if (score >= 25) return 'Moderate'
  return 'Low'
}

function getRiskBandClass(
  band: 'Low' | 'Moderate' | 'High' | 'Critical' | 'Unknown'
) {
  return `risk-band risk-band-${band.toLowerCase()}`
}

/* =========================================================
   DOMAIN INPUT HELPERS
   User types: google.com
   Scanner receives: https://google.com
   ========================================================= */

function cleanDomainInput(value: string) {
  return value
    .trim()
    .replace(/^https?:\/\//i, '')
    .replace(/\s+/g, '')
    .replace(/\/.*$/, '')
}

function normalizeDomainUrl(value: string) {
  const domain = cleanDomainInput(value)
  return domain ? `https://${domain}` : ''
}

export function Dashboard({
  user,
  initialAssessments,
  initialDomains,
}: {
  user: User
  initialAssessments: Assessment[]
  initialDomains: VerifiedDomain[]
}) {
  const [url, setUrl] = useState('')
  const [mode, setMode] =
    useState<ScanMode>('passive')

  const [assessments, setAssessments] =
    useState(initialAssessments)

  const [domains, setDomains] =
    useState(initialDomains)

  const [running, setRunning] =
    useState(false)

  const [message, setMessage] =
    useState('')

  const [aiAnalysis, setAiAnalysis] =
    useState('')

  const [aiLoading, setAiLoading] =
    useState(false)

  const [scanResult, setScanResult] =
    useState<ScanResult | null>(null)

  const [verification, setVerification] =
    useState<{
      recordId: string
      hostname: string
      token: string
      instructions: string
    } | null>(null)

  /* =========================================================
     RUN ASSESSMENT
     ========================================================= */

  async function submit(
    e: FormEvent<HTMLFormElement>
  ) {
    e.preventDefault()

    setMessage('')
    setScanResult(null)
    setAiAnalysis('')
    setRunning(true)

    try {
      const normalizedUrl =
        normalizeDomainUrl(url)

      if (!normalizedUrl) {
        throw new Error(
          'Please enter a valid domain, for example google.com'
        )
      }

      const result =
        await createAssessment(
          normalizedUrl,
          mode
        )

      console.log('FULL RESULT:', result)
      console.log(
        'SECURITY CHECKS:',
        result.securityChecks
      )

      /* -------------------------------------------------------
         SHOW RESULT IMMEDIATELY
         ------------------------------------------------------- */

      setScanResult({
        id: result.id,
        hostname: result.hostname,
        status: result.status,
        riskScore: result.riskScore,

        riskBand:
          getRiskBand(result.riskScore),

        findings: result.findings,

        findingDetails:
          result.findingDetails ?? [],

        securityChecks:
          result.securityChecks ?? [],

        verified:
          result.verified,

        httpStatus:
          result.httpStatus ??
          undefined,

        detail:
          result.detail,
      })

      /* -------------------------------------------------------
         ADD TO LOCAL HISTORY
         ------------------------------------------------------- */

      setAssessments((items) => [
        {
          id: result.id,
          userId: user.id,
          url: normalizedUrl,
          hostname: result.hostname,
          status: result.status,
          riskScore:
            result.riskScore,
          findings:
            result.findings,

          findingDetails:
            result.findingDetails ??
            [],

          securityChecks:
            result.securityChecks ??
            [],

          createdAt:
            new Date(),

          updatedAt:
            new Date(),
        },

        ...items,
      ])

      setMessage(
        `${result.hostname}: ${result.detail}`
      )

      setUrl('')
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : 'Unable to complete check'
      )
    } finally {
      setRunning(false)
    }
  }

  /* =========================================================
     GEMINI ANALYSIS
     ========================================================= */

  async function generateAiAnalysis() {
    if (!scanResult) return

    setAiLoading(true)
    setAiAnalysis('')

    try {
      const result =
        await explainAssessment({
          hostname:
            scanResult.hostname,

          status:
            scanResult.status,

          findings:
            scanResult.findings,

          riskScore:
            scanResult.riskScore,

          findingDetails:
            scanResult.findingDetails,
        })

      setAiAnalysis(result)
    } catch (error) {
      setAiAnalysis(
        error instanceof Error
          ? error.message
          : 'Gemini analysis unavailable.'
      )
    } finally {
      setAiLoading(false)
    }
  }

  /* =========================================================
     DOMAIN VERIFICATION
     ========================================================= */

  async function startVerification() {
    try {
      const result =
        await requestDomainVerification(
          cleanDomainInput(url)
        )

      setVerification(result)

      setMessage(
        result.instructions
      )
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : 'Unable to start verification'
      )
    }
  }

  async function confirmVerification() {
    if (!verification) return

    try {
      await verifyDomain(
        verification.recordId
      )

      setDomains((items) => [
        ...items,

        {
          id:
            verification.recordId,

          userId:
            user.id,

          hostname:
            verification.hostname,

          token:
            verification.token,

          method:
            'dns',

          status:
            'verified',

          createdAt:
            new Date(),

          verifiedAt:
            new Date(),
        },
      ])

      setMessage(
        `${verification.hostname} is verified. Deeper checks are now unlocked.`
      )

      setVerification(null)
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : 'Verification failed'
      )
    }
  }

  return (
    <main className="dashboard">

      {/* =====================================================
          TOP BAR
         ===================================================== */}

      <header className="topbar">

        <div className="brand-mark">
          <Radar size={20} />

          AEGIS

          <span>˚</span>
        </div>

        <nav>
          <a
            className="active"
            href="#overview"
          >
            Overview
          </a>

          <a href="#history">
            History
          </a>

          <a href="#method">
            Methodology
          </a>
        </nav>

        <div className="operator">

          <span className="operator-dot" />

          <span>
            {user.name}
          </span>

          <button
            type="button"
            aria-label="Sign out"
            onClick={async () => {
              await authClient.signOut()

              window.location.href =
                '/sign-in'
            }}
          >
            <LogOut size={16} />
          </button>

        </div>

      </header>

      {/* =====================================================
          HERO
         ===================================================== */}

      <section
        className="hero"
        id="overview"
      >

        <div>

          <p className="eyebrow">
            MONITORING / PUBLIC SIGNALS
          </p>

          <h1>
            Make every
            <br />

            <em>
              perimeter legible.
            </em>
          </h1>

          <p className="hero-copy">
            Run a passive check on any
            public website. Verify domains
            you own to unlock deeper,
            permissioned checks.
          </p>

        </div>

        <div className="hero-orbit">

          <div className="orbit orbit-one" />

          <div className="orbit orbit-two" />

          <div className="orbit-core">

            <Radar size={32} />

            <span>
              LIVE
              <br />
              SCOPE
            </span>

          </div>

          <div className="orbit-tag">
            SAFETY
            <br />
            FIRST
          </div>

        </div>

      </section>

      {/* =====================================================
          SCAN FORM
         ===================================================== */}

      <section className="command-card">

        <div className="command-intro">

          <span className="step">
            01
          </span>

          <div>

            <p className="eyebrow">
              NEW SURFACE CHECK
            </p>

            <h2>
              What should we inspect?
            </h2>

            <p>
              Passive checks are public and
              non-invasive. Verified checks
              require DNS ownership proof.
            </p>

          </div>

        </div>

        {/* MODE SELECTOR */}

        <div className="mode-toggle">

          <button
            type="button"
            className={
              mode === 'passive'
                ? 'selected'
                : ''
            }
            onClick={() =>
              setMode('passive')
            }
          >
            <Globe2 size={16} />
            Public passive
          </button>

          <button
            type="button"
            className={
              mode === 'verified'
                ? 'selected'
                : ''
            }
            onClick={() =>
              setMode('verified')
            }
          >
            <ShieldCheck size={16} />
            Verified domain
          </button>

        </div>

        {/* URL FORM */}

        <form
          onSubmit={submit}
          className="url-form"
        >

          <Globe2 size={20} />

          <input
            type="text"
            value={url}
            onChange={(e) =>
              setUrl(
                cleanDomainInput(
                  e.target.value
                )
              )
            }
            placeholder="google.com"
            aria-label="Website domain"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            required
          />

          <button
            type="submit"
            disabled={running}
          >

            {running
              ? 'Inspecting…'
              : 'Analyze domain'}

            <ArrowUpRight
              size={16}
            />

          </button>

        </form>

        {/* DOMAIN OWNERSHIP */}

        {mode ===
          'verified' && (

          <button
            type="button"
            className="verify-link"
            onClick={
              startVerification
            }
          >
            I own this domain —
            start DNS verification
          </button>

        )}

        {/* VERIFICATION RESULT */}

        {verification && (

          <div className="verification-box">

            <strong>
              Add this TXT record:
            </strong>

            <code>
              {
                verification.instructions
              }
            </code>

            <button
              type="button"
              onClick={
                confirmVerification
              }
            >
              I added it —
              verify now
            </button>

          </div>

        )}

        {/* FORM MESSAGE */}

        {message && (

          <p className="form-note">
            {message}
          </p>

        )}

      </section>

      {/* =====================================================
          IMMEDIATE SCAN RESULT
         ===================================================== */}

      {scanResult && (

        <section className="scan-result-section">

          {/* -------------------------------------------------
              RESULT HEADER
             ------------------------------------------------- */}

          <div className="scan-result-header">

            <div>

              <p className="eyebrow">
                ASSESSMENT COMPLETE
              </p>

              <h2>
                {
                  scanResult.hostname
                }
              </h2>

              <p className="scan-result-summary">
                {
                  scanResult.detail
                }
              </p>

            </div>

            <div className="scan-result-score">

              <span>
                RISK SCORE
              </span>

              <strong>
                {
                  scanResult.riskScore ??
                  '—'
                }
              </strong>

              <small>
                /100
              </small>

              <span
                className={getRiskBandClass(
                  scanResult.riskBand
                )}
              >
                {scanResult.riskBand.toUpperCase()}
              </span>

            </div>

          </div>

          {/* -------------------------------------------------
              RESULT OVERVIEW
             ------------------------------------------------- */}

          <div className="scan-result-stats">

            <div>

              <span>
                Status
              </span>

              <strong>
                {scanResult.status.toUpperCase()}
              </strong>

            </div>

            <div>

              <span>
                Findings
              </span>

              <strong>
                {
                  scanResult.findings
                }
              </strong>

            </div>

            <div>

              <span>
                HTTP Status
              </span>

              <strong>
                {
                  scanResult.httpStatus ??
                  '—'
                }
              </strong>

            </div>

          </div>

          {/* =================================================
              SECURITY CHECKS
             ================================================= */}

          <div className="security-checks-card">

            <div className="security-checks-heading">

              <div>

                <ShieldCheck
                  size={19}
                />

                <div>

                  <p className="eyebrow">
                    SECURITY CHECKS
                  </p>

                  <h3>
                    Observed security posture
                  </h3>

                </div>

              </div>

              <span>
                {
                  scanResult
                    .securityChecks
                    .length
                }{' '}
                checks
              </span>

            </div>

            {scanResult.securityChecks
              .length > 0 ? (

              <div className="security-checks-list">

                {scanResult.securityChecks.map(
                  (
                    check,
                    index
                  ) => (

                    <div
                      className={`security-check security-check-${check.status}`}
                      key={`${check.title}-${index}`}
                    >

                      <div className="security-check-icon">

                        {check.status ===
                        'passed' ? (

                          <CheckCircle2
                            size={17}
                          />

                        ) : check.status ===
                          'warning' ? (

                          <TriangleAlert
                            size={17}
                          />

                        ) : (

                          <Activity
                            size={17}
                          />

                        )}

                      </div>

                      <div className="security-check-content">

                        <div className="security-check-title">

                          <strong>
                            {
                              check.title
                            }
                          </strong>

                          <span>
                            {
                              check.status.toUpperCase()
                            }
                          </span>

                        </div>

                        <small>
                          {
                            check.category
                          }
                        </small>

                        <p>
                          {
                            check.detail
                          }
                        </p>

                      </div>

                    </div>

                  )
                )}

              </div>

            ) : (

              <div className="empty-state">

                <Activity
                  size={18}
                />

                <p>
                  No check details were
                  returned for this
                  assessment.
                </p>

              </div>

            )}

          </div>

          {/* =================================================
              DETAILED FINDINGS
             ================================================= */}

          {scanResult
            .findingDetails
            .length > 0 ? (

            <div className="finding-details-list">

              {scanResult.findingDetails.map(
                (
                  finding,
                  index
                ) => (

                  <article
                    className={`finding-detail severity-${finding.severity}`}
                    key={`${finding.title}-${index}`}
                  >

                    <div className="finding-detail-head">

                      <div>

                        <span
                          className={`severity-badge severity-${finding.severity}`}
                        >
                          {
                            finding.severity.toUpperCase()
                          }
                        </span>

                        <h3>
                          {
                            finding.title
                          }
                        </h3>

                      </div>

                      <span className="finding-score">
                        +
                        {
                          finding.score
                        }
                      </span>

                    </div>

                    <div className="finding-meta">

                      <span>
                        {
                          finding.category
                        }
                      </span>

                    </div>

                    <div className="finding-evidence">

                      <strong>
                        Evidence
                      </strong>

                      <p>
                        {
                          finding.evidence
                        }
                      </p>

                    </div>

                    <div className="finding-remediation">

                      <strong>
                        Recommendation
                      </strong>

                      <p>
                        {
                          finding.recommendation
                        }
                      </p>

                    </div>

                  </article>

                )
              )}

            </div>

          ) : (

            <div className="scan-result-clear">

              <CheckCircle2
                size={20}
              />

              <span>
                No baseline security
                issues were detected.
              </span>

            </div>

          )}

          {/* =================================================
              GEMINI AI ANALYSIS
             ================================================= */}

          <div className="scan-ai-card">

            <div className="scan-ai-heading">

              <div>

                <Bot size={20} />

                <div>

                  <p className="eyebrow">
                    GEMINI / AI INTERPRETATION
                  </p>

                  <h3>
                    Defensive analysis
                  </h3>

                </div>

              </div>

            </div>

            {aiAnalysis ? (

              <div className="scan-ai-output">
                {aiAnalysis}
              </div>

            ) : (

              <>

                <p className="scan-ai-description">
                  Generate an AI-assisted
                  explanation using only
                  the security evidence
                  observed during this
                  assessment.
                </p>

                <button
                  type="button"
                  className="primary-link"
                  onClick={
                    generateAiAnalysis
                  }
                  disabled={
                    aiLoading
                  }
                >

                  {aiLoading ? (

                    <>

                      <LoaderCircle
                        size={15}
                        className="spin"
                      />

                      Gemini is
                      analyzing...

                    </>

                  ) : (

                    <>

                      <Bot size={15} />

                      Generate Gemini
                      analysis

                    </>

                  )}

                </button>

              </>

            )}

          </div>

          {/* -------------------------------------------------
              FULL ASSESSMENT
             ------------------------------------------------- */}

          <div className="scan-result-actions">
            <a
              href={`/api/assessments/${scanResult.id}/report`}
              className="primary-link"
                >
               Download PDF Report
               <Download size={15} />
            </a>

            <a
              href={`/assessments/${scanResult.id}`}
              className="primary-link"
            >
              View full assessment

              <ArrowUpRight
                size={15}
              />
            </a>

          </div>

        </section>

      )}

      {/* =====================================================
          STATS
         ===================================================== */}

      <section className="stats-grid">

        {/* SURFACE CHECKS */}

        <div className="stat-card">

          <div className="stat-icon">
            <Activity size={17} />
          </div>

          <span>
            Surface checks
          </span>

          <strong>
            {assessments.length
              .toString()
              .padStart(
                2,
                '0'
              )}
          </strong>

          <small>
            this workspace
          </small>

        </div>

        {/* VERIFIED DOMAINS */}

        <div className="stat-card">

          <div className="stat-icon">
            <ShieldCheck size={17} />
          </div>

          <span>
            Verified domains
          </span>

          <strong>
            {domains
              .filter(
                (domain) =>
                  domain.status ===
                  'verified'
              )
              .length
              .toString()
              .padStart(
                2,
                '0'
              )}
          </strong>

          <small>
            deeper checks unlocked
          </small>

        </div>

        {/* REVIEW SIGNALS */}

        <div className="stat-card">

          <div className="stat-icon">
            <TriangleAlert size={17} />
          </div>

          <span>
            Review signals
          </span>

          <strong>
            {assessments
              .reduce(
                (
                  sum,
                  item
                ) =>
                  sum +
                  item.findings,
                0
              )
              .toString()
              .padStart(
                2,
                '0'
              )}
          </strong>

          <small>
            across recent checks
          </small>

        </div>

      </section>

      {/* =====================================================
          HISTORY
         ===================================================== */}

      <section
        className="history-section"
        id="history"
      >

        <div className="section-heading">

          <div>

            <p className="eyebrow">
              RECENT ACTIVITY
            </p>

            <h2>
              Assessment history
            </h2>

          </div>

          <span>
            LAST 8 CHECKS
          </span>

        </div>

        <div className="assessment-list">

          {assessments.length ? (

            assessments.map(
              (item) => (

                <article
                  className="assessment-row"
                  key={item.id}
                >

                  <div className="assessment-status">

                    <span
                      className={
                        item.status ===
                        'clear'
                          ? 'status-dot good'
                          : 'status-dot warn'
                      }
                    />

                    <span>
                      {item.status}
                    </span>

                  </div>

                  <div className="assessment-host">

                    <strong>
                      {
                        item.hostname
                      }
                    </strong>

                    <small>
                      {new Date(
                        item.createdAt
                      )
                        .toISOString()
                        .replace(
                          'T',
                          ' '
                        )
                        .slice(
                          0,
                          19
                        ) +
                        ' UTC'}
                    </small>

                  </div>

                  <div className="assessment-score">

                    <strong>
                      {item.riskScore ===
                      null
                        ? '—'
                        : `${item.riskScore}/100`}
                    </strong>

                    <small>
                      {
                        item.findings
                      }{' '}
                      findings
                    </small>

                    <span
                      className={getRiskBandClass(
                        getRiskBand(item.riskScore)
                      )}
                    >
                      {getRiskBand(
                        item.riskScore
                      ).toUpperCase()}
                    </span>

                  </div>

                  <a
                    href={`/assessments/${item.id}`}
                    aria-label={`Open ${item.hostname} assessment`}
                  >
                    <ArrowUpRight
                      size={16}
                    />
                  </a>

                </article>

              )
            )

          ) : (

            <div className="empty-state">

              <CheckCircle2
                size={22}
              />

              <p>
                No assessments yet.
                Run a public passive
                check to begin.
              </p>

            </div>

          )}

        </div>

      </section>

      {/* =====================================================
          METHODOLOGY
         ===================================================== */}

      <section
        className="method-section"
        id="method"
      >

        <p className="eyebrow">
          METHOD / TRANSPARENCY
        </p>

        <h2>
          Useful signals, not reckless
          probing.
        </h2>

        <p>
          Passive checks read the public
          response surface: transport,
          security headers, DNS email
          posture, redirects, cookies,
          and availability. Verified
          checks are reserved for domains
          proven through DNS ownership.
        </p>

      </section>

    </main>
  )
}