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

The **corsa-mcp** plugin connects Cursor or Claude Code to your live Corsa platform through the [Corsa MCP server](https://docs.corsa.finance/api/mcp-server), adds the **corsa-case-investigation** skill, and adds hooks that ask you before any change runs (see [Writes and spends](#writes-and-spends); in Cursor, only in Allowlist mode). Your platform must have the MCP server turned on; ask your Corsa contact if it isn't.

### Install

- **Claude Code:**

  ```
  /plugin marketplace add corsa-labs/corsa-skills
  /plugin install corsa-mcp@corsa-skills
  ```

- **Cursor:** install **Corsa MCP** from the [Cursor Marketplace](https://cursor.com/marketplace). If your platform allows write or spend tools, use Allowlist mode and leave them off the MCP allowlist: see [Cursor: use Allowlist mode](#cursor-use-allowlist-mode).

### Choose your region and sign in

The plugin adds two servers: `corsa` (US, `https://api.corsa.finance/v1/mcp`) and `corsa-eu` (EU, `https://api.eu.corsa.finance/v1/mcp`). Sign in to the one for your region (in Claude Code run `/mcp`; in Cursor open **Settings › MCP**) and disable the other. Sign-in uses OAuth with your Corsa user, and you see what your Corsa role allows.

### Writes and spends

Most Corsa MCP tools only read. If your platform allows them, you also get **write** tools, which change records (alerts, cases, notes, tags), and **spend** tools, which run paid screening or research. Each one goes through two confirmations:

1. **The server.** The first call changes nothing: it answers `confirmation_required` with a summary of the change and a `confirm_token`. The agent shows you the summary, and only after your yes calls the tool again with the token. A token is valid only for those exact arguments.
2. **The plugin's hooks.** When the agent calls the tool again with the `confirm_token`, the call that runs the change, Claude Code shows you a permission prompt, even if you allowed the tool earlier. The Cursor hook asks for the same prompt, but Cursor doesn't always show it: see [Cursor: use Allowlist mode](#cursor-use-allowlist-mode). The first call, without a token, has no prompt: the server changes nothing on it, and the agent asks you in chat instead. A bulk change (`bulk_update_alerts`, `bulk_update_cases`) without a `preview_token` from `preview_bulk_change` is refused on either call, so you always see how many records it changes first.

#### Cursor: use Allowlist mode

Cursor currently applies only `deny` from a `beforeMCPExecution` hook to MCP calls, not `ask`. This is a known Cursor issue with no fix date ([Cursor forum thread 179026](https://forum.cursor.com/t/beforemcpexecution-hook-does-not-respect-ask-permission/179026)). So in **Auto-review** mode, Cursor can run a confirmed write or spend without showing you a prompt. The plugin can't enforce a prompt there. The plugin still refuses a bulk change without a preview, and it blocks Corsa write and spend calls if its hook can't run.

If your platform allows Corsa write or spend tools, use **Allowlist** mode in Cursor and leave these tools off the MCP allowlist, so that Cursor asks you before each call: `update_alert`, `bulk_update_alerts`, `record_screening_decision`, `create_case`, `update_case`, `bulk_update_cases`, `link_entities`, `add_note`, `update_checklist_item`, `set_client_tags`, `screen_subject`, `screen_wallet`, `start_deep_research`. In any mode, the server still shows the change's summary on the first call, and it runs nothing without a `confirm_token`.

Claude Code isn't affected: it always shows the prompt.

At the start of each session the plugin also tells the agent which Corsa servers are configured, and to check whether the platform is a sandbox or production before any change.

The hooks need [Node.js](https://nodejs.org) on your `PATH`. Without it, Claude Code asks before every write or spend call (with or without a token) but can't refuse a bulk call that has no preview, and Cursor blocks every matched write or spend call, because its hook is set to fail closed. The server refuses an unconfirmed or unpreviewed change either way. The tool names live in [`corsa-mcp/hooks/corsa-tools.json`](corsa-mcp/hooks/corsa-tools.json). After changing them, run `node corsa-mcp/hooks/check-corsa-tools.mjs --fix` and `node --test corsa-mcp/hooks/test/*.test.mjs`.

### Troubleshooting

| Problem | What to do |
|---|---|
| Sign-in fails with a callback URL mismatch (Claude Code) | Update the plugin: its servers sign in on port 47320, the only local callback Corsa allows. A server you added yourself needs `--callback-port 47320` (see below). |
| `401` or the sign-in fails | You may be signing in to the other region's server. Use `corsa` for app.corsa.finance and `corsa-eu` for app.eu.corsa.finance. |
| Sign-in succeeds, then Claude Code says the server "rejected" the new credentials, or Cursor shows a `403`. Or you see the wrong platform | You belong to several platforms, and without `?platform=` the server connects you to your first one, which may not have the MCP server turned on. The plugin's server URLs are overwritten on every plugin update, so add your own server with your platform's id and disable the plugin's. Claude Code: `claude mcp add --scope user --transport http --callback-port 47320 corsa-mine "https://api.corsa.finance/v1/mcp?platform=<your platform id>"`. Cursor: add the same URL to `~/.cursor/mcp.json`. **Settings › Developers › Copilot MCP** in Corsa shows the URL with `platform` filled in. |
| `403` or no tools are listed, and you belong to one platform | The MCP server isn't turned on for your platform, or your role can't read that data. Ask your platform owner. |
| A tool you expect is missing | Your platform owner chooses the allowed toolsets. A server of your own (as above) can narrow them with `?toolsets=`. |
| Cursor ran a Corsa write or spend without a permission prompt | Cursor's Auto-review mode doesn't apply the plugin's `ask`. Switch to Allowlist mode and leave the Corsa write and spend tools off the allowlist (see [Cursor: use Allowlist mode](#cursor-use-allowlist-mode)). |
| You are asked twice before a change | That's expected: once by the agent in chat, with the server's summary, and once by your client (the plugin's hook) for the call that runs it. |
| A server of your own (such as `corsa-mine`) doesn't ask before writes | The hooks match the plugin's `corsa` and `corsa-eu` servers, and servers you added as `corsa` or `corsa-eu`. Name your server one of those, or rely on the server's own confirmation. |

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
