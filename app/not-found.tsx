import type { Metadata } from "next"
import Link from "next/link"

export const metadata: Metadata = { title: "Page not found" }

export default function NotFound() {
  return (
    <main id="content" className="mx-auto max-w-lg px-4 py-24">
      <p className="sticker">404</p>
      <h1 className="mt-4 text-5xl">That page is not here.</h1>
      <Link href="/" className="mt-6 inline-flex min-h-11 items-center underline">
        Back to My Custom Ride
      </Link>
    </main>
  )
}
