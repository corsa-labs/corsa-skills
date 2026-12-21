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
// `command`. Only a call whose url is a Corsa host, or whose tool name carries a Corsa
// server prefix, is checked; with neither, a tool name on the list is still checked,
// since that is the safe side.

import { corsaRegion, decide, fallbackAsk, loadTools, readStdinJson } from './lib.mjs';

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

const CORSA_PREFIX = /^(?:mcp__)?(?:plugin_corsa-mcp_|corsa-mcp[:_-])?(corsa(?:-eu)?)(?:__|:|\.)(.+)$/;

function parseInput(raw) {
  if (typeof raw !== 'string') return raw && typeof raw === 'object' ? raw : {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

/** `{ tool, label }` when the call goes to a Corsa server (or might), else null. */
function corsaCall(event) {
  const name = typeof event.tool_name === 'string' ? event.tool_name : '';
  const prefixed = CORSA_PREFIX.exec(name);
  const tool = prefixed ? prefixed[2] : name;
  const url = typeof event.url === 'string' ? event.url : typeof event.server_url === 'string' ? event.server_url : null;
  if (url) {
    const region = corsaRegion(url);
    return region ? { tool, label: `Corsa ${region} (${new URL(url).hostname})` } : null;
  }
  if (prefixed) return { tool, label: prefixed[1] };
  if (typeof event.command === 'string' && event.command !== '') return null; // a local stdio server
  return tool ? { tool, label: 'a Corsa server' } : null;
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

const event = await readStdinJson();
const call = corsaCall(event);
if (!call) {
  emit(null);
} else {
  let tools;
  try {
    tools = loadTools();
  } catch (error) {
    // Only block when the name looks like one of ours; we can't read the list to tell.
    emit(CORSA_PREFIX.test(event.tool_name ?? '') || event.url ? forCursor(fallbackAsk(call.tool, call.label, error), call.tool, call.label) : null);
    process.exit(0);
  }
  emit(forCursor(decide(tools, call.tool, parseInput(event.tool_input), call.label), call.tool, call.label));
}
