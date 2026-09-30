import { prisma } from "@/lib/db"

let pending: Promise<void> | null = null

export function ensureReady() {
  pending ??= seed().catch((error) => {
    pending = null
    throw error
  })
  return pending
}

async function seed() {
  if (process.env.NODE_ENV === "production" && !process.env.SESSION_SECRET) {
    console.warn(JSON.stringify({ event: "insecure_session_secret" }))
  }
  await prisma.shop.upsert({
    where: { slug: "northline" },
    update: {},
    create: {
      slug: "northline",
      name: "Northline Tint & Wrap",
      city: "Austin, TX",
      accent: "#c2410c",
      tagline: "See the film on your car, then book the bay.",
      categories: "wrap,tint,wheels",
      notifyEmail: "hello@northline.example",
      active: true,
    },
  })
}

export async function getShop(slug: string) {
  await ensureReady()
  return prisma.shop.findFirst({ where: { slug, active: true } })
}
