import { execSync } from "child_process"
import fs from "fs"

export default function setup() {
  fs.rmSync("/tmp/car-modz-test.db", { force: true })
  fs.mkdirSync("/tmp/car-modz-test-data", { recursive: true })
  execSync("npx prisma db push --skip-generate", {
    stdio: "inherit",
    env: { ...process.env, DATABASE_URL: "file:/tmp/car-modz-test.db" },
  })
}
