"use client"

const GUIDE_KEY = "mcr-photo-guide"

export function photoGuideHidden() {
  try { return window.localStorage.getItem(GUIDE_KEY) === "seen" } catch { return false }
}

export function hidePhotoGuide() {
  try { window.localStorage.setItem(GUIDE_KEY, "seen") } catch { /* first-visit state remains in memory */ }
}

export function PhotoGuide({ onGotIt }: { onGotIt: () => void }) {
  return (
    <div className="fixed inset-0 z-50 grid place-items-end bg-black/80 p-3 font-sans sm:place-items-center" role="presentation">
      <div role="dialog" aria-modal="true" aria-labelledby="photo-guide-title" className="w-full max-w-md overflow-hidden rounded-3xl border border-[#22E6FF]/35 bg-black text-white shadow-2xl">
        <div className="px-4 pt-4">
          <h2 id="photo-guide-title" className="font-heading text-2xl uppercase">How to photograph your ride</h2>
        </div>
        <div className="grid gap-3 p-4">
          <GuidePhoto src="/rides/honda-civic-2024-red.webp" alt="Red Honda Civic photographed from the front three-quarter angle" caption="Whole car, 3/4 front, good light" />
          <GuidePhoto src="/samples/golf-gti-interior.jpg" alt="Real vehicle interior showing the seats and dashboard" caption="From the driver door, seats + dash" />
          <figure>
            <div className="relative h-20 overflow-hidden rounded-2xl border border-red-500/40">
              {/* Same real exterior photo, deliberately zoomed too tight as the bad example. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/rides/honda-civic-2024-red.webp" alt="Example cropped too tightly around the vehicle" className="h-full w-full scale-[1.85] object-cover opacity-55" />
              <span className="absolute right-2 top-2 grid size-6 place-items-center rounded-full bg-red-600 font-bold text-white" aria-hidden>×</span>
            </div>
            <figcaption className="mt-1.5 text-sm text-white/85">Too close, show the whole car</figcaption>
          </figure>
        </div>
        <div className="px-4 pb-4">
          <button type="button" className="h-12 w-full rounded-full bg-[#C6FF00] text-sm font-semibold text-black shadow-[0_0_20px_-8px_#C6FF00]" onClick={onGotIt}>Got it</button>
        </div>
      </div>
    </div>
  )
}

function GuidePhoto({ src, alt, caption }: { src: string; alt: string; caption: string }) {
  return (
    <figure>
      <div className="relative h-28 overflow-hidden rounded-2xl border border-[#22E6FF]/25 bg-[#0c0d0f]">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt={alt} className="h-full w-full object-cover" />
        <span className="absolute right-2 top-2 grid size-6 place-items-center rounded-full bg-[#C6FF00] font-bold text-black" aria-hidden>✓</span>
      </div>
      <figcaption className="mt-1.5 text-sm text-white/85">{caption}</figcaption>
    </figure>
  )
}
