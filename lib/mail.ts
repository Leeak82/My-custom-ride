export async function sendResend(input: { to: string; subject: string; text: string }) {
  const key = process.env.RESEND_API_KEY
  if (!key) return "skipped" as const
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: process.env.EMAIL_FROM || "My Custom Ride <renders@mycustomride.app>",
      to: input.to,
      subject: input.subject,
      text: input.text,
    }),
  })
  if (!response.ok) return "failed" as const
  return "email" as const
}
