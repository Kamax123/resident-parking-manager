# Repository Rules

## Mandatory Branch, PR & Independent Review Workflow

- **Never commit or push directly to `main`.**
- For every change to this repository (code, config, workflows, rules, or docs), follow the workspace skill **`pr-review-merge`** (`.agents/skills/pr-review-merge/SKILL.md`):
  1. Create a descriptive branch from `origin/main` (e.g., `feat/...`, `fix/...`, `chore/...`).
  2. Implement the change and verify `npm test` passes locally.
  3. Push the branch and open a Pull Request targeting `main`.
  4. Wait for the `PR Checks` GitHub Actions workflow to pass on the PR head commit.
  5. Run a **fresh, independent read-only Reviewer subagent** (`Model: "inherit"`) to review the PR diff and post the review verbatim as a PR comment on GitHub.
  6. Fix all `[BLOCKING]` findings, push updates, reply on the PR, wait for CI, and re-review with a new fresh Reviewer subagent (up to 3 rounds max).
  7. Once `PR Checks` is green and the latest Reviewer verdict is `APPROVE` (zero `[BLOCKING]` findings), squash-merge the PR into `main` (`gh pr merge <PR_NUM> --squash --delete-branch`), switch back to `main`, and verify the live Firebase Hosting deploy succeeds.

## Project Guardrails

- **€0 Firebase Spark Plan Only:** Never enable billing, Cloud Functions, Cloud Run, Secret Manager, or paid Firestore TTL on `my-community-parking`.
- **Privacy-First & Finland Hosting:** Keep zero analytics, zero cookies, zero external CDNs/fonts, and zero PII. Never commit passwords, API keys, or secrets to Git. Firestore remains in `europe-north1` (Finland).
- **End-User README:** Keep `README.md` strictly as a plain-language bilingual (FI/EN) end-user guide — never add developer, CLI, or hosting setup instructions to it.
- **Bilingual FI/EN Parity:** Every user-facing string must exist in both Finnish (`fi`) and English (`en`) in `public/i18n.js` and pass `tests/i18n.test.js`.
- **SHA-256 Git Repository:** This repository uses 64-character SHA-256 Git object hashes. Do not use `actions/checkout@v4` in `.github/workflows/`; use a SHA-256-compatible `git` checkout.
