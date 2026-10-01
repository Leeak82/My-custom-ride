# Image and copy audit

The product name is now My Custom Ride. The Open Graph card in the table below was the previous CAR-MODz typeset mark; it now uses the My Custom Ride lockup.

Date: 2026-10-01. Method: every `<img>`, `next/image`, and generated icon on a page was listed, then each file was checked against its caption. Identity uses pixel comparison (mean absolute difference after resize), EXIF, OCR, and color counts. A vision description was not treated as proof after it called the same catalog photo both a red Dodge Ram and a white GMC.

`evals/out/real/report.json` (2026-10-01T00:23:22Z) marks every job `demo: true` with note `demo — no live image key in this run`. Those frames are not live-provider renders, so none of them are shown as a before/after.

## Images

| File | Where used | Caption before | What it actually shows | Match | What changed |
| --- | --- | --- | --- | --- | --- |
| `public/samples/sedan.jpg` (1600×1067, also `evals/photos/sedan.jpg`) | Landing hero; studio tile; sedan-body stand-in in the picker | Alt: “Sample photo of a silver car in a driveway…”. Figcaption: “A sample exterior…”. Button: “Sample exterior”. | Outdoor JPEG, mean RGB 152,138,120. Make, model, silver paint, and a driveway are not established. It is not a render of a part. | No | Removed from the landing. Studio and picker now say “Exterior stand-in” and that the pictured car is not identified. |
| `public/samples/porsche.jpg` (1600×1067, also `evals/photos/porsche.jpg`) | Studio tile; coupe and convertible stand-in | Button: “Second exterior”. Credit line called it an Unsplash stand-in. Filename says Porsche. | Mean RGB 107,115,122. Not matched to a known Porsche or Unsplash file. Make is not established. | No | Button and picker say “Another exterior stand-in”. Unsplash sentence removed. File name kept so tests and eval jobs still find it. |
| `public/samples/ram-side.jpg` (640×480, also `evals/photos/ram-side.jpg`) | Studio tile; pickup stand-in. Clicking it wrote “Dodge Ram” into the car field. | “Dodge Ram, side”. Credit: “catalog shot with the driver door open”. Picker: “A catalog photo of a Ram.” | White studio background (dominant 248,248,248). Mid-band red pixels: 0%. EXIF: Adobe Photoshop CS3 Macintosh, 2008-12-02. OCR found no Ram badge. Door-open is not established. | No | Caption is “Catalog stand-in”. The car field is no longer filled with Dodge Ram. Note says the make is not readable. |
| `public/samples/ram-cabin.jpg` (540×361, also `evals/photos/ram-cabin.jpg`) | Studio tile; pickup cabin stand-in. Click wrote “Dodge Ram”. | “Ram cabin”. Credit: “the photo from chat”. Picker: “A photo of a Ram cabin.” | Dark cabin, mean RGB 96,97,110. Make is not readable. | No | Caption is “Cabin stand-in”. Dodge Ram is no longer written into the car field. |
| `public/samples/golf-gti-interior.jpg` (1280×960) | Studio tile; cabin stand-in for sedan, coupe, hatch, wagon, SUV, van, convertible | “Golf GTI cabin” plus Berlin tommy, CC BY-SA 4.0, Wikimedia, Golf V GTI Pirelli | Mean absolute difference 2.30 versus Wikimedia `File:Golf_V_GTI_Pirelli_Interior.jpg` (1286×965, same mean RGB 106,110,97). Same photo, recompressed. | Yes | Kept. The tile now sets the car field to “Volkswagen Golf V GTI”. |
| `public/samples/motorcycle-mt07.jpg` (1400×1108) | Studio tile; motorcycle stand-in except sportbikes | “Yamaha MT-07 stand-in” by Trougnouf, CC BY 4.0 | Mean absolute difference 2.09 versus Wikimedia `Yellow Yamaha MT-07 (side-view).jpg`. Same mean RGB 136,131,119. | Yes | Kept. Credit line now says the bike is yellow, which is the matched file. |
| `public/samples/motorcycle-r1.jpg` (1400×840) | Studio tile for YZF-R, R1, Ninja, CBR, GSX-R, Panigale | “2008 YZF-R1 stand-in” by PekePON, CC BY-SA 3.0 and GFDL | Mean absolute difference 2.72 versus Wikimedia `YAMAHA YZF-R1 2008 right side.jpg` (same 5:3 frame). OCR on the fairing returned “AMAHA”. | Yes | Kept. |
| `evals/photos/cabin.jpg` | Not referenced by any page. Tests forbid it as the public cabin sample. | None on a page | Older cabin JPEG, different file from the Golf photo (sha256 differs). | n/a | Left off the site. |
| `evals/out/real/*/display.jpg`, `clean.jpg`, `raw.jpg` | Not referenced by any page. Jobs: Enkei RPF1 Gold 18×9.5, 3M 2080-G12, tint 20% 3M Ceramic IR, Coverking black, TE37 Bronze 18×9.5. | None on a page | Report says provider `demo`, model `stillframe-demo`. | Would not match a “real render” caption | Not published. Landing lists a TODO for each of those five parts. |
| `evals/out/demo/*.jpg` | Not on a page. `evals/out/report.json` is a demo A/B from 2026-09-30. | None | Demo provider. | n/a | Not published. |
| `app/opengraph-image.tsx` (also `app/twitter-image.tsx`) | Open Graph and Twitter card, 1200×630 | Was “CAR-MODz”. Now the My Custom Ride lockup: chrome MC, lime R, and MY CUSTOM RIDE between magenta and cyan bars. | Typeset card. No photo. | Yes | Rebranded with the product. |
| `app/icon.tsx` | Favicon | Letter C | Lime `#C6FF00` on asphalt `#0c0d0f`. No photo. | Yes | Unchanged. |
| `app/apple-icon.tsx` | Apple touch icon | Letters CM | Same asphalt and lime. No photo. | Yes | Unchanged. |
| `app/icon.svg` | Extra icon file Next can serve | No caption. Old fills `#171512` and orange `#e4572e`. | Geometric mark, not a photo. Colors were the previous brand. | No, against the current mark | Fills are now `#0c0d0f` and `#C6FF00`. |
| Feature columns, wheel cards, plans, pricing, shops, referrals, mod landings (`/wheels`, `/wraps`, `/tint`, `/stance`, `/interior`) | Those pages | No photo caption | No photo file. Wheel and product rows are text from `data/catalog.json`. | n/a | No image added. |
| Studio upload, before/after slider, compare board | After the user uploads or renders | “Your uploaded car”, “Edited photo”, or the render label | Whatever the user uploaded or the renderer returned | n/a | Not stock. Demo output is still labeled in the studio. |

## Before/after

The landing no longer shows `sedan.jpg` beside “The part changes.” That file is an unmodified stand-in, not a named part.

In its place, a dashed TODO panel lists the live renders that would be allowed:

- Enkei RPF1, Gold, 18×9.5
- 3M 2080-G12 gloss black wrap
- 20% VLT tint, 3M Ceramic IR
- RAYS Volk Racing TE37, Bronze, 18×9.5
- Coverking black seat covers

Each line says the caption has to name that part on that photo. Demo frames from `evals/out/real` are not used.

## Copy

| Text | Where | Verdict |
| --- | --- | --- |
| “Dodge Ram”, “driver door open”, “photo from chat”, “Unsplash stand-ins, not that truck” | Studio credit under the tiles | False or unsupported. Removed. |
| “Shop foundation” | Landing shop button | Leftover label. Button now says “For shops” and still goes to `/shops`. |
| “Geist for interface text” | README deploy section | False after the restyle. README now says the system UI font. |
| “Ram side” / “Ram cabin” as if the files depict a Ram | README eval section | Reworded. Filenames stay `ram-side.jpg` and `ram-cabin.jpg`. |
| Volk TE37, Enkei RPF1, 3M 2080-G12, Avery SW900-190-O, tint 5/20/35/50/70 | Landing and `/wheels`, `/wraps`, `/tint` | Those rows exist in `data/catalog.json`. Kept. |
| Driver $9.99, Pro $19.99, Business $49, annual 10×, top-up $4.99/25, five intro renders | Pricing, JSON-LD, OG card | Matches `lib/plans.ts`. No shop monthly price is stated. Kept. |
| Mask leak is sent back | Landing | `lib/qa.ts` rejects an identity leak and the prompt asks for a retry. Kept. |
| Affiliate “Placeholder ID”, demo billing, demo preview | Studio, pricing, terms | Labeled as placeholders or demo. Kept. |
| Phone field hint `555 010 0142`, ZIP, “Optional word” | Forms | Input hints, not stock results. Kept. |
| “Placeholder for counsel. Not legal advice.” | `/privacy`, `/terms` | True warning that counsel has not signed the pages. Kept. |
| Northline Tint & Wrap, Austin, `hello@northline.example` | `/shops`, seed | The page says it is a seeded shop. Kept. |
| “No stock photo for this body” | Picker when that body has no stand-in | Empty state, not a fake photo. Kept. |
| Lorem ipsum | All pages | None found. |
| Header, footer, shop cards | `/`, `/studio`, `/wheels`, `/wraps`, `/tint`, `/stance`, `/interior`, `/shops`, `/shops/inbox`, `/shop/northline`, `/pricing`, `/referrals`, `/privacy`, `/terms`, `/account` | Each href has a route. No dead link found. |

## Still open

A live-provider before/after is still missing for the five parts in the landing TODO. Do not fill those slots with `evals/out/real` or `evals/out/demo`.
