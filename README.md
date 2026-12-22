# Defacto ERP — Mobile

React Native (Expo) client for the Defacto inward/processing/dispatch system.
It talks to the same API as the web client in `../client` and enforces the same
permission model, so a user sees exactly the screens their role allows.

## Running it

```bash
npm install
cp .env.example .env      # point EXPO_PUBLIC_API_URL at your API
npx expo start            # then press i / a, or scan the QR code
```

Photos, video, voice notes, printing and sharing use native modules, so the app
needs its own development build (`npx expo run:android`, or an EAS build): Expo Go
and builds made before those were added will not run it. Rebuild whenever a
package with native code is added.

The API must list the app's origin in `CORS_ORIGINS` and be served over https in
production, so the `Secure; SameSite=None` refresh cookie is accepted.

## How it is put together

```
src/
  api/            HTTP layer, ported from the web client (axios + silent refresh)
  app/            Expo Router file routes — the screens
  components/ui/  The design system: Text, Button, Card, Sheet, Select, …
  components/     Composites shared by screens (RecordCard, ListBody, NavMenu)
  features/
    masters/      Config-driven CRUD: one registry drives all 15 master screens
    memos/        Photos, videos, voice notes and text on records; uploads carry on
                  in the background tray
    operations/   Inward: weigh bridge, GRN, bills, inwards, challan report
    stock/        Lots, transfers and old stock; the stock rows, picker and history
                  that every stock form shares
    inventory/    The inventory's tabs, grouping and exports
    outward/      Sale orders, pre-outwards, outwards, their bills and report
    export/       Excel and CSV files, in the web client's layout
    print/        Printing and PDF
  hooks/          Permissions, form state, date and field filters, discard guard
  lib/            Formatting, session storage, env, ObjectId
  store/          Zustand auth store
  theme/          Design tokens and the ThemeProvider (light + dark)
```

### Session handling

The access token is kept in the OS keystore via `expo-secure-store` rather than
in memory only (as the web client does) — a warehouse phone that signs you out
on every cold start is unusable. On launch the stored token is restored
optimistically, then verified against `/auth/me`; if it has expired, the axios
interceptor performs a single coordinated refresh and replays every queued
request.

### Permissions

Menus filter against `src/config/navigation.ts`, and `src/config/route-permissions.ts`
says what each screen needs before it opens, so a link cannot reach further than
the menu. **A new screen needs a rule there**; without one it stays shut. Inside a
screen, only query another module when `can('<module>:read')`, so the app never
fires a request it knows will be refused.

### Dates

A date in this system is a day in India, whatever the phone's time zone. Use
`src/lib/ist-date.ts`, never `new Date()` arithmetic.

### Adding a master

Add an entry to `MASTER_CONFIGS` in `src/features/masters/registry.ts`. The list
screen, the form, validation, search and the delete guard all come from it — no
new screen files.

## Testing

```bash
npm run typecheck
npm run lint
npm test                # unit tests: the rules and the arithmetic
npm run test:tz         # the same, in three time zones
```

The end-to-end tests in `e2e/` drive the web build at phone size against a real
API, and check every screen for accessibility problems. **They create records, so
point them at a throwaway database**, never at the live one:

```bash
# in the server: a local MongoDB replica set, npm run seed:superadmin, then npm run dev
EXPO_PUBLIC_API_URL=http://localhost:5000 npx expo start --web    # port 8081
E2E_PASSWORD='<the super admin password>' npx playwright test
```

The server's `CORS_ORIGINS` must include `http://localhost:8081`. The super admin
must already have replaced its first password. `E2E_USER`, `E2E_API_URL` and
`E2E_APP_URL` override the defaults. Tests within a file build on each other, so
run whole files: `npx playwright test 05`.
