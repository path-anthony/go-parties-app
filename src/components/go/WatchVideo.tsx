import { useEffect, useRef } from "react"
import { createPortal } from "react-dom"
import { embedUrl, videoIdOf } from "@/lib/video"
import { useStoreUi } from "@/state/store"
import { cn } from "@/lib/utils"

/* Block Y1. "Watch video", a text link under an item that has a video
   (the shop grid, search results, the Ask GO cart, the cart drawer), and the
   one overlay that plays it. Nothing is loaded from YouTube until the link
   is pressed: no thumbnail, no script, no frame. */

export function WatchVideo({ item, className, onOpen }: { item: { name: string; youtubeVideoId?: string | null }; className?: string; onOpen?: () => void }) {
  const { playVideo } = useStoreUi()
  const id = videoIdOf(item)
  if (!id) return null
  return (
    <button
      type="button"
      className={cn("min-h-[44px] text-left text-[13px] font-bold text-charcoal underline underline-offset-2 min-[641px]:min-h-[36px]", className)}
      onClick={(e) => {
        e.stopPropagation()
        onOpen?.()
        playVideo({ id, name: item.name })
      }}
    >
      Watch video
    </button>
  )
}

/* The player: a plain overlay over the page with the video at 16:9 and a
   Close button. Escape, the Close button, or a tap outside the video close
   it; closing removes the frame, which stops the sound. Mounted once, by
   the shell. */
export function VideoOverlay() {
  const { video, playVideo } = useStoreUi()
  const closeRef = useRef<HTMLButtonElement>(null)
  const close = () => playVideo(null)

  useEffect(() => {
    if (!video) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") playVideo(null)
    }
    document.addEventListener("keydown", onKey)
    // The page behind stays put while the video is up.
    const before = document.body.style.overflow
    document.body.style.overflow = "hidden"
    closeRef.current?.focus()
    return () => {
      document.removeEventListener("keydown", onKey)
      document.body.style.overflow = before
    }
  }, [video, playVideo])

  if (!video) return null
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={`Video: ${video.name}`} className="fixed inset-0 z-[70] flex items-center justify-center bg-charcoal/70 p-4" onClick={close}>
      <div className="w-full max-w-[880px] rounded-[14px] bg-white p-3" onClick={(e) => e.stopPropagation()}>
        <div className="mb-2 flex items-center justify-between gap-3">
          <b className="min-w-0 truncate text-sm text-charcoal">{video.name}</b>
          <button ref={closeRef} type="button" className="min-h-[44px] flex-none px-2 text-sm font-bold text-charcoal" onClick={close}>
            Close
          </button>
        </div>
        <div className="aspect-video w-full overflow-hidden rounded-[10px] bg-charcoal">
          <iframe
            title={`Video: ${video.name}`}
            src={embedUrl(video.id)}
            className="size-full"
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
          />
        </div>
      </div>
    </div>,
    document.body
  )
}
