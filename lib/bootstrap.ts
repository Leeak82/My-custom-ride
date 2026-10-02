import { assertBootConfig } from "@/lib/boot"
import { equalsFold } from "@/lib/database-url"
import { prisma } from "@/lib/db"

let pending: Promise<void> | null = null

function duringProductionBuild() {
  return process.env.NEXT_PHASE === "phase-production-build"
}

export function ensureReady() {
  if (duringProductionBuild()) return Promise.resolve()
  pending ??= seed().catch((error) => {
    pending = null
    throw error
  })
  return pending
}

async function seed() {
  assertBootConfig()
  await prisma.shop.upsert({
    where: { slug: "northline" },
    update: { zip: "78701", demo: true },
    create: {
      slug: "northline",
      name: "Northline Tint & Wrap",
      city: "Austin, TX",
      accent: "#c2410c",
      tagline: "See the film on your car, then book the bay.",
      categories: "wrap,tint,wheels",
      notifyEmail: "hello@northline.example",
      zip: "78701",
      active: true,
      demo: true,
    },
  })
}

export async function getShop(slug: string) {
  if (duringProductionBuild()) return null
  await ensureReady()
  return prisma.shop.findFirst({ where: { slug: equalsFold(slug), active: true } })
}
