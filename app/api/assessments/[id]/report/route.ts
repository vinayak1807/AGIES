import { NextResponse } from 'next/server'

import {
  PDFDocument,
  PDFFont,
  PDFPage,
  StandardFonts,
  rgb,
} from 'pdf-lib'

import { and, eq } from 'drizzle-orm'
import { headers } from 'next/headers'

import { auth } from '@/lib/auth'
import { db } from '@/lib/db'
import {
  assessment,
  type AssessmentCheck,
  type AssessmentFinding,
} from '@/lib/db/schema'

export const runtime = 'nodejs'

/* =========================================================
   AEGIS PDF CONSTANTS
========================================================= */

const PAGE_WIDTH = 595.28
const PAGE_HEIGHT = 841.89

const LEFT = 55
const RIGHT = 55
const CONTENT_WIDTH = PAGE_WIDTH - LEFT - RIGHT

const TOP_BAR_HEIGHT = 27
const FOOTER_Y = 28

const NAVY = rgb(0.035, 0.09, 0.18)
const BLUE = rgb(0.08, 0.57, 0.69)

const DARK = rgb(0.10, 0.12, 0.16)
const TEXT = rgb(0.19, 0.22, 0.27)
const MUTED = rgb(0.42, 0.46, 0.52)

const LIGHT = rgb(0.965, 0.97, 0.975)
const BORDER = rgb(0.84, 0.86, 0.89)

const WHITE = rgb(1, 1, 1)

const RED = rgb(0.78, 0.20, 0.20)
const ORANGE = rgb(0.80, 0.47, 0.08)
const GREEN = rgb(0.08, 0.52, 0.34)
const INFO_BLUE = rgb(0.16, 0.36, 0.68)

/* =========================================================
   TYPES
========================================================= */

type RiskBand =
  | 'LOW'
  | 'MODERATE'
  | 'HIGH'
  | 'CRITICAL'
  | 'UNKNOWN'

type Fonts = {
  regular: PDFFont
  bold: PDFFont
}

/* =========================================================
   BASIC HELPERS
========================================================= */

function safeText(
  value: unknown,
  fallback = 'Not available'
) {
  if (
    value === null ||
    value === undefined ||
    value === ''
  ) {
    return fallback
  }

  return String(value)
}

function cleanText(value: unknown) {
  return safeText(value)
    .replace(/\r/g, ' ')
    .replace(/\n+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function riskBand(score: number | null): RiskBand {
  if (score === null) return 'UNKNOWN'

  if (score >= 75) return 'CRITICAL'
  if (score >= 50) return 'HIGH'
  if (score >= 25) return 'MODERATE'

  return 'LOW'
}

function riskColor(band: RiskBand) {
  switch (band) {
    case 'CRITICAL':
      return RED

    case 'HIGH':
      return RED

    case 'MODERATE':
      return ORANGE

    case 'LOW':
      return GREEN

    default:
      return MUTED
  }
}

function severityColor(
  severity: AssessmentFinding['severity']
) {
  switch (severity) {
    case 'high':
      return RED

    case 'medium':
      return ORANGE

    case 'low':
      return GREEN

    default:
      return MUTED
  }
}

function checkColor(
  status: AssessmentCheck['status']
) {
  switch (status) {
    case 'passed':
      return GREEN

    case 'warning':
      return ORANGE

    case 'info':
      return INFO_BLUE

    default:
      return MUTED
  }
}

function formatDate(date: Date | string | null) {
  if (!date) {
    return new Date()
      .toLocaleDateString('en-GB', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      })
      .toUpperCase()
  }

  const parsed =
    date instanceof Date
      ? date
      : new Date(date)

  return parsed
    .toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    })
    .toUpperCase()
}

function makeReportId(id: string) {
  return `AEGIS-${id
    .replace(/-/g, '')
    .slice(0, 8)
    .toUpperCase()}`
}

function truncate(
  value: string,
  maxLength: number
) {
  if (value.length <= maxLength) {
    return value
  }

  return `${value.slice(
    0,
    maxLength - 3
  )}...`
}

/* =========================================================
   TEXT WRAPPING
========================================================= */

function wrapText(
  text: string,
  font: PDFFont,
  size: number,
  maxWidth: number
) {
  const cleaned = cleanText(text)

  if (!cleaned) return ['']

  const words = cleaned.split(' ')
  const lines: string[] = []

  let current = ''

  for (const word of words) {
    const proposed = current
      ? `${current} ${word}`
      : word

    const width = font.widthOfTextAtSize(
      proposed,
      size
    )

    if (
      width <= maxWidth ||
      !current
    ) {
      current = proposed
    } else {
      lines.push(current)
      current = word
    }
  }

  if (current) {
    lines.push(current)
  }

  return lines
}

function drawWrappedText({
  page,
  text,
  x,
  y,
  font,
  size,
  maxWidth,
  lineHeight,
  color = TEXT,
  maxLines,
}: {
  page: PDFPage
  text: string
  x: number
  y: number
  font: PDFFont
  size: number
  maxWidth: number
  lineHeight: number
  color?: ReturnType<typeof rgb>
  maxLines?: number
}) {
  let lines = wrapText(
    text,
    font,
    size,
    maxWidth
  )

  if (
    maxLines &&
    lines.length > maxLines
  ) {
    lines = lines.slice(0, maxLines)

    const lastIndex =
      lines.length - 1

    lines[lastIndex] = truncate(
      lines[lastIndex],
      90
    )
  }

  lines.forEach((line, index) => {
    page.drawText(line, {
      x,
      y:
        y -
        index * lineHeight,
      size,
      font,
      color,
    })
  })

  return (
    y -
    lines.length * lineHeight
  )
}

/* =========================================================
   STANDARD PAGE ELEMENTS
========================================================= */

function drawTopBar(
  page: PDFPage,
  fonts: Fonts
) {
  page.drawRectangle({
    x: 0,
    y:
      PAGE_HEIGHT -
      TOP_BAR_HEIGHT,
    width: PAGE_WIDTH,
    height: TOP_BAR_HEIGHT,
    color: NAVY,
  })

  page.drawRectangle({
    x: 0,
    y:
      PAGE_HEIGHT -
      TOP_BAR_HEIGHT -
      2,
    width: 140,
    height: 2,
    color: BLUE,
  })

  page.drawText(
    'AEGIS / SECURITY INTELLIGENCE',
    {
      x: LEFT,
      y:
        PAGE_HEIGHT -
        18,
      size: 7,
      font: fonts.bold,
      color: WHITE,
    }
  )

  const confidential =
    'CONFIDENTIAL'

  const confidentialWidth =
    fonts.bold.widthOfTextAtSize(
      confidential,
      7
    )

  page.drawText(
    confidential,
    {
      x:
        PAGE_WIDTH -
        RIGHT -
        confidentialWidth,
      y:
        PAGE_HEIGHT -
        18,
      size: 7,
      font: fonts.bold,
      color: WHITE,
    }
  )
}

function drawFooter(
  page: PDFPage,
  fonts: Fonts,
  hostname: string,
  reportId: string,
  pageNumber: number
) {
  page.drawLine({
    start: {
      x: LEFT,
      y: FOOTER_Y + 17,
    },
    end: {
      x:
        PAGE_WIDTH -
        RIGHT,
      y: FOOTER_Y + 17,
    },
    thickness: 0.6,
    color: BORDER,
  })

  page.drawText(
    `Passive Security Assessment | ${truncate(
      hostname,
      35
    )} | ${reportId}`,
    {
      x: LEFT,
      y: FOOTER_Y,
      size: 6.5,
      font: fonts.regular,
      color: MUTED,
    }
  )

  const pageText =
    String(pageNumber).padStart(
      2,
      '0'
    )

  const pageTextWidth =
    fonts.regular.widthOfTextAtSize(
      pageText,
      6.5
    )

  page.drawText(
    pageText,
    {
      x:
        PAGE_WIDTH -
        RIGHT -
        pageTextWidth,
      y: FOOTER_Y,
      size: 6.5,
      font: fonts.regular,
      color: MUTED,
    }
  )
}

function setupPage(
  pdfDoc: PDFDocument,
  fonts: Fonts,
  hostname: string,
  reportId: string,
  pageNumber: number
) {
  const page = pdfDoc.addPage([
    PAGE_WIDTH,
    PAGE_HEIGHT,
  ])

  drawTopBar(page, fonts)

  drawFooter(
    page,
    fonts,
    hostname,
    reportId,
    pageNumber
  )

  return page
}

/* =========================================================
   SECTION HEADING
========================================================= */

function drawSectionHeading({
  page,
  fonts,
  number,
  title,
  subtitle,
  y = 745,
}: {
  page: PDFPage
  fonts: Fonts
  number: string
  title: string
  subtitle?: string
  y?: number
}) {
  page.drawText(
    `${number} / SECURITY REPORT`,
    {
      x: LEFT,
      y,
      size: 7.5,
      font: fonts.bold,
      color: INFO_BLUE,
    }
  )

  page.drawText(
    title.toUpperCase(),
    {
      x: LEFT,
      y: y - 30,
      size: 18,
      font: fonts.bold,
      color: DARK,
    }
  )

  page.drawLine({
    start: {
      x: LEFT,
      y: y - 43,
    },
    end: {
      x:
        PAGE_WIDTH -
        RIGHT,
      y: y - 43,
    },
    thickness: 0.7,
    color: BORDER,
  })

  let nextY = y - 68

  if (subtitle) {
    nextY = drawWrappedText({
      page,
      text: subtitle,
      x: LEFT,
      y: nextY,
      font: fonts.regular,
      size: 8.5,
      maxWidth: CONTENT_WIDTH,
      lineHeight: 12,
      color: MUTED,
      maxLines: 3,
    })
  }

  return nextY - 10
}

/* =========================================================
   COVER PAGE
========================================================= */

function drawCover({
  pdfDoc,
  fonts,
  hostname,
  url,
  assessmentDate,
  score,
  band,
  findings,
  highCount,
  reportId,
}: {
  pdfDoc: PDFDocument
  fonts: Fonts
  hostname: string
  url: string
  assessmentDate: string
  score: number | null
  band: RiskBand
  findings: AssessmentFinding[]
  highCount: number
  reportId: string
}) {
  const page = setupPage(
    pdfDoc,
    fonts,
    hostname,
    reportId,
    1
  )

  page.drawText(
    'AEGIS',
    {
      x: LEFT,
      y: 705,
      size: 28,
      font: fonts.bold,
      color: DARK,
    }
  )

  page.drawText(
    'AUTONOMOUS WEBSITE',
    {
      x: 390,
      y: 708,
      size: 7,
      font: fonts.bold,
      color: MUTED,
    }
  )

  page.drawText(
    'SECURITY ASSESSMENT PLATFORM',
    {
      x: 358,
      y: 696,
      size: 7,
      font: fonts.bold,
      color: MUTED,
    }
  )

  page.drawLine({
    start: {
      x: LEFT,
      y: 675,
    },
    end: {
      x:
        PAGE_WIDTH -
        RIGHT,
      y: 675,
    },
    thickness: 2,
    color: BLUE,
  })

  page.drawText(
    'WEBSITE SECURITY',
    {
      x: LEFT,
      y: 635,
      size: 20,
      font: fonts.bold,
      color: DARK,
    }
  )

  page.drawText(
    'ASSESSMENT REPORT',
    {
      x: LEFT,
      y: 610,
      size: 20,
      font: fonts.bold,
      color: DARK,
    }
  )

  page.drawText(
    'Executive security posture review of publicly observable controls and configuration signals.',
    {
      x: LEFT,
      y: 585,
      size: 8,
      font: fonts.regular,
      color: MUTED,
    }
  )

  /* Target information */

  const infoY = 475
  const infoHeight = 48

  page.drawRectangle({
    x: LEFT,
    y: infoY,
    width: CONTENT_WIDTH,
    height: infoHeight,
    color: LIGHT,
    borderColor: BORDER,
    borderWidth: 0.7,
  })

  const firstColumn = 160
  const secondColumn = 205

  page.drawLine({
    start: {
      x:
        LEFT +
        firstColumn,
      y: infoY,
    },
    end: {
      x:
        LEFT +
        firstColumn,
      y:
        infoY +
        infoHeight,
    },
    color: BORDER,
    thickness: 0.7,
  })

  page.drawLine({
    start: {
      x:
        LEFT +
        firstColumn +
        secondColumn,
      y: infoY,
    },
    end: {
      x:
        LEFT +
        firstColumn +
        secondColumn,
      y:
        infoY +
        infoHeight,
    },
    color: BORDER,
    thickness: 0.7,
  })

  page.drawText(
    'TARGET',
    {
      x: LEFT + 10,
      y: infoY + 31,
      size: 6,
      font: fonts.bold,
      color: MUTED,
    }
  )

  page.drawText(
    truncate(hostname, 31),
    {
      x: LEFT + 10,
      y: infoY + 13,
      size: 7.5,
      font: fonts.bold,
      color: DARK,
    }
  )

  page.drawText(
    'ASSESSMENT',
    {
      x:
        LEFT +
        firstColumn +
        10,
      y: infoY + 31,
      size: 6,
      font: fonts.bold,
      color: MUTED,
    }
  )

  page.drawText(
    'Passive Security Assessment',
    {
      x:
        LEFT +
        firstColumn +
        10,
      y: infoY + 13,
      size: 7.3,
      font: fonts.bold,
      color: DARK,
    }
  )

  page.drawText(
    'DATE',
    {
      x:
        LEFT +
        firstColumn +
        secondColumn +
        10,
      y: infoY + 31,
      size: 6,
      font: fonts.bold,
      color: MUTED,
    }
  )

  page.drawText(
    assessmentDate,
    {
      x:
        LEFT +
        firstColumn +
        secondColumn +
        10,
      y: infoY + 13,
      size: 7.3,
      font: fonts.bold,
      color: DARK,
    }
  )

  /* Metric boxes */

  const metricsY = 370
  const metricsHeight = 64
  const metricWidth =
    CONTENT_WIDTH / 4

  const metrics = [
    {
      value:
        score === null
          ? '—'
          : String(score),
      label: 'RISK SCORE / 100',
      color: DARK,
    },
    {
      value: band,
      label: 'OVERALL RISK',
      color:
        riskColor(band),
    },
    {
      value:
        String(
          findings.length
        ),
      label: 'TOTAL FINDINGS',
      color: DARK,
    },
    {
      value:
        String(highCount),
      label: 'HIGH SEVERITY',
      color:
        highCount > 0
          ? RED
          : GREEN,
    },
  ]

  metrics.forEach(
    (metric, index) => {
      const x =
        LEFT +
        index *
          metricWidth

      page.drawRectangle({
        x,
        y: metricsY,
        width: metricWidth,
        height: metricsHeight,
        color: WHITE,
        borderColor: BORDER,
        borderWidth: 0.7,
      })

      const valueWidth =
        fonts.bold.widthOfTextAtSize(
          metric.value,
          19
        )

      page.drawText(
        metric.value,
        {
          x:
            x +
            metricWidth / 2 -
            valueWidth / 2,
          y: metricsY + 35,
          size: 19,
          font: fonts.bold,
          color:
            metric.color,
        }
      )

      const labelWidth =
        fonts.regular.widthOfTextAtSize(
          metric.label,
          5.6
        )

      page.drawText(
        metric.label,
        {
          x:
            x +
            metricWidth / 2 -
            labelWidth / 2,
          y: metricsY + 14,
          size: 5.6,
          font: fonts.regular,
          color: MUTED,
        }
      )
    }
  )

  /* Management snapshot */

  page.drawRectangle({
    x: LEFT,
    y: 245,
    width: CONTENT_WIDTH,
    height: 90,
    color: NAVY,
  })

  page.drawText(
    'MANAGEMENT SNAPSHOT',
    {
      x: LEFT + 15,
      y: 310,
      size: 7,
      font: fonts.bold,
      color: WHITE,
    }
  )

  const highest =
    findings.find(
      (item) =>
        item.severity ===
        'high'
    ) ??
    findings[0]

  const highestTitle =
    highest
      ? highest.title
      : 'No significant warning'

  const snapshot =
    `The assessed public security posture is ${band.toLowerCase()}. ` +
    `AEGIS identified ${findings.length} security review signals across publicly observable controls. ` +
    `The highest-priority areas include ${highestTitle}. ` +
    `No exploitation or intrusive testing was performed.`

  drawWrappedText({
    page,
    text: snapshot,
    x: LEFT + 15,
    y: 283,
    font: fonts.regular,
    size: 7.5,
    maxWidth:
      CONTENT_WIDTH - 30,
    lineHeight: 11,
    color: WHITE,
    maxLines: 4,
  })

  page.drawText(
    `REPORT ID / ${reportId}`,
    {
      x: LEFT,
      y: 185,
      size: 6.3,
      font: fonts.regular,
      color: MUTED,
    }
  )

  page.drawText(
    'CLASSIFICATION / CONFIDENTIAL - AUTHORIZED SECURITY REVIEW ONLY',
    {
      x: LEFT,
      y: 169,
      size: 6.3,
      font: fonts.regular,
      color: MUTED,
    }
  )

  void url
}

/* =========================================================
   EXECUTIVE SUMMARY
========================================================= */

function drawExecutiveSummary({
  pdfDoc,
  fonts,
  hostname,
  reportId,
  pageNumber,
  url,
  findings,
  band,
}: {
  pdfDoc: PDFDocument
  fonts: Fonts
  hostname: string
  reportId: string
  pageNumber: number
  url: string
  findings: AssessmentFinding[]
  band: RiskBand
}) {
  const page = setupPage(
    pdfDoc,
    fonts,
    hostname,
    reportId,
    pageNumber
  )

  let y = drawSectionHeading({
    page,
    fonts,
    number: '01',
    title: 'Executive Summary',
  })

  const highCount =
    findings.filter(
      (f) =>
        f.severity ===
        'high'
    ).length

  const mediumCount =
    findings.filter(
      (f) =>
        f.severity ===
        'medium'
    ).length

  const lowCount =
    findings.filter(
      (f) =>
        f.severity ===
        'low'
    ).length

  const summary =
    `AEGIS identified ${findings.length} security findings across publicly observable controls. ` +
    `${highCount} High, ${mediumCount} Medium and ${lowCount} Low findings were recorded. ` +
    `The overall assessed public security posture is ${band}.`

  y = drawWrappedText({
    page,
    text: summary,
    x: LEFT,
    y,
    font: fonts.regular,
    size: 9,
    maxWidth: CONTENT_WIDTH,
    lineHeight: 14,
    color: TEXT,
  })

  y -= 25

  const cardGap = 8
  const cardWidth =
    (
      CONTENT_WIDTH -
      cardGap * 3
    ) /
    4

  const cards = [
    {
      value: '0',
      label: 'CRITICAL',
      color: RED,
    },
    {
      value:
        String(highCount),
      label: 'HIGH',
      color: RED,
    },
    {
      value:
        String(
          mediumCount
        ),
      label: 'MEDIUM',
      color: ORANGE,
    },
    {
      value:
        String(lowCount),
      label: 'LOW',
      color: GREEN,
    },
  ]

  cards.forEach(
    (card, index) => {
      const x =
        LEFT +
        index *
          (
            cardWidth +
            cardGap
          )

      page.drawRectangle({
        x,
        y: y - 72,
        width: cardWidth,
        height: 72,
        color: LIGHT,
        borderColor: BORDER,
        borderWidth: 0.7,
      })

      const numberWidth =
        fonts.bold.widthOfTextAtSize(
          card.value,
          20
        )

      page.drawText(
        card.value,
        {
          x:
            x +
            cardWidth / 2 -
            numberWidth / 2,
          y: y - 33,
          size: 20,
          font: fonts.bold,
          color:
            card.color,
        }
      )

      const labelWidth =
        fonts.bold.widthOfTextAtSize(
          card.label,
          6.5
        )

      page.drawText(
        card.label,
        {
          x:
            x +
            cardWidth / 2 -
            labelWidth / 2,
          y: y - 55,
          size: 6.5,
          font: fonts.bold,
          color: MUTED,
        }
      )
    }
  )

  y -= 105

  page.drawText(
    'Management interpretation',
    {
      x: LEFT,
      y,
      size: 10,
      font: fonts.bold,
      color: DARK,
    }
  )

  y -= 20

  y = drawWrappedText({
    page,
    text:
      'The risk level does not indicate that the target has been compromised. ' +
      'It represents the relative priority of publicly observable security weaknesses recorded during this assessment. ' +
      'High-severity findings should be reviewed first.',
    x: LEFT,
    y,
    font: fonts.regular,
    size: 8.5,
    maxWidth: CONTENT_WIDTH,
    lineHeight: 13,
    color: TEXT,
  })

  y -= 40

  page.drawText(
    '02 / SECURITY REPORT',
    {
      x: LEFT,
      y,
      size: 7.5,
      font: fonts.bold,
      color: INFO_BLUE,
    }
  )

  page.drawText(
    'SCOPE & ASSESSMENT BOUNDARY',
    {
      x: LEFT,
      y: y - 30,
      size: 17,
      font: fonts.bold,
      color: DARK,
    }
  )

  page.drawLine({
    start: {
      x: LEFT,
      y: y - 43,
    },
    end: {
      x:
        PAGE_WIDTH -
        RIGHT,
      y: y - 43,
    },
    thickness: 0.7,
    color: BORDER,
  })

  const rows = [
    [
      'Target URL',
      url,
    ],
    [
      'Assessment Type',
      'Passive public security assessment',
    ],
    [
      'Testing Boundary',
      'Publicly observable security signals only',
    ],
    [
      'Intrusive Testing',
      'Not performed',
    ],
    [
      'Exploitation',
      'Not performed',
    ],
  ]

  let rowY =
    y - 75

  rows.forEach(
    ([label, value]) => {
      page.drawText(
        label,
        {
          x: LEFT,
          y: rowY,
          size: 7.5,
          font: fonts.bold,
          color: MUTED,
        }
      )

      page.drawText(
        truncate(value, 68),
        {
          x: LEFT + 130,
          y: rowY,
          size: 7.5,
          font: fonts.regular,
          color: DARK,
        }
      )

      rowY -= 25
    }
  )
}

/* =========================================================
   SECURITY DASHBOARD
========================================================= */

function drawSecurityDashboard({
  pdfDoc,
  fonts,
  hostname,
  reportId,
  pageNumber,
  checks,
}: {
  pdfDoc: PDFDocument
  fonts: Fonts
  hostname: string
  reportId: string
  pageNumber: number
  checks: AssessmentCheck[]
}) {
  const page = setupPage(
    pdfDoc,
    fonts,
    hostname,
    reportId,
    pageNumber
  )

  let y = drawSectionHeading({
    page,
    fonts,
    number: '03',
    title:
      'Security Posture Dashboard',
    subtitle:
      'A concise view of control status for security managers and remediation owners.',
  })

  const shownChecks =
    checks.slice(0, 15)

  const tableTop = y

  const col1 = 150
  const col2 = 250
  const col3 =
    CONTENT_WIDTH -
    col1 -
    col2

  page.drawRectangle({
    x: LEFT,
    y:
      tableTop - 25,
    width: CONTENT_WIDTH,
    height: 25,
    color: NAVY,
  })

  page.drawText(
    'CONTROL AREA',
    {
      x: LEFT + 8,
      y:
        tableTop - 16,
      size: 6.5,
      font: fonts.bold,
      color: WHITE,
    }
  )

  page.drawText(
    'SECURITY CHECK',
    {
      x:
        LEFT +
        col1 +
        8,
      y:
        tableTop - 16,
      size: 6.5,
      font: fonts.bold,
      color: WHITE,
    }
  )

  page.drawText(
    'STATUS',
    {
      x:
        LEFT +
        col1 +
        col2 +
        8,
      y:
        tableTop - 16,
      size: 6.5,
      font: fonts.bold,
      color: WHITE,
    }
  )

  let rowY =
    tableTop - 25

  shownChecks.forEach(
    (check, index) => {
      const height = 28

      rowY -= height

      page.drawRectangle({
        x: LEFT,
        y: rowY,
        width: CONTENT_WIDTH,
        height,
        color:
          index % 2 === 0
            ? WHITE
            : LIGHT,
        borderColor: BORDER,
        borderWidth: 0.35,
      })

      page.drawText(
        truncate(
          check.category,
          24
        ),
        {
          x: LEFT + 8,
          y: rowY + 10,
          size: 6.5,
          font: fonts.regular,
          color: TEXT,
        }
      )

      page.drawText(
        truncate(
          check.title,
          40
        ),
        {
          x:
            LEFT +
            col1 +
            8,
          y: rowY + 10,
          size: 6.5,
          font: fonts.regular,
          color: TEXT,
        }
      )

      page.drawText(
        check.status.toUpperCase(),
        {
          x:
            LEFT +
            col1 +
            col2 +
            8,
          y: rowY + 10,
          size: 6.5,
          font: fonts.bold,
          color:
            checkColor(
              check.status
            ),
        }
      )
    }
  )

  const passed =
    checks.filter(
      (check) =>
        check.status ===
        'passed'
    ).length

  const warning =
    checks.filter(
      (check) =>
        check.status ===
        'warning'
    ).length

  const passRate =
    checks.length
      ? Math.round(
          (
            passed /
            checks.length
          ) * 100
        )
      : 0

  const metricY = 105

  page.drawRectangle({
    x: LEFT,
    y: metricY,
    width: 225,
    height: 80,
    color: LIGHT,
    borderColor: BORDER,
    borderWidth: 0.7,
  })

  page.drawText(
    'PASS RATE',
    {
      x: LEFT + 15,
      y: metricY + 55,
      size: 7,
      font: fonts.bold,
      color: MUTED,
    }
  )

  page.drawText(
    `${passRate}%`,
    {
      x: LEFT + 15,
      y: metricY + 28,
      size: 22,
      font: fonts.bold,
      color:
        passRate >= 70
          ? GREEN
          : ORANGE,
    }
  )

  page.drawText(
    `${passed} of ${checks.length} checks passed`,
    {
      x: LEFT + 90,
      y: metricY + 31,
      size: 7,
      font: fonts.regular,
      color: TEXT,
    }
  )

  page.drawRectangle({
    x: LEFT + 245,
    y: metricY,
    width:
      CONTENT_WIDTH -
      245,
    height: 80,
    color: LIGHT,
    borderColor: BORDER,
    borderWidth: 0.7,
  })

  page.drawText(
    'ATTENTION REQUIRED',
    {
      x: LEFT + 260,
      y: metricY + 55,
      size: 7,
      font: fonts.bold,
      color: MUTED,
    }
  )

  page.drawText(
    String(warning),
    {
      x: LEFT + 260,
      y: metricY + 28,
      size: 22,
      font: fonts.bold,
      color: ORANGE,
    }
  )
}

/* =========================================================
   FINDING EXPLANATION
========================================================= */

function simpleMeaning(
  finding: AssessmentFinding
) {
  const title =
    finding.title.toLowerCase()

  if (
    title.includes(
      'strict transport'
    ) ||
    title.includes('hsts')
  ) {
    return 'HSTS tells supported browsers to continue using HTTPS for the website and helps avoid accidental downgrade to insecure HTTP.'
  }

  if (
    title.includes('frame')
  ) {
    return 'Frame protection controls whether another website can display this application inside a frame or iframe.'
  }

  if (
    title.includes('mime') ||
    title.includes(
      'content-type'
    )
  ) {
    return 'This security control helps prevent the browser from guessing a different content type than the server intended.'
  }

  if (
    title.includes(
      'referrer'
    )
  ) {
    return 'Referrer Policy controls how much navigation information a browser sends when a user moves to another website.'
  }

  if (
    title.includes(
      'permissions'
    )
  ) {
    return 'Permissions Policy allows a website to restrict browser capabilities that the application does not require.'
  }

  if (
    title.includes('spf')
  ) {
    return 'SPF identifies which mail systems are authorized to send email for the domain.'
  }

  if (
    title.includes('dmarc')
  ) {
    return 'DMARC tells receiving mail systems how to handle email that fails authentication and domain-alignment checks.'
  }

  if (
    title.includes('mx')
  ) {
    return 'MX records identify the mail servers that are intended to receive email for a domain.'
  }

  if (
    title.includes('cookie')
  ) {
    return 'Cookie security attributes help reduce unnecessary exposure of browser session and application cookies.'
  }

  return (
    `This finding indicates that the publicly observable ${finding.category.toLowerCase()} configuration could be strengthened.`
  )
}

function simpleImpact(
  finding: AssessmentFinding
) {
  const title =
    finding.title.toLowerCase()

  if (
    title.includes(
      'strict transport'
    ) ||
    title.includes('hsts')
  ) {
    return 'Without HSTS, first-visit or downgrade scenarios may create avoidable transport-security exposure when HTTP remains reachable.'
  }

  if (
    title.includes('frame')
  ) {
    return 'Weak frame protection can increase exposure to clickjacking-style interface deception when other conditions are present.'
  }

  if (
    title.includes('mime') ||
    title.includes(
      'content-type'
    )
  ) {
    return 'Missing MIME-sniffing protection can increase risk when unsafe content is interpreted differently by the browser.'
  }

  if (
    title.includes(
      'referrer'
    )
  ) {
    return 'A weak policy may disclose more URL or navigation information to external websites than necessary.'
  }

  if (
    title.includes(
      'permissions'
    )
  ) {
    return 'Without restrictions, unnecessary browser capabilities may remain available instead of being explicitly limited.'
  }

  if (
    title.includes('spf')
  ) {
    return 'If the domain sends email, weak SPF configuration can reduce resistance to email spoofing.'
  }

  if (
    title.includes('dmarc')
  ) {
    return 'If the domain is used for email, weak DMARC configuration can reduce protection against spoofing and phishing.'
  }

  if (
    title.includes('mx')
  ) {
    return 'If the domain receives email, missing or incorrect MX configuration may indicate incomplete mail routing.'
  }

  return (
    `The observed configuration signal may increase security exposure depending on how the website is deployed and used.`
  )
}

/* =========================================================
   DETAILED FINDING PAGES
========================================================= */

function drawFindingPage({
  pdfDoc,
  fonts,
  hostname,
  reportId,
  pageNumber,
  finding,
  index,
}: {
  pdfDoc: PDFDocument
  fonts: Fonts
  hostname: string
  reportId: string
  pageNumber: number
  finding: AssessmentFinding
  index: number
}) {
  const page = setupPage(
    pdfDoc,
    fonts,
    hostname,
    reportId,
    pageNumber
  )

  let y = drawSectionHeading({
    page,
    fonts,
    number: '04',
    title:
      'Detailed Security Findings',
  })

  const prefix =
    finding.category
      .toUpperCase()
      .includes('DNS')
      ? 'DNS'
      : finding.category
          .toUpperCase()
          .includes('TLS')
        ? 'TLS'
        : 'HTT'

  const findingId =
    `AEGIS-${prefix}-${String(
      index + 1
    ).padStart(3, '0')}`

  page.drawText(
    findingId,
    {
      x: LEFT,
      y,
      size: 8,
      font: fonts.bold,
      color: INFO_BLUE,
    }
  )

  const severity =
    finding.severity.toUpperCase()

  const severityWidth =
    fonts.bold.widthOfTextAtSize(
      severity,
      8
    )

  page.drawText(
    severity,
    {
      x:
        PAGE_WIDTH -
        RIGHT -
        severityWidth,
      y,
      size: 8,
      font: fonts.bold,
      color:
        severityColor(
          finding.severity
        ),
    }
  )

  y -= 35

  y = drawWrappedText({
    page,
    text: finding.title,
    x: LEFT,
    y,
    font: fonts.bold,
    size: 19,
    maxWidth:
      CONTENT_WIDTH - 20,
    lineHeight: 22,
    color: DARK,
    maxLines: 2,
  })

  y -= 4

  page.drawText(
    finding.category,
    {
      x: LEFT,
      y,
      size: 7.5,
      font: fonts.regular,
      color: MUTED,
    }
  )

  y -= 35

  const blocks = [
    {
      label:
        'OBSERVED EVIDENCE',
      text:
        finding.evidence,
    },
    {
      label:
        'WHAT THIS MEANS',
      text:
        simpleMeaning(
          finding
        ),
    },
    {
      label:
        'SECURITY IMPACT',
      text:
        simpleImpact(
          finding
        ),
    },
    {
      label:
        'RECOMMENDATION / PREVENTION',
      text:
        finding.recommendation,
    },
  ]

  blocks.forEach(
    (block) => {
      page.drawText(
        block.label,
        {
          x: LEFT,
          y,
          size: 7,
          font: fonts.bold,
          color: MUTED,
        }
      )

      y -= 18

      y = drawWrappedText({
        page,
        text: block.text,
        x: LEFT,
        y,
        font: fonts.regular,
        size: 9,
        maxWidth:
          CONTENT_WIDTH,
        lineHeight: 14,
        color: TEXT,
        maxLines: 6,
      })

      y -= 27
    }
  )

  const priority =
    finding.severity ===
    'high'
      ? 'Immediate / High'
      : finding.severity ===
          'medium'
        ? 'Planned / Medium'
        : 'Routine / Low'

  page.drawRectangle({
    x: LEFT,
    y: 115,
    width: CONTENT_WIDTH,
    height: 62,
    color: LIGHT,
    borderColor: BORDER,
    borderWidth: 0.7,
  })

  page.drawText(
    'REMEDIATION PRIORITY',
    {
      x: LEFT + 15,
      y: 153,
      size: 7,
      font: fonts.bold,
      color: MUTED,
    }
  )

  page.drawText(
    priority,
    {
      x: LEFT + 15,
      y: 131,
      size: 11,
      font: fonts.bold,
      color:
        severityColor(
          finding.severity
        ),
    }
  )
}

/* =========================================================
   EXPANDED VULNERABILITY ANALYSIS PAGE
   Adds technical context about the weakness itself, separate
   from the remediation and validation plan.
========================================================= */

function vulnerabilityAnalysis(finding: AssessmentFinding) {
  const title = finding.title.toLowerCase()
  const category = finding.category.toLowerCase()

  if (title.includes('content security policy') || title.includes('csp')) {
    return {
      technical: 'Content Security Policy (CSP) is a browser-enforced policy that limits the sources from which a page may load scripts, styles, frames and other resources. A missing or overly permissive policy reduces a defence-in-depth layer against some injected-content attacks. CSP does not by itself prove that cross-site scripting exists.',
      scenario: 'If an injection weakness exists elsewhere in the application, a weak policy may provide less resistance to loading or executing untrusted content. The practical outcome depends on the application’s code, browser behavior, allowed sources and other controls.',
      causes: 'Possible causes include an unset response header, a policy inherited from an incomplete default configuration, broad source wildcards, or legacy inline-script requirements. These are hypotheses to verify, not confirmed root causes.',
      impact: 'Potential consequences can include reduced browser-side containment of injected content and greater exposure of users’ sessions or application data if a separate injection path is present. Severity depends on data sensitivity and the application’s other protections.'
    }
  }
  if (title.includes('strict transport') || title.includes('hsts')) {
    return {
      technical: 'HTTP Strict Transport Security (HSTS) tells supporting browsers to use HTTPS for a domain for a defined period. When the header is absent or unsuitable, browsers may not retain this instruction after a first secure visit. HSTS complements valid TLS and HTTP-to-HTTPS redirects; it does not replace them.',
      scenario: 'Where HTTP remains reachable, a user’s initial navigation or a downgrade situation may expose them to weaker transport protection before the browser has learned the HSTS policy. Actual exploitability depends on network conditions, redirects, browser state and TLS configuration.',
      causes: 'Possible causes include a missing web-server/CDN header, inconsistent configuration across routes, or a policy omitted during deployment. Confirm the exact response and whether subdomains are intended to be covered.',
      impact: 'Potential impact is weaker enforcement of HTTPS by returning browsers and increased opportunity for transport downgrade or interception in relevant circumstances. The observation does not establish that traffic was intercepted.'
    }
  }
  if (title.includes('frame') || title.includes('x-frame')) {
    return {
      technical: 'Frame protections such as Content-Security-Policy frame-ancestors and X-Frame-Options control whether other origins can embed a page in a frame. This helps protect interactive pages from clickjacking, where a user may be tricked into interacting with a concealed or misleading interface.',
      scenario: 'If a sensitive page can be embedded by an untrusted site, an attacker may attempt to overlay or disguise interface elements and induce unintended clicks. The scenario depends on whether the page has meaningful user actions and whether browser protections or application controls block the embedding.',
      causes: 'Possible causes include missing response headers, a policy that permits too many origins, or inconsistent settings between application and proxy layers. Check sensitive routes individually.',
      impact: 'Potential impact includes unintended user actions or changes made through an authenticated session. A missing header alone does not prove that a successful clickjacking attack is possible.'
    }
  }
  if (title.includes('mime') || title.includes('content-type') || title.includes('nosniff')) {
    return {
      technical: 'X-Content-Type-Options: nosniff instructs browsers not to reinterpret certain responses as a different content type. Accurate Content-Type headers and safe handling of uploaded files are also important, particularly where user-controlled content is served.',
      scenario: 'If content is served with ambiguous or incorrect media types, browser interpretation may differ from the server’s intention. Risk is more relevant when untrusted files or content are hosted on the same origin as sensitive application pages.',
      causes: 'Possible causes include default server configuration, CDN behavior, missing middleware or file-serving routes that bypass shared security headers. Inspect multiple response types rather than relying on a single page.',
      impact: 'Potential impact depends on the content being served and its origin relationship with the application. The finding does not establish that a malicious file exists or that script execution occurred.'
    }
  }
  if (title.includes('referrer')) {
    return {
      technical: 'Referrer-Policy governs how much of the source URL is included in the Referer header when a browser navigates or requests another resource. A stricter policy can reduce unnecessary disclosure of paths or query parameters to external origins.',
      scenario: 'If sensitive values are placed in URLs and the policy permits full referrer information to leave the site, an external destination may receive more navigation detail than intended. Avoid placing secrets or session tokens in URLs regardless of this header.',
      causes: 'Possible causes include an absent header, a permissive policy, or inconsistent policies across routes. Review URL design and third-party integrations as well as the header.',
      impact: 'Potential impact is information disclosure through navigation metadata. Actual exposure depends on URL contents, browser behavior and destinations contacted by the page.'
    }
  }
  if (title.includes('permissions')) {
    return {
      technical: 'Permissions-Policy allows a site to restrict browser features such as camera, microphone, geolocation and other capabilities. The policy should reflect the features required by the application and the origins permitted to use them.',
      scenario: 'If a feature is available to contexts that do not need it, embedded or third-party content may retain unnecessary browser capability access subject to browser permission rules and user consent. The header alone does not grant access to a device.',
      causes: 'Possible causes include no explicit policy, a broad allowlist, or policy configuration not shared across all response routes. Identify the features actually used before tightening directives.',
      impact: 'Potential impact is an unnecessarily broad browser capability surface. Whether any feature can be used still depends on browser support, permissions, origin rules and user interaction.'
    }
  }
  if (title.includes('spf')) {
    return {
      technical: 'Sender Policy Framework (SPF) is a DNS-published policy used by receiving mail systems to check whether a sending host is authorized for a domain. SPF is one component of email authentication and should be coordinated with DKIM and DMARC.',
      scenario: 'If the domain sends email and the SPF record is absent or incorrectly scoped, receiving systems may have less reliable evidence for distinguishing authorized senders from spoofed messages. SPF alone does not guarantee that a message is legitimate.',
      causes: 'Possible causes include an unconfigured record, stale provider entries, multiple SPF records, or an authorization list that does not match current senders. Confirm the domain’s actual email usage and sender inventory first.',
      impact: 'Potential impact includes reduced email-authentication reliability and increased spoofing risk. The result depends on receiver policy, DKIM, DMARC alignment and the domain’s mail setup.'
    }
  }
  if (title.includes('dmarc')) {
    return {
      technical: 'Domain-based Message Authentication, Reporting and Conformance (DMARC) lets a domain publish how receivers should handle messages that fail SPF/DKIM authentication with alignment checks, and can provide aggregate reports. Policy strength should be introduced after legitimate senders are inventoried.',
      scenario: 'When a domain is used for email but DMARC is absent or only monitoring, receivers may not receive a strong domain-published instruction to quarantine or reject failing messages. Receiver behavior varies and DMARC does not stop every impersonation technique.',
      causes: 'Possible causes include no DMARC record, a monitoring-only policy retained indefinitely, or incomplete SPF/DKIM alignment. Review reports before changing enforcement.',
      impact: 'Potential impact is reduced control over handling unauthenticated mail claiming to be from the domain and less visibility into authentication failures. A weak policy is not proof that spoofed messages were delivered.'
    }
  }
  if (title.includes('mx')) {
    return {
      technical: 'Mail Exchange (MX) records identify mail servers intended to receive email for a domain. Their absence is only a concern when the domain is expected to receive mail; some domains intentionally do not operate inbound email.',
      scenario: 'If inbound email is required but MX records are missing or incorrect, senders may be unable to route messages to the intended mail service. This is primarily an availability/configuration issue rather than evidence of compromise.',
      causes: 'Possible causes include incomplete DNS setup, a migration in progress, incorrect priorities/targets, or a domain that is not intended to receive mail. Confirm business requirements and provider instructions.',
      impact: 'Potential impact is failed or misrouted inbound email for a domain that depends on mail delivery. Do not classify the absence as a vulnerability until intended mail use is confirmed.'
    }
  }
  if (title.includes('cookie')) {
    return {
      technical: 'Cookie attributes influence how browsers send and expose cookies. Secure limits transmission to HTTPS, HttpOnly prevents access through ordinary client-side scripts, and SameSite controls some cross-site sending behavior. Appropriate settings depend on cookie purpose and authentication flows.',
      scenario: 'If a sensitive session cookie lacks suitable attributes, it may have more exposure to transport or cross-site contexts than necessary. HttpOnly does not prevent all consequences of cross-site scripting, and SameSite is not a complete CSRF defence in every design.',
      causes: 'Possible causes include framework defaults, custom cookie creation, proxy behavior or inconsistent settings between authentication and application routes. Inspect actual Set-Cookie responses for each sensitive cookie.',
      impact: 'Potential impact is increased risk to session confidentiality or cross-site request behavior depending on the missing attribute. The finding does not demonstrate session theft or account compromise.'
    }
  }
  if (category.includes('tls') || title.includes('certificate') || title.includes('https')) {
    return {
      technical: 'TLS protects data in transit and relies on valid certificates, a trusted certificate chain, hostname matching, supported protocol versions and appropriate server configuration. A certificate or TLS observation should be interpreted against the exact hostname and connection tested.',
      scenario: 'Depending on the specific observed issue, clients may see trust warnings, fail to establish a secure connection, or negotiate weaker-than-intended transport settings. The exact risk cannot be concluded without the certificate and protocol evidence.',
      causes: 'Possible causes include certificate expiry, hostname mismatch, incomplete chain installation, stale configuration on a load balancer/CDN, or legacy protocol settings. Treat these as possibilities until verified.',
      impact: 'Potential impact may involve reduced transport confidentiality/integrity or connection reliability. This assessment signal alone does not mean traffic was decrypted or intercepted.'
    }
  }
  if (category.includes('dns')) {
    return {
      technical: 'DNS records publish information used to locate services and apply domain policies. The security significance of a record depends on its type, value, authoritative source and the domain’s intended configuration.',
      scenario: 'A missing, unexpected or inconsistent record may cause service-routing problems or weaken a domain control, depending on the record type. Public DNS observations can also be affected by TTLs, caching and recent migrations.',
      causes: 'Possible causes include a stale record, incomplete migration, provider-specific configuration, split-horizon DNS or an intentional absence. Compare results with the authoritative zone and approved design.',
      impact: 'Potential impact ranges from service availability issues to a weaker domain policy, depending on the exact record. The observation should not be treated as proof of takeover or exploitation without further evidence.'
    }
  }
  return {
    technical: `${simpleMeaning(finding)} The scanner's result should be interpreted together with the exact response or DNS/TLS evidence, the affected route, and the application's intended configuration.`,
    scenario: 'A weakness may create an opportunity for misuse only when the relevant preconditions exist. Consider attacker prerequisites, required user interaction, exposed data, reachable functionality and any compensating controls before concluding exploitability.',
    causes: 'Potential causes include default configuration, missing middleware, inconsistent settings between application and infrastructure layers, or an intentional exception. These are investigation leads and must be confirmed with the system owner.',
    impact: `${simpleImpact(finding)} The actual impact and severity depend on the affected asset, data sensitivity, reachability, existing safeguards and whether the observed condition can be reproduced.`
  }
}

function drawVulnerabilityAnalysisPage({
  pdfDoc, fonts, hostname, reportId, pageNumber, finding, index,
}: {
  pdfDoc: PDFDocument
  fonts: Fonts
  hostname: string
  reportId: string
  pageNumber: number
  finding: AssessmentFinding
  index: number
}) {
  const page = setupPage(pdfDoc, fonts, hostname, reportId, pageNumber)
  let y = drawSectionHeading({
    page, fonts, number: '04A', title: 'Vulnerability Analysis',
    subtitle: 'Technical explanation, plausible exposure scenarios and evidence interpretation for this observed finding.'
  })
  const prefix = finding.category.toUpperCase().includes('DNS') ? 'DNS' : finding.category.toUpperCase().includes('TLS') ? 'TLS' : 'HTT'
  const findingId = `AEGIS-${prefix}-${String(index + 1).padStart(3, '0')}`
  page.drawText(`${findingId}  /  ${finding.severity.toUpperCase()}`, {
    x: LEFT, y, size: 8, font: fonts.bold, color: severityColor(finding.severity)
  })
  y -= 20
  y = drawWrappedText({ page, text: finding.title, x: LEFT, y, font: fonts.bold, size: 15,
    maxWidth: CONTENT_WIDTH, lineHeight: 18, color: DARK, maxLines: 2 })
  y -= 12

  const details = vulnerabilityAnalysis(finding)
  const blocks = [
    ['1. TECHNICAL EXPLANATION', details.technical],
    ['2. OBSERVED SCANNER EVIDENCE', `Recorded evidence: ${cleanText(finding.evidence)}. This is the specific observation stored by the assessment. It should be checked against the live response or authoritative configuration before drawing a final conclusion.`],
    ['3. HOW THE WEAKNESS MAY MATTER', details.scenario],
    ['4. POTENTIAL SECURITY / BUSINESS IMPACT', details.impact],
    ['5. POSSIBLE ROOT CAUSES TO INVESTIGATE', details.causes],
    ['6. SCOPE AND CONFIDENCE NOTES', `Category: ${cleanText(finding.category)}. Severity assigned by AEGIS: ${cleanText(finding.severity)}. This report describes an observed configuration signal; it does not by itself prove successful exploitation. Confirm affected routes, deployment layers, business use and compensating controls.`],
  ]
  for (const [label, body] of blocks) {
    page.drawText(label, { x: LEFT, y, size: 7, font: fonts.bold, color: INFO_BLUE })
    y -= 14
    y = drawWrappedText({ page, text: body, x: LEFT, y, font: fonts.regular, size: 8.1,
      maxWidth: CONTENT_WIDTH, lineHeight: 10.8, color: TEXT, maxLines: 5 })
    y -= 13
  }

  page.drawRectangle({ x: LEFT, y: 65, width: CONTENT_WIDTH, height: 34,
    color: LIGHT, borderColor: BORDER, borderWidth: 0.7 })
  drawWrappedText({ page, text: 'Analyst note: distinguish the scanner observation from a confirmed exploitable vulnerability. Validate the condition, record reproducible evidence, and then use the remediation plan on the next page.',
    x: LEFT + 10, y: 86, font: fonts.regular, size: 7.4, maxWidth: CONTENT_WIDTH - 20,
    lineHeight: 9, color: TEXT, maxLines: 3 })
}

/* =========================================================
   DETAILED FINDING REMEDIATION PAGE
   Adds actionable implementation and validation detail
   without claiming that unperformed tests passed.
========================================================= */

function findingValidationSteps(finding: AssessmentFinding) {
  const title = finding.title.toLowerCase()
  const category = finding.category.toLowerCase()

  if (title.includes('content security policy') || title.includes('csp')) {
    return [
      'Inventory scripts, styles, images, fonts, frames and API endpoints actually required by the application.',
      'Deploy a restrictive Content-Security-Policy in report-only mode first and review browser violation reports.',
      'Remove unnecessary unsafe-inline / unsafe-eval allowances where feasible; use nonces or hashes for approved inline code.',
      'After correcting legitimate violations, enforce the policy and test key pages, authentication flows and embedded resources.'
    ]
  }
  if (title.includes('strict transport') || title.includes('hsts')) {
    return [
      'Confirm that the entire intended site and required subdomains work correctly over HTTPS before enabling HSTS.',
      'Redirect HTTP requests to HTTPS and install a valid certificate for the assessed hostname.',
      'Configure Strict-Transport-Security with an initially conservative max-age; expand only after operational validation.',
      'Re-fetch the HTTPS response and confirm the header and redirect behavior. Consider includeSubDomains or preload only after careful domain-wide review.'
    ]
  }
  if (title.includes('frame') || title.includes('x-frame')) {
    return [
      'Identify pages that must legitimately be embedded by trusted partners or internal applications.',
      'Set Content-Security-Policy frame-ancestors to the minimum required origins; use X-Frame-Options where appropriate for compatibility.',
      'Test normal navigation and approved embedding flows to ensure the policy does not break required functionality.',
      'Inspect response headers and confirm unapproved origins cannot frame sensitive pages.'
    ]
  }
  if (title.includes('mime') || title.includes('content-type') || title.includes('nosniff')) {
    return [
      'Review server and CDN response configuration for HTML, JavaScript, CSS, downloads and uploaded files.',
      'Set X-Content-Type-Options: nosniff on relevant responses.',
      'Ensure each resource has an accurate Content-Type and that uploaded content is served safely.',
      'Re-fetch representative responses and verify the header is present without breaking application assets.'
    ]
  }
  if (title.includes('referrer')) {
    return [
      'Decide which referrer information is necessary for analytics and application functionality.',
      'Configure an appropriate Referrer-Policy, commonly strict-origin-when-cross-origin or a stricter policy where suitable.',
      'Test internal navigation, external links, analytics and any integrations that rely on referrer data.',
      'Inspect the response header and browser network requests to confirm cross-origin requests disclose no more information than intended.'
    ]
  }
  if (title.includes('permissions')) {
    return [
      'Inventory browser capabilities the application actually needs, such as camera, microphone, geolocation or payment.',
      'Set Permissions-Policy directives to disable unused capabilities and allow only required origins.',
      'Test all relevant user journeys and embedded content for unexpected feature failures.',
      'Inspect the response header and confirm restricted features are unavailable to unapproved contexts.'
    ]
  }
  if (title.includes('spf')) {
    return [
      'Confirm whether the domain sends email and inventory every legitimate sending provider.',
      'Publish one SPF TXT record that authorizes only approved senders; avoid duplicate SPF records and unnecessary DNS lookups.',
      'Use a monitored rollout when changing authorization, and check legitimate mail delivery with the email provider.',
      'Query the authoritative/public DNS record and confirm the result matches the approved sender inventory.'
    ]
  }
  if (title.includes('dmarc')) {
    return [
      'Confirm the domain email use case and identify all legitimate senders; align SPF and/or DKIM with the visible From domain.',
      'Publish a DMARC TXT record with reporting addresses controlled by the organization.',
      'Start with monitoring if sender inventory is incomplete, review aggregate reports, then move to quarantine/reject when ready.',
      'Query the DMARC record and review reports for legitimate mail failures before increasing enforcement.'
    ]
  }
  if (title.includes('mx')) {
    return [
      'Confirm whether the domain is intended to receive email; a domain not used for email may not require MX records.',
      'If email is required, configure the mail provider’s documented MX records and verify the destination hosts.',
      'Check DNS propagation and test inbound delivery using an approved mailbox.',
      'Query public DNS and confirm MX records match the mail provider configuration.'
    ]
  }
  if (title.includes('cookie')) {
    return [
      'Identify session, authentication and preference cookies and document their purpose.',
      'Set Secure on cookies used over HTTPS, HttpOnly on cookies not needed by client-side scripts, and an appropriate SameSite value.',
      'Review cookie Domain and Path scope; avoid sharing session cookies across unrelated subdomains.',
      'Inspect Set-Cookie headers in browser developer tools and test sign-in, sign-out, session renewal and cross-site flows.'
    ]
  }
  if (category.includes('tls') || title.includes('certificate') || title.includes('https')) {
    return [
      'Review the certificate subject/SANs, validity dates, trust chain and supported TLS configuration using approved administrative tooling.',
      'Renew or replace certificates that are expired, mismatched or not trusted; install the complete certificate chain.',
      'Prefer currently supported TLS versions and secure server-side cipher configuration according to the hosting platform guidance.',
      'Re-run the assessment after changes and confirm the observed certificate and HTTPS behavior match the intended configuration.'
    ]
  }
  if (category.includes('dns')) {
    return [
      'Compare the observed public DNS result with the domain owner’s approved DNS configuration.',
      'Correct records at the authoritative DNS provider and check for conflicting or duplicate records.',
      'Allow for DNS TTL and propagation; validate from more than one resolver if results appear inconsistent.',
      'Re-run the relevant DNS check and retain the before/after record values as change evidence.'
    ]
  }
  return [
    'Confirm the observation against the application’s intended design and the hosting/provider configuration.',
    'Apply the smallest configuration change that addresses the finding and review the vendor’s current documentation.',
    'Test the affected pages and business-critical workflows in a staging environment before production rollout.',
    'Re-run the relevant AEGIS check and record the observed result; mark the finding resolved only after independent validation.'
  ]
}

function drawFindingRemediationPage({
  pdfDoc, fonts, hostname, reportId, pageNumber, finding, index,
}: {
  pdfDoc: PDFDocument
  fonts: Fonts
  hostname: string
  reportId: string
  pageNumber: number
  finding: AssessmentFinding
  index: number
}) {
  const page = setupPage(pdfDoc, fonts, hostname, reportId, pageNumber)
  let y = drawSectionHeading({
    page, fonts, number: '04B', title: 'Remediation & Validation Plan',
    subtitle: 'Implementation guidance for this finding. Validate changes in a controlled environment before production rollout.'
  })

  const prefix = finding.category.toUpperCase().includes('DNS') ? 'DNS' : finding.category.toUpperCase().includes('TLS') ? 'TLS' : 'HTT'
  const findingId = `AEGIS-${prefix}-${String(index + 1).padStart(3, '0')}`
  page.drawText(`${findingId}  /  ${finding.severity.toUpperCase()}`, {
    x: LEFT, y, size: 8, font: fonts.bold, color: severityColor(finding.severity)
  })
  y -= 24

  const drawLabel = (label: string, text: string, maxLines = 5) => {
    page.drawText(label.toUpperCase(), { x: LEFT, y, size: 7, font: fonts.bold, color: MUTED })
    y -= 17
    y = drawWrappedText({ page, text, x: LEFT, y, font: fonts.regular, size: 8.5,
      maxWidth: CONTENT_WIDTH, lineHeight: 12, color: TEXT, maxLines })
    y -= 16
  }

  drawLabel('Likely control gap', `The assessment observed: ${cleanText(finding.evidence)} This is a configuration signal, not proof that the site has been exploited. Confirm the behavior against the application’s architecture and intended use.`, 5)
  drawLabel('Why this deserves attention', `${simpleImpact(finding)} The practical exposure depends on the site’s features, deployment, data handled and other compensating controls. Prioritize based on business context as well as the severity assigned by AEGIS.`, 5)
  drawLabel('Recommended implementation', `${cleanText(finding.recommendation)} Apply the change using the relevant web server, framework, DNS provider, CDN or mail provider configuration. Review the provider’s current documentation and test in staging before production.`, 5)

  page.drawText('IMPLEMENTATION CHECKLIST', { x: LEFT, y, size: 7, font: fonts.bold, color: INFO_BLUE })
  y -= 20
  const steps = findingValidationSteps(finding)
  steps.forEach((step, i) => {
    page.drawRectangle({ x: LEFT + 1, y: y - 2, width: 13, height: 13, borderColor: BORDER, borderWidth: 0.7, color: WHITE })
    page.drawText(String(i + 1), { x: LEFT + 5, y: y + 1, size: 7, font: fonts.bold, color: INFO_BLUE })
    const endY = drawWrappedText({ page, text: step, x: LEFT + 23, y, font: fonts.regular, size: 8,
      maxWidth: CONTENT_WIDTH - 23, lineHeight: 11, color: TEXT, maxLines: 3 })
    y = endY - 12
  })

  page.drawRectangle({ x: LEFT, y: 88, width: CONTENT_WIDTH, height: 53, color: LIGHT, borderColor: BORDER, borderWidth: 0.7 })
  page.drawText('CLOSURE CRITERIA', { x: LEFT + 12, y: 122, size: 7, font: fonts.bold, color: MUTED })
  drawWrappedText({ page, text: 'Close this item only after the relevant configuration is changed, the expected control is observed on a fresh check, key application workflows still function, and evidence of the validation is recorded. A report generated before remediation does not confirm that the issue is fixed.', x: LEFT + 12, y: 105, font: fonts.regular, size: 7.5, maxWidth: CONTENT_WIDTH - 24, lineHeight: 9.5, color: TEXT, maxLines: 3 })
}

/* =========================================================
   TLS + DNS PAGE
========================================================= */

function drawTlsDnsPage({
  pdfDoc,
  fonts,
  hostname,
  reportId,
  pageNumber,
  checks,
}: {
  pdfDoc: PDFDocument
  fonts: Fonts
  hostname: string
  reportId: string
  pageNumber: number
  checks: AssessmentCheck[]
}) {
  const page = setupPage(
    pdfDoc,
    fonts,
    hostname,
    reportId,
    pageNumber
  )

  let y = drawSectionHeading({
    page,
    fonts,
    number: '05',
    title:
      'TLS / Certificate Assessment',
  })

  const tlsChecks =
    checks.filter((check) =>
      check.category
        .toLowerCase()
        .includes('tls')
    )

  if (!tlsChecks.length) {
    page.drawText(
      'No TLS assessment data was stored for this scan.',
      {
        x: LEFT,
        y,
        size: 8.5,
        font: fonts.regular,
        color: MUTED,
      }
    )

    y -= 30
  } else {
    tlsChecks.forEach(
      (check) => {
        const status =
          check.status.toUpperCase()

        page.drawText(
          truncate(
            check.title,
            28
          ),
          {
            x: LEFT,
            y,
            size: 7.5,
            font: fonts.bold,
            color: DARK,
          }
        )

        drawWrappedText({
          page,
          text: check.detail,
          x: LEFT + 135,
          y,
          font: fonts.regular,
          size: 7.5,
          maxWidth: 275,
          lineHeight: 10,
          color: TEXT,
          maxLines: 2,
        })

        const width =
          fonts.bold.widthOfTextAtSize(
            status,
            6.5
          )

        page.drawText(
          status,
          {
            x:
              PAGE_WIDTH -
              RIGHT -
              width,
            y,
            size: 6.5,
            font: fonts.bold,
            color:
              checkColor(
                check.status
              ),
          }
        )

        y -= 36
      }
    )
  }

  y -= 20

  page.drawText(
    '06 / SECURITY REPORT',
    {
      x: LEFT,
      y,
      size: 7.5,
      font: fonts.bold,
      color: INFO_BLUE,
    }
  )

  page.drawText(
    'DNS / EMAIL SECURITY',
    {
      x: LEFT,
      y: y - 30,
      size: 18,
      font: fonts.bold,
      color: DARK,
    }
  )

  page.drawLine({
    start: {
      x: LEFT,
      y: y - 43,
    },
    end: {
      x:
        PAGE_WIDTH -
        RIGHT,
      y: y - 43,
    },
    thickness: 0.7,
    color: BORDER,
  })

  let dnsY =
    y - 80

  const dnsNames = [
    'SPF',
    'DMARC',
    'MX',
  ]

  dnsNames.forEach(
    (name) => {
      const check =
        checks.find(
          (item) =>
            item.title
              .toLowerCase()
              .includes(
                name.toLowerCase()
              )
        )

      const status =
        check
          ? check.status.toUpperCase()
          : 'NOT CHECKED'

      page.drawText(
        name === 'MX'
          ? 'MX Records'
          : name,
        {
          x: LEFT,
          y: dnsY,
          size: 9,
          font: fonts.bold,
          color: DARK,
        }
      )

      page.drawText(
        status,
        {
          x: LEFT + 145,
          y: dnsY,
          size: 8,
          font: fonts.bold,
          color:
            check
              ? checkColor(
                  check.status
                )
              : MUTED,
        }
      )

      dnsY -= 28
    }
  )

  drawWrappedText({
    page,
    text:
      'SPF, DMARC and MX results should be interpreted in the context of whether the domain is intended to send or receive email.',
    x: LEFT,
    y: dnsY - 10,
    font: fonts.regular,
    size: 8,
    maxWidth: CONTENT_WIDTH,
    lineHeight: 12,
    color: MUTED,
    maxLines: 3,
  })
}

/* =========================================================
   REMEDIATION ROADMAP PAGE
========================================================= */

function drawRoadmapPage({
  pdfDoc,
  fonts,
  hostname,
  reportId,
  pageNumber,
  findings,
}: {
  pdfDoc: PDFDocument
  fonts: Fonts
  hostname: string
  reportId: string
  pageNumber: number
  findings: AssessmentFinding[]
}) {
  const page = setupPage(
    pdfDoc,
    fonts,
    hostname,
    reportId,
    pageNumber
  )

  let y = drawSectionHeading({
    page,
    fonts,
    number: '07',
    title:
      'Remediation Roadmap',
    subtitle:
      'A management-oriented sequence for reducing observable risk efficiently.',
  })

  const sorted =
    [...findings].sort(
      (a, b) =>
        b.score - a.score
    )

  const roadmap =
    sorted.slice(0, 7)

  const phaseWidth = 48
  const priorityWidth = 78
  const actionWidth =
    CONTENT_WIDTH -
    phaseWidth -
    priorityWidth

  const headerHeight = 26

  page.drawRectangle({
    x: LEFT,
    y:
      y -
      headerHeight,
    width: CONTENT_WIDTH,
    height: headerHeight,
    color: NAVY,
  })

  page.drawText(
    'PHASE',
    {
      x: LEFT + 8,
      y: y - 17,
      size: 6.5,
      font: fonts.bold,
      color: WHITE,
    }
  )

  page.drawText(
    'PRIORITY',
    {
      x:
        LEFT +
        phaseWidth +
        8,
      y: y - 17,
      size: 6.5,
      font: fonts.bold,
      color: WHITE,
    }
  )

  page.drawText(
    'ACTION',
    {
      x:
        LEFT +
        phaseWidth +
        priorityWidth +
        8,
      y: y - 17,
      size: 6.5,
      font: fonts.bold,
      color: WHITE,
    }
  )

  y -= headerHeight

  roadmap.forEach(
    (finding, index) => {
      const lines =
        wrapText(
          finding.recommendation,
          fonts.regular,
          7,
          actionWidth - 16
        ).slice(0, 3)

      const rowHeight =
        Math.max(
          45,
          lines.length *
            11 +
            20
        )

      y -= rowHeight

      page.drawRectangle({
        x: LEFT,
        y,
        width: CONTENT_WIDTH,
        height: rowHeight,
        color:
          index % 2 === 0
            ? WHITE
            : LIGHT,
        borderColor: BORDER,
        borderWidth: 0.4,
      })

      page.drawText(
        String(
          index + 1
        ).padStart(2, '0'),
        {
          x: LEFT + 8,
          y:
            y +
            rowHeight -
            23,
          size: 7,
          font: fonts.regular,
          color: TEXT,
        }
      )

      page.drawText(
        finding.severity.toUpperCase(),
        {
          x:
            LEFT +
            phaseWidth +
            8,
          y:
            y +
            rowHeight -
            23,
          size: 7,
          font: fonts.bold,
          color:
            severityColor(
              finding.severity
            ),
        }
      )

      lines.forEach(
        (line, lineIndex) => {
          page.drawText(
            line,
            {
              x:
                LEFT +
                phaseWidth +
                priorityWidth +
                8,
              y:
                y +
                rowHeight -
                22 -
                lineIndex *
                  11,
              size: 7,
              font: fonts.regular,
              color: TEXT,
            }
          )
        }
      )
    }
  )
}

/* =========================================================
   AI-ASSISTED DEFENSIVE ANALYSIS PAGE
========================================================= */

function drawAiAnalysisPage({
  pdfDoc,
  fonts,
  hostname,
  reportId,
  pageNumber,
  findings,
}: {
  pdfDoc: PDFDocument
  fonts: Fonts
  hostname: string
  reportId: string
  pageNumber: number
  findings: AssessmentFinding[]
}) {
  const page = setupPage(
    pdfDoc,
    fonts,
    hostname,
    reportId,
    pageNumber
  )

  let y = drawSectionHeading({
    page,
    fonts,
    number: '08',
    title:
      'AI-Assisted Defensive Analysis',
    subtitle:
      'Prioritized defensive interpretation of the highest-value remediation opportunities identified by AEGIS.',
  })

  const priorities =
    [...findings]
      .sort(
        (a, b) =>
          b.score - a.score
      )
      .slice(0, 4)

  if (!priorities.length) {
    drawWrappedText({
      page,
      text:
        'No warning findings were available for prioritized analysis.',
      x: LEFT,
      y,
      font: fonts.regular,
      size: 9,
      maxWidth: CONTENT_WIDTH,
      lineHeight: 14,
      color: MUTED,
    })

    return
  }

  /*
    IMPORTANT:
    This is intentionally named priorityCardWidth,
    not priorityWidth. This avoids the duplicate
    variable problem from the previous route.
  */

  const cardGap = 12
  const priorityCardWidth =
    (
      CONTENT_WIDTH -
      cardGap
    ) /
    2

  const cardHeight = 210

  priorities.forEach(
    (finding, index) => {
      const column =
        index % 2

      const row =
        Math.floor(index / 2)

      const x =
        LEFT +
        column *
          (
            priorityCardWidth +
            cardGap
          )

      const cardTop =
        y -
        row *
          (
            cardHeight +
            18
          )

      const cardBottom =
        cardTop -
        cardHeight

      page.drawRectangle({
        x,
        y: cardBottom,
        width:
          priorityCardWidth,
        height: cardHeight,
        color:
          index % 2 === 0
            ? rgb(
                0.94,
                0.965,
                0.99
              )
            : rgb(
                0.985,
                0.97,
                0.91
              ),
        borderColor: BORDER,
        borderWidth: 0.7,
      })

      page.drawText(
        `PRIORITY ${index + 1}`,
        {
          x: x + 14,
          y: cardTop - 24,
          size: 7,
          font: fonts.bold,
          color: MUTED,
        }
      )

      let cardY =
        cardTop - 51

      cardY =
        drawWrappedText({
          page,
          text:
            finding.title,
          x: x + 14,
          y: cardY,
          font: fonts.bold,
          size: 10,
          maxWidth:
            priorityCardWidth -
            28,
          lineHeight: 13,
          color: DARK,
          maxLines: 3,
        })

      cardY -= 15

      page.drawText(
        'Recommended action',
        {
          x: x + 14,
          y: cardY,
          size: 6.5,
          font: fonts.bold,
          color: MUTED,
        }
      )

      cardY -= 16

      drawWrappedText({
        page,
        text:
          finding.recommendation,
        x: x + 14,
        y: cardY,
        font: fonts.regular,
        size: 7.5,
        maxWidth:
          priorityCardWidth -
          28,
        lineHeight: 11,
        color: TEXT,
        maxLines: 9,
      })
    }
  )

  page.drawRectangle({
    x: LEFT,
    y: 105,
    width: CONTENT_WIDTH,
    height: 65,
    color: NAVY,
  })

  page.drawText(
    'DEFENSIVE INTERPRETATION',
    {
      x: LEFT + 15,
      y: 147,
      size: 7,
      font: fonts.bold,
      color: WHITE,
    }
  )

  drawWrappedText({
    page,
    text:
      'The items above are defensive priorities derived from passive observations. They are intended to support configuration review and remediation planning and do not indicate successful exploitation.',
    x: LEFT + 15,
    y: 128,
    font: fonts.regular,
    size: 7.3,
    maxWidth:
      CONTENT_WIDTH - 30,
    lineHeight: 10,
    color: WHITE,
    maxLines: 3,
  })
}

/* =========================================================
   METHODOLOGY + LIMITATIONS PAGE
========================================================= */

function drawMethodologyPage({
  pdfDoc,
  fonts,
  hostname,
  reportId,
  pageNumber,
}: {
  pdfDoc: PDFDocument
  fonts: Fonts
  hostname: string
  reportId: string
  pageNumber: number
}) {
  const page = setupPage(
    pdfDoc,
    fonts,
    hostname,
    reportId,
    pageNumber
  )

  let y = drawSectionHeading({
    page,
    fonts,
    number: '09',
    title: 'Methodology',
  })

  y = drawWrappedText({
    page,
    text:
      'AEGIS performs passive observations of publicly available website security signals. Checks may include HTTPS transport, HTTP security headers, TLS certificate configuration, DNS records, SPF, DMARC, MX records, cookies and HTTP response status. The platform supports defensive review and prioritization without exploitation.',
    x: LEFT,
    y,
    font: fonts.regular,
    size: 9,
    maxWidth: CONTENT_WIDTH,
    lineHeight: 14,
    color: TEXT,
    maxLines: 7,
  })

  y -= 45

  page.drawText(
    'ASSESSMENT WORKFLOW',
    {
      x: LEFT,
      y,
      size: 8,
      font: fonts.bold,
      color: MUTED,
    }
  )

  y -= 25

  const stages = [
    '1. Target validation and public HTTP observation',
    '2. HTTP security header inspection',
    '3. HTTPS and TLS certificate inspection',
    '4. DNS and email-security record review',
    '5. Risk scoring and remediation prioritization',
    '6. Management-oriented defensive reporting',
  ]

  stages.forEach(
    (stage) => {
      page.drawText(
        stage,
        {
          x: LEFT + 10,
          y,
          size: 8.5,
          font: fonts.regular,
          color: TEXT,
        }
      )

      y -= 26
    }
  )

  y -= 30

  page.drawText(
    '10 / SECURITY REPORT',
    {
      x: LEFT,
      y,
      size: 7.5,
      font: fonts.bold,
      color: INFO_BLUE,
    }
  )

  page.drawText(
    'LIMITATIONS',
    {
      x: LEFT,
      y: y - 30,
      size: 18,
      font: fonts.bold,
      color: DARK,
    }
  )

  page.drawLine({
    start: {
      x: LEFT,
      y: y - 43,
    },
    end: {
      x:
        PAGE_WIDTH -
        RIGHT,
      y: y - 43,
    },
    thickness: 0.7,
    color: BORDER,
  })

  const limitationY =
    y - 72

  drawWrappedText({
    page,
    text:
      'This assessment identifies publicly observable configuration signals only. A passed check does not guarantee that the application is free from vulnerabilities. This report is not a substitute for authenticated testing, source-code review, penetration testing or a full application security assessment. No exploitation was performed.',
    x: LEFT,
    y: limitationY,
    font: fonts.regular,
    size: 9,
    maxWidth: CONTENT_WIDTH,
    lineHeight: 14,
    color: TEXT,
    maxLines: 8,
  })

  page.drawRectangle({
    x: LEFT,
    y: 105,
    width: CONTENT_WIDTH,
    height: 72,
    color: LIGHT,
    borderColor: BORDER,
    borderWidth: 0.7,
  })

  page.drawText(
    'IMPORTANT',
    {
      x: LEFT + 15,
      y: 150,
      size: 7,
      font: fonts.bold,
      color: ORANGE,
    }
  )

  drawWrappedText({
    page,
    text:
      'Findings in this report should be treated as security review signals requiring validation by the organization responsible for the assessed system.',
    x: LEFT + 15,
    y: 130,
    font: fonts.regular,
    size: 7.8,
    maxWidth:
      CONTENT_WIDTH - 30,
    lineHeight: 11,
    color: TEXT,
    maxLines: 3,
  })
}

/* =========================================================
   FINAL CONCLUSION PAGE

   This dedicated page fixes the alignment/overlap problem.
========================================================= */

function drawConclusionPage({
  pdfDoc,
  fonts,
  hostname,
  reportId,
  pageNumber,
  score,
  band,
  findings,
}: {
  pdfDoc: PDFDocument
  fonts: Fonts
  hostname: string
  reportId: string
  pageNumber: number
  score: number | null
  band: RiskBand
  findings: AssessmentFinding[]
}) {
  const page = setupPage(
    pdfDoc,
    fonts,
    hostname,
    reportId,
    pageNumber
  )

  drawSectionHeading({
    page,
    fonts,
    number: '11',
    title: 'Conclusion',
    subtitle:
      'Final management summary of the publicly observable security posture assessed by AEGIS.',
  })

  /*
    Fixed coordinates are used intentionally here.

    The previous version allowed content from earlier
    sections to push the conclusion into the footer.

    This page has no flowing content from another
    section, so alignment remains consistent.
  */

  const riskBoxY = 475
  const riskBoxHeight = 150

  page.drawRectangle({
    x: LEFT,
    y: riskBoxY,
    width: CONTENT_WIDTH,
    height: riskBoxHeight,
    color: NAVY,
  })

  page.drawRectangle({
    x:
      LEFT +
      145,
    y: riskBoxY,
    width: 2,
    height: riskBoxHeight,
    color: BLUE,
  })

  page.drawText(
    'OVERALL RISK',
    {
      x: LEFT + 20,
      y:
        riskBoxY +
        108,
      size: 7,
      font: fonts.bold,
      color: WHITE,
    }
  )

  page.drawText(
    band,
    {
      x: LEFT + 20,
      y:
        riskBoxY +
        72,
      size: 20,
      font: fonts.bold,
      color:
        band === 'LOW'
          ? rgb(
              0.45,
              0.90,
              0.65
            )
          : band ===
              'MODERATE'
            ? rgb(
                1,
                0.75,
                0.25
              )
            : rgb(
                1,
                0.42,
                0.42
              ),
    }
  )

  page.drawText(
    `Score ${
      score === null
        ? '—'
        : score
    } / 100`,
    {
      x: LEFT + 20,
      y:
        riskBoxY +
        48,
      size: 7,
      font: fonts.regular,
      color: WHITE,
    }
  )

  const highest =
    findings.find(
      (finding) =>
        finding.severity ===
        'high'
    ) ??
    findings[0]

  const highestTitle =
    highest
      ? highest.title
      : 'no major warning'

  const conclusion =
    `The assessed public security posture is ${band.toLowerCase()}. ` +
    `AEGIS identified ${findings.length} security review signals across publicly observable controls. ` +
    `The highest-priority areas include ${highestTitle}. ` +
    `No exploitation or intrusive testing was performed.`

  drawWrappedText({
    page,
    text: conclusion,
    x: LEFT + 170,
    y:
      riskBoxY +
      105,
    font: fonts.regular,
    size: 8,
    maxWidth:
      CONTENT_WIDTH -
      190,
    lineHeight: 12,
    color: WHITE,
    maxLines: 7,
  })

  page.drawText(
    'RECOMMENDED NEXT ACTION',
    {
      x: LEFT,
      y: 415,
      size: 8,
      font: fonts.bold,
      color: MUTED,
    }
  )

  drawWrappedText({
    page,
    text:
      'Review high-severity configuration findings first, validate each observation with the responsible infrastructure or application owner, implement the recommended defensive controls, and run AEGIS again to verify improvement.',
    x: LEFT,
    y: 390,
    font: fonts.regular,
    size: 9,
    maxWidth: CONTENT_WIDTH,
    lineHeight: 14,
    color: TEXT,
    maxLines: 5,
  })

  page.drawRectangle({
    x: LEFT,
    y: 235,
    width: CONTENT_WIDTH,
    height: 90,
    color: LIGHT,
    borderColor: BORDER,
    borderWidth: 0.7,
  })

  page.drawText(
    'ASSESSMENT POSITION',
    {
      x: LEFT + 15,
      y: 297,
      size: 7,
      font: fonts.bold,
      color: INFO_BLUE,
    }
  )

  drawWrappedText({
    page,
    text:
      'This document is a passive security assessment report. It records externally observable security configuration signals and provides defensive remediation guidance. It does not certify the absence of vulnerabilities and does not claim that exploitation occurred.',
    x: LEFT + 15,
    y: 276,
    font: fonts.regular,
    size: 8,
    maxWidth:
      CONTENT_WIDTH - 30,
    lineHeight: 12,
    color: TEXT,
    maxLines: 5,
  })

  page.drawText(
    'AEGIS SECURITY INTELLIGENCE',
    {
      x: LEFT,
      y: 170,
      size: 9,
      font: fonts.bold,
      color: DARK,
    }
  )

  page.drawText(
    'Autonomous Website Security Assessment Platform',
    {
      x: LEFT,
      y: 151,
      size: 7.5,
      font: fonts.regular,
      color: MUTED,
    }
  )

  page.drawText(
    'CONFIDENTIAL - AUTHORIZED SECURITY REVIEW ONLY',
    {
      x: LEFT,
      y: 125,
      size: 6.5,
      font: fonts.bold,
      color: MUTED,
    }
  )
}

/* =========================================================
   API ROUTE
========================================================= */

export async function GET(
  request: Request,
  context: {
    params: Promise<{
      id: string
    }>
  }
) {
  try {
    const session =
      await auth.api.getSession({
        headers:
          await headers(),
      })

    if (!session?.user?.id) {
      return NextResponse.json(
        {
          error:
            'Unauthorized',
        },
        {
          status: 401,
        }
      )
    }

    const { id } =
      await context.params

    const rows =
      await db
        .select()
        .from(assessment)
        .where(
          and(
            eq(
              assessment.id,
              id
            ),
            eq(
              assessment.userId,
              session.user.id
            )
          )
        )
        .limit(1)

    const record =
      rows[0]

    if (!record) {
      return NextResponse.json(
        {
          error:
            'Assessment not found',
        },
        {
          status: 404,
        }
      )
    }

    const hostname =
      cleanText(
        record.hostname
      )

    const url =
      cleanText(
        record.url
      )

    const score =
      record.riskScore ??
      null

    const band =
      riskBand(score)

    const findings =
      Array.isArray(
        record.findingDetails
      )
        ? (
            record.findingDetails as AssessmentFinding[]
          )
        : []

    const checks =
      Array.isArray(
        record.securityChecks
      )
        ? (
            record.securityChecks as AssessmentCheck[]
          )
        : []

    const highCount =
      findings.filter(
        (finding) =>
          finding.severity ===
          'high'
      ).length

    const reportId =
      makeReportId(
        record.id
      )

    const date =
      formatDate(
        record.createdAt
      )

    /* -------------------------
       Create PDF
    ------------------------- */

    const pdfDoc =
      await PDFDocument.create()

    const regular =
      await pdfDoc.embedFont(
        StandardFonts.Helvetica
      )

    const bold =
      await pdfDoc.embedFont(
        StandardFonts.HelveticaBold
      )

    const fonts: Fonts = {
      regular,
      bold,
    }

    let pageNumber = 1

    /* Cover */

    drawCover({
      pdfDoc,
      fonts,
      hostname,
      url,
      assessmentDate:
        date,
      score,
      band,
      findings,
      highCount,
      reportId,
    })

    pageNumber++

    /* Executive */

    drawExecutiveSummary({
      pdfDoc,
      fonts,
      hostname,
      reportId,
      pageNumber,
      url,
      findings,
      band,
    })

    pageNumber++

    /* Dashboard */

    drawSecurityDashboard({
      pdfDoc,
      fonts,
      hostname,
      reportId,
      pageNumber,
      checks,
    })

    pageNumber++

    /*
      One finding per page.
      This prevents the cramped / overlapping
      detailed-finding formatting.
    */

    findings.forEach(
      (
        finding,
        index
      ) => {
        drawVulnerabilityAnalysisPage({
          pdfDoc,
          fonts,
          hostname,
          reportId,
          pageNumber,
          finding,
          index,
        })

        pageNumber++

        drawFindingPage({
          pdfDoc,
          fonts,
          hostname,
          reportId,
          pageNumber,
          finding,
          index,
        })

        pageNumber++

        drawFindingRemediationPage({
          pdfDoc,
          fonts,
          hostname,
          reportId,
          pageNumber,
          finding,
          index,
        })

        pageNumber++
      }
    )

    /* TLS + DNS */

    drawTlsDnsPage({
      pdfDoc,
      fonts,
      hostname,
      reportId,
      pageNumber,
      checks,
    })

    pageNumber++

    /* Roadmap */

    drawRoadmapPage({
      pdfDoc,
      fonts,
      hostname,
      reportId,
      pageNumber,
      findings,
    })

    pageNumber++

    /*
      AI section now gets its OWN PAGE.
      This fixes the compressed cards from your
      uploaded report.
    */

    drawAiAnalysisPage({
      pdfDoc,
      fonts,
      hostname,
      reportId,
      pageNumber,
      findings,
    })

    pageNumber++

    /*
      Methodology + limitations are separated
      from the conclusion.
    */

    drawMethodologyPage({
      pdfDoc,
      fonts,
      hostname,
      reportId,
      pageNumber,
    })

    pageNumber++

    /*
      Conclusion gets a dedicated final page.
      Nothing can overlap its footer now.
    */

    drawConclusionPage({
      pdfDoc,
      fonts,
      hostname,
      reportId,
      pageNumber,
      score,
      band,
      findings,
    })

    /* -------------------------
       PDF metadata
    ------------------------- */

    pdfDoc.setTitle(
      `AEGIS Security Assessment - ${hostname}`
    )

    pdfDoc.setAuthor(
      'AEGIS Security Intelligence'
    )

    pdfDoc.setSubject(
      'Passive Website Security Assessment'
    )

    pdfDoc.setCreator(
      'AEGIS Autonomous Website Security Assessment Platform'
    )

    pdfDoc.setProducer(
      'AEGIS'
    )

    const bytes =
      await pdfDoc.save()

    const safeHostname =
      hostname.replace(
        /[^a-zA-Z0-9.-]/g,
        '_'
      )

    const filename =
      `AEGIS_Security_Assessment_${safeHostname}_${new Date()
        .toISOString()
        .slice(0, 10)}.pdf`

    return new Response(
      Buffer.from(bytes),
      {
        status: 200,

        headers: {
          'Content-Type':
            'application/pdf',

          'Content-Disposition':
            `attachment; filename="${filename}"`,

          'Cache-Control':
            'no-store',
        },
      }
    )
  } catch (error) {
    console.error(
      'AEGIS PDF generation error:',
      error
    )

    return NextResponse.json(
      {
        error:
          error instanceof
          Error
            ? error.message
            : 'Unable to generate PDF report.',
      },
      {
        status: 500,
      }
    )
  }
}