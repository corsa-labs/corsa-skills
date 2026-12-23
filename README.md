# Corsa Skills

AI skills for integrating with the [Corsa](https://corsa.finance) compliance platform. Built on the [Agent Skills](https://agentskills.io) open standard — works with Cursor, Claude Code, VS Code / Copilot, OpenAI Codex CLI, Gemini CLI, and 40+ more AI tools.

## Available Skills

| Skill | Status | Description |
|-------|--------|-------------|
| **corsa-mcp** (plugin) | Available | Connects your AI tool to your Corsa platform through the Corsa MCP server, with the **corsa-case-investigation** skill for alerts, cases, clients and transactions |
| **corsa-integration** | Available | Full API integration guide — SDK setup, authentication, data ingestion, webhooks |
| **corsa-webhook-debugging** | Available | Debug webhook delivery, signature verification, and event handling |
| **corsa-rule-authoring** | Available | Create and manage compliance rules via the SDK — conditions, aggregations, actions, evaluation |
| **corsa-rule-engine-authoring** | Available | Deep rule authoring via REST API — full property catalog, advanced aggregations, lifecycle management, and evaluation |
| **corsa-rule-spec-drafting** | Available | Turn a compliance policy into a precise, buildable rule description scoped to what the rule engine can express |
| **corsa-data-pipeline** | Available | Build production data pipelines — backfill, real-time sync, entity mapping |
| **corsa-workflow-authoring** | Available | Author no-code compliance workflows — triggers, node trees, conditions, variables, and deployment via workflow-builder MCP tools or REST API |
| **corsa-workflow-scoping** | Available | Translate a compliance policy into a workflow description grounded in real Corsa workflow capabilities |

## Corsa MCP plugin

The **corsa-mcp** plugin connects Cursor or Claude Code to your live Corsa platform through the [Corsa MCP server](https://docs.corsa.finance/api/mcp-server), adds the **corsa-case-investigation** skill, and adds hooks that ask you before any change runs (see [Writes and spends](#writes-and-spends); Cursor can't approve changes yet, see [Cursor](#cursor)). Your platform must have the MCP server turned on; ask your Corsa contact if it isn't.

### Install

- **Claude Code:**

  ```
  /plugin marketplace add corsa-labs/corsa-skills
  /plugin install corsa-mcp@corsa-skills
  ```

- **Cursor:** install **Corsa MCP** from the [Cursor Marketplace](https://cursor.com/marketplace). In Cursor you can investigate and see what a change would do, but you make changes and spends in the Corsa app or in Claude Code for now: see [Cursor](#cursor).

### Choose your region and sign in

The plugin adds two servers: `corsa` (US, `https://api.corsa.finance/v1/mcp`) and `corsa-eu` (EU, `https://api.eu.corsa.finance/v1/mcp`). Sign in to the one for your region (in Claude Code run `/mcp`; in Cursor open **Settings › MCP**) and disable the other. Sign-in uses OAuth with your Corsa user, and you see what your Corsa role allows.

### Writes and spends

Most Corsa MCP tools only read. If your platform allows them, you also get **write** tools, which change records (alerts, cases, notes, tags), and **spend** tools, which run paid screening or research. Each one goes through two confirmations:

1. **The server.** The first call changes nothing: it answers `confirmation_required` with a summary of the change and a `confirm_token`. The agent shows you the summary, and only after your yes calls the tool again with the token. A token is valid only for those exact arguments.
2. **The plugin's hooks.** When the agent calls the tool again with the `confirm_token`, the call that runs the change, Claude Code shows you a permission prompt, even if you allowed the tool earlier. Cursor blocks that call instead: see [Cursor](#cursor). The first call, without a token, has no prompt: the server changes nothing on it, and the agent asks you in chat instead. A bulk change (`bulk_update_alerts`, `bulk_update_cases`) without a `preview_token` from `preview_bulk_change` is refused on either call, so you always see how many records it changes first.

**A Corsa server you added yourself** (such as `corsa-mine` with `?platform=`, see [Troubleshooting](#troubleshooting)) is covered too:
- **Claude Code** asks before any call of these tool names, on any server, that carries a `confirm_token`, which is Corsa's confirmation argument. Because it can't be sure such a server is Corsa, it asks about a bulk call without a `preview_token` instead of refusing it; the Corsa server still refuses it.
- **Cursor** recognises a Corsa server by its URL, whatever you named it, including one run through a local bridge such as `npx mcp-remote https://api.corsa.finance/v1/mcp?platform=…`.

#### Cursor

Cursor currently doesn't show a hook's permission prompt for MCP calls: it applies only `deny` from a `beforeMCPExecution` hook, not `ask` ([Cursor forum thread 179026](https://forum.cursor.com/t/beforemcpexecution-hook-does-not-respect-ask-permission/179026), a known issue with no fix date). So in Cursor the plugin can't ask you before a change runs, and it blocks the change instead:

- The first call still goes through, so the agent can show you the server's summary of what would change.
- The call that carries the `confirm_token` is blocked, with a message to make the change in the Corsa app or in Claude Code.
- A bulk change without a `preview_token` is refused, as in Claude Code.

The plugin will switch Cursor to a prompt once Cursor applies `ask`. Claude Code isn't affected.

At the start of each session the plugin also tells the agent which Corsa servers are configured, and to check whether the platform is a sandbox or production before any change.

The hooks need [Node.js](https://nodejs.org) on your `PATH`. Without it, Claude Code asks before every call of these tool names (with or without a token) but can't refuse a bulk call that has no preview, and Cursor blocks every matched write or spend call, because its hook is set to fail closed. The server refuses an unconfirmed or unpreviewed change either way. The tool names live in [`corsa-mcp/hooks/corsa-tools.json`](corsa-mcp/hooks/corsa-tools.json). After changing them, run `node corsa-mcp/hooks/check-corsa-tools.mjs --fix` and `node --test corsa-mcp/hooks/test/*.test.mjs`.

### Troubleshooting

| Problem | What to do |
|---|---|
| Sign-in fails with a callback URL mismatch (Claude Code) | Update the plugin: its servers sign in on port 47320, the only local callback Corsa allows. A server you added yourself needs `--callback-port 47320` (see below). |
| Cursor says it can't register with the server, or asks for a client ID | Update the plugin. For a server you added yourself, add the `auth` block of your region from [`corsa-mcp/mcp.cursor.json`](corsa-mcp/mcp.cursor.json): Corsa doesn't register new clients. The client ID is not a secret. |
| `401` or the sign-in fails | You may be signing in to the other region's server. Use `corsa` for app.corsa.finance and `corsa-eu` for app.eu.corsa.finance. |
| Sign-in succeeds, then Claude Code says the server "rejected" the new credentials, or Cursor shows a `403`. Or you see the wrong platform | You belong to several platforms, and without `?platform=` the server connects you to your first one, which may not have the MCP server turned on. The plugin's server URLs are overwritten on every plugin update, so add your own server with your platform's id and disable the plugin's. Claude Code: `claude mcp add --scope user --transport http --callback-port 47320 corsa-mine "https://api.corsa.finance/v1/mcp?platform=<your platform id>"`. Cursor: add the same URL to `~/.cursor/mcp.json`, with the `auth` block of your region from [`corsa-mcp/mcp.cursor.json`](corsa-mcp/mcp.cursor.json). **Settings › Developers › Copilot MCP** in Corsa shows the URL with `platform` filled in. |
| `403` or no tools are listed, and you belong to one platform | The MCP server isn't turned on for your platform, or your role can't read that data. Ask your platform owner. |
| A tool you expect is missing | Your platform owner chooses the allowed toolsets. A server of your own (as above) can narrow them with `?toolsets=`. |
| Cursor says a Corsa change or spend "can't be approved from Cursor yet" | That's expected: Cursor doesn't show the plugin's permission prompt for MCP calls yet, so the plugin blocks the call that runs the change. Make the change in the Corsa app, or run it from Claude Code (see [Cursor](#cursor)). |
| You are asked twice before a change | That's expected: once by the agent in chat, with the server's summary, and once by your client (the plugin's hook) for the call that runs it. |

## Installation

### Cursor (Marketplace)

Install directly from the [Cursor Marketplace](https://cursor.com/marketplace) — search for **Corsa**.

### Cursor (Manual)

```bash
git clone https://github.com/corsa-labs/corsa-skills.git
cp -r corsa-skills/corsa-integration/skills/corsa-integration ~/.cursor/skills/
cp -r corsa-skills/corsa-data-pipeline/skills/corsa-data-pipeline ~/.cursor/skills/
cp -r corsa-skills/corsa-webhook-debugging/skills/corsa-webhook-debugging ~/.cursor/skills/
cp -r corsa-skills/corsa-rule-authoring/skills/corsa-rule-authoring ~/.cursor/skills/
cp -r corsa-skills/corsa-rule-engine-authoring/skills/corsa-rule-engine-authoring ~/.cursor/skills/
cp -r corsa-skills/corsa-rule-spec-drafting/skills/corsa-rule-spec-drafting ~/.cursor/skills/
cp -r corsa-skills/corsa-workflow-authoring/skills/corsa-workflow-authoring ~/.cursor/skills/
cp -r corsa-skills/corsa-workflow-scoping/skills/corsa-workflow-scoping ~/.cursor/skills/
```

**Optional: Cursor rules for `corsa-integration`**

The `corsa-integration` package also ships a Cursor rules file with SDK coding conventions (correct auth format, `referenceId` patterns, deprecated aliases). To install it alongside the skill:

```bash
mkdir -p ~/.cursor/rules
cp corsa-skills/corsa-integration/rules/corsa-sdk-patterns.mdc ~/.cursor/rules/
```

This file has `alwaysApply: false` — Cursor will suggest it when you're working on files that match `**/*.ts`.

### Claude Code

```bash
git clone https://github.com/corsa-labs/corsa-skills.git
cp -r corsa-skills/corsa-integration/skills/corsa-integration ~/.claude/skills/
cp -r corsa-skills/corsa-data-pipeline/skills/corsa-data-pipeline ~/.claude/skills/
cp -r corsa-skills/corsa-webhook-debugging/skills/corsa-webhook-debugging ~/.claude/skills/
cp -r corsa-skills/corsa-rule-authoring/skills/corsa-rule-authoring ~/.claude/skills/
cp -r corsa-skills/corsa-rule-engine-authoring/skills/corsa-rule-engine-authoring ~/.claude/skills/
cp -r corsa-skills/corsa-rule-spec-drafting/skills/corsa-rule-spec-drafting ~/.claude/skills/
cp -r corsa-skills/corsa-workflow-authoring/skills/corsa-workflow-authoring ~/.claude/skills/
cp -r corsa-skills/corsa-workflow-scoping/skills/corsa-workflow-scoping ~/.claude/skills/
```

### VS Code / GitHub Copilot

```bash
git clone https://github.com/corsa-labs/corsa-skills.git
cp -r corsa-skills/corsa-integration/skills/corsa-integration .github/skills/
cp -r corsa-skills/corsa-data-pipeline/skills/corsa-data-pipeline .github/skills/
cp -r corsa-skills/corsa-webhook-debugging/skills/corsa-webhook-debugging .github/skills/
cp -r corsa-skills/corsa-rule-authoring/skills/corsa-rule-authoring .github/skills/
cp -r corsa-skills/corsa-rule-engine-authoring/skills/corsa-rule-engine-authoring .github/skills/
cp -r corsa-skills/corsa-rule-spec-drafting/skills/corsa-rule-spec-drafting .github/skills/
cp -r corsa-skills/corsa-workflow-authoring/skills/corsa-workflow-authoring .github/skills/
cp -r corsa-skills/corsa-workflow-scoping/skills/corsa-workflow-scoping .github/skills/
```

## Resources

- [Corsa Documentation](https://docs.corsa.finance)
- [SDK on npm](https://www.npmjs.com/package/@corsa-labs/sdk)
- [Agent Skills Specification](https://agentskills.io/specification)
