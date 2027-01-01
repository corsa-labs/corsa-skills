#!/usr/bin/env node
// Cursor beforeMCPExecution hook for Corsa write and spend tools.
//
// Cursor currently applies only "deny" from this hook to MCP calls, not "ask" (a known
// Cursor issue: https://forum.cursor.com/t/beforemcpexecution-hook-does-not-respect-ask-permission/179026),
// so a prompt can't be relied on. The hook therefore answers:
// - `"deny"` for a call that carries a confirm_token (the one that runs the change or spend):
//   it can't be approved from Cursor yet, so the user makes it in the Corsa app or Claude Code;
// - `"deny"` for a bulk call without a preview_token;
// - `{}` (no decision) for the first call of the confirm round trip (no confirm_token), which
//   the gateway only answers with its summary, and for any other tool.
// Where Claude Code would ask (including when the tool list can't be read), Cursor denies.
// Switch back to "ask" once Cursor applies it. The hook fails closed (cursor.json).
//
// Cursor's input carries the tool name and either the server's `url` (HTTP servers) or
// `command`. A call is checked when its url is a Corsa host, when a stdio server's command
// line carries a Corsa URL (an mcp-remote bridge), or when its tool name carries a Corsa
// server prefix; with none of these and no command, a tool name on the list is still
// checked, since that is the safe side. The tool is found by the same suffix rule as the
// matcher (listedTool), whatever server prefix the name carries.

import { corsaRegion, corsaUrlIn, decide, fallbackAsk, listedTool, loadTools, readStdinJson } from './lib.mjs';

const CURSOR_ASK_ISSUE = 'https://forum.cursor.com/t/beforemcpexecution-hook-does-not-respect-ask-permission/179026';

/** Cursor ignores "ask" for MCP calls, so a call that would need the user's approval is denied. */
function forCursor(result, tool, label) {
  if (!result || result.decision !== 'ask') return result;
  const what = result.kind === 'spend' ? 'Spends' : result.kind === 'write' ? 'Changes' : 'Corsa changes and spends';
  return {
    decision: 'deny',
    kind: result.kind,
    reason:
      `Corsa ${tool} on ${label} was blocked. ${what} can't be approved from Cursor yet, because Cursor doesn't ` +
      `show the plugin's permission prompt for MCP calls (${CURSOR_ASK_ISSUE}). Make this change in the ` +
      'Corsa app, or run it from Claude Code.' +
      (result.kind === 'unknown' ? ` (${result.reason})` : ''),
  };
}

const CORSA_PREFIX = /^(?:mcp__)?(?:plugin_corsa-compliance_|corsa-compliance[:_-])?(corsa(?:-eu)?)(?:__|:|\.)(.+)$/;

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/** The tool arguments as an object; `{}` when there are none; null when they can't be read. */
function parseInput(raw) {
  if (raw === undefined || raw === null || raw === '') return {};
  if (typeof raw !== 'string') return isObject(raw) ? raw : null;
  try {
    const parsed = JSON.parse(raw);
    return isObject(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

/** `{ name, label }` when the call goes to a Corsa server (or might), else null. `name` may keep a server prefix. */
function corsaCall(event) {
  const name = typeof event.tool_name === 'string' ? event.tool_name : '';
  const prefixed = CORSA_PREFIX.exec(name);
  const url = typeof event.url === 'string' ? event.url : typeof event.server_url === 'string' ? event.server_url : null;
  if (url) {
    // The URL decides: any server name the user gave a Corsa host is Corsa.
    const region = corsaRegion(url);
    return region ? { name, label: `Corsa ${region} (${new URL(url).hostname})` } : null;
  }
  // A stdio server whose command line carries a Corsa URL (e.g. `npx mcp-remote https://api.corsa.finance/...`).
  const commandLine = [event.command, ...(Array.isArray(event.args) ? event.args : [])]
    .filter((part) => typeof part === 'string')
    .join(' ');
  const bridged = corsaUrlIn(commandLine);
  if (bridged) return { name, label: `Corsa ${bridged.region} (${new URL(bridged.url).hostname})` };
  if (prefixed) return { name: prefixed[2], label: prefixed[1] };
  if (commandLine.trim() !== '') return null; // a local stdio server with no Corsa URL
  return name ? { name, label: 'a Corsa server' } : null;
}

function emit(result) {
  const out = result
    ? {
        permission: result.decision,
        user_message: result.reason,
        agent_message: result.reason,
      }
    : {};
  process.stdout.write(JSON.stringify(out) + '\n');
}

function check(event) {
  const call = corsaCall(event);
  if (!call) return null;
  let tools;
  try {
    tools = loadTools();
  } catch (error) {
    // The call matched cursor.json and may be a Corsa write we can't check: block it.
    return forCursor(fallbackAsk(call.name, call.label, error), call.name, call.label);
  }
  const tool = listedTool(call.name, tools) ?? call.name;
  const input = parseInput(event.tool_input);
  if (input === null && (tools.write.has(tool) || tools.spend.has(tool))) {
    // Unreadable arguments can't show whether a confirm_token is there: block rather than allow.
    return {
      decision: 'deny',
      kind: 'unknown',
      reason: `Corsa ${tool} on ${call.label} was blocked: the corsa-compliance plugin could not read the call's arguments to check it.`,
    };
  }
  return forCursor(decide(tools, tool, input ?? {}, call.label), tool, call.label);
}

// No process.exit: the process ends once stdout has flushed, so the decision is never cut off on a pipe.
emit(check(await readStdinJson()));
