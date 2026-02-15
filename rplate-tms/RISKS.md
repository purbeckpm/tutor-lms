# RPLATE TMS — Risk Register (Initial)

| ID | Risk | Impact | Likelihood | Mitigation | Owner | Status |
|---|---|---|---|---|---|---|
| R1 | Preview/validator/export divergence on stamping occupancy | High (compliance + trust) | Medium | Shared occupancy library + contract tests + parity CI gate | Eng | Open |
| R2 | Lifecycle rules not strictly enforced (edit during review / publish bypass) | High (governance failure) | Medium | Server-side transition guards + E2E tests + role checks | Eng/Product | Open |
| R3 | Exclusion zones rely on visual clipping without hard validation block | High (illegal publish risk) | Medium | clip_and_block validator enforcement + overlap fixtures | Eng/Compliance | Open |
| R4 | Standards boundaries blur (region logic mutates chassis assumptions) | High (extensibility failure) | Medium | Tier-1/Tier-2 module boundaries + resolver boundary tests | Eng | Open |
| R5 | Asset/render variability causes non-deterministic export output | Medium/High | Medium | Deterministic rendering settings, pinned libs, hash checks | Eng | Open |
| R6 | Undefined open questions stall implementation decisions | Medium | High | Time-box decision meetings; record ADRs for defaults | Product | Open |
| R7 | Incomplete validator severity semantics across save/submit/publish | High | Medium | Central decision matrix + shared gate function | Eng | Open |
| R8 | Audit trail insufficient for post-hoc incident analysis | Medium/High | Medium | Append-only event model + publish digest + actor metadata | Eng | Open |

## Immediate Risk Actions (next)
1. Add parity CI gate for occupancy message and units computation.
2. Implement transition guard middleware + block matrix tests.
3. Confirm publish strictness policy (errors only vs warnings too).
