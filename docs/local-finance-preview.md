# Use the real local website

Run `npm run dev:local` and open http://localhost:3000/admin. This runs the actual admin pages with normal Discord sign-in and the database in `.env.local`. Saved edits affect that database, including live records when the live connection is configured.

The launcher binds to this machine's loopback interface, keeps both Auth.js URL variables on `http://localhost:3000`, and checks that the database, signing secret, and Discord OAuth credentials exist. Keep using `localhost` in the browser so the OAuth callback and session cookies use the same host. It does not grant new roles or bypass login.

The Discord application must have `http://localhost:3000/api/auth/callback/discord` among its OAuth redirects. Keep the existing production redirects and interaction endpoint. Secrets stay in the ignored `.env.local` file.

Leave the terminal running while using the local site; Ctrl+C stops it. Restart it after changing environment variables.

## Sample design preview

Run `npm run dev:preview`, then open http://127.0.0.1:3011/dev/finance.

This development-only route renders the real budget component with sample data. It needs no Discord login and never reads or writes the database. Changes reload immediately. The scenario picker covers overspending, protected reserves, zero budgets, increased budgets, and excess-payment warnings. Production returns 404 for this route.

The preview does not change the bot's interaction endpoint or start a Discord worker. Leave production bot routing alone when reviewing website design.

For the real admin workflow, authentication still applies. The application uses Discord OAuth in `src/auth.ts`, separately from the bot interaction handler in `src/app/api/discord/interactions/route.ts`. Local authentication needs a matching local OAuth callback configured in Discord and a local `AUTH_URL`; do not replace the production interaction endpoint to test website pages. The preview avoids that setup entirely.

Real admin pages use the database configured by `DATABASE_URL`. Use an isolated development database for payment or agreement testing; the sample preview is for visual and calculation-state checks only.

## Full-page integration

The preview now shares `AdminShellFrame`, `FinancePageHeader`, `GmgKpiVisualBoard`, and `OverviewDetailViews` with `/admin`: the actual sidebar frame, finance header, dashboard, and lower-page tables. Preview navigation opens the real authenticated admin routes; sample table rows are illustrative and their IDs do not identify real records. Preview never renders sign-out, budget mutation, or live payment-edit controls.

`npm run dev:preview` now sets `AUTH_URL` and `NEXTAUTH_URL` to `http://127.0.0.1:3011` in the child process, preventing `.env.local` from redirecting sign-in to port 3000. Restart an already running dev server to apply this launcher change. Actual Discord sign-in still requires that local callback URL to be registered with Discord. No production Discord endpoint is changed.
