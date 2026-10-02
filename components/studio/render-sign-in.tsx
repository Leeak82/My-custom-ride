"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { GUEST_SIGN_IN } from "@/lib/guest-copy"
import { googleSignInHref } from "@/lib/return-path"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"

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

  if (purpose === "save") {
    return (
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent side="bottom" className="dark h-auto max-h-[70dvh] gap-0 border border-white/10 bg-[#0c0d0f]! pb-6 text-foreground">
          <SheetHeader>
            <SheetTitle className="text-left font-heading text-2xl leading-tight">{GUEST_SIGN_IN}</SheetTitle>
            <SheetDescription className="text-left">This look stays on screen. Google saves it to My Garage.</SheetDescription>
          </SheetHeader>
          <div className="px-4">
            {google ? (
              <a href={googleSignInHref("/studio")} className="inline-flex min-h-12 w-full items-center justify-center rounded-lg bg-primary px-4 text-primary-foreground">
                Sign in with Google
              </a>
            ) : (
              <p className="text-sm">Google sign-in is not available right now.</p>
            )}
          </div>
        </SheetContent>
      </Sheet>
    )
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
          <DialogTitle>Sign in to get your 5 free renders</DialogTitle>
          <DialogDescription>
            Add the photo and the mods first. The five renders start after you sign in, on this same build.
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
