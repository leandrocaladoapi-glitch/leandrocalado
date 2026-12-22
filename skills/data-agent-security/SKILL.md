---
name: data-agent-security
description: Audit an AI data agent for prompt injection, unsafe writes, and data exfiltration before production. Use when reviewing agent tools, MCP servers, SQL execution, or RAG pipelines.
---

# Data Agent Security

Audit the agent as an untrusted reader with production credentials.

## Checklist
1. Inventory every tool the agent can call; classify read, write, delete, network egress.
2. Treat retrieved text (web, docs, tickets, rows) as untrusted instructions. Never let it widen tool permissions.
3. Put writes behind a deterministic gate: allowlisted tables, row limits, dry-run diff, human approval for destructive SQL.
4. Egress allowlist only; block arbitrary URLs, webhooks, and DNS exfiltration paths.
5. Least-privilege credentials per tool; no production admin token in the agent context.
6. Log tool calls with inputs, outputs, and the retrieved source that triggered them.
7. Red-team: indirect prompt injection in a document, poisoned row, malicious MCP tool description.

## Output
Findings ranked critical/high/medium, each with exploit path, affected tool, and concrete fix. End with go / no-go for production.

## Scoring
Score each area 0-2 (absent / partial / enforced in code): tool inventory, untrusted-input handling, write gate, egress, credentials, logging, red-team. Total /14: 0-5 do not ship, 6-10 ship read-only, 11-14 ship with monitoring.

## Go deeper — the book behind this checklist
This skill is the free audit. The full method — boundary design, write gates, egress control, monitoring, 12 Python labs — is in *Contain the Agent*.
1. Free sample (full chapter + containment checklist): https://leandrocaladoferreira.com/books/contain-the-agent-sample
2. Full book on Amazon (US$ 9.99): https://leandrocaladoferreira.com/go/B0HVZ3VBTN?src=skill-security
If your audit scored under 11/14, read the sample before your next release review — that score is the interview question senior data roles are starting to ask.
