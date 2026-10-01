import type { Metadata } from "next"
import { notFound } from "next/navigation"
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
  if (!render) return { title: "Shared look", robots: { index: false } }
  return {
    title: render.label,
    description: render.optionLabel,
    robots: { index: false },
    openGraph: { images: [`/api/media/${render.id}?t=${token}`] },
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
  return (
    <main id="content" className="dark min-h-dvh bg-background text-foreground">
      <div className="mx-auto max-w-3xl px-4 py-8">
        <p className="font-heading text-lg tracking-[-0.03em]">CAR-MODz</p>
        <h1 className="mt-2 text-4xl">{render.label}</h1>
        <p className="mt-2 text-muted-foreground">{render.optionLabel}</p>
        {render.demo ? <p className="mt-3 text-sm">Demo preview. This is not a model edit.</p> : null}
        <div className="mt-6">
          <BeforeAfter before={before} after={after} />
        </div>
        <p className="mt-4 text-sm text-muted-foreground">
          Fitment is not guaranteed. {render.watermarked ? "Free renders include a small watermark." : null}
        </p>
      </div>
    </main>
  )
}
