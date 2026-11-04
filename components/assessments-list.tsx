'use client'

import { useState } from 'react'
import Link from 'next/link'
import {
  ArrowUpRight,
  FileSearch,
  Trash2,
  LoaderCircle,
  Download,
} from 'lucide-react'

import { deleteAssessment } from '@/app/actions/assessments'
import type { Assessment } from '@/lib/db/schema'

export function AssessmentsList({
  records,
}: {
  records: Assessment[]
}) {
  const [items, setItems] = useState(records)
  const [deletingId, setDeletingId] =
    useState<string | null>(null)

  async function handleDelete(
    id: string,
    hostname: string
  ) {
    const confirmed = window.confirm(
      `Are you sure you want to delete the assessment for ${hostname}?`
    )

    if (!confirmed) return

    try {
      setDeletingId(id)

      await deleteAssessment(id)

      setItems((current) =>
        current.filter(
          (item) =>
            item.id !== id
        )
      )
    } catch (error) {
      window.alert(
        error instanceof Error
          ? error.message
          : 'Unable to delete assessment.'
      )
    } finally {
      setDeletingId(null)
    }
  }

  return (
    <div className="page-stack">

      <header className="page-header compact">

        <div>

          <p className="eyebrow">
            EVIDENCE / HISTORY
          </p>

          <h1>
            Assessment ledger.
          </h1>

          <p className="hero-copy">
            Every public signal check, kept in one
            user-scoped record.
          </p>

        </div>

        <Link
          className="primary-link"
          href="/scan"
        >
          New scan
          <ArrowUpRight size={15} />
        </Link>

      </header>

      <div className="assessment-list">

        {items.length ? (

          items.map(
            (item) => (

              <article
                className="assessment-row"
                key={item.id}
              >

                <FileSearch size={17} />

                <Link
                  href={`/assessments/${item.id}`}
                  className="assessment-host assessment-main-link"
                >
                  <strong>
                    {item.hostname}
                  </strong>

                  <small>
                    {item.url}
                  </small>
                </Link>

                <span className="assessment-score">

                  <strong>
                    {item.riskScore ?? '—'}
                  </strong>

                  <small>
                    {item.findings} findings
                  </small>

                </span>

                <div className="assessment-actions">

                  {/* View Assessment */}

                  <Link
                    href={`/assessments/${item.id}`}
                    className="assessment-open-button"
                    aria-label={`Open ${item.hostname} assessment`}
                    title="View assessment"
                  >
                    <ArrowUpRight size={16} />
                  </Link>

                  {/* Download PDF */}

                  <a
                    href={`/api/assessments/${item.id}/report`}
                    className="assessment-download-button"
                    aria-label={`Download ${item.hostname} PDF report`}
                    title="Download PDF report"
                  >
                    <Download size={16} />
                  </a>

                  {/* Delete Assessment */}

                  <button
                    type="button"
                    className="delete-assessment-button"
                    onClick={() =>
                      handleDelete(
                        item.id,
                        item.hostname
                      )
                    }
                    disabled={
                      deletingId ===
                      item.id
                    }
                    aria-label={`Delete ${item.hostname} assessment`}
                    title="Delete assessment"
                  >
                    {deletingId === item.id ? (

                      <LoaderCircle
                        size={16}
                        className="spin"
                      />

                    ) : (

                      <Trash2 size={16} />

                    )}
                  </button>

                </div>

              </article>

            )
          )

        ) : (

          <div className="empty-state">
            No assessments yet. Start a passive scan
            to create your first record.
          </div>

        )}

      </div>

    </div>
  )
}