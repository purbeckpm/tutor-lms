# RPLATE TMS — Initial Gap Analysis (PRD vs Current Build)

**Date:** 2026-02-14  
**Confidence level:** Medium  
**Important:** This pass is based on the PRD narrative you provided (not direct source-file inspection yet, pending repo-path access).

## Summary
The architecture direction appears strong and coherent. Biggest risk area is not raw feature absence, but **parity enforcement** and **governance hardening** (preview/validator/export agreement, lifecycle lock semantics, and publish audit rigor).

## Gap Matrix

| Area | PRD Expectation | Current Snapshot (from your PRD text) | Gap | Priority |
|---|---|---|---|---|
| Standards model | Tier 1 physical + Tier 2 regional separation | Implemented for AAMVA-HD + CA resolver | Need boundary tests + next-standard scaffold | P0/P1 |
| Stamping occupancy | 7.5u, slash 0.5u, gapUnits, forced symbols, centered by formula | Implemented in preview + occupancy helper present | Need shared tests proving parity with validator/export | P0 |
| Spatial overflow messaging | Exact parity across simulator/export | Message format defined in helper | Need contract tests and enforcement in all paths | P0 |
| Validator contracts | Standardized violations + blocker semantics | Validator modules exist | Need completeness audit + gate consistency save/submit/publish | P0 |
| Exclusion policy | clip_and_block | Policy documented | Need deterministic geometry fixtures + UX parity checks | P1 |
| Workflow lifecycle | Draft/In-review/Published enforcement + lock | Rules expected by QA checklist | Need server-side transition hardening + E2E proofs | P0 |
| Auditability | Append-only events + publish hash/signature | Event model proposed | Need implementation and verification tooling | P1 |
| Extensibility | Add standards/regions without refactor | Planned EU/CN not implemented | Need scaffold + no-regression tests for CA | P1 |

## Highest-Value Next Steps
1. Build a parity harness around occupancy + overflow message semantics.
2. Implement lifecycle gate matrix centrally (not ad hoc in UI).
3. Define and enforce one validator blocking function for all actions.
4. Add publish audit digest/signature payload and event checks.

## Evidence to collect once repo access is available
- Concrete test coverage map by module.
- Exact transition guard locations (API/service layer vs UI-only).
- Validation gate call graph per action (save/submit/publish).
- Export path parity check against preview/validator helpers.
