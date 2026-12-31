---
name: pr-review-merge
description: >-
  Use for every code, config, workflow, or documentation change in this
  repository. Enforces creating a feature branch, opening a PR towards main,
  waiting for PR Checks CI, running a fresh independent read-only Reviewer
  subagent whose findings are posted to the GitHub PR, fixing comments in a
  bounded loop, and squash-merging to main once approved and green.
---

# PR Review & Auto-Merge Workflow

Follow these steps for every change in `Kamax123/resident-parking-manager`. Never push directly to `main`.

## 1. Branch from Latest `origin/main`

```bash
git fetch origin main
git checkout -b <type>/<short-slug> origin/main
```

Use a clear branch prefix (`feat/`, `fix/`, `chore/`, `docs/`). Verify `git branch --show-current` is not `main`.

## 2. Implement & Verify Locally

- Make the requested changes cleanly.
- Run `npm test` and confirm every test passes before committing.

## 3. Commit, Push & Open Pull Request

```bash
BRANCH="$(git branch --show-current)"
git status
git add <files>
git commit -m "<clear imperative commit message>"
git push -u origin "$BRANCH"
gh pr create --base main --head "$BRANCH" --title "<concise PR title>" --body "<summary + test results>"
```

Always pass `--head "$BRANCH"` (required by `gh` in this SHA-256 repo environment). Capture the PR number (`PR_NUM`) and URL.

## 4. Wait for PR CI Checks

> Do **not** use `gh pr checks --watch` (fails with `Resource not accessible by integration` on GraphQL `statusCheckRollup`).

Wait for the `PR Checks` workflow run matching the current `HEAD` commit:

```bash
HEAD_SHA="$(git rev-parse HEAD)"
RUN_ID=""
for _ in $(seq 1 12); do
  RUN_ID="$(gh run list --workflow=pr-checks.yml --commit "$HEAD_SHA" --limit 1 --json databaseId --jq '.[0].databaseId // empty')"
  [ -n "$RUN_ID" ] && break
  sleep 3
done
test -n "$RUN_ID"
gh run watch "$RUN_ID" --exit-status
```

If CI fails, inspect logs (`gh run view "$RUN_ID" --log-failed`), fix the issue, commit, push, and re-verify before requesting review.

## 5. Run a Fresh Independent Code Review (Round N, max 3 rounds)

The reviewer must be a **fresh, read-only subagent** with zero memory of writing the code and **no write/shell tools**.

1. Refresh `origin/main`, ensure the scratch directory exists, and export the PR diff:
   ```bash
   git fetch origin main
   mkdir -p "<Artifact Directory Path>/scratch"
   git diff origin/main...HEAD > "<Artifact Directory Path>/scratch/pr_${PR_NUM}_round_${N}.diff"
   ```
2. If not already defined in this conversation, define a read-only `pr_reviewer` subagent via `define_subagent` with `enable_write_tools: false` and instructions to act as a strict senior code reviewer.
3. Invoke a **new** `pr_reviewer` subagent via `invoke_subagent` with `Model: "inherit"` (never reuse an earlier reviewer conversation). Provide:
   - The PR number, title, and stated goal.
   - The list of changed files and the path to the saved diff (or inline diff).
   - The repository review checklist:
     1. **Correctness & Edge Cases:** Bugs, race conditions, null/empty states, date/time or timezone bugs.
     2. **Security & Privacy:** No committed secrets/passwords, no analytics/cookies/external CDNs/fonts, XSS/escaping safety, `firestore.rules` integrity, €0 Spark-plan compliance.
     3. **Bilingual FI/EN & All-Ages UX:** Both `fi` and `en` keys present and accurate in `public/i18n.js`; clear mobile/all-ages ergonomics (no unintended auto-opening native selects, clear labels/touch targets).
     4. **Tests & CI:** Adequate test coverage, no regressions, GitHub Actions workflows remain SHA-256-compatible (no `actions/checkout@v4`).
     5. **README Constraint:** `README.md` stays strictly end-user-facing (no setup/developer instructions).
   - Require the reviewer to read the diff and relevant surrounding files in full, then return:
     - `VERDICT: APPROVE` or `VERDICT: CHANGES_REQUESTED`
     - A concise summary
     - Numbered findings tagged `[BLOCKING]` or `[NIT]` with `file:line`, explanation, and concrete fix (or `No issues found.`).
4. **Post the review on GitHub** verbatim as a PR comment using a **single-quoted heredoc** (never double quotes, so backticks and `$(...)` in review text cannot trigger shell expansion):
   ```bash
   gh pr comment "$PR_NUM" --body-file - <<'EOF'
   ## Independent Code Review — Round N

   ...reviewer output verbatim...
   EOF
   ```

## 6. Fix Findings & Re-Review (If Needed)

If the verdict is `CHANGES_REQUESTED` or any `[BLOCKING]` finding exists:

1. Fix every `[BLOCKING]` finding (and any small `[NIT]` that clearly improves quality without scope creep). If a finding is genuinely a false positive, explain clearly why with code evidence.
2. Run `npm test` locally and confirm all tests pass.
3. Commit and push the fixes to the same PR branch.
4. Post a concise follow-up comment on the PR (`gh pr comment "$PR_NUM" --body-file - <<'EOF'`) mapping each finding to the fix commit.
5. Wait for `PR Checks` to pass on the new `HEAD` commit (same `gh run list --workflow=pr-checks.yml --commit "$(git rev-parse HEAD)"` + `gh run watch` pattern from Step 4).
6. Run Step 5 again with a **new fresh** `pr_reviewer` subagent (`Round N+1`).
7. **Loop cap:** Stop after **3 rounds**. If `[BLOCKING]` issues still remain after Round 3, do **not** merge — summarize the remaining disagreements and ask the user how to proceed.

## 7. Auto-Merge & Verify Live Deployment

Proceed **only** when both conditions hold on the latest PR head commit:
- `PR Checks` is green (`success`) for `$(git rev-parse HEAD)`, AND
- Latest independent Reviewer verdict is `APPROVE` with zero `[BLOCKING]` findings.

Then:

1. Squash-merge and delete the remote branch:
   ```bash
   gh pr merge "$PR_NUM" --squash --delete-branch
   ```
2. Sync local `main`:
   ```bash
   git checkout main
   git pull origin main
   ```
3. Watch the live Firebase Hosting deployment triggered for the new `main` merge commit:
   ```bash
   MAIN_SHA="$(git rev-parse HEAD)"
   DEPLOY_RUN_ID=""
   for _ in $(seq 1 12); do
     DEPLOY_RUN_ID="$(gh run list --workflow=firebase-hosting.yml --commit "$MAIN_SHA" --limit 1 --json databaseId --jq '.[0].databaseId // empty')"
     [ -n "$DEPLOY_RUN_ID" ] && break
     sleep 3
   done
   test -n "$DEPLOY_RUN_ID"
   gh run watch "$DEPLOY_RUN_ID" --exit-status
   ```
4. Report the merged PR link, review summary (rounds + fixes applied), and live deploy confirmation (`https://my-community-parking.web.app`) to the user.

> Note: If `firestore.rules` was modified in the PR, also complete the separate Firestore rules audit and deployment flow after merging so live rules never drift from `main`.
