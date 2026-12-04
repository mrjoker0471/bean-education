# BEAN Education 2031 — The Intelligence Layer for Lifelong Learning

**Status: committed strategic direction (owner directive, 2026-12-04). The full vision is being built during 2026–2027, not postponed to 2031.**

This document records the durable strategy so every future milestone has a stable, honest reference for what BEAN Education is building, in what order, and on what foundations. It deliberately describes future capabilities as future — nothing here claims that unshipped work exists. The living implementation ledger is `docs/milestone-ledger.json`; the roadmap is `docs/DEVELOPMENT_ROADMAP.md`.

---

## 1. The strategy in one sentence

BEAN Education is becoming **the intelligence layer for lifelong learning**: an explainable, evidence-first system that connects curriculum, real learning evidence, demonstrated knowledge, gaps and next steps for every learner — and, on that same foundation, honest intelligence for teachers, institutions, researchers and employers.

## 2. What already exists (the built foundation, verified in the ledger)

- **Phase 3B — Personal Learning Intelligence**: deterministic topic mastery (distinct answered questions, latest answer wins, five-question threshold), diagnostics, day planner, spaced-revision ladder, evidence-only mistake ledger, explainable next-best actions; fail-closed ownership for guests and claimed students.
- **RIISHE — Personal Learning Intelligence**: document ingestion/OCR, AI-generated vs document-derived provenance, tutor and deep research with verified-source discipline, interactive studio (studio activity never inflates mastery), learning-history digest.
- **Exam curriculum catalogue**: government-exam syllabus tree with provenance (VERIFIED/PARTIAL/UNVERIFIED honesty), PYQ curation with human-only verification.
- **Academic curriculum catalogue (ACADEMIC-CATALOG-1)**: courses → semesters → papers → units → topics with a curator-verified question bank, official-paper timing, and PRIVATE/ORG/PUBLIC visibility rules.
- **Classroom & institution intelligence (CI-1..CI-7)**: consent-gated classroom evidence, teacher longitudinal intelligence, admin trust review — private data never leaves owner scope.
- **Ops, publication and governance**: S3-remote backup/restore drills, GitHub App publication identity, API surface governance, milestone ledger + completion gate.
- **LEARNING-INTELLIGENCE-FOUNDATION-1 (this milestone)**: the Learning Intelligence Graph — domain-qualified graph over both catalogues, evidence-based learner state, coverage aggregation with evidence-weighted math, deterministic next steps, the Knowledge Map experience, and `AcademicTopicMastery` for the academic domain.

## 3. The connected long-term capabilities (in build order, each dependent on the ones above it)

1. **Learning Intelligence Graph** *(foundation shipped — this milestone)* — the explainable relationship between curriculum, evidence, knowledge and next steps. Everything below extends this graph; nothing replaces it.
2. **Learning Digital Twin** — a reproducible, versioned learner state derived from the graph: deterministic computation semantics, stable node identity, safe recomputation, explicit unknowns. The twin measures recorded evidence only; it never predicts intelligence, personality or worth.
3. **Proof-of-Mastery and Proof of Ability** — verifiable, privacy-preserving statements ("this learner can do X, here is the evidence") grounded in the mastery tables and attempt history; portable formats; no inflated claims; small-sample honesty carried through.
4. **RIISHE Personal Learning Intelligence (deepening)** — document learning joined to curriculum concepts through explicit, verified mappings only (free-text document labels stay unmapped until a human or curator asserts equivalence).
5. **Simulation Universe** — scenario-based practice and assessment rendered on the same evidence model, expanding what can be demonstrated (not what is assumed).
6. **Teacher Intelligence Studio** — classroom-facing views over the same graph: where a class's evidence is thin, which concepts need re-teaching — always consent-gated, aggregate-first, never a surveillance surface.
7. **BEAN FuturePath** — learner-goal trajectories (current graph state → target) with honest gaps and realistic sequencing; preferences stay learner-stated, never inferred.
8. **Institution Intelligence** — org-scoped aggregates over the graph with membership authorization; cohort coverage and outcomes without exposing any individual's private graph.
9. **BEAN Anywhere** — the graph and practice experiences on low-bandwidth and offline-first paths, keeping the same honesty semantics.
10. **Portable Learning Passport** — the learner-owned export of mastery, credentials and evidence history (privacy export → verifiable portable format), under the learner's control end-to-end.
11. **Education Research Intelligence** — privacy-preserving, consent-based research slices over the graph for the education community (aggregate patterns, never individual surveillance).
12. **Coordinated AI education workforce** — the specialist-agent fleet operating on the same governed data contracts, extending reach without inventing facts.

**Sequencing principle**: no capability is built on claimed data. Proof-of-Mastery needs the twin; the twin needs the graph; the graph needs real evidence — which is why this milestone came first.

## 4. Non-negotiable principles (carried from the product's existing doctrine)

- Evidence over appearance: distinct answered questions are the evidence unit; small samples stay INSUFFICIENT_EVIDENCE; no row means NOT_ASSESSED; nothing turns weak evidence into impressive percentages.
- Explainability over authority: every state and recommendation carries its reason; parents aggregate with evidence-weighted math, never averaged labels.
- Separation of concerns: curriculum coverage ≠ learning activity ≠ assessment evidence ≠ mastery state ≠ evidence quantity ≠ recommendation priority — six different things, kept visibly different.
- Ownership and privacy: guest-bearer + claim, fail-closed authorization, export and deletion for every learner-owned record, private stays private.
- No unsupported edges, no invented equivalences, no LLM-set scores, no client-trusted numbers.
- The system measures recorded learning evidence — never a person's worth or potential.

## 5. How progress is recorded

Every milestone continues to follow the permanent publication discipline (`docs/MILESTONE-LEDGER.md`): one branch, one PR, one acceptance gate, append-only ledger entries, verified SHAs, CI green before COMPLETE, owner-controlled merges. Strategy documents record direction; the ledger records reality.
