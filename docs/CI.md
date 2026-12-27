# Continuous integration

`.github/workflows/ci.yml` runs on every pull request and every push to `main`:

| Job | Steps |
| --- | --- |
| Web, API and tests | `npm ci`, `npm run lint` (tsc), `npm test` (unit tests plus the MongoDB integration tests against a throwaway `mongo:7` service container), `npm run build`, boot `node server.ts` exactly as Render does, then `scripts/e2e-account.mjs` against it |
| Mobile | `npm ci` in `mobile`, `tsc --noEmit`, `expo export` for iOS and Android |

No production credentials are used. The workflow's secrets are throwaway test values written in the file.

## Making it block bad merges (you must do this once)

A workflow cannot protect `main` on its own. In GitHub: **Settings, Branches, Add branch protection rule** for `main`, tick **Require status checks to pass before merging**, and select `Web, API and tests` and `Mobile type check and bundle`. Optionally also require a pull request before merging.

## Not covered

- Native builds (EAS), real devices, and live Stripe, Paystack, Gemini or Open Food Facts calls.
- The mobile job has not run on GitHub yet; its commands were run locally (see the phase report).
