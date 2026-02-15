# RPLATE TMS — Project Plan (Phase 0 Kickoff)

**Status:** Active  
**Last updated:** 2026-02-14  
**Working location (temporary):** `C:\Users\Jonathan\.openclaw\workspace\rplate-tms`  
**Source of truth for intent:** PRD shared on 2026-02-14

## 1) Goal
Deliver a deterministic, standards-driven Template Management System where:
- preview, validator, and export behave consistently,
- lifecycle governance is enforceable,
- physical standards and regional rules remain cleanly separated.

## 2) Success Criteria (Program-Level)
1. **Parity:** No known divergence between preview/validator/export for stamping occupancy and key violations.
2. **Determinism:** Repeat render/validate runs are stable for same inputs.
3. **Governance:** Draft/In-Review/Published lifecycle enforced with audit trail.
4. **Extensibility:** Add physical standard or region without major refactor.

## 3) Milestones

## M0 — Alignment + Baseline (in progress)
**Deliverables**
- `PROJECT_PLAN.md` (this file)
- `BACKLOG.md`
- `RISKS.md`
- `DECISIONS.md`
- `GAP_ANALYSIS.md` (initial pass)

**Exit criteria**
- Team agrees on priorities and sequencing.
- Open questions are mapped to owners.

## M1 — Parity Foundation
**Scope**
- Unify spatial occupancy logic/messages between preview and validator/export paths.
- Add shared utility/contract tests for:
  - 7.5u track model
  - slash=0.5u
  - gapUnits behavior
  - forced symbol occupancy impact

**Exit criteria**
- Green parity suite for representative CA scenarios.
- `SPATIAL_OVERFLOW` message parity proven by tests.

## M2 — Lifecycle Enforcement + Audit
**Scope**
- Enforce state transitions: `draft -> in_review -> published` (+ edits_required/rejected flows).
- Lock Draft edits while In Review.
- Publish gate blocks on validator `error`.
- Emit append-only events with publish hash/signature metadata.

**Exit criteria**
- End-to-end tests for transition rules + lock behavior.
- Audit event coverage for key actions.

## M3 — Validator Contract Completion
**Scope**
- Finish and/or harden modules for:
  - char limits
  - glyph policy (emoji layer constraints)
  - exclusion geometry clip_and_block checks
  - date format + binding integrity

**Exit criteria**
- Contract test matrix implemented for all blocker rules.
- Standardized violation payload shape validated.

## M4 — Standards/Region Expansion Readiness
**Scope**
- Validate Tier 1/Tier 2 separation in code boundaries.
- Add scaffolding for next physical standard (EU/CN placeholder implementation path).
- Add resolver tests to prevent chassis leakage into regional rules.

**Exit criteria**
- One additional standard added or fully scaffolded with passing tests.
- No regression in CA behavior.

## 4) Suggested Near-Term Sequence (first execution pass)
1. Build shared occupancy/parity test harness (P0)
2. Wire lifecycle publish gates + lock semantics (P0)
3. Normalize validator severity semantics in all entry points (P0)
4. Harden exclusion-zone clip_and_block validator logic + test vectors (P1)
5. Add audit hashing/signature payload and verification hooks (P1)

## 5) Cadence
- **Session updates:** concise checkpoint after each meaningful implementation block.
- **Docs update rule:** every closed task updates backlog + decisions/risk logs.
- **Definition of done:** code + tests + docs parity update.

## 6) Dependencies / Inputs Needed
- Access to canonical repo path once copy finishes.
- Confirmation of strictness at publish time (errors only vs errors+warnings).
- Device export determinism acceptance criteria (hash vs perceptual threshold).
