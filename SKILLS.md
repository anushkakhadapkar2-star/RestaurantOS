# RestaurantOS — Trending Modern UI/UX Skills & Design System Standards

Workspace registry of trending, audited modern UI/UX design skills installed and actively enforced across both RestaurantOS applications: **Customer Restaurant Website** (`http://localhost:3000`) and **Admin Operations Dashboard** (`http://localhost:3001`).

---

## 1. Installed & Verified UI/UX Skills (`.agents/skills/`)

Installed locally into `.agents/skills/` from [skills.sh](https://skills.sh/) after passing `Gen`, `Socket`, and `Snyk` security checks:

| Skill | Source (`skills.sh`) | Installs | Security Audit | Local Path | Focus Areas |
| --- | --- | --- | --- | --- | --- |
| **`web-design-guidelines`** | `vercel-labs/agent-skills@web-design-guidelines` | 979.1K+ | Gen: Safe · Socket: 0 alerts · Snyk: Low | `.agents/skills/web-design-guidelines/SKILL.md` | Accessibility (`aria-label`, semantic HTML, skip links), `:focus-visible`, form UX (`autocomplete`, `type`, `spellCheck={false}`), compositor animations, `prefers-reduced-motion`, typography (`tabular-nums`, `text-wrap: balance`), `overscroll-behavior: contain`, hydration safety |
| **`ui-ux-pro-max`** | `nextlevelbuilder/ui-ux-pro-max-skill@ui-ux-pro-max` | 510.6K+ | Gen: Safe · Socket: 0 alerts · Snyk: Low | `.agents/skills/ui-ux-pro-max/SKILL.md` | Priority 1–10 UX rubric, Food Service / Delivery & SaaS Analytics Dashboard design intelligence, 44px touch targets & spacing, SVG iconography, `min-h-dvh`, interactive charts, contextual live feedback |
| **`frontend-design`** | `anthropics/skills@frontend-design` | Official Anthropic | Gen: Safe · Socket: 0 alerts · Snyk: Low | `.agents/skills/frontend-design/SKILL.md` | Intentional commercial visual hierarchy, anti-template / anti-AI-slop restraint, typography & spacing discipline, purposeful active-voice UI copy, real food photography integration |

### Ecosystem Scan Notes (`skills.sh` Lookup)

Other high-visibility community skills inspected via `npx skills find "ui ux"` / `npx skills use`:
* **`google-labs-code/stitch-skills@stitch-design`** (`25.1K` installs) & **`@enhance-prompt`** (`66.2K` installs) — Stitch screen design workflows.
* **`pbakaus/impeccable@impeccable`** (`484.1K` installs) & **`leonxlnx/taste-skill@design-taste-frontend`** (`459K` installs) — Popular aesthetic critique skills; **not installed** into `.agents/skills/` because automated `skills.sh` Socket/Gen security scans flagged external warnings. Their safe CSS/accessibility ideas (equal edges, anti-slop typography, Escape handling, clear contrast) are represented via clean native rules below.

---

## 2. Core UI/UX Development Standards Applied in RestaurantOS

### A. Visual System & Brand Direction (`frontend-design` + `ui-ux-pro-max`)
* **Customer Website (Food Service & On-Demand Delivery)**:
  * Palette: Appetizing Charcoal `#141416` hero contrast + Brand Chili Red `#d92323` primary action + Warm Saffron Gold `#ffbc0d` highlights on clean light `#fafaf9` canvas.
  * Density: Full-width commercial sections (`max-w-[1400px]` inner rails), sticky search + category navigation, appetizing `4:3` dish photography, floating thumb-zone bottom cart bar on viewports where items exist.
* **Admin Dashboard (Real-Time SaaS Operations)**:
  * Palette: Focused dark operational rail `#161618` paired with crisp high-contrast `#f7f8f9` workspace, semantic status pills (`warning`, `info`, `brand`, `success`, `danger`), strictly 8 operational modules + persistent `"View Website"` external button.
  * Data Precision: `font-variant-numeric: tabular-nums` + monospace numerics on prices, order counters, inventory stock balances, and chart totals; accessible chart ticks and explicit totals.

### B. Accessibility & Keyboard Mechanics (`web-design-guidelines` + `ui-ux-pro-max` §1)
1. **Skip Links**: Provide a visible-on-focus `Skip to main content` link (`#main-content`) at the top of both `CustomerShell` and `AdminShell`.
2. **Focus Visibility**: Enforce crisp `:focus-visible` outlines (`2px solid #d92323`) rather than stripping focus indicators via unreplaced `outline-none`.
3. **Semantic Controls**: Use `<button type="button">` for actions, `<Link>` / `<a>` for navigation, `<label>`/`aria-label` on all controls, `aria-hidden="true"` on decorative icons, and `Escape` dismissal on all overlays (mobile drawers, Cart Drawer, Command Palette, Customize modal, Order Details drawer).
4. **Live Announcements**: Toast notifications use `aria-live="polite"` with semantic `role="alert"` on errors (`5.5s` dwell) and `role="status"` on confirmations (`3.6s` dwell).

### C. Touch, Motion & Containment (`web-design-guidelines` + `ui-ux-pro-max` §2, §5, §7)
1. **Touch Response**: Apply `touch-action: manipulation` on interactive elements to eliminate 300ms mobile tap delay, and minimum crisp button heights (`h-9`–`h-12`) with generous separation.
2. **Scroll Containment**: Apply `overscroll-behavior: contain` (`overscroll-contain`) on modal sheets, drawers, and command palettes so scrolling inside overlays never chains to the underlying document.
3. **Compositor-Friendly Motion & Reduced Motion**: Avoid `transition: all`; transition explicit properties (`colors`, `transform`, `box-shadow`, `border-color`) and wrap animations with `@media (prefers-reduced-motion: reduce)` fallbacks.
4. **Viewport & Overflow**: Use `min-h-dvh` instead of `100vh`, keep flex children `min-w-0` for safe wrapping/truncation, and ensure `0px` horizontal overflow across `360px` to `1920px`.

### D. Hydration & Content Integrity
* Use SSR-deterministic date/time formatters (`src/lib/date-format.ts` built with `Intl.DateTimeFormat(..., { timeZone }).formatToParts`) across all client and server components so SSR HTML matches client hydration byte-for-byte across host/browser locales.
* Prefer balanced heading wrapping (`text-wrap: balance`) and crisp active-voice UX labels (`"Save Changes"`, `"Place Order"`, `"View Website"`).

---

## 3. Update & Audit Commands

```powershell
# List installed project UI/UX skills
npx --yes skills ls

# Update installed clean project skills
npx --yes skills update -p -y
```
