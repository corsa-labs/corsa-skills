#!/usr/bin/env node
// Claude Code SessionStart hook: tells the agent which Corsa servers are configured and
// how writes and spends are confirmed.

import { loadTools, readStdinJson, sessionContext } from './lib.mjs';

await readStdinJson().catch(() => ({}));
process.stdout.write(
  JSON.stringify({
    hookSpecificOutput: {
      hookEventName: 'SessionStart',
      additionalContext: sessionContext(loadTools(), undefined, 'Claude Code'),
    },
  }) + '\n',
);
