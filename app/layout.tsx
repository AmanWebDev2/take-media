import type { Metadata } from "next"
import { Geist } from "next/font/google"
import "./globals.css"

const geist = Geist({ subsets: ["latin"], variable: "--font-geist" })

export const metadata: Metadata = {
  title: "take · A little tool for your next creation",
  description:
    "Paste an Instagram, YouTube, or X link. Download the video or extract its audio as an MP3 with take, a simple tool for creators.",
  icons: { icon: "/icon.svg" },
}

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={geist.variable}>
      <body>{children}</body>
    </html>
  )
}
