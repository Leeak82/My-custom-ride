let peakRss = 0

export function noteMemory(stage: string) {
  const usage = process.memoryUsage()
  if (usage.rss > peakRss) peakRss = usage.rss
  console.log(JSON.stringify({
    event: "render_memory",
    stage,
    rss: usage.rss,
    heapUsed: usage.heapUsed,
    peakRss,
  }))
  return peakRss
}

export function peakRenderRss() {
  return peakRss
}
