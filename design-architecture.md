# Tradler: Design Architecture

> Status: **Planning, decisions final.** This is the document we design and build the responsive web app from.
> Product and contract rules come from [architecture.md](architecture.md) and [contracts-architecture.md](contracts-architecture.md). Visual tokens come from the "Vault Indigo" design direction (v2). Where this document disagrees with them on UI matters, this document wins (see §0).

---

## 0. Inputs and overrides

| Source | What we keep | What this document replaces |
|---|---|---|
| architecture.md | Every contract and API rule, the status mapping intent, the tx pipeline, explorer links, network guard, "cards on small screens, tables on wide ones" | §5 and §9 role **toggle** (now two separate apps). Routes `/buyer`, `/supplier`, `/history` become `/buy`, `/supply` and per-app `/payments`. Next.js redirects keep the old paths working |
| Vault Indigo | All colour, type, radius, status-icon and copy tokens | The role segmented toggle (removed). "Light theme is user-chosen" becomes **buyer = dark, supplier = light, fixed**. The desktop new-order "no wizard" stays on desktop only; phone gets a stepped flow |
| Vault Indigo Do/Don't #6 | No glass, no glow | Two narrow exceptions: the floating **PillTabBar** may use a backdrop blur, and the order **masthead / SuccessScreen** may use a 0→6% state-colour tint |

---

## 1. Principles

1. **Two apps, one engine.** Buying and supplying are separate apps with their own nav, home and theme: buyer is dark, supplier is light. They share components and data hooks, never screens. No toggle exists anywhere inside an app.
2. **Look first, sign later.** Every route renders without a wallet. The wallet is requested only at the moment of an on-chain action, with the action named, and the person lands back where they were.
3. **Say only what the chain says.** A label never runs ahead of the contract. "Confirmed" reads "Ready to release" until a release transaction is signed. A supplier's delivery is "Marked delivered", never presented as fact. "Releasing" appears only after the signature.
4. **Colour is status, not decoration.** About 95% of every screen is neutral. Indigo means locked or in progress. Amber means a person must act. Green means Released or Paid, and appears nowhere else. Red means an error, and is never a status.
5. **Effort scales with consequence.** Fulfilment updates are a tap. Locking money goes through a review screen. Money leaving escrow (release, refund) needs a hold. Bigger motion is spent only on lock and release.
6. **The amount is the headline.** On any screen that has an amount, it is the largest element. One primary button per screen, and on phone it is pinned to the bottom.
7. **Same content, more room.** Phone and desktop show the same information in the same order. Desktop adds columns and persistent panels. It never adds features.

---

## 2. Information architecture

### 2.1 Route map (Next.js App Router)

```
app/
├─ (marketing)/layout.tsx          dark marketing header + footer
│  └─ page.tsx                     /                      Landing
├─ start/page.tsx                  /start                 Role entry: "I'm buying" / "I'm supplying"
├─ buy/                            data-theme="dark", AppRole="buyer"
│  ├─ layout.tsx                   providers, theme, ConnectSheet host, TxToast host
│  ├─ (shell)/layout.tsx           AppShell (TopBar + PillTabBar | Sidebar) + @modal slot
│  │  ├─ page.tsx                  /buy                   Orders (home)
│  │  ├─ orders/page.tsx           /buy/orders            redirect → /buy
│  │  ├─ orders/[id]/page.tsx      /buy/orders/[id]       Order tracker
│  │  ├─ payments/page.tsx         /buy/payments          Payments ledger
│  │  ├─ payments/[hash]/page.tsx  /buy/payments/[hash]   Receipt (full page on direct load)
│  │  ├─ @modal/(.)payments/[hash]/page.tsx               Receipt as sheet/modal over the ledger
│  │  ├─ @modal/default.tsx        returns null
│  │  └─ account/page.tsx          /buy/account           Account
│  └─ (flow)/layout.tsx            FlowShell: no nav, X at top left
│     └─ new/page.tsx              /buy/new?step=supplier|amount|terms|review
└─ supply/                         data-theme="light", AppRole="supplier"
   ├─ layout.tsx
   └─ (shell)/layout.tsx           AppShell + @modal slot
      ├─ page.tsx                  /supply                Incoming orders (home)
      ├─ orders/page.tsx           /supply/orders         redirect → /supply
      ├─ orders/[id]/page.tsx      /supply/orders/[id]    Order (fulfilment + tracker)
      ├─ payments/page.tsx         /supply/payments       Payments received
      ├─ payments/[hash]/page.tsx  /supply/payments/[hash]
      ├─ @modal/(.)payments/[hash]/page.tsx
      ├─ @modal/default.tsx
      └─ account/page.tsx          /supply/account
```

Redirects in `next.config`: `/buyer` → `/buy`, `/supplier` → `/supply`, `/history` → `/start`, `/buyer/orders/:id` → `/buy/orders/:id`, `/supplier/orders/:id` → `/supply/orders/:id`.

### 2.2 Pages vs overlays

| Surface | Kind | Mechanism | Why |
|---|---|---|---|
| Landing, Start, Home, Tracker, Payments, Account | Full page | Route | Bookmarkable, shareable |
| New order | Full-screen flow | Route in `(flow)` group; step in `?step=` so Back works | Wise-style takeover, no nav distractions |
| Receipt | Overlay from Payments, page on direct load | Intercepting route `@modal/(.)payments/[hash]` | Keeps the ledger scroll position, and still gives a shareable receipt URL |
| Action sheets: confirm, release, cancel, ship, deliver, something's wrong | Overlay on the tracker | Search param `?action=release` etc. | Back closes the sheet, deep links work, and the tracker always renders underneath |
| ConnectSheet | Overlay | Client state (`useConnect()`), never a URL | It interrupts an intent and isn't a destination |
| Wallet menu (copy, explorer, switch, disconnect) | Sheet (phone) / popover (desktop) | Client state | Small, transient |

**No sheet on a sheet.** If an action sheet needs a wallet, the sheet's content changes to the connect step inside the same container (a Family tray) and changes back after connecting.

### 2.3 Not-connected state per route

| Route | Shows without a wallet | What acts as the trigger |
|---|---|---|
| `/` | The full landing page | "I'm buying" / "I'm supplying" go to the apps. No wallet prompt |
| `/start` | Both role cards | None |
| `/buy` | PreviewState: headline "Lock the payment. Release it on delivery.", one **Example** OrderCard (tagged "Example", 60% opacity, not clickable), a three-line how-it-works, "New order" button active | "New order" starts the flow. The wallet is requested on the final "Create & lock" |
| `/buy/new` | Fully usable. The amount step shows "Connect to see your balance" (ghost link) in place of the balance | "Create & lock" opens ConnectSheet ("To create this order") |
| `/buy/orders/[id]` | The real order, read-only (contract data is public): masthead, timeline, details. The action card shows the action that fits the status, with "Connect to {verb}" | Any action button opens ConnectSheet with intent |
| `/buy/payments` | EmptyState "Your payments will show here" with two Example ledger rows, dimmed | "Connect" in the TopBar |
| `/buy/account` | Connect card, "Open supplier app" row, network info, test-asset help | "Connect wallet" |
| `/supply` | PreviewState: "Get paid for every order you ship.", one Example card showing "Payment locked", a note that buyers lock payment before you start | "Connect" in the TopBar ("To see orders sent to you") |
| `/supply/orders/[id]` | The real order, read-only, actions as "Connect to {verb}" | Action buttons |
| `/supply/payments`, `/supply/account` | Same pattern as the buyer app | |

---

## 3. Responsive system

### 3.1 Breakpoints

Override the Tailwind `screens` setting:

| Name | Range | Tailwind | Target |
|---|---|---|---|
| phone | < 640 | default | 360 to 430 phones. Design at 390 |
| `md` tablet | 640 to 1023 | `md: '640px'` | Portrait tablets, small laptops in split view |
| `lg` desktop | ≥ 1024 | `lg: '1024px'` | Laptops |
| `xl` wide | ≥ 1440 | `xl: '1440px'` | Design at 1440 |

### 3.2 Grid and safe areas

| | phone | md | lg | xl |
|---|---|---|---|---|
| Columns | 4 | 8 | 12 (main area) | 12 (main area) |
| Side margin | 24 (16 when the viewport is < 360) | 32 | 40 | 56 |
| Gutter | 16 | 24 | 24 | 24 |
| Content max width | fluid | 640, centred | 1120 (main + rail) | 1200 (main + rail) |
| Right rail | none | none | 340 | 360 |
| Section gap | 32 | 32 | 40 | 40 |
| Content to primary button | 24 | 24 | 24 | 24 |

- All spacing sits on a 4px grid. Radii: 10 (buttons, inputs), 16 (cards), 20 (section groups, modals), 24 (sheet top corners), 999 (pills, chips, hold button).
- Control heights: 40 (md button), 44 (input, minimum touch), 48 (lg button, phone primary), 52 (tab bar), 56 (hold button, wallet rows, table rows).
- Set `viewport-fit=cover`. The TopBar adds `env(safe-area-inset-top)`. The PillTabBar sits at `bottom: max(12px, env(safe-area-inset-bottom))`. Scroll content gets bottom padding of 52 + 12 + safe area + 24 so the last item clears the bar. Use `100dvh` for full-screen flows and sheets.

### 3.3 Layout shells

| Shell | phone | md | lg / xl |
|---|---|---|---|
| **AppShell** | TopBar 56 (logo mark, RoleTag, page title on inner pages, WalletChip or Connect). Content. A floating PillTabBar. Buyer also gets a 52px round "New order" button beside the pill | TopBar 64. Content 640, centred. PillTabBar as on phone. Sheets become centred modals | Sidebar 232 fixed. Main column. Optional right rail (tracker, new order). No TopBar: page title sits in the main column at h2 (32/36) |
| **FlowShell** (`/buy/new`) | Header 56: X at top left, step title centred, 4-segment progress bar (3px, radius 2) under it. Step body. Primary button pinned to the bottom (48) | Same, with a 560 column | Header 64: X at top left, "New order" title. A 560 form column plus a 360 sticky summary, as a 24px-gap pair centred in the viewport. No progress bar |

### 3.4 Same page, two layouts

| Page | Element | Phone (390) | Desktop (1440) |
|---|---|---|---|
| Landing `/` | Hero | 48/48 serif headline, stacked CTAs, demo card below | 88/86 headline on the left (7 cols), live demo card on the right (5 cols) |
| | How it works | 4 stacked cards | Sticky scroll section, demo card pinned |
| Start `/start` | Role choice | Two stacked cards: dark "I'm buying" above, light "I'm supplying" below, each 50% of the viewport height | A split screen: left half dark, right half light, each showing a mini preview of its app |
| Home `/buy`, `/supply` | Summary | Balance header: "In escrow" (buyer) or "Locked for you" (supplier) in serif 48 with NumberTicker, then one muted line ("2 need you") | One card holding a 4-stat strip with hairline dividers. The lead stat is in serif 44, the other three in Geist 24 tabular |
| | Action banner | Amber Banner, full width | Amber Banner across the main column |
| | Filters | FilterChips, horizontal scroll | FilterChips with counts, in a row above the table |
| | Order list | OrderCard list, 12 gap | OrderTable, 56px rows |
| | Primary action | Buyer: 52 round "+" next to the PillTabBar | Buyer: "New order" md primary in the page header and in the Sidebar |
| New order `/buy/new` | Structure | 4 full-screen steps that slide sideways | One form with 3 grouped cards (Supplier, Amount, Terms) plus a sticky summary |
| | Review | Step 4: Wise "confirm" layout | The sticky summary *is* the review: amount, recap, consequences line, primary button |
| Tracker `/…/orders/[id]` | Masthead | Centred: buyer identicon → escrow dot → supplier identicon, amount serif 48, StatusPill | Left column header: mono ref, StatusPill, amount serif 64 |
| | Action | Action card under the masthead, primary pinned to the bottom when an action is yours | Action card at the top of the main column, button inline |
| | Updates / Details | Two tabs (segmented, 40 tall) | Timeline in the main column. Details, escrow card and share link in the right rail. No tabs |
| | Action sheets | Bottom sheet | Centred modal, 440 wide |
| Payments | List | Ledger grouped by month with sticky month headers; rows 64 tall | Ledger table: Date, Order, Counterparty, Type, Amount (right), Tx ↗ |
| | Totals | Serif 44 above the list | Serif 44 left, per-asset secondary figures right |
| | Receipt | Bottom sheet (intercepted) | Centred modal, 480 wide (intercepted) |
| Account | Layout | Grouped list rows (56) in cards | Settings layout: a 640 column, the same rows |
| Toasts | Position | Bottom centre, 12 above the PillTabBar, full width minus 24 | Bottom right, 360 wide, 24 from the edges |

---

## 4. Navigation

### 4.1 Tabs and sidebar

Icons are 20px on tabs and 16px in the Sidebar, with a 1.5px stroke and round caps, drawn in-house (no third-party brand sets).

| App | Phone PillTabBar | Desktop Sidebar (top to bottom) |
|---|---|---|
| Buyer | **Orders** (stacked rectangles: two offset rounded rects) · **Payments** (two opposing horizontal arrows) · **Account** (circle head over a shoulder arc). Plus a separate 52px round accent-solid button with a "+" icon, `aria-label="New order"` | Logo + RoleTag "Buying" · **New order** (md primary, full width) · Orders · Payments · Account · *(footer)* network badge · WalletChip |
| Supplier | **Orders** (inbox tray: open box with a down arrow) · **Payments** (arrow into a tray) · **Account** | Logo + RoleTag "Supplying" · Orders · Payments · Account · *(footer)* network badge · WalletChip |

The tracker, receipt and account subpages keep their parent tab active. The PillTabBar hides in FlowShell, hides while a sheet is open, and hides when the keyboard is up (`visualViewport` height drops by more than 150px).

### 4.2 Header states

| State | Phone TopBar (right side) | Desktop Sidebar footer |
|---|---|---|
| Not connected | "Connect" sm secondary button (32 visual, 44 hit area) | Network badge "Stellar Testnet" · "Connect wallet" md secondary, full width |
| Connecting | The button label morphs to "Connecting" with a 14px spinner | Same |
| Connected | **WalletChip**: 28 tall, 16px identicon, `GABC…WXYZ` in Geist Mono 12.5, a 6px indigo network dot | WalletChip, full width, 40 tall, plus a chevron that opens the wallet menu popover |
| Wrong network | WalletChip with a red dot and the label "Wrong network" | Same, plus a red-tint inline Banner at the top of main |

Wallet menu: Copy address · View on stellar.expert ↗ · Switch wallet · Disconnect. On phone it is a sheet; on desktop a 240-wide popover.

### 4.3 Switching between apps

- There is no toggle. **Account → "Switch app"** is a single row: buyer side "Open supplier app" (helper text "See orders where you're the supplier"); supplier side "Open buyer app". When the wallet is connected and has orders in the other role, the helper shows the count: "3 orders where you're the supplier".
- The wallet session is shared (one Wallets Kit store at the root), so switching never asks for the wallet again.
- **Wrong-app guard.** If the connected wallet opens `/buy/orders/[id]` but is that order's supplier, a neutral Banner reads "You're the supplier on this order." with the button "Open in supplier app". This also works the other way round. A wallet that is neither party sees the read-only tracker and the Banner "This wallet isn't part of this order."
- The landing page and `/start` remember the last app in `localStorage` and tag that card "Last used". Nothing auto-redirects.

---

## 5. Core flows

### (a) Enter and look around

1. `/`: the hero shows "I'm buying" (primary) and "I'm supplying" (secondary). The nav's "Launch app" goes to `/start`.
2. Choosing a role sets `data-theme` and loads that app's Home in its PreviewState. No wallet is needed.
3. Everything is navigable: the new-order flow, any order link, Payments and Account.
- **Phone:** the role choice is a page transition (fade 200ms). The theme switches at the route boundary, so dark and light never mix on one screen.
- **Desktop:** the same, with the split-screen `/start`.

### (b) Connect-on-act

1. The person taps an action, for example "Create & lock 1,180.00 TUSDC".
2. The pipeline saves the intent `{app, action, orderId?, draft?, returnTo}` to `sessionStorage`.
3. ConnectSheet opens with an **intent line** over the title:

| Action | Intent line |
|---|---|
| Create & lock | To create this order |
| Lock (Created order) | To lock this payment |
| Mark preparing / shipped / delivered | To update this order |
| Confirm delivery | To confirm delivery |
| Release | To release this payment |
| Cancel / Decline | To cancel this order |
| TopBar Connect | To see your orders |

4. The sheet title is "Connect a Stellar wallet" and its body is "Tradler never holds your keys. You sign every action in your wallet." Below that come wallet rows (56 tall, 28px logos): Freighter, xBull, Albedo, LOBSTR, Hana, rendered by us and backed by the Stellar Wallets Kit (`kit.setWallet()` then `getAddress()`), not the kit's own modal. A wallet that isn't installed shows "Not installed" with a "Get" link.
5. After connecting, the network check runs. If the wallet is on the wrong network, a red-tint inline card appears in the same sheet with the button "I've switched". Nothing stacks on top.
6. The role check runs next: is this wallet the buyer or supplier this action needs?
   - It passes: the sheet morphs its height into the action's own sheet (release, confirm…), or closes and goes straight on to signing (create & lock).
   - It fails: the tray shows "This wallet isn't the buyer on this order." with "Use another wallet" and, if it is the supplier, "Open supplier app".
7. Success toast: "Connected · GABC…WXYZ". The person has not left the page.

- **Phone:** a bottom sheet, content-fit height, with a 64px top safe zone.
- **Desktop:** a 440 centred modal with the backdrop `#050508A3` and an 8px blur.

### (c) Buyer: new order

| Step (`?step=`) | Phone screen | Contents and validation |
|---|---|---|
| 1 `supplier` | Title "Who are you paying?" | A G-address input with a "Paste" button. When the address is valid it collapses into an AddressChip with a 40px identicon. Errors: "That isn't a Stellar address. It starts with G and has 56 characters." / "That's your own address. Enter the supplier's." When connected, a "Recent suppliers" list (48 rows) appears |
| 2 `amount` | Title "How much?" | ExpressiveAmountInput, with an asset segmented control under it: **TUSDC** (default) · XLM. Balance line: "Balance 2,400.00 TUSDC" or "Connect to see your balance". Up to 7 decimals. Amount must be > 0 |
| 3 `terms` | Title "Delivery terms" | **Reference**: prefilled `TR-261127-4F2A`, editable, 1–64 characters, unique per buyer. **Delivery deadline**: chips "3 days" · "7 days" · "14 days" · "Pick date", which resolve to a date shown as "4 December 2026, 18:00". **Review period**: segmented 24 hours · **72 hours** · 5 min (demo), with the hint "How long you have to check the goods after delivery." |
| 4 `review` | Title "Review order" | See below |

**Review (Wise "Confirm and send" with a Phantom consequence line):**
- Amount in serif 56: "1,180.00 TUSDC". Above it, the label "You lock".
- The **To** section shows the supplier chip, with a quiet "Change" link.
- The **Terms** section shows the reference, deadline and review period, with an "Edit" link that jumps to step 3.
- The **What happens** block is 15px with 70% opacity labels: "1,180.00 TUSDC leaves your wallet and is held by the Tradler escrow contract. It goes to GSUP…7Q2D after you confirm delivery, or once the 72-hour review period ends. You can cancel for a full refund until they start preparing."
- Network fee: "Shown in your wallet before you sign."
- Primary (pinned on phone): **"Create & lock 1,180.00 TUSDC"**. Below it, a ghost link "Create without locking". This uses `create_order`; the order stays Created and can be locked later.

**Sign:** pre-checks run first (network, balance, trustline, simulation). If any fails, the review screen shows the error inline and no wallet prompt appears. If they pass, the button morphs through "Check your wallet" → "Locking…" → "Locked", and the TxToast runs. On success the route changes to `/buy/orders/[id]`, and the amount morphs (`layoutId="amount-draft"` → `"amount-{id}"`) into the tracker masthead. Then the Lock moment plays (§8).

- **Phone:** steps slide sideways. Back returns one step (the browser back also works through `?step`). X asks "Discard this order?" only if any field has been filled.
- **Desktop:** one form. The summary card updates live (NumberTicker on "You lock"). The primary button is disabled until the form is valid, and a 13px muted line under it lists what's missing ("Add a supplier address").

### (d) Buyer: tracker and confirm delivery

1. A Home row or card opens `/buy/orders/[id]` with a shared-element morph of the ref and the amount.
2. While Delivered, the action card shows:
   - the supplier's note as a quote, with a 2px amber rule on the left;
   - the tracking ref, if there is one;
   - the countdown "Review closes 29 Nov, 09:42" (Geist tabular).
   - The buttons are **Confirm delivery** (primary) and **Something's wrong** (ghost).
3. "Confirm delivery" opens `?action=confirm`. That sheet's title is "Confirm delivery of TR-261127-4F2A?", and its body is "You're confirming the goods arrived as agreed. The payment then becomes ready to release. You can't cancel after this." The button is **Confirm**, a tap.
4. On success, the status changes to **Ready to release**. The action card becomes the release card (e).
5. "Something's wrong" opens a sheet with no contract action: "Delivered orders can't be cancelled by you. Ask GSUP…7Q2D to cancel. That refunds you in full. If you don't confirm by 29 Nov, 09:42, they can release the payment." It has two buttons: "Copy supplier address" and "Copy order link" (which copies `/supply/orders/[id]`).

### (e) Release (buyer or supplier)

This is available when the status is Confirmed, or when it is Delivered and `now ≥ delivered_at + review_period`. Before the review period ends, a Delivered order shows no release button to either side. The supplier sees "You can release from 29 Nov, 09:42".

1. "Release 1,180.00 TUSDC" opens `?action=release`. On phone the sheet is about 86% of the viewport height.
2. The sheet shows:
   - the amount in serif 56, morphed from the masthead;
   - a vertical flow below it: escrow node → a 1.5px stem → the supplier chip;
   - the title "Release 1,180.00 TUSDC to GSUP…7Q2D?" (on the supplier side, "Release 1,180.00 TUSDC to your wallet?");
   - the body "This pays the supplier from escrow and closes the order. It can't be undone.";
   - when the release is after a timeout, an extra line: "The review period ended without a confirmation."
3. **HoldToConfirmButton** "Hold to release": a 900ms hold. On completion the label changes to "Check your wallet", and only after the wallet signs does it change to "Releasing…". "Not yet" is a ghost button. Below it, a link reads "Can't hold? Tap twice instead".
4. On success, the SuccessScreen plays (Released). The tracker underneath now shows step 6 as done, in green.

- **Phone:** the SuccessScreen is full-screen with a 48 "Done" button pinned to the bottom.
- **Desktop:** the success state replaces the modal content (the same container, its height animates). "Done" closes it.

### (f) Cancel and refund

The UI shows a cancel control only when the connected role can see it, and it states the rule in plain words.

| Status | Buyer control | Supplier control |
|---|---|---|
| Created | "Cancel order", a tap. Sheet: "Nothing has moved, so there's nothing to refund." | "Decline order", a tap |
| Funded | "Cancel & refund", a hold (danger) | "Decline order", a hold (danger): "1,180.00 TUSDC goes back to the buyer." |
| Processing, Shipped, before deadline | Disabled "Cancel & refund", with the visible line "You can cancel after 4 Dec 2026, 18:00 if it hasn't been delivered." | "Cancel & refund", a hold (danger) |
| Processing, Shipped, after deadline | Enabled. Amber Banner: "The delivery deadline passed on 4 Dec. You can cancel for a full refund." | "Cancel & refund", a hold |
| Delivered | No cancel. "Something's wrong" sheet (d.5) | "Cancel & refund", a hold, labelled "Refund the buyer" |
| Confirmed and terminal | None | None |

- The cancel sheet has a reason picker (chips): buyer `changed_plans` · `deadline_missed` · `other`; supplier `out_of_stock` · `cannot_deliver` · `other`. These are sent as the `reason` Symbol. The body is: "This cancels TR-261127-4F2A and returns 1,180.00 TUSDC to {buyer wallet} in the same transaction."
- On success, the SuccessScreen plays (Refunded). It is neutral: no green, no success circle. The tracker gets its terminal step (§6.4).
- Placement: on phone the cancel control is a ghost danger button at the bottom of the action card, below the primary. On desktop it sits in the action card footer, on the right.

### (g) Supplier: from paid to paid out

1. **See it's paid.** Home shows the Banner "GBUY…3K9A locked 1,180.00 TUSDC for TR-261127-4F2A. The payment is in escrow. Start when you're ready." The order's status is **Payment locked** (indigo padlock).
2. **Mark preparing.** The action card's primary is "Mark preparing", a tap (`mark_processing`). Its secondary is "Mark shipped", because shipping straight from Funded is allowed.
3. **Mark shipped.** A tray expands inside the action card (Family style, `layout`):
   - the optional field "Tracking reference" (≤64; a counter `48/64` appears from 48 on);
   - the button **"Mark shipped"**.
4. **Mark delivered.** A tray with:
   - the textarea "Delivery note" (required, 1–256), placeholder "What was delivered, where, and who received it";
   - a live counter `0/256` in Geist Mono;
   - the button **"Mark delivered"**.
   - The counter counts UTF-8 bytes, because the contract limit is bytes. If the note contains non-ASCII text, the helper reads "Some characters use more than one of the 256."
5. **Wait for the buyer.** The status is "Delivered · awaiting buyer", with the countdown "Review closes 29 Nov, 09:42". No release button yet.
6. **Get paid.** When the buyer confirms, or the review period ends, the status becomes **Ready to release** (amber), and the primary is "Release 1,180.00 TUSDC" → (e).
7. The SuccessScreen reads "Paid": "1,180.00 TUSDC is in your wallet." It links to the receipt.

- **Phone:** trays open in place (they are not sheets), and the primary stays pinned. When a tray is open, its submit button becomes the pinned primary.
- **Desktop:** the same trays sit in the main column, and the details rail stays visible.

### (h) Transaction states

Every write goes through `lib/tx/submit.ts`. The UI mirrors its stages:

| Stage | Button | TxToast (title / line) | Screen reader (`aria-live`) |
|---|---|---|---|
| Pre-check / simulate | Label unchanged. A spinner appears only after 200ms | none | none |
| Pre-check failed | Unchanged. Inline error under the button | none | assertive: the error text |
| Waiting for signature | "Check your wallet" | "Waiting for signature" / "Approve in your wallet." | polite |
| Rejected in wallet | Reverts | "Transaction cancelled in wallet." (neutral, auto-dismisses after 4s) | polite |
| Submitting | "{Verb}ing…" (Locking, Releasing, Refunding, Shipping) | "Submitting to Stellar" / "This takes a few seconds." After 5s: "Still working. Stellar usually confirms within 30 seconds." | polite |
| Confirmed | "{Past}" for 1.2s ("Locked", "Released"), then the next state renders | "Payment locked" · "Marked shipped" · "Delivery confirmed" · "1,180.00 TUSDC released to GSUP…7Q2D" · "1,180.00 TUSDC refunded" + "View on stellar.expert ↗" | polite: "{title}. Transaction confirmed." |
| Failed | Reverts, and a red inline message appears | "Transaction didn't go through" / mapped cause + "Try again" (persists) | assertive |
| Timeout (> 30s) | Reverts to idle | "We couldn't confirm this yet" / "It may still go through. Check the transaction." + the hash ↗ + "Check again" | assertive |
| Wrong network | Blocked before signing | Inline Banner: "Your wallet is on Mainnet. Tradler runs on Stellar Testnet only. Switch your wallet to Testnet, then reconnect." + "I've switched" | assertive |
| Insufficient balance | Blocked before signing | Inline on review: "Not enough TUSDC. You need 1,180.00; this wallet has 400.00. Get test TUSDC, then try again." + "Get test TUSDC" | assertive |
| No trustline | Blocked before signing | "Your wallet can't hold TUSDC yet. Add the TUSDC asset in your wallet, then try again." | assertive |

"Get test TUSDC" links to the setup guide until a faucet route exists. Loading rules: under 200ms, show nothing. Over 200ms, show skeletons (pages) or the spinner (buttons), held for at least 400ms. For money tasks, the toast cycles its context lines.

---

## 6. Order tracker spec

### 6.1 Six visible steps

| # | Step | Upcoming (not reached) | Current | Done |
|---|---|---|---|---|
| 1 | Payment | Lock payment | "Awaiting payment" (Created) / "Locking payment" (tx in flight) | Payment locked |
| 2 | Preparing | Prepare order | "Waiting for supplier" (Funded) / "Preparing order" (Processing) | Order prepared |
| 3 | Shipping | Ship order | "Shipping" (mark_shipped in flight) | Shipped |
| 4 | Delivery | Deliver | "In transit" (Shipped) | Marked delivered |
| 5 | Review | Confirm delivery | "Reviewing delivery" (Delivered) | Delivery confirmed · *or* "Review period ended" |
| 6 | Release | Release payment | "Ready to release" (Confirmed, or review ended) / "Releasing payment" (only after the release tx is signed) | Payment released (buyer) / Paid (supplier) |

When the supplier ships straight from Funded, step 2 shows as done with no timestamp, and the detail "No separate preparing update."

### 6.2 Status → step states

| Status | Done | Current | Hue of current |
|---|---|---|---|
| Created | — | 1 | Buyer: amber (you must act). Supplier: neutral |
| Funded | 1 | 2 | Indigo |
| Processing | 1 | 2 | Indigo |
| Shipped | 1–3 | 4 | Indigo |
| Delivered | 1–4 | 5 | Amber |
| Delivered, review ended | 1–4, plus 5 as "Review period ended" | 6 | Amber |
| Confirmed | 1–5 | 6 | Amber |
| Released | 1–6 | — | Step 6 done in green |

### 6.3 Step anatomy

- **Icon column (24px).**
  - Done: a 16px check in a filled 20px circle, in the accent colour (green only for step 6 once Released).
  - Current: the status icon from Vault Indigo §3 at 16px, in the hue's dot colour, on a 24px tint circle.
  - Upcoming: no icon, an 8px `border` ring, and `aria-label="Not started"`.
  - The connector is 1.5px: accent below done steps, `border` below the rest.
- **Title** 14/500 in `text` (upcoming: `muted`). **Detail** 13 in `muted`.
- **Timestamp** (done steps): "27 Nov, 14:02", in subtle 12. The year shows only when it isn't the current year.
- **Tx link** (done steps): Geist Mono 12, `a1b2c3…`, then ↗, right-aligned. It opens `stellar.expert/explorer/testnet/tx/{hash}`. When a hash isn't indexed yet (API down), the link is replaced by "Hash pending" in subtle.
- **Next expected line** (current step only, 13/500, in the current hue's text colour):

| Situation | Buyer | Supplier |
|---|---|---|
| Created | Lock 1,180.00 TUSDC to send this order. | The buyer hasn't locked payment. Don't start yet. |
| Funded / Processing | GSUP…7Q2D delivers by 4 Dec 2026, 18:00 | Deliver by 4 Dec 2026, 18:00 |
| Shipped | Delivery due by 4 Dec 2026, 18:00 · Tracking DHL-88314 | Mark it delivered, with a note, when it arrives. |
| Deadline passed, not delivered | Deadline passed 4 Dec. You can cancel for a full refund. | Deadline passed 4 Dec. The buyer can now cancel. |
| Delivered | Review closes 29 Nov, 09:42 | Buyer reviews until 29 Nov, 09:42 |
| Review ended | Review period ended. GSUP…7Q2D can release now. | You can release now. |
| Confirmed | You or GSUP…7Q2D can release 1,180.00 TUSDC. | Release 1,180.00 TUSDC to your wallet. |

Below the timeline sits an ETA-style line that refreshes on every state change. It repeats the next-expected text as a single sentence under the masthead, so the answer is visible without scrolling. A "Share" button copies the counterparty's link (buyer copies `/supply/orders/[id]`; supplier copies `/buy/orders/[id]`). The step list is an `<ol>` with `aria-current="step"` on the current item.

### 6.4 Cancelled and Refunded

The timeline keeps the done steps, **removes** every upcoming step, and adds one terminal step in neutral:

- **Cancelled.** Icon: circle-slash. Title: "Order cancelled". Detail: "Cancelled by you" / "Cancelled by the supplier" / "…by the buyer", plus the reason, plus "Nothing moved." Timestamp and tx link.
- **Refunded.** Icon: return arrow. Title: buyer "Refunded", supplier "Refunded to buyer". Detail: "1,180.00 TUSDC returned to GBUY…3K9A. Cancelled and refunded in one transaction." One tx link, because both events share a hash.
- The masthead pill turns neutral, and the stem in the masthead points back to the buyer identicon.

---

## 7. Component inventory

All components live in `components/ui` (primitives) or `components/escrow` (domain). They read theme tokens from CSS variables, so the same component renders dark under `/buy` and light under `/supply`.

| Component | Used in | Variants / states | Phone vs desktop | Key tokens |
|---|---|---|---|---|
| **AppShell** | `(shell)` layouts | buyer, supplier | TopBar + PillTabBar / Sidebar + optional rail | bg, safe-area insets |
| **FlowShell** | `/buy/new` | stepped, single | Progress bar + pinned button / 560 + 360 summary | bg, 3px progress in accent |
| **TopBar** | phone, md | root (logo + RoleTag), inner (back chevron + title) | 56 / 64 tall; hidden on lg | bg, hairline bottom border on scroll only |
| **PillTabBar** | phone, md | 3 tabs; buyer + "New" circle | Hidden on lg | 52 tall, radius 26, active pill 44 in raised-2; fill = surface at 80% + `backdrop-filter: blur(20px)`; 1px border; no shadow in dark |
| **Sidebar** | lg+ | buyer, supplier; item default/hover/active/focus | Desktop only | 232 wide; items 36, radius 8; active raised + accent icon |
| **RoleTag** | TopBar, Sidebar, Start | Buying, Supplying | Same | 22 tall pill, accent-tint, 12/500, accent text |
| **ConnectButton** | TopBar, Sidebar, PreviewState | idle, connecting, error | sm (phone) / md full width (sidebar) | secondary button |
| **WalletChip** | TopBar, Sidebar | connected, wrong network, menu open | 28 / 40 tall | raised, hairline, Geist Mono 12.5, 6px network dot |
| **ConnectSheet** | Global host | list, connecting {wallet}, wrong network, role mismatch, error | Sheet / 440 modal | wallet rows 56; intent line 13/500 muted |
| **StatusPill** | Masthead, sheets, OrderCard | 9 statuses + "Review period ended" | Same | 24 tall, tint fill, 14 icon, 12.5/500 |
| **StatusDot** | OrderTable, ledger | Same set | Same | 7px dot + label 13 `text` |
| **AmountDisplay** | Everywhere | hero-64, hero-56, hero-48, stat-24, row-14 | Hero 48 on phone, 64 on desktop | Instrument Serif / Geist 500 tabular; decimals muted; code Geist Mono 12 uppercase +0.04em |
| **ExpressiveAmountInput** | New order (amount) | empty (dimmed, shows "0"), focused, filled, error, over-balance | Phone 56 → 64 on focus; desktop 44 inside the Amount card | Serif; auto-shrinks in 4px steps to a 32 minimum so 12 digits fit; caret accent; code after the number |
| **NumberTicker** | Home summary, "You lock" | up, down, instant (reduced motion) | Same | 600ms, ease-out, no overshoot, tabular |
| **AddressChip + Identicon** | Parties, wallet, recent suppliers | sm 28 (16 identicon), lg 40 (no chip, identicon + mono line), copied | Hit area padded to 44 on phone | raised, 4×4 indigo-only identicon, "Copied" morph 1.2s |
| **OrderCard** | Phone lists | default, needs-you (amber left rule 2px), example (60%, tag) | Phone and md | surface, radius 16, padding 20; ref mono 13, counterparty chip, amount right, pill |
| **OrderTable** | lg lists | default, hover, focus, loading skeleton | Desktop only | rows 56, hairline; columns per Vault Indigo §6 |
| **SectionHeader** | Lists, details | with count, with action link | Same | 13/600 muted, ≤3 words, nouns ("Needs you", "In escrow") |
| **FilterChips** | Home, Payments | All · Needs you · In escrow · Completed · Cancelled; selected | Horizontal scroll on phone, no reordering | 32 tall, radius 999, selected = accent-tint + accent text |
| **StepFlow** | `/buy/new` phone | 4 steps; back; X | Phone/md only | progress segments 3px; slide x ±32 |
| **ReviewList** | Review step, summary, sheets, receipt | label/value rows, section with Edit/Change | Same | 15 labels at 70%, 15 values, 24 row gap, hairline section dividers |
| **HoldToConfirmButton** | Release, refund | release (accent-solid), refund (`#D13A40`); idle, pressing, complete, draining, disabled, two-step fallback | 56 tall, full width / 360 max in a modal | radius 999, 20px progress ring in on-accent |
| **Tracker / TimelineStep** | Tracker | done, current (indigo/amber), upcoming, terminal | Updates tab / main column | 24 icon column, 1.5px connector |
| **ActionCard** | Tracker | per status and role; tray open | Pinned primary / inline | surface, radius 16 |
| **Sheet / Modal** | Actions, connect, receipt, wallet menu | content-fit; tray morph | Sheet (24 top radius, grabber 36×4) / modal 440 (radius 20, padding 28) | backdrop `#050508A3` + 8px blur |
| **Toast / TxToast** | Global | info, success, error, tx-stepped | Bottom centre above tabs / bottom right 360 | raised, radius 14, shadow per theme |
| **Banner** | Home, tracker, review | amber (act), neutral (info), red (error), testnet (dismissible) | Full bleed in card / main column | tint fill, 16 icon, 14/500 title, button sm |
| **EmptyState / PreviewState** | Home, Payments | empty-connected, not-connected preview | Centred stack / centred 480 column | serif 32 headline, muted body, example tag |
| **SuccessScreen** | Release, refund | released (green), refunded (neutral), paid (supplier) | Full-screen / modal content | top tint 0→6% of the state colour; serif 56 amount |
| **Masthead** | Tracker, receipt | buyer view, supplier view, terminal | Centred / left header | identicons 40, 1.5px stem, escrow dot `#8B8BFF` |

---

## 8. Motion system

All motion uses Framer Motion inside `<MotionConfig reducedMotion="user">`. Animate only `transform` and `opacity`. Every animation is interruptible.

### 8.1 Tokens (`lib/motion.ts`)

| Token | Framer Motion value | Use |
|---|---|---|
| `spring.sheet` | `{ type: "spring", mass: 0.8, stiffness: 680, damping: 46 }` | Sheet and modal enter/exit, tray height |
| `spring.snappy` | `{ type: "spring", mass: 0.8, stiffness: 800, damping: 42 }` | Flow step slide, chip and pill thumbs |
| `spring.tab` | `{ type: "spring", mass: 1.25, stiffness: 420, damping: 40 }` | PillTabBar active pill, segmented thumbs |
| `spring.layout` | `{ type: "spring", visualDuration: 0.35, bounce: 0.15 }` | Non-money layout changes |
| `spring.money` | `{ type: "spring", visualDuration: 0.35, bounce: 0 }` | Anything carrying an amount |
| `tween.ui` | `{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }` | Fades, page enter |
| `tween.fast` | `{ duration: 0.15, ease: [0.22, 1, 0.36, 1] }` | Label swaps, backdrop, filter crossfade |
| `tween.draw` | `{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }` | Connector and stem `scaleX` / `scaleY` |
| `press` | `whileTap={{ scale: 0.97 }}`, 150ms | All buttons, rows, cards |
| `bounce.disabled` | `scale: [1, 1.02, 1]`, 200ms | Tapping a disabled HoldToConfirm |
| `hold` | 900ms linear fill; drain 450ms linear | HoldToConfirmButton |
| `tick` | 600ms, `ease: [0.22, 1, 0.36, 1]`, no overshoot | NumberTicker |
| `stagger` | 40ms per item, cap 6 | First mount of lists only |

### 8.2 Choreography

| Moment | Choreography |
|---|---|
| Page enter | Opacity 0→1, y 8→0, `tween.ui`. Shell elements (Sidebar, PillTabBar) never re-animate |
| Tab switch | The active pill moves via `layoutId="tab-pill"` with `spring.tab`. Content crossfades (`tween.fast`) and does not slide |
| Flow open (phone) | `/buy/new` enters y 100%→0 with `spring.sheet`. X exits downwards |
| Flow step | The outgoing step goes x 0→−32 with opacity →0, and the incoming step x 32→0 with `spring.snappy` (reversed on back). The progress segment fills `scaleX` with `tween.draw`. The amount carries into review via `layoutId="amount-draft"` |
| Sheet open | Backdrop fades in (`tween.fast`). On phone the sheet goes y 100%→0 with `spring.sheet`. On desktop the modal goes scale 0.96→1 with opacity, `tween.ui`. Drag to close: `drag="y"`, `dragElastic: 0.2`, closes past 120px or at velocity > 500. Tray changes animate height via `layout` + `spring.sheet` |
| Lock | The button label swaps via `AnimatePresence mode="popLayout"` (`tween.fast`). The amount morphs into the masthead (`spring.money`). The padlock shackle goes y −3→0 (`spring.money`, 250ms). The pill crossfades Awaiting → Payment locked (180ms, `layout` width). "In escrow" ticks |
| Stage change | The current timeline icon crossfades. The connector draws `scaleY` 0→1 (`tween.draw`). The new step enters with `layout` + opacity (200ms). The next-expected line swaps (`tween.fast`) |
| Hold to release | Press: scale 0.97 (150ms). The ring fades in from scale 0.85 with opacity 0→1 (150ms), then fills `pathLength` 0→1 over 900ms. Early release drains in 450ms. On completion: `navigator.vibrate?.(12)` where supported, then the label changes to "Check your wallet" |
| Release success | The stem draws escrow → supplier (`tween.draw`). The success circle draws `pathLength` in 400ms, then the check in 250ms. The pill turns green. The amount does not move. No confetti, no glow |
| Refund | Mirrors release, with the stem pointing to the buyer, neutral colour and no success circle |
| Number tick | NumberTicker digits roll vertically (`tick`). Strings longer than 10 characters shrink-to-fit before ticking, never during |

### 8.3 Reduced motion

- Slides and the flow open become a 150ms crossfade. Sheets fade in place.
- Number tickers swap instantly. Draw-ons render complete. The shackle doesn't move.
- The hold stays (it's a function, not decoration). The ring fills linearly without the scale-in, and the two-step fallback is offered more prominently.

### 8.4 Never animates

- Amounts while a transaction is pending.
- Addresses, hashes and refs.
- The seconds digit of a countdown. Countdowns update once per minute when more than an hour is left, and once per second only in the final 60 seconds, with no transition.
- Error messages (no shake).
- List rows after a background refetch (stagger is first mount only).
- Anything frequent that would last longer than 300ms.
- No breathing or pulsing CTAs, and no magnetic elements in the apps (the landing CTA is the only exception).

---

## 9. Content rules

### 9.1 Voice and format

- **Voice.** Plain, calm, specific, like a bank statement written by a person. Headlines are written as if subcopy were illegal. Sentence case everywhere. No emoji, no "Oops", no exclamation marks, no crypto slang ("gm", "LFG", "to the moon").
- **Buttons.** A verb, 1–2 words. A money-moving action may append the amount: "Release 1,180.00 TUSDC". Use "Edit" for changing values in place and "Change" for replacing an entity (the supplier).
- **Amounts.** `1,180.00 TUSDC`: comma thousands, a point for decimals, the code after the number. Show at least 2 decimals and at most 7, trimming zeros after the second. Never round away a non-zero digit. Show the full 7-decimal value in Details and receipts. The asset code is always Geist Mono uppercase.
- **Dates.** Sentences and headers: "4 December 2026". Compact (tables, timeline): "4 Dec 2026", dropping the year for the current year: "29 Nov, 09:42". 24-hour local time. The time zone appears in Details ("09:42 WAT"). Ranges: "3 to 5 days".
- **Addresses.** `GSUP…7Q2D` (4 + 4) in chips, and full in Details with copy. Never "0x".
- **Network.** Always "Stellar Testnet". The global dismissible Banner reads "Testnet · test assets only. Nothing here is real money."

### 9.2 Status labels

| Status | Buyer label | Buyer helper | Supplier label | Supplier helper | Hue |
|---|---|---|---|---|---|
| Created | Awaiting payment | Lock the payment to send this order to {supplier}. | Awaiting payment | The buyer hasn't locked payment. Don't start yet. | Neutral |
| Funded | Payment locked | {amount} is in escrow. {supplier} can start. | Payment locked | The money is there. Mark it Preparing when you start. | Indigo |
| Processing | Preparing | {supplier} is preparing your order. | Preparing | Mark it Shipped when it leaves you. | Indigo |
| Shipped | Shipped | On its way. Tracking {ref}. | Shipped | Mark it Delivered, with a note, when it arrives. | Indigo |
| Delivered | Review delivery | Confirm within {time}, or {supplier} can release the payment. | Delivered · awaiting buyer | The buyer has {time} to confirm. After that, you can release it. | Amber |
| Delivered, review ended | Review period ended | {supplier} can release the payment now. You can still confirm or release. | Ready to release | The review period ended. Release {amount} to your wallet. | Amber |
| Confirmed | Ready to release | You confirmed. You or {supplier} can release {amount}. | Ready to release | The buyer confirmed. Release {amount} to your wallet. | Amber |
| Released | Released | {amount} paid to {supplier}. | Paid | {amount} is in your wallet. | Green |
| Cancelled | Cancelled | Cancelled before payment. Nothing moved. | Cancelled | Cancelled before payment. Nothing moved. | Neutral |
| Refunded | Refunded | {amount} returned to your wallet. | Refunded to buyer | Order cancelled. The buyer got the payment back. | Neutral |

Three-tense action words: Lock / Locking / Locked · Release / Releasing / Released · Refund / Refunding / Refunded · Release failed · Refund failed. The "-ing" form is used **only** between signature and confirmation.

### 9.3 Error patterns

Every error states what happened, then what to do. Errors are 13px red text inline (fields), or a red-tint Banner (actions). The contract code is never shown, except in a "Details" disclosure.

| Cause | Message |
|---|---|
| `Unauthorized` | This wallet isn't part of this order. Connect GBUY…3K9A or GSUP…7Q2D and try again. |
| `InvalidState` | This order is already {status}, so that action isn't available. Refresh to see its latest state. |
| `InsufficientBalance` | Not enough {asset}. You need {required}; this wallet has {balance}. Get test {asset}, then try again. |
| `DuplicateReference` | You already have an order with reference {ref}. Use a different reference. |
| `InvalidDeadline` | The delivery deadline has to be in the future. Pick a later date. |
| `SameParty` | That's your own address. Enter the supplier's. |
| `DeadlineNotPassed` | You can cancel after {deadline} if the supplier hasn't delivered. |
| `ReviewPeriodActive` | The buyer has until {time} to review the delivery. You can release after that. |
| `InvalidNote` | The delivery note needs 1 to 256 characters. |
| Wallet rejected | Transaction cancelled in wallet. |
| tx `FAILED` | Transaction didn't go through on Stellar Testnet. Nothing moved. Try again. |
| API down (read) | Showing live data from the contract. Transaction links will appear when history is back. (neutral Banner) |

---

## 10. Accessibility

- **Contrast.** Body text ≥ 4.5:1 and UI boundaries ≥ 3:1, using the verified Vault Indigo pairs: muted 7.1:1 and subtle 5.25:1 on dark bg; muted 6.12:1 on light bg; on-accent 5.00:1 on `#5B5BF0`. Status text is always the "text on tint" value, never the dot colour. The light amber dot `#B7780A` (3.44–3.68:1) is never used alone; a label always comes with it. `border` and `hairline` fall below 3:1, so controls are identified by their labels and raised fill, not by the border alone.
- **Touch targets.** At least 44×44 on every interactive element. Smaller visuals (28 chips, 32 sm buttons, 16 copy icons) extend their hit area with padding or a `::after` inset. Adjacent targets keep 8px between hit areas.
- **Focus.** A 2px accent ring with a 2px offset, on `:focus-visible` only. Sheets and modals trap focus, return focus to the trigger on close, and close on Esc. The tab order follows the visual order, and the pinned primary comes last.
- **HoldToConfirmButton.**
  - `role="button"`, with `aria-describedby` pointing to "Press and hold for about a second to release."
  - Keyboard: hold Space or Enter for 900ms. Releasing the key early drains the progress.
  - Two-step fallback: the visible link "Can't hold? Tap twice instead" switches the control to "Release" → "Tap again to release" (armed for 4s, then it reverts). Switch Control and screen-reader double-tap users can always complete it.
  - Progress is announced at the start ("Holding") and at the end ("Ready. Check your wallet.").
- **Transaction announcements.** One global `aria-live="polite"` region and one `assertive` region (for errors and blocks), driven by the TxToast stages in §5(h). Toasts never steal focus. Persistent error toasts contain the "Try again" button, reachable by Tab.
- **Status is never colour-only.** Every dot or pill has a word, and every timeline icon has an `aria-label` ("Done", "Current", "Not started").
- **Tracker semantics.** The tracker is an `<ol>` with `aria-current="step"`. Countdowns are plain text ("Review closes 29 November, 09:42"), not live regions.
- **Reduced motion** as in §8.3. Theme contrast is fixed per app: no user theme toggle, so no untested combinations.
- **Zoom.** Layouts hold at 200% zoom and at 320px width. Serif hero amounts shrink-to-fit and never truncate.

---

## 11. Screen list for design

Every page is drawn as a **phone (390) and desktop (1440) pair**. Buyer artboards are dark, supplier artboards light. ★ = design first (15).

### 11.1 Pages

| Artboard pair | Notes |
|---|---|
| ★ `landing.phone` / `landing.desktop` | Hero, how it works, guarantees, footer |
| ★ `start.phone` / `start.desktop` | Role choice, split dark/light |
| ★ `buy-home.preview.phone` / `.desktop` | Not connected, Example card |
| ★ `buy-home.phone` / `buy-home.desktop` | Connected, with an amber banner, mixed statuses |
| `buy-home.empty.phone` / `.desktop` | Connected, no orders |
| ★ `buy-new-supplier.phone` · `buy-new-amount.phone` · `buy-new-terms.phone` | Phone steps 1–3 |
| ★ `buy-new-review.phone` / `buy-new.desktop` | Review step / single form + summary |
| `buy-new.desktop.error` | Insufficient balance inline |
| ★ `buy-order.funded.phone` / `.desktop` | Tracker, Updates tab |
| `buy-order.details.phone` | Details tab |
| `buy-order.shipped.phone` / `.desktop` | Tracking ref, deadline line |
| ★ `buy-order.delivered.phone` / `.desktop` | Note, countdown, Confirm |
| `buy-order.ready.phone` / `.desktop` | Ready to release |
| `buy-order.released.phone` / `.desktop` | Green final step |
| `buy-order.refunded.phone` / `.desktop` | Terminal neutral step |
| `buy-order.deadline-passed.phone` / `.desktop` | Cancel enabled banner |
| `buy-payments.phone` / `.desktop` | Ledger |
| `buy-account.phone` / `.desktop` | Includes "Open supplier app" |
| ★ `supply-home.phone` / `supply-home.desktop` | Light, newly funded banner, next-step buttons |
| `supply-home.preview.phone` / `.desktop` | Not connected |
| `supply-home.empty.phone` / `.desktop` | Address chip large |
| ★ `supply-order.funded.phone` / `.desktop` | Mark preparing / Mark shipped |
| `supply-order.ship-tray.phone` / `.desktop` | Tracking ref |
| ★ `supply-order.deliver-tray.phone` / `.desktop` | Note with a 0/256 counter |
| `supply-order.awaiting.phone` / `.desktop` | Countdown |
| `supply-order.ready.phone` / `.desktop` | Ready to release (confirmed and timeout variants) |
| `supply-order.paid.phone` / `.desktop` | Paid |
| `supply-payments.phone` / `.desktop` | Payments received |
| `supply-account.phone` / `.desktop` | Includes "Open buyer app" |
| `payment-receipt.phone` / `.desktop` | Intercepted sheet/modal, both themes |

### 11.2 Sheets, overlays and states

| Artboard pair | Notes |
|---|---|
| ★ `connect-sheet.phone` / `.desktop` | Intent line, wallet list |
| `connect-sheet.wrong-network.phone` / `.desktop` | Inline red card |
| `connect-sheet.role-mismatch.phone` / `.desktop` | "Open supplier app" |
| `confirm-delivery-sheet.phone` / `.desktop` | |
| `somethings-wrong-sheet.phone` / `.desktop` | Buyer, Delivered |
| ★ `release-sheet.buyer.phone` / `.desktop` | Hold idle |
| `release-sheet.supplier.phone` / `.desktop` | Light theme |
| `release-sheet.holding.phone` | Ring at about 60% |
| `release-sheet.two-step.phone` | Fallback armed |
| ★ `success.released.phone` / `.desktop` | The green moment |
| `success.paid.phone` / `.desktop` | Supplier, light |
| `success.refunded.phone` / `.desktop` | Neutral |
| ★ `cancel-sheet.buyer-funded.phone` / `.desktop` | Hold, danger, reason chips |
| `cancel-sheet.buyer-blocked.phone` / `.desktop` | Disabled with the deadline rule |
| `cancel-sheet.supplier-decline.phone` / `.desktop` | |
| `tx-toast.states.phone` / `.desktop` | Signature, submitting, still working, confirmed, failed, timeout |
| `wallet-menu.phone` / `.desktop` | Sheet / popover |
| `banners.sheet` | Amber, neutral, red, testnet, wrong-app guard, API fallback (component board) |
| `components.dark` / `components.light` | Full inventory from §7 in both themes |
