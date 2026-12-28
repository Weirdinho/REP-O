# Protecting `main`

Settings in `scripts/branch-protection.json`:
- Pull request required, 1 approving review, stale approvals dismissed
- Required checks (the exact job names in `.github/workflows/ci.yml`): **Web, API and tests** and **Mobile type check and bundle**
- Conversations must be resolved; force pushes and deletion blocked
- `enforce_admins: false`, so the repository owner can still merge their own work when no second reviewer exists. Set it to `true` once a second maintainer joins.

Apply with an account that has admin rights, from a machine with unrestricted GitHub API access:

    gh api -X PUT repos/Weirdinho/REP-O/branches/main/protection --input scripts/branch-protection.json

Or in the browser: Settings, Branches, Add branch ruleset for `main`, and tick the options above. A check name only appears in the picker after it has run once on a pull request.
