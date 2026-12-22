---
name: mcp-production-check
description: Review an MCP server for production readiness — tool schemas, auth, timeouts, idempotency, and observability. Use before shipping or connecting an MCP server to a real agent.
---

# MCP Production Check

Review the server as a production API an untrusted model will call.

## Checklist
1. Tool schemas: narrow inputs, enums over free text, no catch-all `execute` tool.
2. Auth per tool, least privilege; never one admin token for every tool.
3. Timeouts, retries with backoff, and idempotency keys on every write.
4. Structured errors the model can act on; no stack traces or secrets in errors.
5. Rate limits and row/result caps so one call cannot drain a table or budget.
6. Logs: tool name, inputs, latency, caller — enough to replay an incident.
7. Version the tool contract; breaking schema changes get a new tool name.

## Output
Findings ranked critical/high/medium, each with the failure it prevents and a concrete fix. End with go / no-go for production.

## Go deeper
Free pocketbook *MCP in Production 2026*: https://leandrocaladoferreira.com/books/mcp-in-production-2026
Then contain what the MCP server exposes: free sample of *Contain the Agent*: https://leandrocaladoferreira.com/books/contain-the-agent-sample — full book: https://leandrocaladoferreira.com/go/B0HVZ3VBTN?src=skill-mcp
