"use client"

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <main id="content" className="mx-auto max-w-lg px-4 py-24">
      <p className="sticker">Error</p>
      <h1 className="mt-4 text-5xl">Something broke.</h1>
      <p className="mt-3 text-[var(--muted-ink)]">The page hit an error. Try it again.</p>
      <button type="button" className="mt-6 inline-flex min-h-11 items-center rounded-full bg-primary px-5 text-primary-foreground" onClick={() => reset()}>
        Try again
      </button>
    </main>
  )
}
