# PocketPool

PocketPool is a personal finance, shared-expense, and collaborative joint-account web app built with React 19, Vite, TypeScript, Tailwind CSS v4, Firebase Authentication, and Cloud Firestore.

## Setup

1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy `.env.example` to `.env` and fill in your Firebase web app config values (`VITE_FIREBASE_*`). `.env` is ignored by git.
3. Start the development server:
   ```bash
   npm run dev
   ```

## Scripts

- `npm run dev` — Start the Vite dev server on port 3000.
- `npm run build` — Build the production bundle to `dist/`.
- `npm run preview` — Preview the production build locally.
- `npm run lint` — Run TypeScript typechecking (`tsc --noEmit`), ESLint on `firestore.rules`, and `oxlint` on `src/`.
- `npm test` — Run unit tests under `tests/` with Node's test runner via `tsx`.

## Firebase Setup & Rules

- Configure the `VITE_FIREBASE_*` variables in `.env` (matching `.env.example`).
- Firestore uses the database ID specified by `VITE_FIREBASE_DATABASE_ID` (defaults to the project's default database if omitted).
- Security rules live in `firestore.rules`; invariants and validation limits are documented in `security_spec.md` and mirrored in `src/lib/constants.ts`.
- `firestore.rules.spec.ts` contains the declarative "Dirty Dozen" test cases. Executing them live requires Java and the Firebase Emulator Suite (`@firebase/rules-unit-testing`).

## Folder Structure

```
src/
  components/          Feature views, modals, and shared UI
    categories/        Category tree helpers and expandable row component
    joint/             Joint account list, detail view, and modals
    transactions/      Reusable split-expense and recurring toggle sections
  data/                Sample ledger factory and date helpers
  hooks/               Firestore listener hooks and ledger action handlers
  lib/
    constants.ts       Shared validation limits and listener query limits
    errors.ts          Typed AppFirestoreError and readable message formatter
    firebase.ts        Firebase Auth & Firestore initialization from env vars
    firestore/         Domain modules (transactions, budgets, categories, recurring, sharedGroups, jointAccounts)
    legacyGroups.ts    Isolated single-owner group helpers and migration path
    firestoreService.ts Barrel re-exporting active Firestore APIs
    accounting.ts      Cash flow, splits, balances, and CSV export helpers
    validation.ts      Form validation, split distribution, and date math
tests/                 Unit tests run via `npm test`
firestore.rules        Cloud Firestore security rules
security_spec.md       Security invariants, rule limits, and Dirty Dozen spec
```
