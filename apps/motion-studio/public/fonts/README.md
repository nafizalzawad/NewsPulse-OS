# Local Bundled Fonts (`apps/render-service/fonts/`)

All fonts are bundled locally and installed into `/usr/local/share/fonts/newspulse/` during Docker build (`fc-cache -f -v`). **Zero runtime Google Fonts CDN fetches are permitted.**

## Open-Source Fonts (Auto-fetched & SHA-256 Verified)

Run from repo root or `apps/render-service`:

```bash
node apps/render-service/scripts/fetch-fonts.mjs
```

| Family              | Weights                    | Script             |
| ------------------- | -------------------------- | ------------------ |
| `Hind Siliguri`     | `400`, `600`, `700`        | Bangla + Latin     |
| `Noto Sans Bengali` | `400`, `600`, `700`, `800` | Bangla             |
| `Anek Bangla`       | `500`, `700`, `800`        | Bangla             |
| `Plus Jakarta Sans` | `500`, `700`, `800`        | Latin              |
| `Newsreader`        | `500`, `600`, `700`        | Latin Serif        |
| `Space Grotesk`     | `500`, `700`               | Latin Mono/Display |

Checksums are recorded in `manifest.json`.

## Licensed Drop-In Slot: `Li Ador Noirrit`

`Li Ador Noirrit` is a licensed commercial/custom Bangla display typeface and is **not** downloaded automatically.

To enable it inside the render container:

1. Place your licensed font files inside:
   - `apps/render-service/fonts/li-ador-noirrit/LiAdorNoirrit-Regular.ttf` (400)
   - `apps/render-service/fonts/li-ador-noirrit/LiAdorNoirrit-SemiBold.ttf` (600)
   - `apps/render-service/fonts/li-ador-noirrit/LiAdorNoirrit-Bold.ttf` (700)
2. Rebuild the container (`docker compose build render-service`).
3. `src/fonts-css.ts` automatically emits `@font-face` rules for `Li Ador Noirrit` when present and falls back deterministically to `"Hind Siliguri", "Noto Sans Bengali", sans-serif` when absent.
