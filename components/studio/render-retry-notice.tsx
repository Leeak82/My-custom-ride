import { Button } from "@/components/ui/button"
import { UNFINISHED_RENDER } from "@/lib/render-progress"

/** Shown after a failed render. It always says what happened and always offers a way forward. */
export function RenderRetryNotice({ message, disabled, onRetry }: { message?: string; disabled?: boolean; onRetry: () => void }) {
  return (
    <div data-render-state="retry" className="grid gap-2 rounded-2xl border px-3 py-3">
      <p role="alert">{message || UNFINISHED_RENDER}</p>
      <p className="text-xs text-muted-foreground">You weren&apos;t charged for this one.</p>
      <Button type="button" variant="outline" className="h-9 w-fit rounded-full px-4 text-sm" disabled={disabled} onClick={onRetry}>
        Retry
      </Button>
    </div>
  )
}
