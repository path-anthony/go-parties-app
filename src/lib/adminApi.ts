/* Live calls to go-parties-admin, same base URL Ask GO uses. Both endpoints
   here are public on the admin side (no session) and rate limited there. */

import type { AddonGroup } from "@/lib/addons"
import { mockMode } from "@/lib/mock"
import type { Delivery } from "@/lib/places"
import { parseOffer, type PaymentOffer } from "@/lib/paymentApi"
import { PHONE_HINT } from "@/lib/phone"
import type { Tier } from "@/lib/tierApi"
import { refusedItems } from "@/lib/refusals"
import { OUTSIDE_FALLBACK, parseDeliveryArea } from "@/lib/deliveryArea"

export const ADMIN_API = import.meta.env.VITE_ADMIN_API_URL || "http://localhost:3001"

export interface Availability {
  itemId: string
  date: string
  directBooking: boolean
  available: boolean
  freeUnits?: number
  totalUnits?: number
  message?: string
}

/* The public catalog, as the admin exposes it: name search (partial, case
   insensitive), exact category, and whether the item has units. With a
   date, only items with a free unit that day come back, each with
   freeUnits, in one request for the whole catalog. */
export interface PublicItem {
  id: string
  name: string
  category: string
  price: number | null
  priceUnit: string | null
  /* Block A7: the customer-facing line or two under the name, null when
     the admin has not written one. Never the admin's internal notes. */
  description?: string | null
  /* Block Y1: the item's YouTube video id (11 characters) or null. Read
     through lib/video.ts, which treats anything else as no video. */
  youtubeVideoId?: string | null
  photoUrl: string | null
  hasUnits: boolean
  freeUnits?: number
  addonGroups?: AddonGroup[]
}

export async function publicItems(
  q: string,
  category: string,
  date: string | null,
  signal?: AbortSignal
): Promise<{ items: PublicItem[]; categories: string[] }> {
  if (import.meta.env.DEV && mockMode("checkout")) return (await import("./checkoutMock")).mockPublicItems(q, category)
  const params = new URLSearchParams()
  if (q.trim()) params.set("q", q.trim())
  if (category) params.set("category", category)
  if (date) params.set("date", date)
  const qs = params.toString()
  const res = await fetch(`${ADMIN_API}/api/items/public${qs ? `?${qs}` : ""}`, { signal })
  if (!res.ok) throw new Error(`public items ${res.status}`)
  return res.json()
}

export async function checkAvailability(itemId: string, iso: string): Promise<Availability> {
  if (import.meta.env.DEV && mockMode("checkout")) return (await import("./checkoutMock")).mockAvailability(itemId, iso)
  const res = await fetch(`${ADMIN_API}/api/items/${encodeURIComponent(itemId)}/availability?date=${iso}`)
  if (!res.ok) throw new Error(`availability ${res.status}`)
  return res.json()
}

/* item and unit are the single-item shape; items is the multi-item shape. A
   response carries one or the other. */
export interface DirectBooking {
  bookingId: string
  leadId: string
  eventDate: string
  /* Old field (any live booking reads "Confirmed"); stage is the real one.
     Nothing on the Held screen reads either: it reads rush. */
  status: string
  stage?: string
  depositPaid: boolean
  /* The admin's own call that the date is inside its notice window: the
     booking is held pending and a person confirms it. Never recomputed here. */
  rush?: boolean
  /* What the admin quoted: the package's bundle price, or the items times
     quantity. Null when nothing had a price. */
  total: number | null
  /* The add-ons as the admin recorded them, each tied to its item. The
     price delta is per unit; quantity is the units of that item held. */
  addonsTotal?: number
  addons?: Array<{ itemId: string; itemName: string; addonId: string; groupName: string; addonName: string; priceDelta: number; quantity: number }>
  packageId: string | null
  package: { id: string; name: string; price: number } | null
  item?: { id: string; name: string }
  unit?: { id: string; label: string }
  /* One entry per unit held, so an item wanted twice appears twice. */
  items?: Array<{ id: string; name: string; unit: { id: string; label: string } | null }>
  /* Block T2: which agreement this booking took, what the admin offers to
     collect now (null when online payment is not available yet), and the
     contract as signed in checkout. */
  tier?: Tier
  payment?: PaymentOffer | null
  contract?: { agreementId: string; signed: boolean; signedAt: string | null; pdfUrl: string | null } | null
}

export const bookedNames = (b: DirectBooking): string[] =>
  b.items ? [...new Set(b.items.map((i) => i.name))] : b.item ? [b.item.name] : []

/* account-required (Block A5): the admin's 401 when accounts are required
   and no customer session arrived; checkout sends the customer to its
   sign-in step with the cart kept. */
export type DirectReason = "unavailable" | "not-tracked" | "addons" | "agreement" | "quote-expired" | "contract-changed" | "tier-changed" | "account-required" | "address-not-exact" | "phone-invalid" | "guest-count" | "error"

/* The three refusals that mean the quote the customer read is no longer the
   one the admin would hold: the page fetches the tier again and sends them
   back to read it. */
export const QUOTE_REASONS: readonly DirectReason[] = ["quote-expired", "contract-changed", "tier-changed"]

export interface HoldSignature {
  fullName: string
  additionalSignerName?: string
  esignConsent: true
  contentHash: string
  quoteId: string
}

/* The admin's 202: the cart is over the review threshold or is for an
   occasion on the review list, so nothing was held. It is a design request
   for staff, an expected outcome and not an error. message is the admin's own
   words for the customer. */
export interface ReviewReceipt {
  designRequestId: string
  eventDate: string
  /* Never shown: where an order goes to review nothing is due. */
  total: number | null
  /* Block F2: business days until a person makes contact. */
  responseDays: number | null
  message: string
  /* Block LAUNCH2: the event is outside the delivery area. The message is
     then the owner's ("It looks like you're outside of our delivery
     radius... at (413) 391-4635?"), shown with the number tappable. */
  outside: boolean
}

/* message is always fit to show: the admin's own words for a date that is
   taken, an item that isn't bookable, or an add-on choice that is missing
   or no longer offered (all written for the customer), and the bank's calm
   line for everything else. detail keeps the admin's raw text
   for the console, never for the screen. */
export type DirectResult =
  | { ok: true; kind: "held"; booking: DirectBooking }
  | { ok: true; kind: "review"; review: ReviewReceipt }
  | { ok: false; reason: DirectReason; message: string; detail?: string; field?: "address" | "homeAddress" | "phone" | "guestCount"; refusedNames?: Record<string, string> }

const FALLBACK = "That didn't go through. Try again, or text us."
const REVIEW_FALLBACK = "This one goes to our team first. Nothing is held yet; we'll be in touch to put it together with you."

/* How the customer wants the remaining balance handled after the deposit.
   Only a preference the admin records; nothing charges or sends from it. */
export type BalancePreference = "Manual" | "Auto-charge" | "Reminder link"

/* address and eventTime are optional on the storefront ("fill in later") and
   travel as null when skipped. customerName, phone and email always go
   (directInput fills them from the account when signed in); the admin
   requires phone and email together, so both are sent or neither is.
   credentials: "include" carries the customer_session cookie so the booking
   attaches to the account. One item goes as itemId (the original contract);
   two or more go only as itemIds, so an admin without multi-item support
   refuses the whole request instead of quietly booking the first one.
   packageId goes along when the cart is a package as published: the admin
   checks the items match, holds the package's quantities, and charges its
   bundle price. */
export async function bookDirect(input: {
  itemIds: string[]
  packageId: string | null
  addons: Record<string, string[]> | null
  /* Block FIX1: { [itemId]: n } for counts above one, null when none. Until
     this block the drawer's quantity never reached the admin. */
  quantities: Record<string, number> | null
  eventDate: string
  customerName: string | null
  phone: string | null
  email: string | null
  address: string | null
  /* Block M: the Google-verified address, the setup pin and the notes, or
     null when the address was skipped or never verified (no key). The plain
     address above is the formatted address whenever this is set. */
  delivery: Delivery | null
  eventTime: string | null
  /* A group or sub-occasion in the admin's spelling, when the cart has one. */
  occasion: string | null
  /* Block A5 (S3): the home address typed at checkout when the account has
     none yet (the admin saves it to the account only then), and whether
     the event address is the home address (kept on the booking). Both
     left out when null. */
  homeAddress: string | null
  eventAddressSameAsHome: boolean | null
  /* Block S9a: the guest count (a whole number from 1 to 5000), or null. */
  guestCount: number | null
  /* The real state of the checkbox, always sent (false when there is none). */
  agreedToPolicy: boolean
  balancePaymentPreference: BalancePreference
  /* Bot checks. hpField is the hidden honeypot and must be empty;
     formStartedAt is when the cart was started, in ms. An admin that ignores
     them changes nothing here. */
  hpField: string
  formStartedAt: number | null
  /* The tier the storefront was told (the admin recomputes and refuses a
     mismatch) and, for tier 2, the signature taken on the contract. */
  tier: Tier | null
  signature: HoldSignature | null
}): Promise<DirectResult> {
  if (import.meta.env.DEV && mockMode("checkout")) {
    return (await import("./checkoutMock")).mockHold(input)
  }
  const { customerName, phone, email, itemIds, packageId, addons, quantities, occasion, formStartedAt, tier, signature, homeAddress, eventAddressSameAsHome, guestCount, ...rest } = input
  const body: Record<string, unknown> = { ...rest }
  if (quantities) body.quantities = quantities
  if (homeAddress) body.homeAddress = homeAddress
  if (eventAddressSameAsHome !== null) body.eventAddressSameAsHome = eventAddressSameAsHome
  if (guestCount !== null) body.guestCount = guestCount
  if (tier !== null) body.tier = tier
  if (signature) body.signature = signature
  if (formStartedAt !== null) body.formStartedAt = formStartedAt
  if (occasion) body.occasion = occasion
  if (itemIds.length === 1) body.itemId = itemIds[0]
  else body.itemIds = itemIds
  if (packageId) body.packageId = packageId
  // { [itemId]: [addonId, ...] }, the admin's shape; left out when empty.
  if (addons) body.addons = addons
  if (customerName) body.customerName = customerName
  if (phone && email) {
    body.phone = phone
    body.email = email
  }
  const res = await fetch(`${ADMIN_API}/api/bookings/direct`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  })
  const data = await res.json().catch(() => ({}))
  if (res.status === 201) {
    const booking = data as DirectBooking
    booking.payment = parseOffer(data.payment)
    return { ok: true, kind: "held", booking }
  }
  if (data.reviewRequired === true && typeof data.designRequestId === "string") {
    const area = parseDeliveryArea(data.deliveryArea)
    const outside = area?.outside === true || (Array.isArray(data.reasons) && data.reasons.includes("outside-area"))
    return {
      ok: true,
      kind: "review",
      review: {
        designRequestId: data.designRequestId,
        eventDate: typeof data.eventDate === "string" ? data.eventDate : input.eventDate,
        total: typeof data.total === "number" ? data.total : null,
        responseDays: typeof data.responseDays === "number" && data.responseDays > 0 ? data.responseDays : null,
        message: outside ? (area?.message ?? (typeof data.message === "string" && data.message ? data.message : OUTSIDE_FALLBACK)) : typeof data.message === "string" && data.message ? data.message : REVIEW_FALLBACK,
        outside,
      },
    }
  }
  const reason: DirectReason =
    res.status === 401 && data.reason === "account-required"
      ? "account-required"
      : res.status === 400 && data.reason === "address-not-exact"
      ? "address-not-exact"
      : res.status === 400 && data.reason === "phone-invalid"
      ? "phone-invalid"
      : res.status === 400 && typeof data.reason === "string" && data.reason.startsWith("guest-count")
      ? "guest-count"
      : data.reason === "agreement-required"
      ? "agreement"
      : QUOTE_REASONS.includes(data.reason)
        ? (data.reason as DirectReason)
      : data.reason === "unavailable" || data.reason === "not-tracked"
        ? data.reason
        : data.reason === "addon-required" || data.reason === "addon-invalid"
          ? "addons"
          : "error"
  const detail = typeof data.error === "string" ? data.error : undefined
  if (reason === "error") {
    console.warn(`direct booking refused (${res.status}): ${detail ?? "no detail"}`)
    return { ok: false, reason, message: FALLBACK, detail }
  }
  if (QUOTE_REASONS.includes(reason)) return { ok: false, reason, message: "Your cart or the contract changed. Please read it again.", detail }
  if (reason === "account-required") return { ok: false, reason, message: "Please sign in or create an account to book.", detail }
  // Block A9: the admin's own sentence, with the field it belongs to (the
  // event address, or the home address a first booking is saving).
  if (reason === "address-not-exact") return { ok: false, reason, message: detail ?? FALLBACK, detail, field: data.field === "homeAddress" ? "homeAddress" : "address" }
  // Block F2 and A8: the admin's own sentence, under the field it names. A
  // bad phone is the one on the signed-in account; the fix is in My party.
  if (reason === "phone-invalid") return { ok: false, reason, message: detail ?? PHONE_HINT, detail, field: "phone" }
  if (reason === "guest-count") return { ok: false, reason, message: detail ?? FALLBACK, detail, field: "guestCount" }
  // Block FIX1: an item the date cannot hold in the quantity asked, or a
  // per-guest item booked out that day: its sentence goes beside the item.
  const refusedNames = reason === "unavailable" ? refusedItems(data) : null
  return { ok: false, reason, message: detail ?? FALLBACK, ...(refusedNames ? { refusedNames } : {}) }
}

/* Published packages for one sub-occasion, as the admin exposes them: a
   curated bundle of real catalog items with one manual price (not a sum).
   The storefront treats a package as a pre-filled cart of its items. */
export interface PublicPackageItem {
  itemId: string
  name: string
  category: string
  price: number | null
  priceUnit: string | null
  description?: string | null
  /* Block Y1: the item's YouTube video id (11 characters) or null. Read
     through lib/video.ts, which treats anything else as no video. */
  youtubeVideoId?: string | null
  quantity: number
  addonGroups?: AddonGroup[]
}

export interface PublicPackage {
  id: string
  name: string
  description: string | null
  price: number
  theme: string | null
  /* Block A2: a short label for the card ("Most booked") and a guest note
     ("Up to 25 kids"); null shows nothing in that spot. */
  tag?: string | null
  guestNote?: string | null
  occasion: string
  photoUrl: string | null
  items: PublicPackageItem[]
  /* Block A8: "fixed" (price is the bundle) or "per_guest" (price is for
     each guest, plus basePrice, for minGuests to maxGuests). An older admin
     sends none of these and the package is fixed. */
  pricingMode?: "fixed" | "per_guest"
  basePrice?: number | null
  minGuests?: number | null
  maxGuests?: number | null
}

/* With no occasion (Block A2) one call answers every published package; an
   older admin answers 400 and the caller falls back to one call per
   occasion. */
export async function publicPackages(occasion: string | null, signal?: AbortSignal): Promise<PublicPackage[]> {
  if (import.meta.env.DEV && mockMode("checkout")) return (await import("./checkoutMock")).mockPackages()
  const params = occasion ? `?${new URLSearchParams({ occasion })}` : ""
  const res = await fetch(`${ADMIN_API}/api/packages/public${params}`, { signal })
  if (!res.ok) throw new Error(`packages ${res.status}`)
  const data = (await res.json()) as { packages: PublicPackage[] }
  return data.packages
}
