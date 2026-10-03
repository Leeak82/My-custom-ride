import type { Metadata } from "next"
import { headers } from "next/headers"
import { notFound } from "next/navigation"
import { Wordmark } from "@/components/brand/wordmark"
import { BeforeAfter } from "@/components/studio/before-after"
import { prisma } from "@/lib/db"
import { ensureReady } from "@/lib/bootstrap"
import { appUrl } from "@/lib/config"
import { RATE_MY_RIDE_CAPTION } from "@/lib/rate-my-ride"

async function pageOrigin() {
  const headerList = await headers()
  const host = headerList.get("x-forwarded-host") || headerList.get("host")
  const proto = headerList.get("x-forwarded-proto") || "https"
  return host ? `${proto}://${host.split(",")[0].trim()}` : appUrl()
}

export const dynamic = "force-dynamic"

export async function generateMetadata({
  params,
}: {
  params: Promise<{ token: string }>
}): Promise<Metadata> {
  const { token } = await params
  const render = await prisma.render.findUnique({ where: { shareToken: token } })
  if (!render) return { title: "Page not found", robots: { index: false } }
  const origin = await pageOrigin()
  const image = `${origin}/api/share/${token}/og`
  return {
    title: render.carLabel || render.label,
    description: RATE_MY_RIDE_CAPTION,
    robots: { index: false },
    openGraph: {
      title: render.carLabel || render.label,
      description: RATE_MY_RIDE_CAPTION,
      images: [{ url: image, width: 1200, height: 630 }],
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
  return (
    <main id="content" className="dark min-h-dvh bg-background text-foreground">
      <div className="mx-auto max-w-3xl px-4 py-8">
        <Wordmark size="sm" />
        <h1 className="mt-2 text-4xl">{render.label}</h1>
        <p className="mt-2 text-muted-foreground">{render.optionLabel}</p>
        {render.demo ? <p className="mt-3 text-sm">Demo preview. This is not a model edit.</p> : null}
        <div className="mt-6">
          <BeforeAfter before={before} after={after} />
        </div>
        <p className="mt-4 text-sm text-muted-foreground">
          Fitment is not guaranteed. Shared links say Made with My Custom Ride.
        </p>
      </div>
    </main>
  )
}
