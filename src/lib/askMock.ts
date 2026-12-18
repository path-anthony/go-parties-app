import { loadCatalog } from "@/lib/storeCatalog"
import type { RecommendItem } from "@/state/ask"
import { isPerGuestUnit } from "@/lib/pricing"

/* Ask GO fixture, DEV only and loaded lazily behind import.meta.env.DEV:
   `?mock=ask` answers POST /api/recommend without the AI, the way the admin
   does since Block LAUNCH2 (S9-CONTRACT section 29): Ask GO suggests and the
   customer decides. Nothing goes in the cart unless the customer accepts an
   offer (the store's Add buttons send `offer.accept`, a typed "yes" sends the
   offer id), plainly asks to add something, or asks to remove something.
     first message            a question (budget), no cart change
     second message           a lineup OFFER (kind "lineup"), not added
     "what about <thing>",
     "do you have <thing>"    an offer of one item (kind "single")
     "options", "choices",
     "what ... have"          an offer of four (kind "choice")
     yes / sure / add it      to a single or lineup offer: added; to a choice:
                              "unclear", the same offer again
     "the second one", a name to a choice: that item added
     no / no thanks           declined, and a different single offer
     "add a slide"            a plain add: added straight away
     "rain", "power", ...     a question: the cart untouched
     "under $"                keeps the three cheapest (replace)
     "book it", "empty"       no suggestions, the cart untouched
   Offer ids here are "mock." plus the offered ids, not signed. */
export async function mockStarters(): Promise<string[]> {
  await new Promise((r) => setTimeout(r, 300))
  if (new URLSearchParams(window.location.search).get("starters") === "none") return []
  return ["Backyard birthday for 20 kids", "40th birthday for 40 guests", "Company picnic for 100", "Wedding reception for 120"]
}

type Body = {
  messages: { role: string; content: string }[]
  cart: { itemId: string; quantity?: number }[]
  guestCount?: number
  eventDate?: string
  offer?: { id: string; accept?: string[]; decline?: boolean }
}
type OfferItem = { id: string; name: string; price: number | null; priceUnit: string | null; photoUrl: string | null; reason: string }
type Offer = { id: string; kind: "single" | "choice" | "lineup"; question: string; items: OfferItem[]; total: number | null }
type Reply = {
  ready: boolean
  message: string
  cartAction: "none" | "add" | "remove" | "replace"
  items?: (Partial<RecommendItem> & { id: string; quantity?: number })[]
  added?: string[]
  removed?: string[]
  total?: number | null
  guestCount?: number | null
  guestCountNeeded?: boolean
  occasion?: string | null
  suggestConcierge?: boolean
  suggestions: string[]
  offer: Offer | null
  offerAnswer: "accepted" | "declined" | "unclear" | null
}

const OCCASIONS: [RegExp, string][] = [
  [/team building/i, "Team building"],
  [/graduat/i, "Graduation"],
  [/wedding/i, "Wedding"],
  [/birthday/i, "Birthday"],
  [/picnic|company/i, "Company picnic"],
]

const occasionOf = (msgs: Body["messages"]): string | null => {
  for (const m of [...msgs].reverse()) {
    if (m.role !== "user") continue
    for (const [re, name] of OCCASIONS) if (re.test(m.content)) return name
  }
  return null
}

const guestsIn = (msgs: Body["messages"]): number | null => {
  for (const m of [...msgs].reverse()) {
    if (m.role !== "user") continue
    const g = m.content.match(/\b(\d{1,4})\s*(guests|people|kids|adults)\b/i) ?? m.content.match(/\bfor\s+(\d{1,4})\b/i)
    if (g) return Number(g[1])
  }
  return null
}

const REASONS = [
  "Easy to set up and a hit with every age at the party.",
  "Keeps guests busy between the big moments.",
  "A crowd favorite that fits this size of party.",
  "Adds something to do while food is served.",
]

const offerId = (kind: string, ids: string[]) => `mock.${kind}.${ids.join(",")}`
const readOffer = (id: string): { kind: string; ids: string[] } | null => {
  const m = /^mock\.(single|choice|lineup)\.(.+)$/.exec(id)
  return m ? { kind: m[1], ids: m[2].split(",") } : null
}

export async function mockRecommend(body: Body): Promise<Reply> {
  await new Promise((r) => setTimeout(r, 600))
  console.debug("mock ask body", JSON.stringify({ cart: body.cart, guestCount: body.guestCount ?? null, eventDate: body.eventDate ?? null, offer: body.offer ?? null }))
  const msgs = body.messages
  const turns = msgs.filter((m) => m.role === "user").length
  const last = msgs[msgs.length - 1]?.content.toLowerCase().trim() ?? ""
  const guests = body.guestCount ?? guestsIn(msgs)
  const base = { occasion: occasionOf(msgs), guestCount: guests, suggestConcierge: false }

  // With no admin running the catalog never answers: after a moment a small
  // fixed list stands in so the chat can still be clicked through.
  const fallback: RecommendItem[] = [
    { id: "mock-1", name: "6 ft Portable Bar", category: "Bar and Cigar", price: 225, priceUnit: null, photoUrl: null },
    { id: "mock-2", name: "Go DJ", category: "Entertainment", price: 600, priceUnit: null, photoUrl: null },
    { id: "mock-3", name: "Lawn Games", category: "Games", price: 150, priceUnit: null, photoUrl: null },
    { id: "mock-4", name: "Photo Booth", category: "Photo and Video", price: 400, priceUnit: "per event", photoUrl: null },
  ]
  const catalog: RecommendItem[] = await Promise.race([
    loadCatalog().then((c) => c.items as RecommendItem[]).catch(() => fallback),
    new Promise<RecommendItem[]>((r) => setTimeout(() => r(fallback), 1200)),
  ])
  const byId = new Map(catalog.map((i) => [i.id, i]))
  const priced = catalog.filter((i) => i.price !== null && Number(i.price) > 0)
  let cart = body.cart.map((c) => ({ id: c.itemId, quantity: c.quantity ?? 1 }))
  const inCart = () => new Set(cart.map((c) => c.id))

  const toOfferItem = (i: RecommendItem, k: number): OfferItem => ({ id: i.id, name: i.name, price: i.price === null ? null : Number(i.price), priceUnit: i.priceUnit ?? null, photoUrl: i.photoUrl ?? null, reason: REASONS[k % REASONS.length] })
  const priceOf = (ids: string[]) => {
    let t = 0
    for (const id of ids) {
      const i = byId.get(id)
      if (!i || i.price === null) continue
      if (isPerGuestUnit(i.priceUnit)) {
        if (!guests) return null
        t += Number(i.price) * guests
      } else t += Number(i.price)
    }
    return Math.round(t * 100) / 100
  }
  const makeOffer = (kind: Offer["kind"], picks: RecommendItem[]): Offer => {
    const ids = picks.map((p) => p.id)
    return {
      id: offerId(kind, ids),
      kind,
      question: kind === "single" ? "Want me to add it?" : kind === "choice" ? "Would any of these work for your party?" : "Want me to add these to your cart?",
      items: picks.map(toOfferItem),
      total: priceOf(ids),
    }
  }
  // The cart after a change, in the reply's shape.
  const cartReply = (action: Reply["cartAction"], added: string[], removed: string[], message: string, suggestions: string[]): Reply => {
    const before = new Set(body.cart.map((c) => c.itemId))
    const rows = cart.map((c) => {
      const row = byId.get(c.id)
      return row && !before.has(c.id) ? { ...row, quantity: c.quantity } : { id: c.id, quantity: c.quantity }
    })
    return { ...base, ready: true, cartAction: action, message, items: rows, added, removed, total: priceOf(cart.map((c) => c.id)), offer: null, offerAnswer: null, suggestions }
  }
  const findLike = (text: string): RecommendItem | undefined => {
    const words = text.replace(/what about|do you have|can (we|i) get|a |an |the |\?/g, " ").split(/\s+/).filter((w) => w.length > 2)
    return priced.find((i) => !inCart().has(i.id) && words.some((w) => i.name.toLowerCase().includes(w))) ?? priced.find((i) => !inCart().has(i.id))
  }

  // An answer to the offer the store sent back.
  const sent = body.offer ? readOffer(body.offer.id) : null
  if (body.offer && sent) {
    const offered = sent.ids.filter((id) => byId.has(id))
    const add = (ids: string[], answer: "accepted") => {
      const fresh = ids.filter((id) => offered.includes(id) && !inCart().has(id))
      cart = [...cart, ...fresh.map((id) => ({ id, quantity: 1 }))]
      const names = fresh.map((id) => byId.get(id)?.name).filter(Boolean)
      const r = cartReply("add", fresh, [], `Done, ${names.length === 1 ? `the ${names[0]} is` : "those are"} in your cart. Anything else?`, ["Looks good, book it", "What else is there"])
      return { ...r, offerAnswer: answer }
    }
    const decline = (): Reply => {
      const other = priced.find((i) => !inCart().has(i.id) && !offered.includes(i.id) && /cotton|snow|popcorn|slush/i.test(i.name)) ?? priced.find((i) => !inCart().has(i.id) && !offered.includes(i.id))
      return { ...base, ready: false, cartAction: "none", offerAnswer: "declined", message: other ? `No problem. The ${other.name} could be fun instead. Want me to add it?` : "No problem. Anything else I can find for you?", offer: other ? makeOffer("single", [other]) : null, suggestions: other ? ["Yes, add it", "No thanks"] : [] }
    }
    if (body.offer.accept && body.offer.accept.length > 0) return add(body.offer.accept, "accepted")
    if (body.offer.decline) return decline()
    // Typed: the server reads the words.
    if (/^(no|nope|no thanks|not this one|something else|pass)\b/.test(last)) return decline()
    const ordinal = ["first", "second", "third", "fourth"].findIndex((w) => last.includes(w))
    const named = offered.find((id) => last.split(/\s+/).some((w) => w.length > 3 && (byId.get(id)?.name.toLowerCase() ?? "").includes(w)))
    if (sent.kind === "choice" && (ordinal >= 0 || named)) return add([ordinal >= 0 ? offered[ordinal] : (named as string)].filter(Boolean), "accepted")
    if (/^(yes|yeah|yep|sure|ok|okay|add it|do it|sounds good)\b/.test(last)) {
      if (sent.kind === "choice") {
        const again = makeOffer("choice", offered.map((id) => byId.get(id) as RecommendItem))
        return { ...base, ready: false, cartAction: "none", offerAnswer: "unclear", message: "Happy to. Which one would you like, or all of them?", offer: again, suggestions: ["The first one", "All of them"] }
      }
      return add(offered, "accepted")
    }
    // Anything else drops the offer and is handled as a new request below.
  }

  if (/rain|power|deliver|space|weather/.test(last)) {
    return { ...base, ready: false, cartAction: "none", offer: null, offerAnswer: null, message: "If rain is in the forecast you can move the date for free until the crew leaves. Inflatables need a dry, level spot and one outlet within 50 feet.", suggestions: ["Does it need power", "Looks good, book it"] }
  }
  if (/book it|empty/.test(last)) return { ...base, ready: false, cartAction: "none", offer: null, offerAnswer: null, message: "Great. Open your cart and press Book this party when you're ready.", suggestions: [] }
  if (/^(please )?(add|put in|throw in) (a |an |the )?\w/.test(last)) {
    const item = findLike(last.replace(/^(please )?(add|put in|throw in)/, ""))
    if (item) {
      cart = [...cart, { id: item.id, quantity: 1 }]
      return cartReply("add", [item.id], [], `Added the ${item.name}.`, ["What else is there", "Looks good, book it"])
    }
  }
  if (/under \$/.test(last) && cart.length > 0) {
    const keep = [...cart].sort((a, b) => Number(byId.get(a.id)?.price ?? 0) - Number(byId.get(b.id)?.price ?? 0)).slice(0, 3)
    const removed = cart.filter((c) => !keep.includes(c)).map((c) => c.id)
    cart = keep
    return cartReply("replace", [], removed, "Trimmed it to the three that matter most.", ["Looks good, book it"])
  }
  if (/options|choices|what .* (have|got)|ideas/.test(last)) {
    const cat = /bar|drink/.test(last) ? "Bar and Cigar" : /inflat|cartoon|bounce/.test(last) ? "Bounce Houses" : null
    const picks = priced.filter((i) => !inCart().has(i.id) && (!cat || i.category === cat)).slice(0, 4)
    if (picks.length >= 2) return { ...base, ready: false, cartAction: "none", offerAnswer: null, message: "Here are a few that would work well.", offer: makeOffer("choice", picks), suggestions: ["The first one", "None of these"] }
  }
  if (/what about|do you have|how about/.test(last)) {
    const item = findLike(last)
    if (item) return { ...base, ready: false, cartAction: "none", offerAnswer: null, message: `The ${item.name} would be a hit with this crowd. Want me to add it?`, offer: makeOffer("single", [item]), suggestions: ["Yes, add it", "Something else"] }
  }
  if (turns === 1) {
    return { ...base, ready: false, cartAction: "none", offer: null, offerAnswer: null, message: "Sounds fun. Is there a budget in mind?", suggestions: ["Under $1000", "$2000 to $5000", "$5000 and up", "Not sure yet"] }
  }
  // The first lineup is an offer, not a cart change.
  const seen = new Set<string>()
  const perGuest = priced.find((i) => isPerGuestUnit(i.priceUnit) && !inCart().has(i.id))
  const picks = [...(perGuest ? [perGuest] : []), ...priced.filter((i) => !inCart().has(i.id) && i !== perGuest)].filter((i) => !seen.has(i.category) && seen.add(i.category)).slice(0, 6)
  return { ...base, ready: false, cartAction: "none", offerAnswer: null, message: "Here's a lineup for the day. Add what you like, or all of it.", offer: makeOffer("lineup", picks), guestCountNeeded: !!perGuest && !guests, suggestions: ["Add all of it", "Something cheaper"] }
}
