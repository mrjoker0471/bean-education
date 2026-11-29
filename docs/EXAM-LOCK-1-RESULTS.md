# EXAM-LOCK-1 — Locked Topic Practice & Intelligent Timer — Results

**Branch:** `feat/bean-education-exam-lock-1`
**Base:** `origin/main` at `4ca00615736a3bc3040445d2ba8a9e1759ecdfd6` (verified fresh before implementation; unchanged as this milestone's base)
**Status:** COMPLETE — merged into `main` via PR #58 (merge commit `0c154f690ac70d191d855e990d54f2ce9c99719e`, merged 2026-11-29T03:11:27Z; CI runs #364/#365 on the feature head and #366 on the merge commit all SUCCESS). Publication record in section 6; the implementation-time evidence below is preserved as recorded.

## 1. What was delivered

Students can now study a topic (visibility unchanged), enter a **locked** topic-specific
test after choosing a duration, receive **server-authoritative scoring**, and see the
original topic context restored in results, explanations and revision — completing the
LEARN → LOCK → TEST → SCORE → REVISE flow.

### Lock mode (topic identity hidden during the active attempt)

- The stored attempt title (resume key) is untouched; the **active-runner payload**
  carries a neutral `Topic Practice Test` title, and per-question topic labels are
  stripped server-side (`/api/attempts/[id]` GET, via `src/lib/exam-lock.ts` helpers).
- The runner additionally refuses to render topic labels for locked attempts, and shows
  explicit badges: **"Topic hidden until submission"** and **"Custom practice timing · N min"**.
- Masking is scoped exactly to BANK topic-practice attempts while `IN_PROGRESS`.
  Riishe document tests, official templates and subject/mixed/revision tests keep
  their existing runner labels (verified by test).
- Topic context is restored after submission by the existing result route (title,
  per-question labels, per-topic breakdown, revision links).

### Topic-practice timers (custom practice timing)

- Mandatory duration-selection step before every topic start:
  - inline preset picker in the topic workspace (`topic-view.tsx`),
  - shared `TopicDurationDialog` for exam flows — topic picker chips, syllabus tree,
    Intelligence tab, and the result-page retake flow.
- Presets: **30 / 60 / 90 / 120 minutes**. No default is pre-selected; Start stays
  disabled until a preset is chosen.
- Server-side validation in `/api/tests/start`: `durationMin` must be present for
  topic starts and must be one of the four presets; arbitrary/modified values are
  rejected with 400. Topic starts with no duration are rejected. `durationMin`
  sent for any official scope (template/subject/exam/revision) is rejected outright.
- The chosen duration is persisted in the attempt's **existing `configJson` snapshot**
  labelled `timingMode: "CUSTOM_TOPIC_PRACTICE"` — **no database migration needed**.
- Server-generated `endsAt` remains the only timing authority; autosave, timeout
  auto-submission and idempotent submission are unchanged.
- Resumed attempts retain their ORIGINAL selected duration: resumability is judged by
  the attempt's own stored config, and an in-flight attempt is resumed regardless of
  the newly chosen duration.

### Official exam mode preserved (critical boundary)

- Full examinations, templates, subject/mixed/revision tests keep their authoritative
  pattern: official duration, official question count, official positive marks,
  official negative marking. The custom timer **cannot** be applied to them.
- Riishe-generated document tests and Interactive Learning Studio activities are untouched.
- PYQ verification restrictions untouched (practice still draws only from
  VERIFIED/ORIGINAL rows — the `SELECTABLE_QUESTION` gate is unchanged).

## 2. Files changed (11)

| File | Change |
|---|---|
| `src/lib/exam-lock.ts` | NEW — shared constants + pure masking/validation helpers |
| `src/app/api/tests/start/route.ts` | duration gate, topic config labelling, resume-by-stored-config |
| `src/app/api/attempts/[id]/route.ts` | active-attempt title masking + topic-label stripping |
| `src/lib/types.ts` | optional `timingMode` on attempt state/result config types |
| `src/lib/api.ts` | `startTest` accepts `durationMin` (topic only) |
| `src/components/bean/topic-duration-dialog.tsx` | NEW — duration-selection dialog |
| `src/components/bean/views/topic-view.tsx` | inline duration-selection step |
| `src/components/bean/views/exam-view.tsx` | topic starts route through the dialog (picker, tree, Intelligence) |
| `src/components/bean/views/test-runner-view.tsx` | locked badges; topic badge suppressed when locked |
| `src/components/bean/views/result-view.tsx` | custom-timing label on results; retake through the dialog |
| `tests/unit/exam-lock.test.ts` | NEW — 26 targeted tests (section 7 of the milestone spec) |

No Prisma schema/migration changes. No changes to homepage, branding, BEAN Teach,
institution/career modules, Riishe architecture, or any privacy/auth/scoring safeguard.

## 3. Test evidence (actual outputs)

### New targeted tests — `tests/unit/exam-lock.test.ts` (26 tests, 166 assertions)

```
26 pass
0 fail
Ran 26 tests across 1 file.
```

Coverage mapped to the milestone spec:

| Required case | Test(s) |
|---|---|
| 1. 30-min topic test | `accepts a 30-minute topic test…` — config durationMin=30, endsAt=startedAt+30 min |
| 2. 60-min topic test | same pattern, durationMin=60 |
| 3. 90-min topic test | same pattern, durationMin=90 |
| 4. 120-min topic test | same pattern, durationMin=120 |
| 5. Invalid duration rejection | 45 min, 0, −30, 30.5, `"60"`, missing → 400 |
| 6. Resume retains original duration | live 30-min attempt resumed despite 90-min request, config untouched; expired 30-min attempt abandoned before a fresh 120-min attempt |
| 7. Official full exam timing unaffected | mixed practice keeps stage-pattern pace (no timingMode); template config byte-for-byte preserved; durationMin for exam/template/subject scopes → 400 |
| 8. Official marking scheme unaffected | topic custom config keeps pattern marks (+5/−1); template marks byte-for-byte |
| 9. Topic name hidden during active attempt | runner payload title = `Topic Practice Test`, per-question topicName stripped; stored title intact; non-topic attempts NOT masked |
| 10. Topic context restored after submission | result title contains topic name, per-question labels and per-topic breakdown restored |
| 11. Unauthorized access refused | state/submit/autosave/result with foreign guestId → 404 ×4, zero writes |
| 12. Timeout & autosave preserved | autosave merges valid answers, drops foreign ids and out-of-range indexes; GET past endsAt+grace auto-submits TIMED_OUT; manual submit inside window = SUBMITTED; duplicate = idempotent; manual submit past window = TIMED_OUT with honest time clamp |

### Full regression suite (CI parity: `bun test --isolate`)

```
1935 pass
0 fail
12098 expect() calls
Ran 1935 tests across 143 files. [92.29s]
```

All pre-existing tests (including the Phase 2A/2B engine, ownership, safeguard-alignment
and Phase 3B learning suites) pass unchanged.

## 4. TypeScript, lint, production build

```
bun x tsc --noEmit   → exit 0 (no errors)
bun run lint         → exit 0 (no problems)
bun run build        → ✓ Compiled successfully; standalone server boots; /api/healthz → 200
```

All three were executed in an isolated CI-parity checkout of this milestone's commit
(fresh `bun install --frozen-lockfile`, `prisma generate`, `prisma db push`), mirroring
the repository's CI quality job.

## 5. Browser verification (production standalone build, seeded verification fixture)

Environment: the sandbox development database contains no exam catalogue data, so a
throwaway verification fixture (1 exam / 1 stage / 1 subject / 1 unit / 1 topic
"Kinematics" / 10 original questions) was loaded into an **isolated** database outside
the repository. Screenshots: `docs/screenshots/exam-lock-1/`.

### Desktop (1366×900)

- Exam → Practice Exam → topic chip opens **"Choose your practice duration"** with the
  four presets, none pre-selected, Start disabled until chosen
  (`desktop-topic-duration-step.png`).
- Chosen 90 min → runner shows neutral title **"Topic Practice Test"**,
  **"Topic hidden until submission"**, **"Custom practice timing · 90 min"**, live timer
  89:58, official marking badges (10 questions · 5 marks/question · −1/wrong) —
  full-page text scan confirms **zero occurrences of "Kinematics"** while active.
- Autosave indicator appears after answering ("Answers saved").
- Submit → result reveals **"Kinematics — Topic Practice"**, **"Custom practice timing ·
  90 min — not the official exam time"**, Per-topic breakdown with Kinematics, and
  server-authoritative scoring **3/50** (1 correct ×5 − 2 wrong ×1) matching the answers
  given (`desktop-result-reveal.png`).
- Refresh mid-attempt → same attempt resumes: answer restored ("Answered 1/10"), timer
  continues from the server clock (29:52 → 29:49), duration retained
  (`desktop-runner-resumed.png`).

### Mobile (390×844)

- No horizontal overflow on home, topic, runner and result views
  (`window.innerWidth 390; scrollWidth ≤ clientWidth` on every checked view).
- Duration dialog renders correctly (`mobile-duration-dialog.png`); a start request with
  120 min while a live 30-min attempt exists correctly **resumed the original 30-min
  attempt** (original duration retained per spec), then a fresh 60-min attempt ran
  end-to-end: locked runner (`mobile-runner-locked.png`) → submit → result reveals
  topic + **"Custom practice timing · 60 min — not the official exam time"**
  (`mobile-result-60min.png`).
- A too-long timing badge that overflowed the mobile result view was found during this
  pass and fixed (`max-w-full whitespace-normal` wrap); re-verified overflow-free.

## 6. Publication

### 6.1 Record at implementation time (preserved verbatim)

Publication was blocked by sandbox credentials during the implementation session —
recorded verbatim during the attempt:

```
$ git push origin feat/bean-education-exam-lock-1
fatal: could not read Username for 'https://github.com': No such device or address
```

- No credential helper configured; no `GITHUB_TOKEN`/`GH_TOKEN` in the environment.
- No `ssh` binary in the sandbox (the `git@github.com:` remote cannot be used).
- `gh` CLI is not installed (PR cannot be opened).

The milestone commit was fully verified locally and packaged as a complete-history git
bundle for one-command publication from any authenticated machine:

```
# bundle: /home/z/exam-lock-feature.bundle (same content as /tmp/exam-lock-feature.bundle)
git clone /home/z/exam-lock-feature.bundle exam-lock && cd exam-lock
git push origin feat/bean-education-exam-lock-1:refs/heads/feat/bean-education-exam-lock-1
```

### 6.2 Verified publication record (2026-11-29, EXAM-CONTENT-1 reconciliation session)

The bundle from §6.1 was recovered and byte-verified (`git bundle verify` — complete
history; both copies identical, 67,343,417 bytes). Publication then completed through
GitHub's OAuth device authorization flow (owner-authorized; token held only in a
protected session file, never printed). All values below are GitHub-verified —
not assumed:

- **Push:** normal (non-force) push created the new remote branch; `git ls-remote`
  verified `feat/bean-education-exam-lock-1` = `3228b32334e1f6532a48edb6b3e51ffa30cc4366`
  (original commit SHA preserved bit-for-bit) and `main` still `4ca0061…`.
  Earliest GitHub-server-side evidence of the pushed SHA: CI run #364
  (created 2026-11-29T03:10:47Z, event `push`).
- **PR:** [#58](https://github.com/mrjoker0471/bean-education/pull/58), base `main`,
  head `feat/bean-education-exam-lock-1`, all 21 changed files verified via the API.
- **CI (all SUCCESS, run IDs verified via authenticated REST):**
  - run #364 (id 46219163554) — push event on feature head `3228b32`
  - run #365 (id 46219185906) — pull_request event for PR #58 on head `3228b32`
  - run #366 (id 46219218893) — push event on `main` at the merge commit `0c154f69`
- **Merge:** PR #58 merged 2026-11-29T03:11:27Z; merge commit
  `0c154f690ac70d191d855e990d54f2ce9c99719e` = live `origin/main`, proven an ancestor
  of `main` by `git merge-base --is-ancestor`.
- **Scope of publication:** the checks in sections 3–5 were executed during the
  implementation session only; they were NOT re-executed during publication. The
  publication session verified recovery, bundle integrity, remote state, push, PR
  contents, CI conclusions and merge ancestry — nothing more.

Per the milestone ledger rules, the `exam-lock-1` ledger entry was recorded at
publication/merge time (after `git ls-remote` and PR verification), not before.

## 7. Remaining limitations

- The browser verification used a minimal verification fixture (one exam/topic); the
  flow was exercised end-to-end but not against a full production catalogue.
- Exam-content authoring is unchanged: topics without 4+ verified questions still
  cannot start a test (409 path preserved and covered by existing behaviour).
- The repository's configured SQLite database contained no catalogue/content rows in
  the implementation environment, so the shipped seed catalogue was not exercised in
  browser verification of this milestone (see `docs/EXAM-CONTENT-COVERAGE-1.md` for
  the measured baseline).
