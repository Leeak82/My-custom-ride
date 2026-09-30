import fs from "node:fs"

const schemaPath = "prisma/schema.prisma"
const url = process.env.DATABASE_URL || ""
const provider = url.startsWith("postgres") ? "postgresql" : "sqlite"
const schema = fs.readFileSync(schemaPath, "utf8")
const next = schema.replace(/provider\s*=\s*"(sqlite|postgresql)"/, `provider = "${provider}"`)
if (next !== schema) fs.writeFileSync(schemaPath, next)
console.log(`Prisma provider: ${provider}`)
