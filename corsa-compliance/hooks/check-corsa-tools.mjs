#!/usr/bin/env node
// CI check for the corsa-compliance hooks: corsa-tools.json is valid (every bulk tool is also a
// write tool, no name twice, no tool both write and spend), and the matchers in
// claude-code.json and cursor.json are the ones generated from it, and the Cursor hook
// fails closed.
//
//   node corsa-compliance/hooks/check-corsa-tools.mjs        # check, exit 1 on a problem
//   node corsa-compliance/hooks/check-corsa-tools.mjs --fix  # rewrite the two matchers

import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { HOOKS_DIR, TOOLS_FILE, claudeMatcher, cursorMatcher, validateTools } from './lib.mjs';

export function checkHooks(dir = HOOKS_DIR, { fix = false } = {}) {
  const problems = [];
  let raw;
  try {
    raw = JSON.parse(readFileSync(join(dir, 'corsa-tools.json'), 'utf8'));
  } catch (error) {
    return [`corsa-tools.json: ${error.message}`];
  }
  const errors = validateTools(raw);
  if (errors.length) return errors.map((e) => `corsa-tools.json: ${e}`);
  const tools = { list: [...raw.write, ...raw.spend] };

  const targets = [
    { file: 'claude-code.json', event: 'PreToolUse', script: 'claude-pre-tool-use.mjs', want: claudeMatcher(tools) },
    { file: 'cursor.json', event: 'beforeMCPExecution', script: 'cursor-before-mcp.mjs', want: cursorMatcher(tools), failClosed: true },
  ];
  for (const t of targets) {
    const path = join(dir, t.file);
    let config;
    try {
      config = JSON.parse(readFileSync(path, 'utf8'));
    } catch (error) {
      problems.push(`${t.file}: ${error.message}`);
      continue;
    }
    const entries = (config.hooks?.[t.event] ?? []).filter((entry) =>
      JSON.stringify(entry).includes(t.script),
    );
    if (entries.length !== 1) {
      problems.push(`${t.file}: expected one ${t.event} entry that runs ${t.script}, found ${entries.length}`);
      continue;
    }
    if (t.failClosed && entries[0].failClosed !== true) {
      // Cursor runs a failed hook (no node, crash, timeout) as "no decision" unless it fails closed.
      problems.push(`${t.file}: the ${t.event} entry must set "failClosed": true`);
    }
    if (entries[0].matcher !== t.want) {
      if (fix) {
        entries[0].matcher = t.want;
        writeFileSync(path, JSON.stringify(config, null, 2) + '\n');
      } else {
        problems.push(`${t.file}: the ${t.event} matcher is out of date with corsa-tools.json (run with --fix)`);
      }
    }
  }
  return problems;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const problems = checkHooks(HOOKS_DIR, { fix: process.argv.includes('--fix') });
  for (const p of problems) console.error(`✗ ${p}`);
  if (problems.length) process.exitCode = 1;
  else console.log(`✓ ${TOOLS_FILE.split('/').slice(-2).join('/')} and the hook matchers are consistent`);
}
