import { execSync } from "node:child_process"
import fs from "node:fs"

fs.mkdirSync("data", { recursive: true })
execSync("npx prisma generate", { stdio: "inherit" })
execSync("npx prisma db push --skip-generate", { stdio: "inherit" })
