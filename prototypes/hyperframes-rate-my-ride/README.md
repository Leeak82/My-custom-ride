# MCR HyperFrames prototype

Standalone 12-second vertical promo. This is not imported by the MCR app and does not affect production.

## Story

1. Rate My Ride
2. Upload your vehicle
3. Customize a build
4. Community votes 🔥 or 🗑️
5. Try This on My Car
6. My Custom Ride CTA

The composition is self-contained HTML/CSS, 1080x1920, 30 fps, with no private MCR source or customer data embedded.

## Validate locally or in CI

```bash
npx hyperframes lint .
npx hyperframes check .
```

## Render

Local:

```bash
npx hyperframes render . --output mcr-rate-my-ride.mp4
```

Managed cloud (preferred for Razr/browser-first workflow):

```bash
npx hyperframes auth login
npx hyperframes cloud render . \
  --composition index.html \
  --aspect-ratio 9:16 \
  --quality standard \
  --output renders/mcr-rate-my-ride.mp4
```

## Variations

The same template exposes `headline`, `cta`, and `style` variables. Batch examples are in `variants.json`.

```bash
npx hyperframes render . --batch variants.json
```

Do not publish the composition publicly unless explicitly approved.
