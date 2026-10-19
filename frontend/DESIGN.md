# SmartFinanceTracker interface

## Design intent

The interface uses familiar conventions: labeled navigation, plain page
headings, predictable forms, and ledger tables. Decoration is kept minimal so
the numbers and actions remain the focus. The logo uses a clear Indian rupee
mark with a restrained rising-bars detail. The full logo sets **Smart** in
regular weight and **FinanceTracker** in bold.

## Palette

| Token | Value | Use |
| --- | --- | --- |
| Deep navy | `#142B45` | Sidebar, primary actions, key figures |
| Navy hover | `#243F5B` | Hover and selected navigation |
| White | `#FFFFFF` | Main canvas and ledger surfaces |
| Slate outline | `#A9BAC6` | Thin panel and control outlines |
| White | `#FFFFFF` | Tables and figure surfaces |
| Muted brass | `#8B6A2F` | Keyboard focus ring |
| Slate | `#4B5865` / `#616C76` | Body and secondary text |
| Okabe-Ito chart set | `#E69F00`, `#56B4E9`, `#009E73`, `#F0E442`, `#0072B2`, `#D55E00`, `#CC79A7`, `#666666` | Category and trend chart series |

Theme colors, spacing, typography, borders, and focus styling are centralized
as custom properties in the single `:root` block in `styles.css`. Body text and
small labels use navy/slate on ivory or white surfaces; primary-action text is
white on deep navy. Color is not the only status indicator. Verify contrast
for any new theme changes before deployment.

## Type scale

- **Georgia** is used for page headings and large financial figures.
- **Arial** is used for navigation, body copy, controls, and tables.
- UI and table copy starts at 13px; section headings are 18px; page titles
  scale from 28px to 36px.
- Money uses the rupee symbol, right alignment, and tabular numerals for quick
  comparison.

The interface uses system fonts and does not require external font requests.

## Components and interaction

- **Navigation:** white sidebar with navy text and fine colored rules on desktop; compact, horizontally
  scrollable navigation above the content on mobile.
- **Page header:** plain breadcrumb, date, and a clickable profile button.
- **Profile:** edit the display name through a keyboard-accessible dialog; the
  name is saved only in this browser and is not sent to the API.
- **Key figures:** aligned figures in one ruled summary band.
- **Ledger tables:** thin rules, alternating paper rows,
  right-aligned currency, and horizontal scrolling where needed.
- **Review confidence:** a thin meter paired with a numeric percentage; the
  accessible meter exposes its value to assistive technology.
- **Status chips:** Auto, Soft suggestion, and Unverified include both a text
  label and a distinct icon; meaning does not depend on color.
- **Insights:** a category pie has an adjacent table with exact amounts and
  shares; the monthly bar chart has an adjacent table with exact totals and
  full month names.
- **Budget status:** shows period spending, limit, remaining amount, and an
  explicit over-limit message. Progress uses the latest transaction month;
  weekly limits use its latest recorded seven-day window.
- **Savings suggestion:** shows a transparent 10% reduction example for the
  largest non-transfer spending category; it is not presented as a forecast.
- **Empty states:** Home, Upload, Review Queue, Transaction History, Insights,
  and Budgets each explain what is absent and, where applicable, what action
  will populate the view.
- **Accessibility:** text-first screens require no audio, with semantic
  landmarks, labelled controls and charts, visible keyboard focus, responsive
  layout down to 360px, and reduced-motion support. The demo has no paid
  features; this does not imply that a future hosted service will be free.

## Screen descriptions

1. **Home:** a summary band, recent ledger, budget progress, and a plainly
   explained savings suggestion.
2. **Upload:** a keyboard-accessible CSV drop area, progress and result states,
   manual column mapping, and a privacy note.
3. **Review Queue:** transactions needing confirmation, confidence meters,
   explicit status chips, and category correction controls.
4. **Transaction History:** a horizontally scrollable ledger with date,
   description, category, rupee amount, confidence, and status.
5. **Insights:** month selector, category pie and monthly bars, each paired
   with a table listing the underlying values.
6. **Budgets:** a budget form beside period spending, budget limits, remaining
   balances, and over-budget amounts.

## Naming retained for compatibility

Only user-visible product branding is changed. The existing MySQL database
and credentials, Docker Compose service/container names, Spring package and
artifact identifiers and application property namespace, Python package
`MLproject`, and model filename `moneymate_decision_tree.joblib` remain
unchanged to avoid breaking stored data, imports, build outputs, and
deployments.
