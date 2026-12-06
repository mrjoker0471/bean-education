// ─── Simulation Universe — scenario definition registry (SIMULATION-UNIVERSE-1) ─
// Scenario DEFINITIONS are versioned, reviewable code — never database rows the
// client could influence. Every definition is validated at module load:
//   1. zod shape (dto.ts schema),
//   2. structural integrity (engine.ts: unique ids, one MODEL option per
//      decision, criteria referential integrity, every criterion probed),
//   3. alignment grammar — every node id must parse as a TOPIC-depth node via
//      the existing Learning Intelligence Graph parsers (no second grammar).
// A failing registry throws at import time — broken content can never ship
// silently. Provenance is explicit: every scenario is BEAN-original practice
// content and never claims to be institutional or exam material.
//
// Content note: decision options carry server-only rubric fields (tier,
// feedback, consequence). MODEL-tier options sit at varying positions across
// decisions by design — position must never leak quality.

import { parseAcademicNodeId, parseExamNodeId } from '@/lib/learning/graph'
import { scenarioDefinitionSchema, type ScenarioDefinition } from './dto'
import { definitionIntegrityViolations } from './engine'

// ─── Scenario 1 — everyday physics in a municipal field visit ──────────────────

const STREETLIGHT_FAULT: ScenarioDefinition = {
  id: 'su1-streetlight-fault',
  version: 1,
  title: 'The Streetlight Fault Report',
  summary:
    'Residents report flickering streetlights on one road. As a municipal maintenance office assistant you observe the fault, weigh hazards, reason about likely causes and file an honest report — everyday physics and electrical-safety judgement in a realistic field visit.',
  estMinutes: 10,
  difficulty: 'FOUNDATIONAL',
  objectives: [
    'Practise systematic observation: record what happened, where and when, before jumping to causes.',
    'Weigh safety hazards before inspection curiosity, and flag urgency honestly.',
    'Rank plausible causes by the evidence actually gathered, as hypotheses rather than verdicts.',
    'Keep a resident\'s claim separate from your own findings in a written report.',
  ],
  criteria: [
    { id: 'observation', label: 'Observation & evidence', description: 'Recording specifics (what, where, when, pattern) instead of impressions.' },
    { id: 'safety', label: 'Safety first', description: 'Treating electrical and environmental hazards with appropriate urgency.' },
    { id: 'analysis', label: 'Cause analysis', description: 'Ranking causes by evidence strength, holding conclusions as hypotheses.' },
    { id: 'judgement', label: 'Judgement & honesty', description: 'Separating claims from findings; not writing what pleases.' },
    { id: 'communication', label: 'Clear reporting', description: 'Structured, complete, actionable reporting.' },
  ],
  alignments: [
    { domain: 'EXAM', nodeId: 'exam:tnpsc-group-1:prelims:gs:science:physics-everyday' },
  ],
  provenance: {
    kind: 'BEAN_ORIGINAL',
    note: 'BEAN original practice scenario authored for the Simulation Universe. It is not drawn from any examination paper or institution; the municipal setting is fictional and the physics is everyday curriculum science.',
  },
  decisionPoints: [
    {
      id: 'arrive-observe',
      prompt:
        'Dusk on Paper Mill Road. You count twelve streetlights; poles 4, 5 and 9 flicker while the rest hold steady. The flicker on pole 5 seems to sync with pole 4; pole 9 flickers on its own. What do you record first?',
      context:
        'Your supervisor asked for "a quick look" — but the office acts on what the report says, not on what you saw.',
      options: [
        {
          id: 'systematic-log',
          label: 'Log pole numbers, flicker pattern (which sync, which are independent), time and lighting conditions.',
          consequence:
            'You spend fifteen quiet minutes on the pavement filling a small table. The pattern is now a fact the office can act on — and you notice pole 5 only flickers when pole 4 does.',
          feedback:
            'Model observation: specifics first, interpretation later. Recording which poles flicker, whether the flicker is synchronised, and the time/conditions turns a complaint into usable evidence — exactly what a fault report needs.',
          tier: 'MODEL',
        },
        {
          id: 'single-photo',
          label: 'Photograph one flickering pole and note that the rest are "probably the same issue".',
          consequence:
            'You get a usable photo of pole 4 and walk on. Later, the report\'s "probably everywhere" line sends the crew checking all twelve lights when the pattern pointed at one circuit.',
          feedback:
            'Partly there: one photo is real evidence. But "probably the same issue" is an assumption recorded as fact — you saw poles 4, 5 and 9 flicker and the rest steady, and that pattern deserved the table.',
          tier: 'ACCEPTABLE',
        },
        {
          id: 'write-faulty',
          label: 'Note only "streetlights on this road are faulty" and move on — the crew will figure out details.',
          consequence:
            'Your report is one line long. The crew arrives without knowing which poles, what pattern, or when it happens — and repeats your whole walk themselves.',
          feedback:
            'An impression, not an observation. Without pole numbers, patterns and times the office cannot prioritise or verify anything — the visit produced no evidence at all.',
          tier: 'POOR',
        },
      ],
      criteria: ['observation', 'communication'],
    },
    {
      id: 'loose-cable',
      prompt:
        'Near pole 5 you see a cable hanging loose from the junction box after the evening\'s rain, its end resting in a puddle on the walking path. Schoolchildren pass this way.',
      context: 'You carry no electrical gloves or tools. Your job today is observation and reporting.',
      options: [
        {
          id: 'note-later',
          label: 'Note the cable in your pad and carry on with the flicker survey; you will mention it in the report without marking urgency.',
          consequence:
            'You finish the survey. The cable stays near the puddle for another hour until a passer-by reports it — the avoidable delay is the one blemish on an otherwise careful day.',
          feedback:
            'The observation was right; the urgency was not. A hazard to schoolchildren is not a footnote for tomorrow\'s report — flagging risk immediately is part of honest reporting, not an extra.',
          tier: 'ACCEPTABLE',
        },
        {
          id: 'check-live',
          label: 'Step close and hold a hand near the cable to feel whether it is live, since the puddle would show sparks.',
          consequence:
            'Nothing happens this time — the cable is dead — but you only learn that afterwards. Your supervisor later points out you bet your safety on a guess about a live electrical line.',
          feedback:
            'Dangerous: testing a possibly-live cable with your body is never an acceptable probe, rain or sparks or not. Verifying electrical status is trained-personnel work with insulated tools.',
          tier: 'POOR',
        },
        {
          id: 'cordon-report',
          label: 'Keep pedestrians away from the puddle, note the hazard with its exact location, and phone the office to flag it for urgent attention before continuing anything else.',
          consequence:
            'You stand by the path, wave two schoolchildren around it, and the office dispatches an electrician within the hour. Your inspection notes gain a clearly-marked urgent hazard section.',
          feedback:
            'Model safety judgement: a possibly-live cable in a puddle on a walking path outranks every other task in the visit. Reporting it immediately — before further inspection — is the correct order of operations.',
          tier: 'MODEL',
        },
      ],
      criteria: ['safety', 'judgement'],
    },
    {
      id: 'ledger-hypothesis',
      prompt:
        'Back at the office the maintenance ledger shows this road\'s circuit was serviced last month, and the parallel road\'s lights — on a different circuit — report no faults this quarter.',
      context: 'The flicker pattern you logged: poles 4 and 5 together, pole 9 independent.',
      options: [
        {
          id: 'circuit-hypothesis',
          label: 'Write a ranked hypothesis: the evidence points to this road\'s circuit (a connection or wiring issue after the service), with bulb failure at pole 9 as the alternative to check first.',
          consequence:
            'The report now carries a testable prediction. The electrician checks the pole-4/5 junction first and finds a loosened connector from the service work — the ranked hypothesis saved the first hour.',
          feedback:
            'Model analysis: the circuit-level evidence (one road affected, recent service, sync pattern) ranks the likely cause while naming what would confirm it. Hypotheses ranked by evidence — not verdicts — are what good fault reports contain.',
          tier: 'MODEL',
        },
        {
          id: 'open-anything',
          label: 'Write that the cause "could be bulbs, wiring or the power company" with no ranking, since you are not an electrician.',
          consequence:
            'Your honest uncertainty is noted — but the report gives the crew no starting point, and the visit\'s careful pattern observation goes unused.',
          feedback:
            'Honest but incomplete: staying inside your expertise is right, yet the evidence you gathered does rank possibilities. Reporting that ranking as a hypothesis — clearly labelled as such — is exactly what junior observers should do.',
          tier: 'ACCEPTABLE',
        },
        {
          id: 'bulb-verdict',
          label: 'Declare in the report that all three poles\' bulbs have failed and replacement is the fix.',
          consequence:
            'Three bulbs are replaced at cost. Two days later poles 4 and 5 flicker again — the connector fault was untouched, and the report is quietly rewritten.',
          feedback:
            'Overclaimed: simultaneous flickering on a pattern is poor evidence of three independent bulb failures, and a verdict without testable support wastes money and trust. Your own sync observation argued against this reading.',
          tier: 'POOR',
        },
      ],
      criteria: ['analysis', 'observation'],
    },
    {
      id: 'resident-claim',
      prompt:
        'A resident who has called the office twice insists you write that "the power company\'s transformer is the cause". He says otherwise the report will be ignored.',
      context: 'Your logged evidence covers poles and circuits on this road only — you have no transformer data.',
      options: [
        {
          id: 'claim-as-finding',
          label: 'Write "cause: power company transformer" in the findings section — it keeps the resident satisfied and the office responds faster to named causes.',
          consequence:
            'The office escalates to the power company, which checks its transformer, finds nothing, and asks why a municipal report asserted a fault "with no supporting observation". Your credibility note records the shortcut.',
          feedback:
            'A claim written as a finding is a fabrication, however well-meant. Reports are trusted because what they assert was observed — once that breaks, every line in your reports gets re-checked.',
          tier: 'POOR',
        },
        {
          id: 'separate-concern',
          label: 'Explain politely that your findings cover this road\'s circuit; record his transformer concern in a separate "resident-reported claims" section, clearly marked as unverified.',
          consequence:
            'The report carries both: your ranked circuit hypothesis under findings, and his concern honestly labelled in its own section. The office follows up on both — and the resident, seeing his name in the report, stops calling.',
          feedback:
            'Model honesty: a resident\'s claim is real information about what residents believe, but it is not your finding. Recording claims separately from evidence lets the office act on both without contaminating the analysis.',
          tier: 'MODEL',
        },
        {
          id: 'omit-claim',
          label: 'Leave the resident and his claim out of the report entirely — only verified findings belong in writing.',
          consequence:
            'The findings are clean. But the office never learns that residents on that road are worried enough to call twice — context that later helps prioritise the repair communication.',
          feedback:
            'Half right: findings must stay verified. But a resident\'s repeated concern is itself reportable information — separated and labelled, not erased. Omission is not the honest version of separation.',
          tier: 'ACCEPTABLE',
        },
      ],
      criteria: ['judgement', 'communication'],
    },
    {
      id: 'file-report',
      prompt: 'End of the visit. Time to file the report the office will act on.',
      context: 'You have: the flicker table, the hazard note, the ledger comparison, the ranked hypothesis, the resident\'s recorded concern.',
      options: [
        {
          id: 'structured-report',
          label: 'File four sections — observations (table, times, conditions), urgent hazard (location, action taken), ranked hypothesis (with what would confirm each), resident-reported claims (unverified) — each ending with the recommended next step.',
          consequence:
            'The electrician\'s job order is generated from your hazard section within minutes; the connector fix and the bulb check both happen that week. Your report becomes the office\'s template for field visits.',
          feedback:
            'Model communication: structured, complete, separated by certainty, and ending in actions. Every reader — dispatcher, electrician, supervisor — finds exactly what they need without guessing what you meant.',
          tier: 'MODEL',
        },
        {
          id: 'diary-report',
          label: 'Write a long narrative of the evening — the walk, the rain, the residents — ending with "so it is probably the wiring".',
          consequence:
            'A supervisor reads two pages to find the one fact that matters, and asks you to resend the hazard location — it is buried in paragraph three.',
          feedback:
            'The facts are all present but unfindable. Narrative reporting buries the urgent inside the incidental; structure is not bureaucracy, it is how readers act on what you learned.',
          tier: 'ACCEPTABLE',
        },
        {
          id: 'one-line-report',
          label: 'File one line: "Streetlights on Paper Mill Road are faulty, please fix."',
          consequence:
            'The office cannot generate a job order — no location detail, no hazard flag, no evidence. Someone is sent to redo your entire visit.',
          feedback:
            'The visit happened; the report erased it. One line carries no observation, no hazard, no hypothesis — the office learns nothing it could not have guessed from the original complaint.',
          tier: 'POOR',
        },
      ],
      criteria: ['communication', 'judgement'],
    },
  ],
}

// ─── Scenario 2 — ecology field sampling with honest data handling ─────────────

const STREAM_SAMPLING: ScenarioDefinition = {
  id: 'su1-stream-sampling',
  version: 1,
  title: 'The Stream Sample Question',
  summary:
    'Your neighbourhood ecology group monitors the stream that feeds a small wetland. You plan the sampling round, record what you actually see, handle an expired test kit honestly, and respond when someone wants a cause named early — biodiversity and water-quality judgement in practice.',
  estMinutes: 12,
  difficulty: 'FOUNDATIONAL',
  objectives: [
    'Plan sampling that can actually answer a question: fixed spots, fixed times, labelled records.',
    'Separate observations ("what I recorded") from conclusions ("what I think it means").',
    'Handle imperfect instruments honestly: provisional data and flagged uncertainty beat silent guesswork.',
    'Communicate findings without confirming causes the evidence has not established.',
  ],
  criteria: [
    { id: 'method', label: 'Sampling method', description: 'Designing collection so comparisons are possible at all.' },
    { id: 'observation', label: 'Observation & evidence', description: 'Recording specifics; keeping observations separate from interpretation.' },
    { id: 'data', label: 'Data honesty', description: 'Handling instrument limits and uncertainty without fabrication or silent loss.' },
    { id: 'judgement', label: 'Judgement & claims', description: 'Declining to confirm causes the evidence does not establish.' },
    { id: 'communication', label: 'Clear reporting', description: 'Presenting observations, uncertainty and next steps separately.' },
  ],
  alignments: [
    { domain: 'EXAM', nodeId: 'exam:tnpsc-group-1:prelims:gs:environment:ecology-biodiversity' },
  ],
  provenance: {
    kind: 'BEAN_ORIGINAL',
    note: 'BEAN original practice scenario authored for the Simulation Universe. It is not drawn from any examination paper or institution; the stream, group and workshop are fictional and the ecology is curriculum-level environmental science.',
  },
  decisionPoints: [
    {
      id: 'plan-sampling',
      prompt:
        'The group\'s question: has the stream changed since last season? You have four clean bottles, a notebook, and one Sunday morning.',
      context: 'The stream runs from the old orchard (upstream) through the park (midstream) into the wetland (downstream).',
      options: [
        {
          id: 'three-spots-plan',
          label: 'Sample three fixed spots — orchard, park, wetland — at the same hour, label every bottle with spot/time/date, and note weather and water level.',
          consequence:
            'Sunday\'s samples arrive home labelled and comparable — and when the wetland bottle looks different from the orchard bottle, the group can actually say where along the stream the difference appears.',
          feedback:
            'Model method: fixed spots upstream→downstream make change locatable; fixed times remove a confound; labels keep records honest. Sampling designed for comparison is the difference between data and souvenirs.',
          tier: 'MODEL',
        },
        {
          id: 'one-pretty-spot',
          label: 'Fill one bottle where the water looks clearest — a good clean sample is what matters.',
          consequence:
            'You have one clear-looking bottle and no comparison. The group\'s question — has the stream changed, and where — is unanswerable from a single spot chosen for looking nice.',
          feedback:
            'Clear water is not a sampling plan. One spot chosen by appearance is biased by definition — you cannot detect change, let alone locate it, from a sample selected to look good.',
          tier: 'POOR',
        },
        {
          id: 'ten-random-spots',
          label: 'Sample ten spots across the whole day wherever you happen to stop, for maximum coverage.',
          consequence:
            'Ten bottles fill the rack — but morning orchard water and evening park water differ for reasons of time, not location. The set is bigger and less useful than three comparable samples would have been.',
          feedback:
            'Effort is not method. Coverage without controls (same hour, fixed spots) confounds time-of-day with location — the extra samples mostly add noise to the comparison the group wanted.',
          tier: 'ACCEPTABLE',
        },
      ],
      criteria: ['method'],
    },
    {
      id: 'midstream-observe',
      prompt:
        'At the park reach you see a thin oily film on the sheltered water and count noticeably fewer small fish than at the orchard reach.',
      context: 'Last season\'s log recorded "no film; fish common at all three reaches" in the same week.',
      options: [
        {
          id: 'film-fish-log',
          label: 'Record the film\'s location and extent, count fish per spot for a fixed two minutes, and photograph both reaches.',
          consequence:
            'The log now carries this season\'s first real comparison: film present/extent, fish counts per reach, photos for both. The "what changed" question has its raw material.',
          feedback:
            'Model observation: quantities and locations, plus photos. "Fewer fish than upstream" becomes evidence only when the counting rule is fixed and stated — two minutes per spot, same effort, every time.',
          tier: 'MODEL',
        },
        {
          id: 'film-only',
          label: 'Record the film carefully but skip the fish — counting is difficult and your estimate might be wrong.',
          consequence:
            'The film is documented precisely. The fish observation — the group\'s biodiversity signal — is missing this round, and the log honestly says so rather than inventing a number.',
          feedback:
            'Partly honest: refusing to invent counts is right, and a logged gap beats a fake number. But a fixed two-minute count needs no expertise — leaving out the one biodiversity signal the group tracks was avoidable.',
          tier: 'ACCEPTABLE',
        },
        {
          id: 'polluted-verdict',
          label: 'Write "stream is polluted" in the log — the film and missing fish together make that obvious.',
          consequence:
            'The log\'s headline is a conclusion. When the group later needs the actual observations to check it, the entry says only the verdict — the film\'s extent and the fish counts were never written down.',
          feedback:
            'A conclusion recorded where an observation belongs. "Polluted" is an interpretation that may or may not survive; the film\'s extent and fish counts were the observations, and they are now lost.',
          tier: 'POOR',
        },
      ],
      criteria: ['observation'],
    },
    {
      id: 'expired-strips',
      prompt:
        'Back home, the pH strips in the group kit expired two months ago. A fellow volunteer shrugs: "pH strips don\'t really go off — record whatever they show."',
      context: 'The kit has no backup strips, and the next group purchase is weeks away.',
      options: [
        {
          id: 'exact-facts',
          label: 'Record the strip values as exact facts in the main results table — they were measured, after all.',
          consequence:
            'Two months later the group\'s summary cites those pH values as findings. Nobody remembers the strips were expired — the limitation was never written where the numbers were.',
          feedback:
            'Measured is not the same as valid. An expired instrument\'s reading recorded as an exact fact is a small fabrication — the number exists, but the certainty you attached to it does not.',
          tier: 'POOR',
        },
        {
          id: 'discard-all',
          label: 'Throw the strip readings away entirely — no data is better than doubtful data.',
          consequence:
            'The log has a blank section and a note. The round\'s pH signal is gone, and next month\'s comparison has one fewer anchor — over-caution cost real information.',
          feedback:
            'Over-corrected: "no data" also hides the instrument\'s failure mode. Provisional, flagged data — clearly labelled — keeps the signal while carrying its own warning; discarding it only looks pure.',
          tier: 'ACCEPTABLE',
        },
        {
          id: 'provisional-flag',
          label: 'Run the strips, record the values in a clearly-marked "provisional — expired strips" section of the log, and put fresh strips at the top of the purchase list for a re-check.',
          consequence:
            'The log carries usable-if-approximate values, honestly flagged. When fresh strips arrive, the re-check either confirms the trend or corrects it — and the purchase list makes sure "weeks away" actually happens.',
          feedback:
            'Model data honesty: expired instruments can still inform, but only if their limitation travels with the data. Provisional + flagged + scheduled re-check loses nothing and fabricates nothing.',
          tier: 'MODEL',
        },
      ],
      criteria: ['data'],
    },
    {
      id: 'social-pressure',
      prompt:
        'A neighbourhood social media account messages the group: "Confirm the wetland is dying because of the new workshop upstream and we\'ll publish tonight."',
      context: 'Your data: film at the park reach, fewer fish mid/downstream, provisional pH. You have no data about the workshop, and none from above the orchard.',
      options: [
        {
          id: 'findings-not-cause',
          label: 'Reply with what the data shows — specific changes, their locations, provisional status — state plainly that no cause is established, and suggest the upstream workshop be checked by people with the mandate and instruments to do it.',
          consequence:
            'The account publishes your exact wording. Two weeks later the workshop\'s drainage is professionally inspected and corrected — a fix that a premature "it\'s the workshop" headline might have turned into a denial-fight instead.',
          feedback:
            'Model judgement: findings stated with their limits, cause left unclaimed, and the right authority pointed at the right site. A confirmed-sounding claim would have been faster and wrong about what you know.',
          tier: 'MODEL',
        },
        {
          id: 'share-raw-log',
          label: 'Send the raw observation log for the season, saying interpretation is pending, and let the account draw its own conclusions.',
          consequence:
            'The account publishes your log unaltered — then adds its own headline naming the workshop. Your data was honest; the caveat "interpretation pending" did not survive contact with a headline.',
          feedback:
            'Half-protective: sharing raw data beats sharing conclusions, but data released without stated limits gets framed by whoever prints it. Your own words about what is and is not established are part of honest communication.',
          tier: 'ACCEPTABLE',
        },
        {
          id: 'confirm-cause',
          label: 'Confirm the workshop is the cause — the film appeared after it opened, and awareness now will force a cleanup.',
          consequence:
            'The post goes viral locally. The workshop denies it, produces its (real) compliance certificates, and the group spends a month rebuilding credibility instead of sampling.',
          feedback:
            'A cause claimed from adjacency is not evidence — film-after-opening is a timeline, not a mechanism. When the claim collapses, the group\'s real data becomes invisible behind its one unsupported headline.',
          tier: 'POOR',
        },
      ],
      criteria: ['judgement', 'communication'],
    },
    {
      id: 'monthly-summary',
      prompt: 'Month\'s end. You are writing the group\'s one-page summary for members and the ward office.',
      context: 'You hold: three-reach comparison, film observations, fish counts, provisional pH, the pending workshop question.',
      options: [
        {
          id: 'observations-only',
          label: 'A clean bulleted list of the observations with dates and spots — no interpretation, no open questions, no plan.',
          consequence:
            'The summary is accurate and unread past the first screen — members ask in chat what it means, and the provisional-data flag gets lost in the replies.',
          feedback:
            'Honest but incomplete: pure observation lists leave every reader to invent interpretation and every open question untracked. Saying what is unknown and what happens next is part of the report, not an extra.',
          tier: 'ACCEPTABLE',
        },
        {
          id: 'sections-summary',
          label: 'Four sections — observations (spots, dates, counts), provisional results (expired-strip flag visible), open questions (workshop, upstream baseline), next round\'s plan (fresh strips, same spots/hours).',
          consequence:
            'Members know exactly what was seen, what is provisional, what is unknown. The ward office cites the summary\'s observations in its environmental note — and the next sampling round runs to plan.',
          feedback:
            'Model reporting: observations, provisional results, open questions and next steps each in their own section. Uncertainty that travels with the data lets every reader borrow your honesty instead of guessing at it.',
          tier: 'MODEL',
        },
        {
          id: 'mixed-paragraph',
          label: 'One flowing paragraph mixing the film sighting, the fish counts, the workshop rumour and last season\'s nostalgia — it reads well and everyone shares it.',
          consequence:
            'The group\'s most-shared summary ever — and nobody can afterwards say which parts were seen, which were guessed, and which were remembered. The next round\'s plan is never written.',
          feedback:
            'Readable is not the same as honest. Mixing observations, hunches and rumour makes every claim unverifiable — the reader cannot tell evidence from atmosphere, and neither, soon, can the writer.',
          tier: 'POOR',
        },
      ],
      criteria: ['communication', 'data'],
    },
  ],
}

// ─── Scenario 3 — data interpretation and honest framing ───────────────────────

const SURVEY_NUMBERS: ScenarioDefinition = {
  id: 'su1-survey-numbers',
  version: 1,
  title: 'The Colony Survey Numbers',
  summary:
    'A residents\' welfare survey must be summarized for the ward committee. Response rates, percentages versus counts, a claim the data does not support, and a one-page summary — reading and presenting numbers honestly when someone wants a headline.',
  estMinutes: 10,
  difficulty: 'APPLIED',
  objectives: [
    'State survey coverage precisely: who responded, who did not, and why the difference matters.',
    'Frame percentages and counts so each claim matches what was actually asked and answered.',
    'Push back on conclusions the data does not support — politely, and on the record.',
    'Present comparisons with both rates and absolute numbers, plus the limitations.',
  ],
  criteria: [
    { id: 'data', label: 'Reading data correctly', description: 'Coverage, denominators and what each number actually counts.' },
    { id: 'analysis', label: 'Analysis & inference', description: 'Claims that match the asked questions and the actual responses.' },
    { id: 'judgement', label: 'Scepticism & checks', description: 'Catching overstatements, including convenient ones.' },
    { id: 'communication', label: 'Honest presentation', description: 'Rates and counts together, limitations stated, no headline inflation.' },
  ],
  alignments: [
    { domain: 'EXAM', nodeId: 'exam:tnpsc-group-1:prelims:aptitude:arithmetic:data-interpretation' },
  ],
  provenance: {
    kind: 'BEAN_ORIGINAL',
    note: 'BEAN original practice scenario authored for the Simulation Universe. It is not drawn from any examination paper or institution; the colony, survey and committee are fictional and the arithmetic is curriculum-level data interpretation.',
  },
  decisionPoints: [
    {
      id: 'coverage',
      prompt:
        'The survey sheet lists 240 households in the colony; 192 completed questionnaires came back. The committee wants the coverage stated first.',
      context: 'The 48 non-responding households skew towards the newly constructed blocks, your field notes say.',
      options: [
        {
          id: 'precise-coverage',
          label: 'State: 192 of the 240 listed households responded (80%); 48 did not — mostly the newly constructed blocks per field notes.',
          consequence:
            'The committee sees real coverage and the skew in one line — and later, when someone quotes "the colony wants", your coverage statement is right there to qualify it.',
          feedback:
            'Model precision: exact denominator, exact non-response, and the known skew. Coverage is the first honesty test of any survey summary — who is actually speaking when the numbers talk.',
          tier: 'MODEL',
        },
        {
          id: 'vague-coverage',
          label: 'State: "most households responded" — the committee needs the headline, not arithmetic.',
          consequence:
            'The summary opens with a vague claim. By afternoon two members are arguing whether "most" means 60% or 95% — and the new-blocks skew, which changes how the results read, never enters the discussion.',
          feedback:
            'True but unfalsifiable: "most" hides the one number that disciplines everything else. Vagueness at the top of a summary propagates — every later claim inherits the fuzz.',
          tier: 'ACCEPTABLE',
        },
        {
          id: 'full-count',
          label: 'State: "240 households surveyed" and move on — the questionnaire went to all of them, so the number is fair.',
          consequence:
            'The committee\'s minutes record "240 households" as the survey\'s base. The 48 silent households — disproportionately the new blocks — are now silently counted among the represented.',
          feedback:
            'Distributed is not responded. Presenting the distribution list as the response base misstates coverage by 20% and erases exactly the households your field notes say were different.',
          tier: 'POOR',
        },
      ],
      criteria: ['data'],
    },
    {
      id: 'water-first',
      prompt:
        'Of the 192 respondents, 96 ranked water supply as their first-priority issue. Draft the finding line.',
      context: 'No other issue crossed 40 first-rank votes.',
      options: [
        {
          id: 'raw-count',
          label: 'Write: "96 households want water supply fixed first."',
          consequence:
            'A member asks: 96 of how many? Of the colony? Of respondents? The line is not wrong, but it makes everyone reconstruct the denominator you had in hand.',
          feedback:
            'The count is accurate but unframed — a number without its base invites the reader to assume the biggest base. One clause ("of 192 respondents") would have made it precise.',
          tier: 'ACCEPTABLE',
        },
        {
          id: 'everyone-wants',
          label: 'Write: "The colony wants water supply fixed first." — 96 is a clear majority sentiment the committee will understand.',
          consequence:
            'The minutes now say the colony spoke with one voice. Two members who never returned the questionnaire — including the new-blocks households your notes flag — are counted in a mandate they never gave.',
          feedback:
            'Overclaimed twice: 96 of 192 is not "the colony", and first-rank votes measure the question asked, not every wish. The claim outlives the caveat unless the caveat is written in.',
          tier: 'POOR',
        },
        {
          id: 'half-of-respondents',
          label: 'Write: "Half of the responding households (96 of 192) ranked water supply first — the leading issue among respondents."',
          consequence:
            'The finding lands exactly as strong as the data: leading among respondents, with the base stated. Nobody in the discussion has to guess what the 96 is a half of.',
          feedback:
            'Model framing: the percentage and its denominator travel together, and "among respondents" is stated. The claim is as strong as the data and no stronger — which is what makes it durable.',
          tier: 'MODEL',
        },
      ],
      criteria: ['analysis', 'data'],
    },
    {
      id: 'hours-claim',
      prompt:
        'A committee member, waving your summary: "The survey proves the colony demands round-the-clock supply." Your questionnaire never asked about supply hours — it asked residents to rank issues.',
      context: 'The meeting is being minuted; your summary is the cited source.',
      options: [
        {
          id: 'correct-on-record',
          label: 'Say, for the minutes: the survey ranked issues and did not ask about supply hours — it supports "water is the top concern among respondents", and an hours question could be added next round.',
          consequence:
            'The minutes record the correction and the member accepts a next-round hours question instead. Your summary stays trustworthy — and the committee gets a way to actually answer the question they care about.',
          feedback:
            'Model scepticism: correct the record precisely, distinguish what was asked from what is concluded, and offer the instrument that would answer the real question. Citation-by-inflation is stopped politely, on the record.',
          tier: 'MODEL',
        },
        {
          id: 'appendix-note',
          label: 'Let the claim pass, but add the exact questionnaire wording to the summary\'s appendix so the record is correct somewhere.',
          consequence:
            'The minutes keep the inflated claim; the appendix holds the truth. Anyone who digs finds it — but the meeting, and tomorrow\'s news item, run on the version said out loud.',
          feedback:
            'Documentation helps the patient, not the wound: the appendix is right, but a citation you can correct in the room is a correction owed in the room. Silence plus a footnote lets the inflation stand where it did damage.',
          tier: 'ACCEPTABLE',
        },
        {
          id: 'agree-jump',
          label: 'Agree — "water first" and "round-the-clock supply" are close enough, and the committee will fund what it decides anyway.',
          consequence:
            'The minutes cite your survey for a claim it never made. Weeks later, when the hours proposal meets budget reality, your summary is quoted back as the evidence base it never was.',
          feedback:
            'Convenience is not closeness: "asked A, concludes B" is the exact move data literacy exists to catch — and it costs most when you are the one holding the data. Your name was on the summary; so was its misuse.',
          tier: 'POOR',
        },
      ],
      criteria: ['judgement', 'analysis'],
    },
    {
      id: 'two-colonies',
      prompt:
        'Comparative data arrives: Colony A — 60% of 50 respondents ranked water first (30 households). Colony B — 45% of 200 respondents ranked water first (90 households). Draft the comparison line.',
      context: 'The ward committee allocates a maintenance van between the two colonies based on this section.',
      options: [
        {
          id: 'count-only',
          label: 'Write: "Colony B is the priority — 90 households ranked water first, versus Colony A\'s 30."',
          consequence:
            'The van goes to Colony B. Colony A\'s residents — where six in ten respondents made water the top issue — read the summary and see their consensus rendered as a footnote.',
          feedback:
            'Count-blind: absolute numbers matter, but a 60% consensus is invisible in "90 > 30". Rates and counts are different evidence; dropping the rate dropped Colony A\'s actual voice.',
          tier: 'POOR',
        },
        {
          id: 'rate-and-count',
          label: 'Present both: Colony A shows the higher rate (60% vs 45%); Colony B shows more affected households (90 vs 30). State that the van allocation depends on which criterion the committee prioritises.',
          consequence:
            'The committee debates the actual trade-off — intensity versus reach — instead of discovering it after the van is scheduled. Both colonies\' numbers survive the meeting intact.',
          feedback:
            'Model comparison: rates and counts answer different questions, and this decision hinges on which one the committee means. Showing both, with the dependency named, is what honest data presentation does.',
          tier: 'MODEL',
        },
        {
          id: 'rate-only',
          label: 'Write: "Colony A is the priority — 60% versus 45% is a clear gap in urgency."',
          consequence:
            'The van goes to Colony A. Colony B\'s ninety first-rank households — three times Colony A\'s number — are told the percentages spoke, and the percentages only.',
          feedback:
            'Rate-blind: the mirror error. A 15-point gap on 50 respondents is 30 households; 45% of 200 is 90. Urgency per household and households affected are both real — a summary carrying only one has half-decided for the committee.',
          tier: 'POOR',
        },
      ],
      criteria: ['data', 'communication'],
    },
    {
      id: 'one-pager',
      prompt: 'Final deliverable: the one-page summary the ward committee and the residents\' association will both read.',
      context: 'You now hold: coverage (192/240, new-blocks skew), the respondent-based findings, the corrected hours claim, the two-colony comparison.',
      options: [
        {
          id: 'full-honest-pager',
          label: 'Structure it: coverage line (with skew), findings framed as "of respondents", the two-colony comparison with both rates and counts, and a limitations paragraph (48 non-responses skewed to new blocks; hours not asked).',
          consequence:
            'The association and the committee argue from the same page. The next survey\'s terms of reference — hours question, new-blocks outreach — are lifted straight from your limitations paragraph.',
          feedback:
            'Model summary: every claim framed with its base, every comparison carrying both measures, every known gap stated in public. Limitations in the open are the difference between a summary and a brief.',
          tier: 'MODEL',
        },
        {
          id: 'raw-tables',
          label: 'Attach the raw count tables for every question under a one-line heading. No framing, no limitations.',
          consequence:
            'The page is accurate and exhausting. The committee\'s discussion quotes whatever number each member skimmed first; the coverage skew and the unasked hours question steer nothing.',
          feedback:
            'Data without framing is honesty outsourced: every reader must reconstruct denominators and limits alone — and mostly will not. Presentation is where your understanding becomes everyone\'s.',
          tier: 'ACCEPTABLE',
        },
        {
          id: 'headline-pager',
          label: 'Headline it: "Colony demands 24/7 water supply — 80% behind the survey", then the friendliest numbers underneath.',
          consequence:
            'The page circulates widely and falls apart slowly: a member cross-checks the 80% against the hours question, finds the mismatch, and the entire summary — including its real findings — becomes suspect.',
          feedback:
            'Inflation is self-defeating: one misframed figure (coverage rebranded as mandate) taxes every honest number on the page. Headlines built from the wrong numerator get audited, and take the truth down with them.',
          tier: 'POOR',
        },
      ],
      criteria: ['communication', 'judgement'],
    },
  ],
}

// ─── Registry validation + access ──────────────────────────────────────────────

function validateRegistry(): ScenarioDefinition[] {
  const validated: ScenarioDefinition[] = []
  for (const raw of RAW_SCENARIOS) {
    const parsed = scenarioDefinitionSchema.safeParse(raw)
    if (!parsed.success) {
      throw new Error(`simulation registry: scenario ${raw.id} failed schema validation: ${parsed.error.message}`)
    }
    const def = parsed.data
    const violations = definitionIntegrityViolations(def)
    if (violations.length > 0) {
      throw new Error(`simulation registry: scenario ${def.id} failed integrity checks: ${violations.join('; ')}`)
    }
    for (const alignment of def.alignments) {
      if (alignment.domain === 'EXAM') {
        const parsedNode = parseExamNodeId(alignment.nodeId)
        if (!parsedNode || !parsedNode.topic || !parsedNode.unit || !parsedNode.subject || !parsedNode.stage) {
          throw new Error(`simulation registry: scenario ${def.id} alignment ${alignment.nodeId} is not a topic-depth EXAM node`)
        }
      } else {
        const parsedNode = parseAcademicNodeId(alignment.nodeId)
        if (!parsedNode || !parsedNode.topic) {
          throw new Error(`simulation registry: scenario ${def.id} alignment ${alignment.nodeId} is not a topic-depth ACADEMIC node`)
        }
      }
    }
    validated.push(def)
  }
  return validated
}

const RAW_SCENARIOS: ScenarioDefinition[] = [STREETLIGHT_FAULT, STREAM_SAMPLING, SURVEY_NUMBERS]

/** Validated at module load — an invalid registry throws before any route runs. */
export const SIMULATION_SCENARIOS: readonly ScenarioDefinition[] = validateRegistry()

export const SIMULATION_REGISTRY_CAP = 24 // bounded discovery listing

export function listScenarioDefinitions(): readonly ScenarioDefinition[] {
  return SIMULATION_SCENARIOS.slice(0, SIMULATION_REGISTRY_CAP)
}

export function getScenarioDefinition(id: string, version?: number): ScenarioDefinition | null {
  const def = SIMULATION_SCENARIOS.find(s => s.id === id)
  if (!def) return null
  if (version !== undefined && def.version !== version) return null
  return def
}
