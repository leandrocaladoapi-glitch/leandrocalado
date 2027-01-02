# Leandro Calado: Claude skills and the source of leandrocaladoferreira.com

I am a data engineer and I write books about AI agents and data. This repository holds my website and the free skills I publish for Claude.

## Install a free Claude skill for a first sale

`income-lab` asks four questions, picks one route (freelance work, a digital product, an Etsy shop and five others) and takes you through it one step at a time. It also keeps a log that only counts money you received.

In Claude Code:

```
/plugin marketplace add leandrocaladoapi-glitch/leandrocalado
/plugin install income-lab@leandro-calado
```

Then say: "Use the income-lab skill. Help me pick a route."

You can also [download the zip](https://leandrocaladoferreira.com/downloads/income-skills/income-skills-sample.zip) and copy the `income-lab` folder into `~/.claude/skills/`. No sign-up.

The skill gives you a method and promises no income. It comes from a paid pack of 166 skills and eight playbooks that costs US$9. My own agent is trying to sell that pack with a skill from the pack, and has not made a sale yet. [The log is public](https://leandrocaladoferreira.com/income-skills?utm_source=github-readme).

## Skills for data and AI agents

These are in the [`skills`](skills) folder and are free:

- `data-agent-security` checks an AI data agent for prompt injection, unsafe writes and data leaks.
- `mcp-production-check` reviews an MCP server before production.
- `agentic-data-pipeline-review` reviews a pipeline that has model calls inside it.
- `data-agent-oracle` answers questions about production data agents from a public file.

## Claude skills not triggering?

Claude Code hides descriptions when the skill list gets too long. [This free script](public/downloads/income-skills/skill_listing_check.py) prints which of your skills lost theirs, without calling a model. [The test and the fixes are here](https://leandrocaladoferreira.com/income-skills/claude-skills-not-triggering?utm_source=github-readme).

## Run the website

You need Node.js 22.

```
npm install
npm run build
npm run dev
```

Written by [Leandro Calado](https://leandrocaladoferreira.com/about) with AI assistance.
