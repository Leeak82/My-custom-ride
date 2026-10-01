import { cn } from "cn"

export function Wordmark({
  className,
  size = "md",
}: {
  className?: string
  size?: "sm" | "md" | "lg"
}) {
  const scale = size === "lg" ? "text-6xl sm:text-8xl" : size === "sm" ? "text-2xl" : "text-[1.85rem]"
  return <span className={cn("wordmark", scale, className)}>CAR-MODz</span>
}
