# SIMULATION-UNIVERSE-1 — browser acceptance evidence

Recorded 2026-12-06 in this interaction, against the production standalone build
(`next build` exit 0) served locally from the milestone worktree on a disposable
seeded database (`db/su1-browser.db` — full catalogue seed: 1992 topics, 9487
verified questions; clearly-labelled disposable acceptance data, no production
service touched). Zero console errors and zero page errors across the entire
walkthrough (`agent-browser console` / `agent-browser errors` empty).

Screenshots live in `docs/screenshots/simulation-universe-1/` (desktop 1440×900
and mobile 390×844). The flows below are the golden path, exercised through the
real UI against the real server — no mocks, no seeded runs (history is recorded
through the UI itself).

## Desktop (1440×900)

1. `01-hub-desktop.png` — the `#/simulations` hub: primary-nav "Simulations"
   entry present between Learning and Classes; three discovery cards with
   difficulty, estimated minutes, decision counts and resolved curriculum
   alignment chips ("Physics: Everyday Concepts", "Ecology, Biodiversity &
   Conservation", "Data Interpretation" — all resolved against the real
   catalogue); the verbatim semantics disclosure card; honest "No runs yet"
   empty state.
2. `02-detail-desktop.png` — scenario detail: objectives, the transparent rubric
   (all five criteria with descriptions shown BEFORE starting), provenance
   label, alignment chips, Begin/Resume CTA.
3. `03-runner-decision1.png` — runner with decision 1/5, progress rail,
   option cards, Commit disabled until a choice is selected.
4. `04-option-selected.png` → `05-feedback-reveal.png` — commitment-gated
   reveal: after Commit, the chosen option's consequence + rubric feedback
   appear (before commitment no tier/feedback/consequence exists anywhere in
   the payload — verified by the route tests and visible here as the reveal
   appearing only after commit).
5. `06`–`09-feedback-d2..d5.png` — decisions 2–5 committed (safety, analysis,
   honesty, reporting), each revealing only the chosen option's rubric.
6. `10-ready-to-submit.png` — "Every decision is recorded" state.
7. `11-outcome-review-desktop.png` + `11b-outcome-review-full.png` — the
   completion review: honest decision-quality label, tier-count chips
   (Model 5 / Acceptable 0 / Poor 0 / Skipped 0), the by-criterion table
   (Observation 2, Safety 1, Cause analysis 1, Judgement & honesty 3, Clear
   reporting 3 — matching the definition exactly), per-decision accordion with
   the model-band reference, the verbatim non-mastery note (verified rendered
   via DOM check), and "Where this goes next".
8. `12-review-accordion-open.png` — accordion expanded showing the chosen
   option, feedback, consequence and model reference.
9. `13-route-back-topic-view.png` — the route-back: clicking "Practise
   Physics: Everyday Concepts" navigates to the real existing topic view
   (`#/topic/to_tnpsc-group-1_prelims_gs_science_physics-everyday`) with its
   practice/diagnostic entry points.
10. `14-history-completed.png` — run history shows the completed run with a
    Review-outcome action.

## Lifecycle honesty (desktop)

- `15-history-in-progress-resume.png` — a second scenario run left mid-way
  shows "In progress" with a Resume action.
- `16-resume-decision2.png` — after leaving and returning (full page reload),
  the run resumes exactly at decision 2/5 with 1/5 on the progress rail —
  save/resume verified across reload.
- `17-abandon-dialog.png` — the two-step abandon confirmation.
- `18-history-abandoned-badge.png` — the run marked Abandoned in history.

## Mobile (390×844)

19–27: the same golden path on the mobile viewport — hub (`19`), detail
(`20`), runner (`21`), commit-gated feedback (`22`, `25`), decision 5
(`24`), submit (`26`) and the full outcome review (`27`, DOM-verified for the
non-mastery note and the decision-quality label). Single-column responsive
layout, ≥44px touch targets throughout; sticky-header scroll behaviour
exercised (scrollintoview used where the sticky header overlapped).

## What this evidence proves

- The vertical slice is genuinely usable end-to-end: discover → understand the
  criteria → begin → decide → see contextual consequences and rubric feedback →
  resume across reloads → abandon explicitly → submit → review an honest
  server-computed outcome → route back into the existing practice experience.
- Assessment is server-authoritative and the rubric is transparent: criteria
  shown before starting; feedback appears only for the committed option.
- The outcome never claims mastery; it names what remains unproven and routes
  the learner to the instruments that can establish it.

## Session-operations note (honest recording)

Two operational facts surfaced during acceptance, both environmental and
resolved without product-code changes: (1) the sandbox's dev-server on the
daemon-managed tree was OOM-killed by the 4 GB cgroup during cold route
compilation, so acceptance ran against the production standalone build; (2)
starting the standalone server with `HOSTNAME=0.0.0.0` made the CSRF
same-origin comparison reject same-origin POSTs (the origin host is compared
against the server-side URL host) — starting with `HOSTNAME=localhost`
restored the documented behaviour. The CSRF guard itself behaved exactly as
specified in both cases (cross-origin and host-mismatched mutations are
rejected; same-origin mutations pass).
