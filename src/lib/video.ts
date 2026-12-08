/* Block Y1 (S9-CONTRACT section 26). An item's YouTube video. The admin
   keeps only the video id (`youtubeVideoId`, 11 characters of letters,
   digits, "-" and "_", or null) and the player address is built here from
   that id and nothing else: never from a link or anything typed. Anything
   that is not such an id is treated as no video, so a bad value can never
   reach the frame's address. The player is youtube-nocookie.com, which sets
   no cookie until the video is played, and the frame is the only thing on
   the page allowed to load it (vercel.json, frame-src). */

const ID = /^[A-Za-z0-9_-]{11}$/

export const videoIdOf = (item: { youtubeVideoId?: string | null } | null | undefined): string | null => {
  const id = item?.youtubeVideoId
  return typeof id === "string" && ID.test(id) ? id : null
}

/* autoplay: the customer just pressed "Watch video". rel=0 keeps the end
   screen to the same channel; playsinline keeps a phone on the page. */
export const embedUrl = (id: string): string => `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0&playsinline=1`
