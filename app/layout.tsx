import { Analytics } from '@vercel/analytics/next'
import type { Metadata, Viewport } from 'next'
import './globals.css'

export const metadata: Metadata = { title: 'Aegis — Surface intelligence', description: 'Authorized website surface assessment for modern teams.', generator: 'v0.app' }
export const viewport: Viewport = { colorScheme: 'light', themeColor: '#f5f7f8' }
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) { return <html lang="en" className="bg-[#f5f7f8]"><body>{children}{process.env.NODE_ENV === 'production' && <Analytics />}</body></html> }
