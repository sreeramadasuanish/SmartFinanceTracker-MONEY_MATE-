# SmartFinanceTracker frontend

## Structure

- `src/main.jsx` mounts the application.
- `src/App.jsx` defines the workspace routes and connects the existing account integration.
- `src/AccountElements.jsx` supplies the account presentation used by that integration.
- `src/components/` contains the layout, dialogs, shared panels, and finance cards.
- `src/pages/` contains the dashboard, upload, review, history, insights, and budget screens.
- `src/services/finance.js` contains the financial API operations.
- `src/hooks/` and `src/utils/` contain shared loading, formatting, and translation helpers.
- `src/context.jsx` manages workspace notifications, preferences, and refresh state.
- `app.js` retains the existing account integration and shared request transport.
- `styles.css` contains the shared responsive visual system.

The workspace uses React Router and the existing `/api` paths. Vite forwards local development API requests to port 8081. The production image builds the Vite bundle and serves it with the existing Nginx configuration.

## Commands

Run from `frontend/`.

| Command | Purpose |
| --- | --- |
| `npm ci` | Install locked dependencies |
| `npm run dev` | Start the Vite development server |
| `npm run build` | Build production assets |
| `npm test` | Check the retained JavaScript module syntax |
| `npm run test:ui` | Test account presentation against the running Compose frontend |
| `npm run test:components` | Test financial components using isolated test fixtures |

The browser tests require Chrome. Component fixtures are used only by the separate Vite test configuration and are excluded from the production entry point.
