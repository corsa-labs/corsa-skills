#!/usr/bin/env node
// Claude Code PreToolUse hook for Corsa write and spend tools.
// Asks the user before a call that carries a confirm_token (the one that runs the change),
// even when the tool is allowlisted, and refuses a bulk call without a preview_token. The
// first call of the confirm round trip (no confirm_token) passes through: the gateway only
// answers it with confirmation_required. Prints nothing for any other tool, so the normal
// permission flow applies.
//
// The matcher sends a listed tool name on any server here. On the plugin's corsa / corsa-eu
// servers the rules above apply; on any other server (such as a Corsa server the user added
// as corsa-mine) the hook asks only when the call carries a confirm_token (decideOther).

import { decide, decideOther, fallbackAsk, loadTools, parseClaudeToolName, readStdinJson, serverLabel } from './lib.mjs';

function emit(result) {
  if (!result) return;
  process.stdout.write(
    JSON.stringify({
      hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        permissionDecision: result.decision,
        permissionDecisionReason: result.reason,
      },
    }) + '\n',
  );
}

function check(event) {
  const parsed = parseClaudeToolName(event.tool_name);
  if (!parsed) return null;
  const label = parsed.known ? serverLabel(parsed.server) : parsed.server;
  let tools;
  try {
    tools = loadTools();
  } catch (error) {
    return fallbackAsk(parsed.tool, label, error);
  }
  const input = event.tool_input ?? {};
  return parsed.known ? decide(tools, parsed.tool, input, label) : decideOther(tools, parsed.tool, input, label);
}

// No process.exit: the process ends once stdout has flushed, so the decision is never cut off on a pipe.
emit(check(await readStdinJson()));
