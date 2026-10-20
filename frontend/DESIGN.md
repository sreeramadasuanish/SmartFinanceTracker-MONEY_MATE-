# SmartFinanceTracker interface

## Visual system

The interface uses a light, restrained finance dashboard with generous
whitespace, a 204px desktop sidebar, simple line icons, and reusable cards.
The shared palette, typography, spacing, radii, and focus treatment are defined
in the `:root` block in [`styles.css`](./styles.css).

| Token | Value |
| --- | --- |
| `--bg` | `#F6F7F9` |
| `--card` | `#FFFFFF` |
| `--border` | `#E5E8EC` |
| `--soft` | `#EEF1F5` |
| `--primary` | `#12263F` |
| `--accent` | `#0E9F8E` |
| `--link` | `#0B7F72` |
| `--text` | `#111827` |
| `--muted` | `#5B6676` |
| `--good`, `--warn`, `--bad` | `#15803D`, `#D97706`, `#DC2626` |

Category colors are also CSS variables. Manrope is the primary font with a
system fallback; amounts use tabular numerals. Cards use a 14px radius and a
subtle border and shadow. Buttons and inputs have a visible two-pixel teal
keyboard focus outline. The layout stacks below 860px.

## Screens and behavior

- **Sign in and registration:** an account is required to open the finance
  workspace. The frontend uses the backend session cookie and CSRF token.
- **Home:** spending excludes income, and summary values are calculated from
  the signed-in account's imported transactions. Budget progress uses actual
  transactions and saved limits. Empty accounts show empty states instead of
  sample spending.
- **Upload and Review Queue:** CSV uploads are account-scoped; uncertain
  categories can be reviewed and corrected.
- **Transaction History and Insights:** charts and tables use stored data;
  income is excluded from expense totals.
- **Budgets:** each account has its own category limits and progress.
- **Recommendations:** suggestions use that account's recorded income,
  expenses, monthly budgets, and dated goals. The current advisor is
  rules-based, not generative AI, and does not invent a spending baseline.
- **Settings:** English, Hindi, Marathi, Kannada, and Telugu are available.
  Language, high contrast, simple mode, text size, and read-aloud preferences
  are local to the browser.

The interface is implemented in [`index.html`](./index.html),
[`styles.css`](./styles.css), and [`app.js`](./app.js).
