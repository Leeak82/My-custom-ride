"use client"

const GUIDE_KEY = "mcr-photo-guide"

export function photoGuideHidden() {
  try {
    return window.localStorage.getItem(GUIDE_KEY) === "hide"
  } catch {
    return false
  }
}

export function hidePhotoGuide() {
  try {
    window.localStorage.setItem(GUIDE_KEY, "hide")
  } catch {
    /* private mode still lets the user skip for this visit */
  }
}

export function PhotoGuide({ onSkip, onDontShow }: { onSkip: () => void; onDontShow: () => void }) {
  return (
    <div className="fixed inset-0 z-50 grid place-items-end bg-black/75 p-3 sm:place-items-center" role="presentation">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="photo-guide-title"
        className="w-full max-w-md overflow-hidden rounded-3xl border border-[#22E6FF]/30 bg-[#0c0d0f] text-white shadow-2xl"
      >
        <style>{`
          @keyframes mcr-frame {
            0%, 100% { transform: translateY(0); }
            50% { transform: translateY(-6px); }
          }
          @keyframes mcr-door {
            0%, 100% { transform: perspective(400px) rotateY(0deg); }
            50% { transform: perspective(400px) rotateY(-28deg); }
          }
          @keyframes mcr-sun {
            0%, 100% { opacity: 0.55; }
            50% { opacity: 1; }
          }
        `}</style>
        <div className="grid grid-cols-2 gap-px bg-white/10">
          <figure className="bg-[#0c0d0f] p-3">
            <ExteriorScene />
            <figcaption className="mt-2 text-xs leading-snug text-white/80">
              <span className="font-medium text-[#C6FF00]">Exterior.</span> 3/4 front, whole vehicle, daylight, phone landscape, about 15–20 ft away.
            </figcaption>
          </figure>
          <figure className="bg-[#0c0d0f] p-3">
            <InteriorScene />
            <figcaption className="mt-2 text-xs leading-snug text-white/80">
              <span className="font-medium text-[#22E6FF]">Interior.</span> From the open rear or driver door, seats and dash in frame, good light.
            </figcaption>
          </figure>
        </div>
        <div className="px-4 pt-3 pb-4">
          <h2 id="photo-guide-title" className="font-heading text-2xl">How to photograph your ride</h2>
          <p className="mt-1 text-sm text-white/70">A clear photo is what makes the mods look real.</p>
          <div className="mt-4 flex gap-2">
            <button type="button" className="h-12 flex-1 rounded-full bg-[#C6FF00] text-sm font-medium text-black" onClick={onSkip}>
              Skip
            </button>
            <button type="button" className="h-12 flex-1 rounded-full border border-white/20 text-sm" onClick={onDontShow}>
              Don&apos;t show again
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

function ExteriorScene() {
  return (
    <svg viewBox="0 0 160 120" className="h-28 w-full" aria-hidden>
      <rect width="160" height="120" rx="12" fill="#101114" />
      <circle cx="128" cy="22" r="8" fill="#C6FF00" style={{ animation: "mcr-sun 2.8s ease-in-out infinite" }} />
      <path d="M8 92 H152" stroke="#22E6FF" strokeOpacity="0.35" />
      <g style={{ animation: "mcr-frame 3.2s ease-in-out infinite" }}>
        <path d="M18 58 H46 L62 40 H108 L124 58 H142 V86 H18 Z" fill="none" stroke="#C6FF00" strokeWidth="2" />
        <path d="M62 40 L70 58 H104 L108 40" fill="none" stroke="#22E6FF" strokeWidth="1.5" />
        <circle cx="46" cy="86" r="7" fill="none" stroke="#f4f7f8" strokeWidth="2" />
        <circle cx="118" cy="86" r="7" fill="none" stroke="#f4f7f8" strokeWidth="2" />
      </g>
      <rect x="54" y="18" width="52" height="28" rx="4" fill="none" stroke="#22E6FF" strokeWidth="1.5" />
      <text x="80" y="36" textAnchor="middle" fill="#22E6FF" fontSize="8" fontFamily="sans-serif">15–20 ft</text>
    </svg>
  )
}

function InteriorScene() {
  return (
    <svg viewBox="0 0 160 120" className="h-28 w-full" aria-hidden>
      <rect width="160" height="120" rx="12" fill="#101114" />
      <path d="M18 18 H142 V102 H18 Z" fill="none" stroke="#22E6FF" strokeOpacity="0.45" />
      <path d="M28 36 H132" stroke="#C6FF00" strokeWidth="3" />
      <rect x="36" y="48" width="36" height="46" rx="8" fill="none" stroke="#f4f7f8" strokeWidth="2" />
      <rect x="88" y="48" width="36" height="46" rx="8" fill="none" stroke="#f4f7f8" strokeWidth="2" />
      <circle cx="54" cy="62" r="8" fill="none" stroke="#C6FF00" strokeWidth="2" />
      <g style={{ transformOrigin: "18px 60px", animation: "mcr-door 3.4s ease-in-out infinite" }}>
        <path d="M18 28 V96" stroke="#22E6FF" strokeWidth="3" />
        <path d="M18 40 H8" stroke="#C6FF00" strokeWidth="2" />
      </g>
    </svg>
  )
}
