import { Button } from "@/components/ui/button"
import { Thumb } from "@/components/go/Thumb"
import { fmt } from "@/data/catalog"
import { priceText } from "@/lib/storeCatalog"
import type { AskOffer } from "@/state/ask"
import { cn } from "@/lib/utils"

/* Block LAUNCH2. An Ask GO offer in the chat (S9-CONTRACT section 29): the
   question, then the items. A single item or a choice of up to four shows as
   cards with the photo (the grey plate when there is none), the name, the
   price with its unit, Ask GO's reason and an Add button. A first lineup (up
   to 20) shows as a compact list with Add on each line and one "Add all".
   "No thanks" under them. Nothing here touches the cart: a tap tells the
   chat, which sends the answer with the next message, and the item reads
   "Added" once the admin's reply has put it in the cart. Only the latest
   offer can be answered; an older one keeps its cards, quiet. */

export interface OfferCardsProps {
  offer: AskOffer
  /* The latest offer, and the chat is not waiting on a reply. */
  active: boolean
  inCart: (id: string) => boolean
  /* Items a tap is adding right now. */
  adding: string[]
  declined: boolean
  onAdd: (ids: string[]) => void
  onDecline: () => void
}

export function OfferCards({ offer, active, inCart, adding, declined, onAdd, onDecline }: OfferCardsProps) {
  const open = offer.items.filter((i) => !inCart(i.id))
  const status = (id: string) => (inCart(id) ? "Added" : adding.includes(id) ? "Adding" : null)
  const anyAdded = offer.items.some((i) => inCart(i.id))
  const addButton = (id: string, label = "Add") => {
    const s = status(id)
    if (s) return <span className="flex-none text-[13px] font-bold text-good">{s}</span>
    if (!active || declined) return null
    return (
      <Button variant="dark" size="sm" className="min-h-[40px] flex-none px-4" onClick={() => onAdd([id])}>
        {label}
      </Button>
    )
  }

  return (
    <div className={cn("grid gap-2", !active && !anyAdded && "opacity-70")} aria-label="Ask GO suggests">
      <p className="text-sm font-bold text-charcoal">{offer.question}</p>
      {offer.kind === "lineup" ? (
        <div className="rounded-[12px] border border-line bg-white">
          {offer.items.map((i) => (
            <div key={i.id} className="flex items-center gap-3 border-b border-line px-3 py-2.5 last:border-b-0">
              <Thumb src={i.photoUrl} className="size-10 rounded-[8px]" />
              <div className="min-w-0 flex-1">
                <b className="block text-[13.5px] leading-snug text-charcoal">{i.name}</b>
                <small className="block text-[12px] text-charcoal-soft">{priceText(i.price, i.priceUnit)}</small>
                {i.reason && <small className="line-clamp-2 block text-[12px] leading-[1.35] text-muted">{i.reason}</small>}
              </div>
              {addButton(i.id)}
            </div>
          ))}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-3 py-2.5">
            <span className="text-small text-charcoal-soft">
              {offer.items.length} items{offer.total !== null ? `, ${fmt(offer.total)} together` : ""}
            </span>
            {active && !declined && open.length > 0 && adding.length === 0 && (
              <Button variant="dark" size="sm" className="min-h-[40px] px-4" onClick={() => onAdd(open.map((i) => i.id))}>
                Add all
              </Button>
            )}
          </div>
        </div>
      ) : (
        <div className={cn("grid gap-2", offer.items.length > 1 && "min-[641px]:grid-cols-2")}>
          {offer.items.map((i) => (
            <div key={i.id} className="flex gap-3 rounded-[12px] border border-line bg-white p-3">
              <Thumb src={i.photoUrl} className="size-16 rounded-[10px]" />
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <b className="block text-sm leading-snug text-charcoal">{i.name}</b>
                <span className="text-[13px] font-bold text-charcoal">{priceText(i.price, i.priceUnit)}</span>
                {i.reason && <span className="text-[12.5px] leading-[1.4] text-charcoal-soft">{i.reason}</span>}
                <div className="mt-auto pt-1">{addButton(i.id)}</div>
              </div>
            </div>
          ))}
        </div>
      )}
      {declined && <small className="text-small text-muted">You passed on this one.</small>}
      {active && !declined && !anyAdded && adding.length === 0 && (
        <button className="justify-self-start text-[13px] font-bold text-charcoal underline underline-offset-2 min-h-[44px] min-[641px]:min-h-[32px]" onClick={onDecline}>
          No thanks
        </button>
      )}
    </div>
  )
}
