import { redirect } from "next/navigation"
import { getActor } from "@/lib/actor"

export const dynamic = "force-dynamic"

export default async function AccountPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const actor = await getActor()
  const params = await searchParams
  const query = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (typeof value === "string") query.set(key, value)
  }
  const suffix = query.toString() ? `?${query}` : ""
  redirect(actor.user ? `/dashboard${suffix}` : `/login${suffix}`)
}
