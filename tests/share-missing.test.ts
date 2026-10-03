import { describe, expect, it } from "vitest"
import SharePage, { generateMetadata } from "@/app/r/[token]/page"

describe("unknown share link", () => {
  it("does not render a page for a token that was never saved", async () => {
    const params = Promise.resolve({ token: "not-a-saved-look" })
    await expect(generateMetadata({ params })).resolves.toMatchObject({ title: "Page not found" })
    await expect(SharePage({ params })).rejects.toThrow()
  })
})
