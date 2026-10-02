const FAILURES_TO_OPEN = 3
const OPEN_MS = 60_000

type Circuit = { failures: number; openUntil: number }

const circuits = new Map<string, Circuit>()

export function circuitOpen(name: string, at = Date.now()) {
  const circuit = circuits.get(name)
  return Boolean(circuit && circuit.openUntil > at)
}

export function circuitSuccess(name: string) {
  circuits.delete(name)
}

export function circuitFailure(name: string, at = Date.now()) {
  const circuit = circuits.get(name) ?? { failures: 0, openUntil: 0 }
  if (circuit.openUntil > at) return
  circuit.failures += 1
  if (circuit.failures >= FAILURES_TO_OPEN) {
    circuit.openUntil = at + OPEN_MS
    circuit.failures = 0
  }
  circuits.set(name, circuit)
}

export function resetCircuits() {
  circuits.clear()
}
