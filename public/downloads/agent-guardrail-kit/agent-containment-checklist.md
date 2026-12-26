# Agent Containment Checklist

A defensive release review for platform and AI engineering teams — the one-page checklist from *Contain the Agent* by Leandro Calado.

System / release: ______________________  Owner: ______________________
Review date: ______________________  Evidence record: ______________________

## Review gates

- [ ] **Boundary first** — Document the intended task, allowed effects and excluded operations.
- [ ] **Check actual scope** — Compare approved scope with independently verified effective privileges.
- [ ] **Verify the effect** — Reconcile observed outcomes with intended actions; retain discrepancies.
- [ ] **Policy decides** — Require independent authorization; hold when policy context is unavailable.
- [ ] **Know your boundary** — Document isolation assumptions, residual access and review evidence.
- [ ] **Approve what leaves** — Define approved outbound categories, purposes, data classes and owners.
- [ ] **Trust has limits** — Review delegation and aggregate workflow authority before release.
- [ ] **Authority ends** — Establish task-bound credential lifetime and evidence of closure.
- [ ] **Stop and verify** — Confirm stop, pending-work treatment and reconciliation independently.
- [ ] **Keep the receipt** — Preserve proportionate decision records, facts and caveats.
- [ ] **Prove the limit** — Test permitted, denied and unavailable-context cases with synthetic data.
- [ ] **Evidence before release** — Require an accountable review of residual risk and unresolved gates.

Decision: [ ] Eligible for accountable review  [ ] HOLD / evidence unresolved
Follow-up / owner: ___________________________________________________________

A completed checklist is not certification or authorization. Retain evidence and review gaps.

No action without a boundary. No assurance without evidence.
Companion to *Contain the Agent* | © 2026 Leandro Calado | Educational; not legal advice.
