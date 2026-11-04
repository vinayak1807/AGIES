'use client'

import { useState } from 'react'
import Link from 'next/link'
import {
  Activity,
  ArrowLeft,
  Bot,
  CheckCircle2,
  LoaderCircle,
  ShieldAlert,
  ShieldCheck,
  TriangleAlert,
} from 'lucide-react'

import { explainAssessment } from '@/app/actions/ai'
import type {
  Assessment,
  AssessmentCheck,
  AssessmentFinding,
} from '@/lib/db/schema'

type RiskBand =
  | 'Low'
  | 'Moderate'
  | 'High'
  | 'Critical'
  | 'Unknown'

function getRiskBand(
  score: number | null
): RiskBand {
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

function getRiskBandClass(
  band: RiskBand
) {
  return `risk-band risk-band-${band.toLowerCase()}`
}

export function Report({
  record,
}: {
  record: Assessment
}) {
  const [analysis, setAnalysis] =
    useState('')

  const [loading, setLoading] =
    useState(false)

  const findingDetails:
    AssessmentFinding[] =
    Array.isArray(
      record.findingDetails
    )
      ? record.findingDetails
      : []

  const securityChecks:
    AssessmentCheck[] =
    Array.isArray(
      record.securityChecks
    )
      ? record.securityChecks
      : []

  const riskBand =
    getRiskBand(
      record.riskScore
    )

  const highFindings =
    findingDetails.filter(
      (finding) =>
        finding.severity === 'high'
    ).length

  const mediumFindings =
    findingDetails.filter(
      (finding) =>
        finding.severity === 'medium'
    ).length

  const lowFindings =
    findingDetails.filter(
      (finding) =>
        finding.severity === 'low'
    ).length

  const passedChecks =
    securityChecks.filter(
      (check) =>
        check.status === 'passed'
    ).length

  const warningChecks =
    securityChecks.filter(
      (check) =>
        check.status === 'warning'
    ).length

  const infoChecks =
    securityChecks.filter(
      (check) =>
        check.status === 'info'
    ).length

  const assessmentDate =
    record.createdAt
      ? new Date(
          record.createdAt
        ).toLocaleString()
      : 'Not available'

  async function run() {
    setLoading(true)

    try {
      setAnalysis(
        await explainAssessment({
          hostname:
            record.hostname,

          status:
            record.status,

          findings:
            record.findings,

          riskScore:
            record.riskScore,

          findingDetails,
        })
      )
    } catch (error) {
      setAnalysis(
        error instanceof Error
          ? error.message
          : 'AI analysis unavailable.'
      )
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="page-stack">

      <Link
        href="/assessments"
        className="back-link"
      >
        <ArrowLeft size={15} />
        Back to assessments
      </Link>

      <header className="page-header compact">

        <div>

          <p className="eyebrow">
            AEGIS / SECURITY ASSESSMENT
          </p>

          <h1>
            {record.hostname}
          </h1>

          <p className="hero-copy">
            {record.url}
          </p>

          <p className="report-meta">
            Assessment ID: {record.id}
          </p>

          <p className="report-meta">
            Assessment Date: {assessmentDate}
          </p>

        </div>

        <div className="report-score">

          <span>
            RISK SCORE
          </span>

          <strong>
            {record.riskScore ?? '—'}
          </strong>

          <small>
            /100
          </small>

          <span
            className={
              getRiskBandClass(
                riskBand
              )
            }
          >
            {riskBand.toUpperCase()}
          </span>

        </div>

      </header>

      {/* =============================================
          EXECUTIVE SUMMARY
         ============================================= */}

      <section className="report-summary-card">

        <div className="report-summary-heading">

          <div>

            <ShieldAlert
              size={20}
            />

            <div>

              <p className="eyebrow">
                EXECUTIVE SUMMARY
              </p>

              <h2>
                Assessment overview
              </h2>

            </div>

          </div>

          <span
            className={
              getRiskBandClass(
                riskBand
              )
            }
          >
            {riskBand.toUpperCase()}
          </span>

        </div>

        <p className="report-summary-copy">
          AEGIS completed a passive security assessment
          of{' '}
          <strong>
            {record.hostname}
          </strong>
          . The assessment identified{' '}
          <strong>
            {record.findings}
          </strong>{' '}
          review signal
          {record.findings === 1
            ? ''
            : 's'}
          . These findings represent publicly observable
          security configuration signals and do not prove
          successful exploitation or compromise.
        </p>

        <div className="report-summary-grid">

          <div>
            <span>
              Status
            </span>

            <strong>
              {record.status.toUpperCase()}
            </strong>
          </div>

          <div>
            <span>
              Total Findings
            </span>

            <strong>
              {record.findings}
            </strong>
          </div>

          <div>
            <span>
              High
            </span>

            <strong>
              {highFindings}
            </strong>
          </div>

          <div>
            <span>
              Medium
            </span>

            <strong>
              {mediumFindings}
            </strong>
          </div>

          <div>
            <span>
              Low
            </span>

            <strong>
              {lowFindings}
            </strong>
          </div>

          <div>
            <span>
              Security Checks
            </span>

            <strong>
              {securityChecks.length}
            </strong>
          </div>

        </div>

        <div className="report-check-summary">

          <span>
            <CheckCircle2 size={15} />
            Passed: {passedChecks}
          </span>

          <span>
            <TriangleAlert size={15} />
            Warnings: {warningChecks}
          </span>

          <span>
            <Activity size={15} />
            Information: {infoChecks}
          </span>

        </div>

      </section>

      {/* =============================================
          SECURITY CHECKS
         ============================================= */}

      <section className="security-checks-card">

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
            {securityChecks.length}{' '}
            checks
          </span>

        </div>

        {securityChecks.length > 0 ? (

          <div className="security-checks-list">

            {securityChecks.map(
              (
                check,
                index
              ) => (

                <div
                  key={`${check.title}-${index}`}
                  className={`security-check security-check-${check.status}`}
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
                        {check.title}
                      </strong>

                      <span>
                        {check.status.toUpperCase()}
                      </span>

                    </div>

                    <small>
                      {check.category}
                    </small>

                    <p>
                      {check.detail}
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
              Security check details are
              not available for this
              assessment.
            </p>

          </div>

        )}

      </section>

      <section className="report-grid">

        {/* =============================================
            DETAILED FINDINGS
           ============================================= */}

        <article className="report-card evidence-card">

          <div className="evidence-heading">

            <div>

              <ShieldAlert
                size={20}
              />

              <h2>
                Detailed security findings
              </h2>

            </div>

            <span className="finding-count">

              {record.findings}{' '}

              {record.findings === 1
                ? 'finding'
                : 'findings'}

            </span>

          </div>

          <p className="evidence-note">
            Passive evidence observed from the public
            response. No exploit attempts were performed.
          </p>

          {findingDetails.length > 0 ? (

            <div className="finding-details-list">

              {findingDetails.map(
                (
                  finding,
                  index
                ) => (

                  <article
                    key={`${finding.title}-${index}`}
                    className={`finding-detail severity-${finding.severity}`}
                  >

                    <div className="finding-detail-head">

                      <div>

                        <span
                          className={`severity-badge severity-${finding.severity}`}
                        >
                          {finding.severity.toUpperCase()}
                        </span>

                        <h3>
                          {finding.title}
                        </h3>

                      </div>

                      <span className="finding-score">
                        +{finding.score}
                      </span>

                    </div>

                    <div className="finding-meta">

                      <span>
                        {finding.category}
                      </span>

                    </div>

                    <div className="finding-evidence">

                      <strong>
                        Observed Evidence
                      </strong>

                      <p>
                        {finding.evidence}
                      </p>

                    </div>

                    <div className="finding-remediation">

                      <strong>
                        Recommended Remediation
                      </strong>

                      <p>
                        {finding.recommendation}
                      </p>

                    </div>

                  </article>

                )
              )}

            </div>

          ) : (

            <div className="empty-state">

              <CheckCircle2
                size={18}
              />

              <p>
                {record.findings === 0
                  ? 'No baseline security issues were detected.'
                  : 'Detailed evidence is not available for this older assessment. Run a new assessment to generate detailed findings.'}
              </p>

            </div>

          )}

        </article>

        {/* =============================================
            GEMINI EXPLANATION
           ============================================= */}

        <article className="report-card ai-card">

          <Bot size={20} />

          <p className="eyebrow">
            GEMINI / AI INTERPRETATION
          </p>

          <h2>
            Vulnerability explanation and prevention
          </h2>

          {analysis ? (

            <div className="ai-output">
              {analysis}
            </div>

          ) : (

            <>

              <p>
                Generate a simple-language explanation
                of each observed security finding,
                why it matters, how to prevent or
                remediate it, and which issues should
                be addressed first.
              </p>

              <button
                type="button"
                className="primary-link"
                onClick={run}
                disabled={loading}
              >

                {loading ? (

                  <>

                    <LoaderCircle
                      className="spin"
                      size={15}
                    />

                    Gemini is analyzing...

                  </>

                ) : (

                  <>

                    Explain findings & prevention

                    <Bot size={15} />

                  </>

                )}

              </button>

            </>

          )}

        </article>

      </section>

      {/* =============================================
          METHODOLOGY
         ============================================= */}

      <section className="report-method-card">

        <p className="eyebrow">
          ASSESSMENT METHODOLOGY
        </p>

        <h2>
          Passive security assessment
        </h2>

        <p>
          AEGIS reviews publicly observable security
          signals from the submitted website and its
          supporting infrastructure.
        </p>

        <p>
          Depending on the assessment mode, checks may
          include HTTPS transport, HTTP security headers,
          TLS certificate configuration, DNS and email
          security posture, cookie observations and HTTP
          response status.
        </p>

        <p>
          A passed check indicates that AEGIS observed
          evidence consistent with that control. It does
          not guarantee that the entire application is
          secure.
        </p>

      </section>

      {/* =============================================
          LIMITATIONS
         ============================================= */}

      <section className="report-limitations-card">

        <p className="eyebrow">
          LIMITATIONS
        </p>

        <h2>
          Interpretation of results
        </h2>

        <p>
          This assessment identifies publicly observable
          security configuration signals and defensive
          hardening opportunities.
        </p>

        <p>
          No destructive testing, credential attacks,
          malware execution or exploit attempts were
          performed as part of this passive assessment.
        </p>

        <p>
          Findings should be validated by the
          organization&apos;s security team in the
          context of the target application, architecture
          and intended business use.
        </p>

      </section>

    </div>
  )
}