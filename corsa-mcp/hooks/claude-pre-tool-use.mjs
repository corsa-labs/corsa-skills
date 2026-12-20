#!/usr/bin/env node
// Claude Code PreToolUse hook for Corsa write and spend tools.
// Asks the user before each call (even when the tool is allowlisted) and refuses a bulk
// call without a preview_token. Prints nothing for any other tool, so the normal
// permission flow applies.

import { decide, fallbackAsk, loadTools, parseClaudeToolName, readStdinJson, serverLabel } from './lib.mjs';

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

const event = await readStdinJson();
const parsed = parseClaudeToolName(event.tool_name);
if (parsed) {
  const label = serverLabel(parsed.server);
  let tools;
  try {
    tools = loadTools();
  } catch (error) {
    emit(fallbackAsk(parsed.tool, label, error));
    process.exit(0);
  }
  emit(decide(tools, parsed.tool, event.tool_input ?? {}, label));
}
