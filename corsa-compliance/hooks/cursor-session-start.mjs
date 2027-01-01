#!/usr/bin/env node
// Cursor sessionStart hook: tells the agent which Corsa servers are configured and how
// writes and spends are confirmed.

import { loadTools, readStdinJson, sessionContext } from './lib.mjs';

await readStdinJson().catch(() => ({}));
process.stdout.write(JSON.stringify({ additional_context: sessionContext(loadTools(), undefined, 'Cursor') }) + '\n');
