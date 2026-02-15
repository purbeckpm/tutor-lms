# RPLATE TMS — Backlog (Initial)

**Status legend:** `todo | in_progress | blocked | done`  
**Priority:** `P0 (critical) / P1 (high) / P2 (medium)`

## Epic A — Parity & Determinism

- [ ] **A1 (P0)** Create shared occupancy test vectors (7.5u track, slash=0.5u, gapUnits, forced symbols)  
  Status: `todo`
- [ ] **A2 (P0)** Enforce `SPATIAL_OVERFLOW` message parity across preview/validator/export paths  
  Status: `todo`
- [ ] **A3 (P0)** Add deterministic snapshot tests for CA CENTER_WIDE and LOGO_LEFT_FIXED  
  Status: `todo`
- [ ] **A4 (P1)** Add property-based tests for tokenization and occupancy math edge cases  
  Status: `todo`

## Epic B — Workflow Governance

- [ ] **B1 (P0)** Implement strict lifecycle transition guard (`draft -> in_review -> published`)  
  Status: `todo`
- [ ] **B2 (P0)** Enforce read-only state for in-review versions  
  Status: `todo`
- [ ] **B3 (P0)** Publish gate blocks on any validator `error`  
  Status: `todo`
- [ ] **B4 (P1)** Append-only audit events for transitions + publish hash/signature metadata  
  Status: `todo`

## Epic C — Validator Contract Hardening

- [ ] **C1 (P0)** Normalize violation object schema (severity, code, message, metadata)  
  Status: `todo`
- [ ] **C2 (P0)** Wire blocking semantics consistently for Save Draft / Submit / Publish  
  Status: `todo`
- [ ] **C3 (P1)** Complete clip_and_block geometry/exclusion checks with deterministic fixtures  
  Status: `todo`
- [ ] **C4 (P1)** Enforce emoji/glyph policy by layer type  
  Status: `todo`
- [ ] **C5 (P2)** Clarify profanity-filter MVP requirement and implement/feature-flag accordingly  
  Status: `todo`

## Epic D — Standards Architecture

- [ ] **D1 (P0)** Confirm Tier 1/Tier 2 boundary with dedicated resolver tests  
  Status: `todo`
- [ ] **D2 (P1)** Scaffold next physical standard integration path (EU/CN)  
  Status: `todo`
- [ ] **D3 (P1)** Add regression tests proving CA constraints unchanged across standards additions  
  Status: `todo`

## Epic E — Docs / Product Operating System

- [ ] **E1 (P0)** Keep PRD + contracts + logic tables aligned with shipped behavior  
  Status: `in_progress`
- [ ] **E2 (P1)** Publish ADR format and keep `DECISIONS.md` current per merge  
  Status: `todo`
- [ ] **E3 (P1)** Create QA playbook mapped to checklist scenarios and expected evidence  
  Status: `todo`

## First Sprint Candidate (recommended)
- A1, A2, B1, B3, C1, C2, D1
