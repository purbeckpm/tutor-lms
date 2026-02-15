# RPLATE TMS — Decision Log (ADR-lite)

Use this file to capture durable architectural/product decisions.

---

## ADR-001 — Source of truth model
**Date:** 2026-02-14  
**Status:** Accepted (baseline)

### Decision
`template_versions.document_json` is the authoritative template definition for rendering/validation behavior; relational tables handle governance, indexing, and workflow.

### Why
- Supports rapid evolution of layer schema.
- Keeps governance concerns in relational model.
- Aligns with contract-first architecture.

### Consequences
- Need robust schema versioning/migration strategy for JSON docs.
- Must enforce consistency via validator and contracts, not implicit DB constraints alone.

---

## ADR-002 — Standards hierarchy
**Date:** 2026-02-14  
**Status:** Accepted (baseline)

### Decision
Adopt strict two-tier standards model:
1. Tier 1 = Physical standard (viewBox, unitPx, chassis anchors)
2. Tier 2 = Regional constraints (layout/stamping/legal rules)

### Why
Prevents chassis dimensions from being entangled with jurisdictional policy.

### Consequences
- Resolver contracts and tests are mandatory.
- Adding new chassis should not require rewriting regional legality.

---

## ADR-003 — Occupancy semantics
**Date:** 2026-02-14  
**Status:** Accepted (baseline)

### Decision
Stamping uses units-first occupancy with canonical rules:
- Track width: 7.5 units
- `/` consumes 0.5 units
- Space consumes 0 units
- `gapUnits` applied between printable tokens
- Centering: `(7.5 - totalUnits) / 2`

### Why
Preserves deterministic behavior and portability across standards.

### Consequences
Any renderer path bypassing these rules is non-compliant.

---

## ADR-004 — Exclusion-zone policy
**Date:** 2026-02-14  
**Status:** Proposed (needs explicit confirmation)

### Decision
Use `clip_and_block` policy:
- render/preview clips visually,
- validator blocks overlapping geometry before save/publish.

### Why
Visual clipping alone can hide illegal designs.

### Consequences
Requires reliable geometry intersection tests and clear UX error messages.

---

## ADR-005 — Publish immutability
**Date:** 2026-02-14  
**Status:** Proposed (expected acceptance)

### Decision
Published versions are immutable in practice (new change => new version).

### Why
Needed for deterministic exports, caching, auditability, and rollback confidence.

### Consequences
Requires explicit clone/new-version flows and strong lifecycle controls.
