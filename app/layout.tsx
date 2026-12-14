import type { Metadata } from "next"
import { Geist } from "next/font/google"
import "./globals.css"

const geist = Geist({ subsets: ["latin"], variable: "--font-geist" })

export const metadata: Metadata = {
  title: "take · A little tool for your next creation",
  description:
    "Download videos and MP3 audio from Instagram, YouTube, or X. Extract a script from YouTube captions and copy it or save it as a text file.",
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
