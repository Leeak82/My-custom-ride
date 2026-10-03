import assert from "node:assert/strict"

const origin = "https://my-custom-ride.onrender.com"
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
async function get(path) {
  const response = await fetch(`${origin}${path}`, { signal: AbortSignal.timeout(30000), redirect: "manual" })
  assert.equal(response.status, 200, `${path} returned ${response.status}`)
  return response
}
async function verify() {
  const health = await (await get("/api/health")).json()
  assert.equal(health.ok, true)
  if (process.env.GITHUB_SHA) assert.equal(health.commit, process.env.GITHUB_SHA, "Waiting for this exact release commit")
  const session = await (await get("/api/session")).json()
  assert.equal(session.credits.introAllowance, 4, "Signed-in intro allowance should stay at four, plus the one guest render")
  const catalog = await (await get("/api/vehicle-base/thumbnail")).json()
  for (const key of ["2024|ram|1500|white", "2024|ford|f150|blue", "2024|chevrolet|silverado|black", "2024|toyota|tacoma|silver", "2024|honda|civic|red"]) {
    const item = catalog.thumbnails.find((entry) => entry.key === key)
    assert.ok(item, `Missing stored thumbnail: ${key}`)
    assert.ok(item.url.startsWith("/api/vehicle-base/thumbnail?key="))
    const response = await get(item.url)
    assert.equal(response.headers.get("content-type"), "image/jpeg")
    const bytes = new Uint8Array(await response.arrayBuffer())
    assert.ok(bytes.length > 500 && bytes[0] === 255 && bytes[1] === 216 && bytes.at(-2) === 255 && bytes.at(-1) === 217, `Invalid JPEG: ${key}`)
    console.log(`Verified live vehicle JPEG: ${key} (${bytes.length} bytes)`)
  }
  const home = await (await get("/")).text()
  const studio = await (await get("/studio")).text()
  for (const html of [home, studio]) {
    assert.ok(html.includes("https://www.facebook.com/share/14qMPPNUDfw/"), "Waiting for Facebook link release")
    assert.ok(html.includes("Follow My Custom Ride on Facebook"))
  }
  console.log("Verified live Facebook promotion on home and Studio")
  const pricing = await (await get("/pricing")).text()
  assert.ok(pricing.includes("Four more after login"))
  assert.ok(home.includes("One free render, then sign in for four more"))
  assert.ok(!home.includes("three more"))
  assert.ok(!pricing.includes("Start demo plan"))
  if (session.auth?.google) {
    const response = await fetch(`${origin}/api/auth/google?next=%2Fstudio`, { redirect: "manual", signal: AbortSignal.timeout(30000) })
    assert.ok([302, 303, 307].includes(response.status))
    const location = new URL(response.headers.get("location"))
    assert.equal(location.hostname, "accounts.google.com")
    assert.equal(new URL(location.searchParams.get("redirect_uri")).origin, origin)
    console.log("Verified Google sign-in redirect and production callback URL")
  }
  console.log(`Live configuration: Google=${Boolean(session.auth?.google)}, email=${Boolean(session.auth?.email)}, Stripe=${Boolean(session.stripe)}`)
  console.log("Verified live: healthy app, four intro credits after sign-in, five stored vehicle JPEGs, Studio and pricing pages.")
}
let lastError
for (let attempt = 0; attempt < 24; attempt++) {
  try { await verify(); process.exit(0) } catch (error) {
    lastError = error
    console.log(`Waiting for production release: ${error.message}`)
    await pause(30000)
  }
}
throw lastError
