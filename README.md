# My Custom Ride

Your car. Your build. Upload a photo, confirm the vehicle, and preview wheels, tires, paint, wrap, tint, stance, body kits, lights, calipers, underglow, decals, a fleet logo, seats, upholstery, a steering wheel, headliner, carpet, and audio.

Try one free guest render, then sign in for four more free renders with every feature. The saved file is not watermarked; a shared link still says Made with My Custom Ride. After that, Driver is $9.99 a month for 100 renders, Pro is $19.99 for 300 with HD, two versions, and priority, and Business is $49 for 1,000 with logo and fleet wraps and commercial use. Annual is ten times the monthly price. A $4.99 top-up adds 25 renders and does not renew. Prices live in `lib/plans.ts`.

Each signed-in user has an invite link on Referrals. A friend who signs up from that link, verifies a phone, and finishes a first render gives both people 5 bonus renders. Those are used after the intro renders and the plan allowance, and before a purchased top-up. The same phone or device is rewarded once, and a referrer can earn 10 rewards in a UTC month. Shops do not earn renders, months, or other perks from referrals. Without Twilio Verify, development shows a labeled code and does not pretend a text was sent.

Product analytics use PostHog when `POSTHOG_KEY` is set, and the app still runs without it. A consent banner gates tracking. Events are vehicle, part, render, buy-click, quote, and plan counts. Photos and exact locations are not included, personal data is not sold, and `/admin/insights` shows aggregates for the emails in `ADMIN_EMAILS`. The default admin and the public support address are mycustomrideapp@gmail.com.

Without image or Stripe keys the app still runs end to end in a clearly labeled demo mode. Demo edits are simulated (color, darkening, drawn wheels, a ride-height shift). They are not model output.

## Run locally

Node 22 or newer.

```bash
cp .env.example .env
npm install
npm run dev
```

Open http://127.0.0.1:43123. Start Postgres with `docker compose up -d` (or a local server on port 5432 with user, password, and database `carmodz`). `npm run dev` creates `data/`, generates the Prisma client, and pushes the schema. `npm run db:deploy` is `prisma db push`. `npm run db:migrate` is `prisma migrate deploy` once `prisma/migrations` exists.

```bash
npm test
npm run build
npm start
```

## What to try

1. Open Studio and use a sample photo, or upload your own (JPEG, PNG, WebP, or HEIC, up to 12 MB). The browser keeps the long edge at 2560px and applies EXIF orientation; the server runs Sharp’s rotate as a second pass. Driver renders use a 1600px long edge. Pro, Business, and the four total intro renders keep 2560.
2. Pick a wheel, wrap, tint, or stance preset and render. Drag the before/after slider.
3. Stack another part on that result, or pin two or three looks and compare them.
4. On Get parts & quotes, find shops near you and use Get a quote. Buy links open the retailer for each part.
5. On Account, request a magic link. In development the link comes back in the response and on the page.
6. On Pricing, start Driver, Pro, or Business, or buy the $4.99 top-up. With no Stripe keys this starts a labeled demo plan. With test keys it opens Stripe Checkout. Cancel and upgrade use the Customer Portal once Stripe has a customer.

Shop page: http://127.0.0.1:43123/shop/northline  
Embed: http://127.0.0.1:43123/embed/northline  
Lead inbox (open in development): http://127.0.0.1:43123/shops/inbox

## Environment

See `.env.example`. The important ones:

| Variable | Role |
| --- | --- |
| `DATABASE_URL` | Postgres connection URI. On Render this is the Supabase Session pooler URI, IPv4, port 5432. |
| `DIRECT_URL` | Optional direct Postgres URI for migrations. If omitted, migrations use `DATABASE_URL`. |
| `DATA_DIR` | Uploads, renders, and `render-costs.log`. |
| `SESSION_SECRET` | Signs the session cookie. |
| `IMAGE_PROVIDER` | `auto`, `openai`, `gemini`, `flux`, or `demo`. |
| `OPENAI_API_KEY` | Image edits. Default model is `gpt-image-2.5-sunburst`. Set `OPENAI_IMAGE_MODEL` to override. |
| `GEMINI_API_KEY` | `gemini-3.1-flash-image`. `GOOGLE_API_KEY` works too. |
| `FAL_KEY` or `REPLICATE_API_TOKEN` | FLUX.1 Kontext Pro. |
| `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` | Test-mode Checkout subscriptions. Leave blank for the labeled demo plan. |
| `RESEND_API_KEY` | Sends magic links. Without it, development returns the link. |
| `EMAIL_FROM` | Sender after `mycustomride.app` is verified in Resend. Until then, leave it unset or set `RESEND_SANDBOX=1` so mail goes from `onboarding@resend.dev`. |
| `EMAIL_LOGIN_ENABLED` | Set to `1` to show the magic-link form while mail is still in the Resend sandbox. Leave unset and the form returns on its own once `EMAIL_FROM` is a verified domain. |
| `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `VERIFY_SERVICE_SID` | Twilio Verify for referral phone checks. Without them, development returns a labeled code. |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | Google sign-in, shown first once both are set. Register the redirect URI `{APP_URL}/api/auth/google/callback`. |
| `SOVRN_COMMERCE_KEY` | Default wrap for CARiD, Tire Rack, Crutchfield, and Sonic Electronix (`redirect.viglink.com`). |
| `IMPACT_CARID_BASE`, `IMPACT_REALTRUCK_BASE`, `IMPACT_REVZILLA_BASE` | Impact tracking bases. The retailer URL is the `u` parameter. |
| `CJ_PUBLISHER_ID`, `CJ_TIRERACK_AID`, `CJ_AUTOANYTHING_AID`, `CJ_DISCOUNTTIRE_AID` | Commission Junction deep links. |
| `AMAZON_ASSOC_TAG`, `EBAY_CAMPID` | Amazon Associates tag and eBay Partner Network campaign id. Those two are not Sovrn-wrapped. |
| `IMPACT_ACCOUNT_SID`, `IMPACT_AUTH_TOKEN` | Impact Catalogs API. Both are required before product images and prices are fetched. |
| `CJ_PERSONAL_TOKEN`, `CJ_COMPANY_ID` | CJ Product Feed GraphQL search. Both are required. |
| `SOVRN_API_KEY` | Sovrn Commerce product API secret. Separate from the link-wrap key above. |
| `SEMA_DATA_KEY` | SEMA Data v2 token. Stub adapter for a single part lookup. It does not crawl brands. |
| `SHOP_INBOX_KEY` | Required to open `/shops/inbox` in production (`?key=`). |
| `POSTHOG_KEY` | Optional PostHog project key. Without it, opted-in events stay in Postgres. |
| `ADMIN_EMAILS` | Comma-separated emails allowed to open `/admin/insights`. Empty uses mycustomrideapp@gmail.com. |

`auto` picks the first ready provider in this order: OpenAI, FLUX, Gemini. If none are configured, Studio uses demo mode. Forcing a provider that has no key returns a 503 instead of silently faking a result.

## Image pipeline

Providers implement the same edit request in `lib/ai/`. `lib/ai/pipeline.ts` normalizes the photo, calls the provider, then composites. Live providers use change-gated compositing: the model output is kept only where it actually differs from the original, holes inside that changed region are filled, and every other pixel is restored from the photo. Demo mode still composites with the detected mask so the preview stays local to the part. SegFormer masks are not sent to the model. Set `OPENAI_SEND_MASK=1` to opt back in. `COMPOSITE_MODE=changed` forces change-gated compositing; `COMPOSITE_MODE=mask` forces the mask path.

Pro, Business, and the four total intro renders make two versions and spend one render. Driver makes one version. If the second call fails, the first is kept and the render stays spent. A head-on photo warns before a wheel swap, because the face is barely visible. Priority renders are served first inside this process; there is no remote queue.

Part detection still runs locally (`Xenova/segformer-b0-finetuned-ade-512-512` via transformers.js) for QA drift, not for the model request. Set `SEGMENT_MODEL=0` to skip the download and use the color pass. A flat photo, or a failed model load, falls back to a geometric region. Fitment is not checked.

Wheel edits also send a generated reference of that catalog face (spoke count and finish) to Gemini and OpenAI. FLUX Kontext takes one image, so it gets the same face described in the prompt.

Gemini sends the key in the `x-goog-api-key` header, asks for the photo’s aspect ratio, and prices the call from `usageMetadata` when the response includes it.

Each render logs a `render_cost` JSON line to stdout and `data/render-costs.log`. Costs are published-price estimates, not an invoice. Rough defaults when a response has no usage metadata: gpt-image about $0.05–$0.22 depending on quality, Gemini 1K about $0.067, FLUX Kontext about $0.04, demo $0. Live calls log the billed estimate from token usage.

### A/B harness

Renders the same photos in `evals/photos` through every provider you name and writes `evals/out/report.json` plus the images.

```bash
npm run ab -- evals/photos evals/out demo
# live, when keys are set:
npm run ab -- evals/photos evals/out openai,flux,gemini
AB_PRODUCT=3m-2080-g12 npm run ab -- evals/photos evals/out openai
```

Providers without a key are skipped and listed in the report.

### Real-render eval

`evals/jobs.json` is the fixed set used to judge a live provider: the catalog pickup file `ram-side.jpg` (RPF1 Gold, 3M G12, 20% tint), the cabin file `ram-cabin.jpg` (Coverking), and `sedan.jpg` (TE37). Those filenames are not a make or model. The script writes the raw model image, the composited clean image, and a report. With no key it still runs, in demo mode, and the report says so. The copy under `evals/out/real` from the last run is that demo, so the site does not show it as a before/after.

```bash
npm run eval:real
# or: npx tsx --tsconfig tsconfig.json scripts/eval-real.ts evals/jobs.json evals/out/real
```

### Budget eval

`scripts/eval-budget.ts` runs OpenAI jobs one at a time and stops before a call that could push spend over `BUDGET_USD` (default $4.50). The jobs file is a JSON array of `{ id, photo, product, options }`. It writes a ledger after every billed call. Do not point it at `evals/jobs.json` (that file is `{ jobs: [...] }` with `productId`). Re-composite saved raw frames with `scripts/composite-changed.ts <dir>` when each `<id>.raw.jpg` has a matching `<id>.orig.jpg`.

```bash
npm run eval:budget -- jobs.json evals/out/budget
```

## Stripe test mode

1. Put `sk_test_...` in `STRIPE_SECRET_KEY`.
2. `stripe listen --forward-to localhost:43123/api/stripe/webhook`
3. Put the CLI’s `whsec_...` in `STRIPE_WEBHOOK_SECRET`.
4. Subscribe or buy the top-up. Checkout Sessions use an idempotency key. The webhook and the success page both record the same `stripeEventId`, so the second write is a no-op. `invoice.paid` resets the monthly allowance when the period moves forward. `STRIPE_SHOP_PRICE_ID` is the separate shop price. Leave it blank; no shop price is invented.

## Shop mode

`northline` is seeded (Northline Tint & Wrap, Austin). A shop page and `/embed/[slug]` are a white-label studio. Leads store the shop slug. Paste `public/embed.js` on another site:

```html
<div id="my-custom-ride"></div>
<script src="https://YOUR_HOST/embed.js" data-shop="northline" data-target="my-custom-ride"></script>
```

Shop mode is its own B2B plan. It is not Driver, Pro, or Business, and this file does not list a shop price.

## Deploy on Render

`render.yaml` defines two web services. `car-modz` is the paid production service: plan `starter` and a 1 GB disk at `/var/data`. The disk means one instance and no zero-downtime deploys. `car-modz-free` is a free-tier test (`plan: free`, no disk). Both services read `DATABASE_URL` from the dashboard. Set it to the Supabase Session pooler URI. Renders and uploads on the free service are ephemeral: they disappear on restart, redeploy, or spin-down. Set `APP_URL` to the public https origin, add Stripe and image keys, and point Stripe webhooks at `https://YOUR_HOST/api/stripe/webhook`. The filesystem outside the paid disk is ephemeral. Bind address is `0.0.0.0:$PORT`.

Render, upload, detect, assistant, and logo routes are rate limited per device or IP. The windows are listed at the bottom of `.env.example`. Request bodies on render, detect, and the assistant are validated before any work starts.

The UI is a near-black asphalt page with lime (`#C6FF00`), magenta (`#FF2BD6`), and cyan (`#22E6FF`) accents, Anton for headlines, and the system UI font for interface text. Primary actions and navigation links are at least 44px tall.

## Launch checklist

- [ ] Set `SESSION_SECRET`, `APP_URL`, and a Postgres `DATABASE_URL`.
- [ ] Add `OPENAI_API_KEY` (or FLUX / Gemini) and run the A/B harness on a few real cars before turning demo off.
- [ ] Stripe test subscription, then live keys. Confirm the webhook records the plan once and `invoice.paid` resets the period.
- [ ] Resend (or another sender) for magic links. Confirm Google redirect URIs if you enable Google.
- [ ] Add affiliate keys when each program approves the account. Until then, Sovrn covers CARiD, Tire Rack, Crutchfield, and Sonic Electronix. Wrap and tint film go to CARiD, Amazon, and eBay.
- [ ] Replace the seeded shop, set `SHOP_INBOX_KEY`, and decide who receives leads.
- [ ] Have a lawyer review `/privacy` and `/terms`. They are placeholders.
- [ ] Say plainly in the UI that previews are not a fitment guarantee. The studio already does.

## Vehicle, fitment, and shops

The studio can start from a photo or from a year, make, and model. An optional VIN asks the free NHTSA vPIC Decode VIN endpoint to fill year, make, model, and trim. A Car/Truck and Motorcycle toggle asks NHTSA vPIC for that class (`vehicleType=motorcycle` for bikes). Trims are the Canadian spec rows when vPIC has them for a car or truck. Sample photos on the studio are three Wikimedia Commons files, each with a credit on the tile: a Volkswagen Golf V GTI Pirelli interior by Berlin tommy (CC BY-SA 4.0), a Yamaha MT-07 by Trougnouf (CC BY 4.0), and a 2008 YZF-R1 by PekePON (CC BY-SA 3.0 and GFDL). Unlicensed catalog shots are not offered.

"My vehicle isn't listed" takes a typed year, make, and model plus a photo. The render still runs on that photo, on the same plan. Fitment badges and parts that name a model stay hidden, with that reason on screen. Parts with no model list, such as the universal windscreen, still show.

Motorcycle parts use the same plan as a car, with no extra fee. The catalog is limited to products with a live price from the maker or a retailer: Akrapovič, Yoshimura, and Two Brothers exhausts (full systems are labeled as full systems; the Harley Comp-S is the slip-on), a Performance Machine touring wheel, a Factory Effex graphics kit, Custom Dynamics LED inserts, Saddlemen and Corbin seats, Renthal bars, Rox risers, an ASV lever, a Puig windscreen, a Hotbodies R6 undertail, and a TechSpec tank pad. Each row stores the page the price came from. A full replacement fairing was not added. Bolt-pattern badges stay off for motorcycles. Live edits still use change-gated compositing; demo mode tints only the part band and is labeled a preview.

An upload is classified by `gpt-4.1-mini` when `OPENAI_API_KEY` is set (`OPENAI_VISION_MODEL` overrides it). That call can mark the photo as a car or a motorcycle. Without a key, or if that call fails, a local guess covers interior versus exterior and the angle only. It does not guess that a photo is a motorcycle. Make, model, and year stay blank until you type them. Confirming the vehicle filters model-specific parts. A head-on photo still warns before a wheel swap.

The build assistant is a side panel. With `OPENAI_API_KEY` it streams `gpt-4.1-mini` (`OPENAI_ASSISTANT_MODEL`) and can only recommend catalog rows, fitment results, and shop results from its tools. Without a key it says it is a local catalog search.

Fitment uses the Wheel-Size.com v2 API when `WHEEL_SIZE_API_KEY` is set. The client calls `/v2/makes/`, `/v2/models/`, `/v2/years/`, and `/v2/modifications/` for that one car, then `/v2/search/by_model/` with `make`, `model`, `year`, `modification`, `region=usdm`, and `user_key`. Plus sizes come from `/v2/upsteps/` using the stock rim and tire. The studio calls search and upsteps only after a real choice: the wheels category, with a year, make, and model, on a car. Make, model, year, and trim lists for that vehicle are cached for 24 hours. Search and upstep responses are not stored, and nothing walks the catalog ahead of time. Motorcycles are outside that API, so they use the curated OEM estimate and the screen says so. If the key is missing or the lookup fails, the same curated list is labeled as an estimate. With a key, `npm run wheel-size:schema` fetches `/v2/schema/` and checks the field names the client reads. Unknown vehicles get no badge. Every wheel shows Fits, Fits with spacers or mods, or Won't fit before you render, and the same badges sit on the tire sizes from that lookup. Body kits, lights, seat covers, subs, and lift or lowering kits carry a fitment field: universal, a list of body styles, or a specific year/make/model. The studio filters the year/make/model rows and flags the others. Those flags are not a measured fit.

Shops use Google Places text search when `GOOGLE_PLACES_API_KEY` is set. Partner shops from shop mode are listed first. A motorcycle part searches for a motorcycle dealer and a motorcycle custom shop, and only partners tagged `motorcycle` are included. None are seeded. Caliper paint searches for a brake shop, and underglow searches for an underglow install. No partner is tagged for either, so a wrap shop is not listed as one. Without the key, only those partners are shown, plus the quote form after a render. No shop is invented.

## Honest limits

- Demo mode is a simulation with a DEMO PREVIEW badge. It is not an AI edit.
- SegFormer masks on real cars were wrong often enough (wheels missed, glass on walls, people inside a wrap) that they are not sent to the model. Change-gated compositing keeps a pixel from the model only where the photo actually changed.
- Two versions of the same edit can still disagree. Pro, Business, and the intro renders show both so you can keep the better one. Driver shows one.
- Wheel badges compare bolt pattern and diameter with a live lookup or a curated estimate. They are not a brake-clearance check, and a shop still confirms offset.
- Buy links open the retailer on that vehicle when the site can filter for it. A direct network link is used when that program's keys are set, then Sovrn, then the plain retailer URL. Amazon and eBay use their own tags. Metro Restyling is not an affiliate.
- Prices in the catalog are approximate notes, not quotes.
- Interior is catalogued and rendered from a cabin photo. It is marked phase 2 in the catalog file. Upholstery is a separate cabin category. Each row cites a published price: Katzkin's $2,195 starting install for a 2-row premium leather interior, Alcantara Avant at $127.71 a yard, Katzkin Suedezkin at $159 a yard, Spradling EZ Vinyl at $11.10 a yard, a Relicate Evo Diamond panel at $189, Katzkin T210 thread at $48 a spool, perforated Suedezkin at $259 a yard, Silver Lining headliner 1883 at $16.95 a yard, Katzkin vinyl at $38.95 a yard, and 3M 2080-M12 from $14.30 a foot. A per-yard price is material, not a finished install. Shop search for that category looks for an auto upholstery shop and does not list a wrap partner as one.
- Google sign-in stays off until `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are set. The redirect URI is `{APP_URL}/api/auth/google/callback`. Magic links need `RESEND_API_KEY`. Until `mycustomride.app` is verified, Resend only accepts `onboarding@resend.dev` and only to the Resend account owner.
- Shop Checkout stays off until `STRIPE_SHOP_PRICE_ID` is set. The inbox is a simple table, not a CRM.
- Paint codes in the catalog are the ones body shops publish for Nardo Grey (LY7C), Porsche Chalk (M9A / 3H), Renault Liquid Yellow (TEJ37), and Honda Championship White (NH-0). Swatches are screen colors, not formulas. Decals and fleet marks are previews, not retail products.
- Caliper paint changes only the visible caliper behind the spokes. Wheels and rotors stay pixel-locked. A head-on photo, or a photo with no readable tire, warns you to use a side shot. The G2 kit is $84 and includes Red, Yellow, and Gold; G2 says those standard colors do not match Brembo gold. Brembo-style gold and a custom hex are screen colors. G2's custom page lists $129.99, and G2's FAQ says a color-code match is $99.99 plus shipping. MGP covers are $249.99–$299.99 for many front-and-rear sets on a listed vehicle (Classics $249, MGP logo $259, licensed $299), not a universal cover. A typed word is preview lettering, not a licensed badge.
- Underglow is a glow under the car and a reflection on the ground. You pick a color and an intensity. Night mode darkens the scene to dusk and keeps the car the same. Laws vary by state. OPT7 AURA aluminum is list $229.99 and page sale $114.99. XKmax underbody (MX-CAR-STA) is $341.99. Night mode and intensity are preview controls, not those SKUs. Same credit cost as any other render.


## Support

[![Buy Me A Coffee](https://img.shields.io/badge/Buy%20Me%20a%20Coffee-support-FFDD00?logo=buymeacoffee&logoColor=black)](https://buymeacoffee.com/anthonyleebuilds)
