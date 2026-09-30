import { execSync } from "child_process"
import fs from "fs"

export default function setup() {
  fs.rmSync("/tmp/stillframe-test.db", { force: true })
  fs.mkdirSync("/tmp/stillframe-test-data", { recursive: true })
  execSync("npx prisma db push --skip-generate", {
    stdio: "inherit",
    env: { ...process.env, DATABASE_URL: "file:/tmp/stillframe-test.db" },
  })
}
