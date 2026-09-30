import Link from "next/link"

export default function NotFound() {
  return (
    <main className="mx-auto max-w-lg px-4 py-24">
      <h1 className="text-4xl">That page is not here.</h1>
      <Link href="/" className="mt-6 inline-block underline">Back to Stillframe</Link>
    </main>
  )
}
