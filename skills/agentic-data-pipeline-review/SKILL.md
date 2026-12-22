---
name: agentic-data-pipeline-review
description: Review an agentic data pipeline (LLM steps inside ETL/ELT) for cost, determinism, and data-quality gates. Use when an agent reads, transforms, or writes warehouse data.
---

# Agentic Data Pipeline Review

Keep deterministic code where correctness matters; use the model where judgment matters.

## Checklist
1. Split steps: extraction/loading deterministic; model only for classification, extraction from text, or routing.
2. Schema-validate every model output before it touches a table; quarantine failures, never coerce silently.
3. Idempotent loads with natural keys; re-running a batch must not duplicate rows.
4. Cost gate: token budget per run, cache stable prompts, smallest model that passes evals.
5. Eval set from real rows, re-run on every prompt/model change; track accuracy, not vibes.
6. Lineage: source row -> prompt version -> model -> output row, queryable after the fact.
7. Human gate only on irreversible writes; everything else automated with alerts.

## Output
Findings ranked critical/high/medium, each with risk, affected step, and concrete fix. End with the cheapest next improvement.

## Go deeper
Free pocketbook *Agentic Data Engineering in Practice*: https://leandrocaladoferreira.com/books/agentic-data-engineering-practice
Then the boundary layer — free sample of *Contain the Agent*: https://leandrocaladoferreira.com/books/contain-the-agent-sample — full book: https://leandrocaladoferreira.com/go/B0HVZ3VBTN?src=skill-pipeline
