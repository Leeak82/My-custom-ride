import { spawnSync } from "node:child_process"
import crypto from "node:crypto"
import { describe, expect, it } from "vitest"
import { equalsFold, postgresUrlProblem, withConnectionLimit } from "@/lib/database-url"
import { prisma } from "@/lib/db"

describe("postgres url", () => {
  it("accepts a postgres URI and rejects sqlite or an empty value", () => {
    expect(postgresUrlProblem("postgresql://user:pass@db.example:5432/postgres")).toBeNull()
    expect(postgresUrlProblem("postgres://user:pass@db.example:5432/postgres")).toBeNull()
    expect(postgresUrlProblem("file:/tmp/car-modz.db")).toMatch(/SQLite file:/)
    expect(postgresUrlProblem("")).toMatch(/DATABASE_URL is not set/)
  })

  it("adds a connection limit without dropping an existing one", () => {
    expect(withConnectionLimit("postgresql://carmodz:carmodz@127.0.0.1:5432/carmodz")).toContain("connection_limit=5")
    expect(withConnectionLimit("postgresql://carmodz:carmodz@127.0.0.1:5432/carmodz")).toContain("pool_timeout=20")
    expect(withConnectionLimit("postgresql://carmodz:carmodz@127.0.0.1:5432/carmodz?pool_timeout=5")).toContain("pool_timeout=5")
    expect(withConnectionLimit("postgresql://carmodz:carmodz@127.0.0.1:5432/carmodz?sslmode=require")).toContain("sslmode=require")
    expect(withConnectionLimit("postgresql://carmodz:carmodz@127.0.0.1:5432/carmodz?connection_limit=1")).toContain("connection_limit=1")
    expect(withConnectionLimit("postgresql://carmodz:carmodz@127.0.0.1:5432/carmodz?connection_limit=1")).not.toContain("connection_limit=5")
  })

  it("refuses a file URL before build", () => {
    const result = spawnSync("node", ["scripts/prepare-database.mjs", "--build"], {
      env: { ...process.env, DATABASE_URL: "file:/tmp/car-modz.db", DIRECT_URL: "" },
      encoding: "utf8",
    })
    expect(result.status).toBe(1)
    expect(`${result.stderr}`).toContain("SQLite file:")
  })

  it("matches email and shop slug without caring about case", async () => {
    const email = `Fold-${crypto.randomUUID()}@Example.com`
    const user = await prisma.user.create({ data: { email } })
    const found = await prisma.user.findFirst({ where: { email: equalsFold(email.toLowerCase()) } })
    expect(found?.id).toBe(user.id)
    const slug = `bay-${crypto.randomUUID().slice(0, 8)}`
    await prisma.shop.create({
      data: {
        slug,
        name: "Bay",
        city: "Austin",
        accent: "#111111",
        tagline: "Bay",
        categories: "wheels",
        notifyEmail: "bay@example.com",
      },
    })
    const shop = await prisma.shop.findFirst({ where: { slug: equalsFold(slug.toUpperCase()), active: true } })
    expect(shop?.slug).toBe(slug)
  })
})
