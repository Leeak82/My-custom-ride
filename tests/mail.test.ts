import { afterEach, describe, expect, it, vi } from "vitest"
import { clearResendDomainCache, RESEND_SANDBOX_FROM, resendDomainVerified, resendErrorDetail, resendFromAddress, sendResend } from "@/lib/mail"

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

describe("resend error log", () => {
  it("keeps the status and message and drops a key", () => {
    const detail = resendErrorDetail(403, JSON.stringify({ name: "validation_error", message: "The domain is not verified. re_secretkey" }))
    expect(detail.status).toBe(403)
    expect(detail.message).toContain("validation_error")
    expect(detail.message).toContain("not verified")
    expect(detail.message).not.toContain("re_secretkey")
  })
})

describe("resend sender", () => {
  it("uses the sandbox sender when EMAIL_FROM is unset or RESEND_SANDBOX is set", () => {
    expect(resendFromAddress({ EMAIL_FROM: "", RESEND_SANDBOX: "" })).toBe(RESEND_SANDBOX_FROM)
    expect(resendFromAddress({ EMAIL_FROM: "My Custom Ride <renders@mycustomride.app>", RESEND_SANDBOX: "1" })).toBe(RESEND_SANDBOX_FROM)
    expect(resendFromAddress({ EMAIL_FROM: "My Custom Ride <renders@mycustomride.app>" })).toBe("My Custom Ride <renders@mycustomride.app>")
  })

  it("retries once with the sandbox sender when the domain is not verified", async () => {
    vi.stubEnv("RESEND_API_KEY", "re_testkey")
    vi.stubEnv("EMAIL_FROM", "My Custom Ride <renders@mycustomride.app>")
    vi.stubEnv("RESEND_SANDBOX", "")
    const bodies: string[] = []
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init: RequestInit) => {
        bodies.push(String(init.body))
        if (bodies.length === 1) {
          return new Response(JSON.stringify({ name: "validation_error", message: "The mycustomride.app domain is not verified." }), { status: 403 })
        }
        return new Response("{}", { status: 200 })
      }),
    )
    await expect(sendResend({ to: "owner@example.com", subject: "Sign in", text: "hello" })).resolves.toBe("email")
    expect(JSON.parse(bodies[0]).from).toContain("renders@mycustomride.app")
    expect(JSON.parse(bodies[1]).from).toBe(RESEND_SANDBOX_FROM)
    expect(bodies.join("")).not.toContain("re_testkey")
  })

  it("treats a verified domain as ready and the sandbox sender as not", async () => {
    clearResendDomainCache()
    await expect(resendDomainVerified("re_testkey", "resend.dev")).resolves.toBe(false)
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ data: [{ name: "mycustomride.app", status: "pending" }] }), { status: 200 })),
    )
    await expect(resendDomainVerified("re_testkey", "mycustomride.app")).resolves.toBe(false)
    clearResendDomainCache()
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ data: [{ name: "mycustomride.app", status: "verified" }] }), { status: 200 })),
    )
    await expect(resendDomainVerified("re_testkey", "mycustomride.app")).resolves.toBe(true)
  })

  it("does not retry when the key itself is rejected", async () => {
    vi.stubEnv("RESEND_API_KEY", "re_testkey")
    vi.stubEnv("EMAIL_FROM", "My Custom Ride <renders@mycustomride.app>")
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ name: "validation_error", message: "API key is invalid" }), { status: 401 }))
    vi.stubGlobal("fetch", fetchMock)
    await expect(sendResend({ to: "owner@example.com", subject: "Sign in", text: "hello" })).resolves.toBe("failed")
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})
