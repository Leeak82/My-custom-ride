import fs from "fs"
import path from "path"
import { dataDir } from "@/lib/paths"

export function costLogLine(event: string, entry: Record<string, unknown>) {
  return JSON.stringify({ event, at: new Date().toISOString(), ...entry })
}

export function logCostEvent(event: string, entry: Record<string, unknown>) {
  const line = costLogLine(event, entry)
  console.log(line)
  try {
    fs.appendFileSync(path.join(dataDir(), "render-costs.log"), `${line}\n`)
  } catch (error) {
    console.warn(JSON.stringify({ event: "cost_log_failed", message: String(error) }))
  }
}
