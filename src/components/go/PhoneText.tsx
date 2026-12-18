import { Fragment } from "react"
import { cn } from "@/lib/utils"

/* Block LAUNCH2. A message from the admin with its phone number tappable:
   every US number in the text ("(413) 391-4635", "413.391.4635", "413 391
   4635") becomes a tel: link with the digits only, and the words around it
   stay exactly as the admin wrote them. Used for the delivery area message
   (S9-CONTRACT section 27) wherever it shows. */

const PHONE = /(\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}/g

const telOf = (text: string): string => {
  const d = text.replace(/\D/g, "")
  return `tel:${d.length === 11 && d.startsWith("1") ? `+${d}` : `+1${d.slice(-10)}`}`
}

export function PhoneText({ text, className, linkClassName }: { text: string; className?: string; linkClassName?: string }) {
  const parts: (string | { phone: string })[] = []
  let last = 0
  for (const m of text.matchAll(PHONE)) {
    const at = m.index ?? 0
    if (at > last) parts.push(text.slice(last, at))
    parts.push({ phone: m[0] })
    last = at + m[0].length
  }
  if (last < text.length) parts.push(text.slice(last))
  return (
    <span className={className}>
      {parts.map((p, i) =>
        typeof p === "string" ? (
          <Fragment key={i}>{p}</Fragment>
        ) : (
          <a key={i} href={telOf(p.phone)} className={cn("font-bold whitespace-nowrap text-charcoal underline underline-offset-2", linkClassName)}>
            {p.phone}
          </a>
        )
      )}
    </span>
  )
}
