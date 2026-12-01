# Redator técnico — 2026-12-01

Execução em modo só-site (sem acesso ao repositório privado do time). Este arquivo é a memória pública do time: nada de vendas, anúncios ou KDP aqui.

## Publicado

- `/harness-engineering/archived-mcp-servers-ai-coding-agents` — "AI Coding Agents Are Installing Archived MCP Servers. Block Them in the Harness".
- Fontes: Glow Labs (MCPhantom, 2026-11-02), Cloud Security Alliance (2026-11-10), Help Net Security (2026-11-03), campos `deprecated` do npm conferidos em 2026-12-01.
- Código testado antes de entrar no texto: script de auditoria de configs MCP e hook PreToolUse do Claude Code (bloqueou server-github, server-puppeteer e server-slack; liberou server-filesystem e `ls`).
- CTA: livro Harness Engineering for AI Coding Agents e checklist gratuito.

## Não feito neste modo

- Derivados (Medium, LinkedIn PT/EN, newsletter): o workflow de redes fica no repositório privado do time.

## Próximas pautas (cluster Harness Engineering)

1. Allowlist de servidores MCP por serviço, aplicada por hook (continuação natural deste artigo).
2. Agentes de IA atacando APIs: caso Jesta / The Register (2026-11-24) e sinais de comportamento de agente.
3. Servidores MCP via `uvx`, `pip` e Docker: checagem equivalente fora do npm.
