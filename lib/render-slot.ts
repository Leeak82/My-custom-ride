let priorityInFlight = 0
const waiters: Array<() => void> = []

/** Standard renders wait while a priority render is in this process. There is no remote queue. */
export async function withRenderSlot<T>(priority: boolean, work: () => Promise<T>): Promise<T> {
  if (!priority) {
    while (priorityInFlight > 0) {
      await new Promise<void>((resolve) => waiters.push(resolve))
    }
  } else {
    priorityInFlight += 1
  }
  try {
    return await work()
  } finally {
    if (priority) {
      priorityInFlight = Math.max(0, priorityInFlight - 1)
      const pending = waiters.splice(0)
      for (const wake of pending) wake()
    }
  }
}
