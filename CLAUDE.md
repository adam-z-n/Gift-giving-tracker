# Gift Giving Tracker

A small, private web app for two people (Adam and his wife) to keep gift lists, watch prices across stores, plan near-term shopping, and get gift ideas on request. Used mainly on iPhones, added to the home screen.

This file is the project brief. Read it fully before planning or writing code. When a decision here is marked **Open**, ask before building that part.

---

## 1. Architecture

| Piece | Choice | Notes |
|---|---|---|
| Front end | Static site on **GitHub Pages** | Plain HTML/CSS/JS (or a light build step if clearly worth it). Installable as a PWA (manifest + icons) so it can be added to the iPhone home screen. Mobile-first, ~390px wide. |
| Back end | **Google Apps Script** web app | One script project, bound to or opening the data spreadsheet. Exposes a small JSON API (`doGet` / `doPost`). Also runs timed jobs and sends email. |
| Data | **Google Sheet** | One spreadsheet, one tab per table (see §3). |
| Store search + price checks | **SerpApi**, Google Shopping engine | Free plan: 250 searches/month. One search returns offers from many stores. Never scrape retailer pages for prices found by search. The exceptions, agreed with Adam, are only for links we paste ourselves: `lookupLink` reads the page **title** and published price once (cached 24h), and a link with **Track price** on has its page price read again on **Check price** (and weekly, from Phase 5). |
| Gift ideas | An LLM API called from Apps Script | **Decided:** Anthropic Claude API, key in Script Properties. |
| Alerts | Email via Apps Script `MailApp` | No push notifications. |
| Apps Script deploys | **clasp**, from this repo | Script source lives in the repo, not only in the online editor. |

### Secrets
- The SerpApi key and the LLM API key live in **Apps Script Script Properties** only. Never in the repo, never in front-end code.
- The front end holds only public values: the Apps Script web app URL and the Google OAuth client ID.

### Sign-in and access (the part most likely to bite)
- Only two Google accounts may use the app. Keep an allowlist of emails in Script Properties or a `Settings` tab.
- Recommended approach: the front end signs the user in with **Google Identity Services** and sends the ID token with every API call. The Apps Script web app is deployed "Execute as: me" and verifies the token (audience = our client ID, email in the allowlist) on every request. It rejects everything else.
- Avoid CORS preflights: send POST bodies as `Content-Type: text/plain` containing JSON, and handle Apps Script's redirect on responses.
- **Decided:** this approach (confirmed before Phase 1). The fallback, if Google sign-in won't work inside the iPhone home-screen app, is serving the front end from Apps Script `HtmlService`.
- As built in Phase 1: the token is checked against Google's `tokeninfo` endpoint, and a passing check is cached for up to 5 minutes (`apps-script/Auth.js`). The front end keeps the ID token in `localStorage` and asks Google for a fresh one silently when it expires (`web/auth.js`).
- **Now in use: phone setup links (decided after Phase 3).** Google ID tokens last about an hour and silent refresh is unreliable in iPhone home-screen apps, so sign-in was a frequent chore.
  - `makeSetupLinks()` (run in the editor) makes a one-time, 7-day code per allowed email. Redeeming it (`redeemInvite`, the only action without a token) gives the phone a random device key, sent as `dev_<key>`.
  - Only SHA-256 hashes are stored, in the Invites and Devices tabs. A device is revoked by marking or deleting its Devices row, or by removing its email from `ALLOWED_EMAILS`.
  - The code is in `apps-script/DeviceAuth.js` and the `DeviceAuth` half of `web/auth.js`.
- **Other families (docs/SHARE.md):** a family can run their own backend with our hosted app. With the `BACKEND_URL` Script Property set, `makeSetupLinks` adds `.<base64url backend URL>` to each code. The phone stores that URL (`giftlist.apiUrl`, only `https://script.google.com/macros/s/…/exec`) and `web/api.js` uses it instead of `config.js`. Backend changes must keep working with phones on older front ends, and vice versa, since other families update their backend on their own schedule.
- **Keep both sign-in methods working.** Adam wants to be able to switch back to Google easily. `AUTH_MODE` in `web/config.js` (`device` | `google`) picks the front end; the `AUTH_MODE` Script Property (`both` by default | `device` | `google`) picks what the server accepts. Don't remove the Google code path.

### Repo layout
```
/web            static front end (GitHub Pages): app.js (routing), views.js (screens), store.js (data + saving), dates.js, ui.js, api.js, auth.js
/apps-script    backend source: Api (entry), Actions, Access (sharing rules), Validate, Db, Schema, Setup, Auth
/deploy/Code.gs the backend as one file, for pasting into Apps Script. Rebuild with `node tools/bundle.js`
/tests          node --test; tests/fake-gas.js runs the real backend against an in-memory sheet
/tools          bundle.js, dev-server.js (local app + fake backend)
CLAUDE.md
README.md       setup and update steps, written for a non-developer
```
- Adam installs backend updates by pasting `deploy/Code.gs` and making a new deployment version. Say so in any PR that changes `apps-script/`.
- Schema changes: edit `Schema.js` and bump `SCHEMA_VERSION` in `Db.js`. Missing tabs and columns are then added automatically on the next request.

---

## 2. Product decisions already made

- **Users:** two people. Each person and each list is either **Shared** (both can see and edit it) or **Only me** (the creator only). Decided in Phase 2: a list for an "Only me" person is always "Only me"; anyone who can see something can edit or delete it, but only its owner can change its sharing; deleting a list or person asks first and deletes what's inside, and deleting an item offers Undo; names shown are Google first names.
- **People (profiles):** a name, any number of **dates** (each yearly, like a birthday, or one-time, like a graduation), likes, sizes, things they already have, and things to avoid. A profile can be shared or not.
- **Lists:** a list is either **for a person** or **not tied to anyone** (ad hoc, like "Teacher gifts"). A list can have one date, or none. When you create a list for a person, the app offers that person's dates. Picking "a different date" also saves it to their profile.
  - **Running list:** a list for a person can instead follow **whichever of their dates is next** (`Lists.date_id = 'all'`). It shows and groups on Buy now under that next date. Its purchases count on Buy now ("done", "Spent") until the first of the person's dates after they were bought.
- **Archived lists:** once a list's day has passed, the list page offers **Archive** (also always under Edit, with Undo). Anyone who can see a list can archive it or bring it back.
  - Archived lists leave Lists, People, Buy now and the item page's list picker. They're found under **Archived lists** (`#archived`, linked at the bottom of the Lists tab and on a person's profile), grouped by year, with purchases kept.
  - `Lists.archived_date` is the day the list was for, fixed when it's archived, because a yearly date moves on. Running lists use the day they were archived.
  - `bootstrap` sends them as `archivedLists`, apart from `lists`. Price checks (Phase 5) must skip their items.
- **Items:** a name, a description, a link, an optional target price, who added it, and the stores being watched. **No product photos for now.**
  - **Link only, not watched** is allowed: a saved link with no price tracking.
- **Adding items:** type a name or paste a link. There's a **Paste link** button. No iOS share-sheet integration: iOS doesn't let web apps receive shares. Copy and paste only for now.
- **Store search on add:** one SerpApi Google Shopping search. Show the offers (store, price, short note). The user ticks the stores to watch and sets an optional target price.
- **Store search as built in Phase 4 (`apps-script/PriceSearch.js`):**
  - One `google_shopping` search per **Find prices**, using the item name or edited search words. `parseShopping_` keeps priced offers, one per store and title, cheapest first, at most 15.
  - Results are cached 6 hours by search text. Usage is counted in Settings (`serpapi_calls:YYYY-MM`) and capped at `SERPAPI_MONTHLY_LIMIT` (default 250).
  - SerpApi's `shopping_results` link to Google's product page (`product_link`), not the store. Getting store links needs a second (immersive product) search, which we skipped to save budget.
  - Each watched store is a Sources row with `first_price` (so "down $X" can be shown), `current_price` and `lowest_price`. The first price is also written to PriceHistory.
  - `saveItem` with `sources` replaces the watched set, keeping rows (and history) for stores still chosen. Items keep their `search_query` for re-checks.
  - **Search from a link (added after Phase 4):**
    - When a link is pasted, the app fills the name and the **Search for** box from the words in the link (`web/links.js`, which knows Amazon, Target, Walmart, Best Buy, Etsy, eBay, Costco and others).
    - It then asks the backend to read the page title (`apps-script/LinkLookup.js`): it follows short links, prefers JSON-LD Product name, then og:title, then `<title>`, strips store names, and treats block pages as no title.
    - Offers are ranked by `rankOffers`: the link's own store first (badged "Your link" and ticked), then close matches cheapest first. Loose matches (under half the words) sit behind "Show looser matches".
- **Price checks:** a weekly timed job reruns the search for each watched item, records the prices, and updates the current best price and the lowest price seen.
- **Alerts:** when a watched price drops below the target, email **everyone who can view that list**. For a shared list that's both people; for an "Only me" list, just the owner.
- **Buy now:** each item has an **On Buy now** toggle. The Buy now tab shows those items from every list, grouped by occasion. At the top it shows the next upcoming dates (list dates and profile dates) with countdowns.
  - Decided in Phase 3: the countdown cards show the next two dates even if nothing is shortlisted for them. Groups go soonest first, then "Anytime" (lists with no date), then occasions already passed. Items leave Buy now as soon as they're purchased, with an Undo (changed Dec 2026; they used to stay until the occasion passed). They still count in the countdown's "N done" and in "Spent" until their occasion passes ("Anytime" ones for 30 days), and always stay on their list under Purchased. `on_buy_now` isn't cleared, so un-marking a purchase puts the item back. "Spent so far" counts only what we paid (paid_by is one of our emails), not gifts someone else paid for. The logic is in `web/occasions.js`, with tests.
- **Links and link prices (decided after Phase 4, `apps-script/LinkLookup.js`):**
  - An item has any number of links (Links tab, in order). `Items.url` mirrors the first one. Version 5 moved each old link into Links automatically.
  - Each link can **Track price**: a Sources row with `kind = 'page'` and `link_id`. The price comes from the page (JSON-LD offers, `product:price:amount` / `og:price:amount`, `itemprop=price`, Target's own data), from **Check price** (`checkLinkPrice`), or typed in (`setLinkPrice`, `price_note = 'entered'`) when the store hides it.
  - Stores found by search are `kind = 'shopping'`. `replaceSources_` only touches those; `replaceLinks_` only touches page sources. Store search stays at 1 search (no immersive product search).
- **New look (decided after Phase 4):** every screen has a tinted header (`.hdr`), section labels (`.sec`) and full-width row bands (`.band`, `.r`). A list's title is "Kid • List" with the kid linking to their profile, and no back button.
  - A list groups items into **Ideas** (not assigned), **Someone's getting it** and **Purchased**. Rows show the name, the status, a price-watch tag only when watched, a small Buy now star, and a round check that marks it purchased in one tap (no payer recorded, no undo popup; undoing asks first only if details were added). Purchased items aren't struck through: the filled check and the word "Purchased" show it.
  - **Who's getting it** (`Items.assignee`): one of our emails, a typed name, or blank. It's the starting value for "who paid" and "gift from" in purchase details.
  - **One item page** (`#item/new?list=` and `#item/:id`) for adding, viewing and editing: name, who's getting it, notes (`description`), Buy now and Purchased switches, Purchase details (optional), links, a collapsed **Price watch** (store search and target price), then Save item, On list, Delete item.
- **Marking bought:** record **who paid** (you, partner, someone else), price paid, store, **going to** (default: the list's person) and **gift from** (default: both of you; editable, for example when you buy something for Grandma to give). Marking an item bought stops its price checks. "Not bought after all" clears the purchase. `paid_by` holds an email for us, or the typed name for someone else.
- **Ideas:** only when the user asks. The user picks **a person**, **a list**, or **just brainstorming** (no person or list), types what they're shopping for, and gets a few suggestions, each with a short reason and a rough price. Any idea can be saved to a list.
- **Style:** warm and plain. Cream background, dark ink text, a clay accent, Nunito headings, Nunito Sans body text. Large touch targets (at least 44px). It may be restyled later.

## 3. Data model (Sheet tabs)

Every row has an `id` (a UUID), `created_at`, `updated_at`, and `created_by` (an email). Suggested columns:

- **People:** id, name, likes, sizes, has, avoid, visibility (`shared` | `private`), owner_email
- **Dates:** id, person_id, label, date, repeats (`yearly` | `hebrew` | `once`). `hebrew` repeats on the same Jewish-calendar day (`Dates.nextOccurrence`, via `Intl` with the Hebrew calendar). The Hanukkah pick sets the first night, 24 Kislev.
- **Lists:** id, name, person_id (blank = ad hoc), date, date_label, visibility, owner_email, archived, date_id, archived_date
- **Items:** id, list_id, name, description, url, target_price, watch (`true` | `false`), on_buy_now, status (`open` | `bought`), added_by, search_query, assignee
- **Links:** id, item_id, url, store, position
- **Sources:** id, item_id, store, url, product_id (the SerpApi id, so re-checks hit the same product), current_price, lowest_price, last_checked, title, first_price, kind (`shopping` | `page`), link_id, price_note
- **PriceHistory:** id, source_id, price, checked_at
- **Purchases:** id, item_id, paid_by, price_paid, store, going_to, gift_from, purchased_at
- **Settings:** key, value (for example allowed_emails, serpapi_calls_this_month, alert_log)

Visibility rule, enforced on the server: a row is readable and editable only by its owner, unless the row is `shared` or belongs to a shared list or person.

## 4. Screens

These come from the approved design mockups; the "New look" decisions in §2 update screens 1–8. Bottom tabs, in this order: **Buy now**, **Lists**, **People**, **Ideas**.
- **Lists tab:** every list, soonest date first, with "+ New list" in the header.
- **People tab:** **Shared** then **Only me**, each A to Z, with "+ Add person" in the header.

1. **Buy now:** countdown cards for the next two occasions, then the shortlisted items grouped by occasion. Each shows its best price and store, and a "down $X" note if the price dropped. Marking one purchased takes it off this screen.
2. **Lists:** a **People** section (each person with their next date and a Shared or Only me label, plus "+ Add person") and an **All lists** section (each list with its person or "No person", date, idea count and sharing label, plus "+ New list"). No "Add item" button here: items are added from inside a list.
3. **A list:** a back link, the title, "For [person] · Shared · N ideas", a date button ("Jan 18 · in 43 days · Edit date"), and filters (All, On Buy now, Bought). Each item shows its best price and store, its price change or "link only", and who added it. Bought items are crossed out with "paid by" shown. A "+ Add to [list]" button sits at the bottom.
4. **Add an item:** a "Name or link" field with a **Paste link** button, the store offers with checkboxes and a "Search again" link, a "Save the link only, don't watch prices" link, a description field, an optional target price, and "Save and watch N stores".
5. **Item and prices** (`#item/:id`; tapping an item in a list or on Buy now opens it, and editing is behind **Edit**): the name, who added it and when, the description, the best price now with its change against the target, an 8-week price sparkline with a target line, the watched stores (price and an "Open" link for each), and the last check date. At the bottom: an **On Buy now** toggle and **Mark bought**.
6. **Mark as bought:** who paid (a 3-way toggle), price paid, store, "going to", "gift from", and "Save · stop watching price".
7. **Person profile:** the name, a sharing switch, **Dates** (with yearly or one-time, and "+ Add date"), "About them" (likes, sizes, has, avoid), their lists ("+ New list"), and "Get ideas for [name]".
8. **New list:** a name, **For** (person chips, "No person", "+ New person"), a **Date** choice (the person's dates, "A different date" or "No date"), a sharing switch that starts the same as the person's setting, and "Create list".
9. **Ideas:** "Ideas for" chips (A person, A list, Just brainstorming), a "What are you shopping for?" text box, "Get ideas", and the results, each with a short reason, a rough price and a + button that saves it to a list.

## 5. Constraints and budgets

- **SerpApi:** stay within 250 searches/month. That's 1 search when adding an item, plus 1 per watched item per week, which allows about 40–50 watched items. Count calls in `Settings`. Skip or warn when close to the limit rather than failing silently. Don't run price checks on bought or link-only items.
- **Apps Script:** keep the weekly job inside the 6-minute execution limit. Process items in batches and save progress so it can resume.
- **Speed:** Apps Script calls take about 1–3 seconds. Update the screen right away (an optimistic update) and save in the background. Load each screen's data in one call where possible.
- **Sync:** no real-time updates. Refresh when the app opens, when it comes back to the foreground, on pull-to-refresh, and when switching tabs (at most every 30 seconds).
- **Server snapshot (Db.js):** `bootstrap` reads a copy of the data tabs kept in the script cache, in pieces of 30,000 characters. Every write (`insert_`, `update_`, `removeIds_`, `settingSet_`) drops it. `keepWarm()` rebuilds it every 10 minutes, once `installKeepWarm()` has been run, and that also picks up hand edits in the sheet. This needs the `script.scriptapp` scope in `appsscript.json`.
- **Opening fast:** the phone keeps a copy of the last data (`giftlist.cache.v1` in `localStorage`, updated after every change, cleared on sign-out). On opening, the app shows it at once with "Updating…" and refreshes in the background. `bootstrap` skips reading PriceHistory.
- **Accessibility:** use real buttons, links and labels. Text must meet 4.5:1 contrast. Never show a status by color alone; also put it in words, like "down $8".

## 6. Build phases

Build and demo one phase at a time. Each phase should be usable on its own.

1. **Foundation:** repo layout; the sheet and its tabs; the Apps Script API with sign-in and the allowlist; the front-end shell with the three tabs; the PWA manifest; deploy steps in the README.
2. **People, lists, items:** create and edit people (with dates), lists (with dates and sharing) and items (link only for now); the visibility rules; the list and profile screens.
3. **Buy now and bought:** the On Buy now toggle, the Buy now tab with countdowns, Mark as bought, and purchases.
4. **Store search:** SerpApi search when adding an item, choosing stores to watch, the target price, and the item detail screen.
5. **Price checks and alerts:** the weekly timed job, price history, the sparkline, and emails to everyone who can view the list.
6. **Ideas:** the LLM call with person, list or brainstorm context, and saving ideas to a list.

## 6a. Backlog (ideas, not yet planned)

- **Phase 5, price checks and alerts:** a weekly job re-checks watched stores (1 search each) and tracked links (free), keeps price history, draws the 8-week sparkline, and emails everyone who can see the list when a price hits the target.
- **Phase 6, Ideas:** see §2. To be planned next.
- **Running lists:** old purchases could drop out of the Purchased group after their occasion passes.
- **Speed:** a timed job could keep Apps Script warm so fresh loads are quicker.
- **Holiday dates:** Hanukkah could use its real first night each year, not Dec 1.
- **Sharing the app with another family:** a step-by-step tutorial and a clean copy of the app (a GitHub template with no data or keys) so someone else can set up their own, with their own sheet, keys and phones.

## 7. Working agreements

- Plan before coding each phase. Then build in small commits with clear messages.
- Never commit secrets. Add a `.gitignore` for `.clasp.json` credentials and local env files.
- Ask before adding a framework, a paid service, or anything that needs a credit card.
- Before opening a PR, run the tests and walk through the changed screens in a browser against `tools/dev-server.js`, at iPhone size (390×844).
- Keep setup steps in the README current, written so a non-developer could follow them.
