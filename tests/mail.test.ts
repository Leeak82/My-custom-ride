import { describe, expect, it } from "vitest"
import { resendErrorDetail } from "@/lib/mail"

describe("resend error log", () => {
  it("keeps the status and message and drops a key", () => {
    const detail = resendErrorDetail(403, JSON.stringify({ name: "validation_error", message: "The domain is not verified. re_secretkey" }))
    expect(detail.status).toBe(403)
    expect(detail.message).toContain("validation_error")
    expect(detail.message).toContain("not verified")
    expect(detail.message).not.toContain("re_secretkey")
  })
})
