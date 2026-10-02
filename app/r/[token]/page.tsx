import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { Wordmark } from "@/components/brand/wordmark"
import { ShareActions } from "@/components/share/share-actions"
import { BeforeAfter } from "@/components/studio/before-after"
import { prisma } from "@/lib/db"
import { ensureReady } from "@/lib/bootstrap"

export const dynamic = "force-dynamic"

export async function generateMetadata({
  params,
}: {
  params: Promise<{ token: string }>
}): Promise<Metadata> {
  const { token } = await params
  const render = await prisma.render.findUnique({ where: { shareToken: token } })
  if (!render) return { title: "Shared look | My Custom Ride", robots: { index: false } }
  return {
    title: `${render.title?.trim() || render.label} | My Custom Ride`,
    description: `${render.optionLabel || render.label} — Made with My Custom Ride.`,
    robots: { index: false },
    openGraph: {
      title: render.title?.trim() || render.label,
      description: `${render.optionLabel || render.label} — Made with My Custom Ride.`,
      images: [`/api/media/${render.id}?t=${token}`],
    },
  }
}

export default async function SharePage({ params }: { params: Promise<{ token: string }> }) {
  await ensureReady()
  const { token } = await params
  const render = await prisma.render.findUnique({ where: { shareToken: token } })
  if (!render) notFound()
  const before = render.parentRenderId
    ? `/api/media/${render.parentRenderId}?t=${token}`
    : `/api/uploads/${render.uploadId}?t=${token}`
  const after = `/api/media/${render.id}?t=${token}`
  const title = render.title?.trim() || render.carLabel?.trim() || render.label

  return (
    <main id="content" className="dark min-h-dvh bg-background text-foreground">
      <div className="mx-auto max-w-3xl px-4 py-8">
        <Wordmark size="sm" />
        <p className="mt-8 text-xs font-semibold uppercase tracking-[0.2em] text-muted-foreground">Shared build</p>
        <h1 className="mt-2 text-4xl">{title}</h1>
        <p className="mt-2 text-muted-foreground">{render.optionLabel}</p>
        {render.demo ? <p className="mt-3 text-sm">Demo preview. This is not a model edit.</p> : null}
        <div className="mt-6 overflow-hidden rounded-3xl border border-white/10">
          <BeforeAfter before={before} after={after} />
        </div>
        <ShareActions token={token} />
        <p className="mt-5 text-center text-sm text-muted-foreground">
          Made with My Custom Ride. Fitment is not guaranteed.
        </p>
      </div>
    </main>
  )
}
