export function trackClient(name: string, props: Record<string, string | number> = {}) {
  void fetch("/api/analytics", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name, props }),
  }).catch(() => undefined)
}
