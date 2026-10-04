"use client"

import { useEffect, useState } from "react"
import Link from "next/link"

type User = { email: string; name: string | null }

export async function signOut() {
  try {
    await fetch("/api/auth/logout", { method: "POST", credentials: "same-origin" })
  } finally {
    window.location.href = "/login"
  }
}

function useSessionUser(initialUser?: User | null) {
  const [user, setUser] = useState<User | null | undefined>(initialUser)
  useEffect(() => {
    if (initialUser !== undefined) return
    let cancel = false
    void fetch("/api/session").then((response) => response.json()).then((body) => { if (!cancel) setUser(body.user ?? null) }).catch(() => { if (!cancel) setUser(null) })
    return () => { cancel = true }
  }, [initialUser])
  return user
}

export function MobileMenuSignOut() {
  const user = useSessionUser()
  const [busy, setBusy] = useState(false)
  if (!user) return null
  return <button type="button" disabled={busy} className="inline-flex min-h-11 items-center rounded-lg px-3 text-left text-[var(--ink)] disabled:opacity-60" onClick={() => { setBusy(true); void signOut() }}>{busy ? "Signing out…" : "Sign out"}</button>
}

export function AccountMenu({ initialUser }: { initialUser?: User | null } = {}) {
  const user = useSessionUser(initialUser)
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  if (user === undefined) return <span className="inline-flex min-h-11 w-16" aria-hidden />
  if (!user) return <Link href="/login" className="inline-flex min-h-11 items-center rounded-full border border-[var(--line)] px-4 text-sm text-[var(--ink)]">Sign in</Link>
  const initial = (user.name || user.email).trim().slice(0, 1).toUpperCase() || "M"
  return (
    <div className="relative">
      <button type="button" className="grid size-11 place-items-center rounded-full bg-primary text-sm text-primary-foreground" aria-label="Account menu" aria-expanded={open} onClick={() => setOpen((current) => !current)}>{initial}</button>
      {open ? (
        <div className="absolute right-0 z-50 mt-2 grid min-w-52 rounded-2xl border border-[var(--line)] bg-card p-2 shadow-lg" role="menu">
          <p className="truncate px-3 py-2 text-xs text-[var(--muted-ink)]">{user.email}</p>
          <Link href="/dashboard" className="inline-flex min-h-11 items-center rounded-lg px-3" role="menuitem" onClick={() => setOpen(false)}>My Garage</Link>
          <Link href="/shops/inventory" className="inline-flex min-h-11 items-center rounded-lg px-3" role="menuitem" onClick={() => setOpen(false)}>Shop inventory</Link>
          <button type="button" disabled={busy} className="inline-flex min-h-11 items-center rounded-lg px-3 text-left disabled:opacity-60" role="menuitem" onClick={() => { setBusy(true); void signOut() }}>{busy ? "Signing out…" : "Sign out"}</button>
        </div>
      ) : null}
    </div>
  )
}
