"use client"

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="mx-auto max-w-lg px-4 py-24">
      <h1 className="text-4xl">Something broke.</h1>
      <button type="button" className="mt-6 underline" onClick={() => reset()}>
        Try again
      </button>
    </main>
  )
}
