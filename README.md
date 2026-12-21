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

The **corsa-mcp** plugin connects Cursor or Claude Code to your live Corsa platform through the read-only [Corsa MCP server](https://docs.corsa.finance/api/mcp-server), and adds the **corsa-case-investigation** skill. Your platform must have the MCP server turned on; ask your Corsa contact if it isn't.

### Install

- **Claude Code:**

  ```
  /plugin marketplace add corsa-labs/corsa-skills
  /plugin install corsa-mcp@corsa-skills
  ```

  Claude Code asks for your **Corsa platform ID** when the plugin is enabled. In the Corsa app, **Settings › Developers › Copilot MCP** shows your MCP URL; the ID is its last part (a UUID). To change it later, open `/config` (or `/plugin`, then the plugin).

- **Cursor:** install **Corsa MCP** from the [Cursor Marketplace](https://cursor.com/marketplace) for the skill, then add the server yourself with an API key (see below). Signing in with your Corsa user (OAuth) isn't available in Cursor yet.

### Choose your region and sign in

Each connection is for one platform: `https://api.corsa.finance/v1/mcp/<platform id>` (US) or `https://api.eu.corsa.finance/v1/mcp/<platform id>` (EU).

- **Claude Code:** the plugin adds two servers with your platform ID filled in: `corsa` (US) and `corsa-eu` (EU). Sign in to the one for your region with `/mcp` and disable the other.
- **Cursor:** signing in with your Corsa user (OAuth) isn't available in Cursor yet, and the plugin adds no server. Connect with an API key of that platform instead: add this to `~/.cursor/mcp.json` (use `api.eu.corsa.finance` for EU):

  ```json
  {
    "mcpServers": {
      "corsa": {
        "url": "https://api.corsa.finance/v1/mcp/<platform id>",
        "headers": { "Authorization": "Bearer ${env:CORSA_API_TOKEN}:${env:CORSA_API_SECRET}" }
      }
    }
  }
  ```

  A Corsa API key is `<API_TOKEN>:<API_SECRET>`. Set the `CORSA_API_TOKEN` and `CORSA_API_SECRET` environment variables to its two parts where Cursor starts, so the secret isn't written in the file, and keep those variables private. The API key must belong to the platform in the URL. The connection then has the API key's access, not your user's.

In Claude Code, sign-in uses OAuth with your Corsa user, and you see what your Corsa role allows. For another platform, add a server of your own for it, e.g. in Claude Code `claude mcp add --scope user --transport http corsa-<name> https://api.corsa.finance/v1/mcp/<platform id>`. The skill works with a Corsa server under any name.

### Troubleshooting

| Problem | What to do |
|---|---|
| `401` or the sign-in fails | You may be signing in to the other region's server: use `corsa` for app.corsa.finance and `corsa-eu` for app.eu.corsa.finance. Check the platform ID too: it must be in the URL path (`/v1/mcp/<platform id>`), since sign-in doesn't work on a URL without one. |
| `400` with `INVALID_PLATFORM_PARAMETER` | Your server URL uses the old `?platform=` form. Change it to `/v1/mcp/<platform id>`. |
| `403` or no tools are listed | You aren't a member of that platform, the MCP server isn't turned on for it, or your role can't read that data. With an API key (Cursor), the key must belong to the platform in the URL. Ask your platform owner. |
| A tool you expect is missing | Your platform owner chooses the allowed toolsets. A server of your own (as above) can narrow them with `?toolsets=`. |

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
