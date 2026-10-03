"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { GUEST_SIGN_IN } from "@/lib/guest-copy"
import { googleSignInHref } from "@/lib/return-path"

export function RenderSignIn({
  open,
  onOpenChange,
  email,
  google,
  purpose = "start",
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  email: boolean
  google: boolean
  purpose?: "start" | "save"
}) {
  const [address, setAddress] = useState("")
  const [sent, setSent] = useState(false)
  const [note, setNote] = useState("")
  const [devLink, setDevLink] = useState("")

  async function send(event: React.FormEvent) {
    event.preventDefault()
    setNote("")
    const response = await fetch("/api/auth/magic", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: address, next: "/studio" }),
    })
    const body = await response.json()
    if (!response.ok) {
      setNote(body.error?.message || "The sign-in email could not be sent.")
      return
    }
    setDevLink(body.devLink || "")
    setSent(true)
    setNote("Check your email for the sign-in link. It expires in 20 minutes.")
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next)
        if (!next) {
          setSent(false)
          setNote("")
          setDevLink("")
        }
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{purpose === "save" ? GUEST_SIGN_IN : "Sign in to keep rendering"}</DialogTitle>
          <DialogDescription>
            Your first render is free. Sign in to save it and get three more free renders on this account.
          </DialogDescription>
        </DialogHeader>
        {google && !sent ? (
          <a href={googleSignInHref("/studio")} className="inline-flex min-h-11 items-center justify-center rounded-lg bg-primary px-4 text-primary-foreground">
            Continue with Google
          </a>
        ) : null}
        {sent ? (
          <div role="status">
            <p className="text-sm">{note}</p>
            {devLink ? (
              <p className="mt-3 text-sm break-all">
                Dev inbox: <a className="underline" href={devLink}>{devLink}</a>
              </p>
            ) : null}
          </div>
        ) : email ? (
          <form onSubmit={(event) => void send(event)} className="grid gap-3">
            <Label htmlFor="render-email">Email</Label>
            <Input id="render-email" type="email" required autoComplete="email" value={address} onChange={(event) => setAddress(event.target.value)} className="h-11" placeholder="you@email.com" />
            <Button type="submit" variant={google ? "outline" : "default"} className="h-11">Email me a sign-in link</Button>
            {note ? <p className="text-sm" role="status">{note}</p> : null}
          </form>
        ) : google ? null : (
          <p className="text-sm">Sign-in by email is coming soon.</p>
        )}
      </DialogContent>
    </Dialog>
  )
}

