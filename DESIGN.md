---
name: BuySkill Shield
stitch_project_id: projects/2684645558584552137
stitch_screen_id: projects/2684645558584552137/screens/afa1f7a76ff84bc4be81e509592234e7
colors:
  surface: '#f8f9ff'
  surface-dim: '#cbdbf5'
  surface-bright: '#f8f9ff'
  surface-container-lowest: '#ffffff'
  surface-container-low: '#eff4ff'
  surface-container: '#e5eeff'
  surface-container-high: '#dce9ff'
  surface-container-highest: '#d3e4fe'
  on-surface: '#0b1c30'
  on-surface-variant: '#5b403b'
  inverse-surface: '#213145'
  inverse-on-surface: '#eaf1ff'
  outline: '#8f7069'
  outline-variant: '#e3beb6'
  surface-tint: '#b62506'
  primary: '#b22204'
  primary-cta: '#ee4d2d'
  on-primary: '#ffffff'
  primary-container: '#d63c1e'
  on-primary-container: '#fffbff'
  secondary: '#565e74'
  secondary-navy: '#0f172a'
  tertiary: '#006947'
  tertiary-emerald: '#10b981'
  error: '#ba1a1a'
  risk-alert: '#e11d48'
typography:
  font-family: 'Be Vietnam Pro', system-ui, sans-serif
rounded:
  sm: 0.25rem
  DEFAULT: 0.5rem
  md: 0.75rem
  lg: 1rem
  full: 9999px
spacing:
  gutter: 0.75rem
  gutter-mobile: 0.5rem
  margin: 1rem
  margin-mobile: 0.75rem
---

# BuySkill Shield Design System (Synced from Google Stitch)

Extracted from Stitch project `projects/2684645558584552137` (`BuySkill Shield`).

## Brand & Emotional Direction
- **High-Contrast Kinetic Utility**: Crisp slate/white surfaces paired with Shopee Market Orange (`#EE4D2D`), Deep Navy (`#0F172A` / `#0B1C30`), and Emerald Trust Shields (`#10B981` / `#006947`).
- **5-Second Mobile Scannability**: Every recommendation card highlights Store Tier + Rating, System Score (`XX/100`), Effective Price vs List Price, 2 Value Bullets, 1 Honest Community Caveat, Voucher Tip, and Primary CTA.

## Trust Shields & Risk Tiers
- **Group A (Mall Verified):** Background `#ECFDF5`, Text `#065F46`, Border `#A7F3D0`
- **Group B (Reputable Merchant):** Background `#FFFBEB`, Text `#92400E`, Border `#FDE68A`
- **Group C / Fraud Block:** Background `#FFF1F2`, Text `#9F1239`, Border `#FECDD3`

## Web Standards Compliance
- Native `<article>` product cards with CSS container queries (`container-type: inline-size`).
- IME-safe `<textarea>` Enter-to-submit inside `<form>` (`isComposing`, `keyCode === 229`, and `compositionend` `timeStamp` window for Safari).
- Touch-adapted target sizing (`--target-size: 44px` on `pointer: coarse`), `viewport-fit=cover` safe-area bottom composer, and `scroll-padding-bottom`.
- Native `<dialog closedby="any">` with `showModal()` and bounding-rect backdrop light-dismiss fallback.
