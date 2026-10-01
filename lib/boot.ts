import { postgresUrlProblem } from "@/lib/database-url"

/** Production refuses to boot without Postgres, a session secret, or with demo auth flags. */
export function assertBootConfig() {
  if (process.env.NODE_ENV !== "production") return
  if (!process.env.SESSION_SECRET) {
    throw new Error("Refusing to start: SESSION_SECRET is required in production.")
  }
  const database = postgresUrlProblem()
  if (database) throw new Error(database)
  if (process.env.DEMO_MAGIC_LINKS) {
    throw new Error("Refusing to start: DEMO_MAGIC_LINKS must not be set in production.")
  }
  if (process.env.DEMO_PHONE_CODES) {
    throw new Error("Refusing to start: DEMO_PHONE_CODES must not be set in production.")
  }
}
