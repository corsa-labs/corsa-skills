// Tests for the corsa-compliance hooks: run each script the way the client does, with sample
// stdin JSON, and check what it prints.
//
//   node --test corsa-compliance/hooks/test/

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkHooks } from '../check-corsa-tools.mjs';
import { claudeMatcher, loadTools, validateTools } from '../lib.mjs';

const HOOKS = join(dirname(fileURLToPath(import.meta.url)), '..');
const PLUGIN = join(HOOKS, '..');

function run(script, input, { dir = HOOKS } = {}) {
  const res = spawnSync(process.execPath, [join(dir, script)], {
    input: typeof input === 'string' ? input : JSON.stringify(input),
    encoding: 'utf8',
  });
  assert.equal(res.status, 0, `${script} exited ${res.status}: ${res.stderr}`);
  return res.stdout.trim();
}

const claude = (tool_name, tool_input = {}) => {
  const out = run('claude-pre-tool-use.mjs', {
    session_id: 's1',
    hook_event_name: 'PreToolUse',
    tool_name,
    tool_input,
  });
  return out ? JSON.parse(out).hookSpecificOutput : null;
};

const cursor = (event) => JSON.parse(run('cursor-before-mcp.mjs', { hook_event_name: 'beforeMCPExecution', ...event }));

// A copy of the plugin to break on purpose.
function pluginCopy() {
  const dir = mkdtempSync(join(tmpdir(), 'corsa-compliance-hooks-'));
  cpSync(PLUGIN, dir, { recursive: true });
  return join(dir, 'hooks');
}

// --- Claude Code PreToolUse ------------------------------------------------------------

const T = { confirm_token: 'ct-1' };

test('claude: the first call of a write tool (no confirm_token) passes through', () => {
  assert.equal(claude('mcp__plugin_corsa-compliance_corsa__update_alert', { alertId: 'a1', status: 'CLOSED' }), null);
  assert.equal(claude('mcp__plugin_corsa-compliance_corsa-eu__screen_wallet', { address: '0xabc' }), null);
  assert.equal(claude('mcp__plugin_corsa-compliance_corsa__add_note', { text: 'x', confirm_token: '' }), null);
  assert.equal(claude('mcp__plugin_corsa-compliance_corsa__add_note', { text: 'x', confirm_token: '  ' }), null);
});

test('claude: asks before a write tool call with a confirm_token on the plugin US server', () => {
  const out = claude('mcp__plugin_corsa-compliance_corsa__update_alert', { alertId: 'a1', status: 'CLOSED', ...T });
  assert.equal(out.hookEventName, 'PreToolUse');
  assert.equal(out.permissionDecision, 'ask');
  assert.match(out.permissionDecisionReason, /update_alert/);
  assert.match(out.permissionDecisionReason, /write tool/);
  assert.match(out.permissionDecisionReason, /corsa \(US, api\.corsa\.finance\)/);
  assert.match(out.permissionDecisionReason, /runs the change now/);
});

test('claude: asks before a spend tool call with a confirm_token on the plugin EU server', () => {
  const out = claude('mcp__plugin_corsa-compliance_corsa-eu__screen_wallet', { address: '0xabc', ...T });
  assert.equal(out.permissionDecision, 'ask');
  assert.match(out.permissionDecisionReason, /screen_wallet/);
  assert.match(out.permissionDecisionReason, /spend tool/);
  assert.match(out.permissionDecisionReason, /corsa-eu \(EU, api\.eu\.corsa\.finance\)/);
});

test('claude: asks on a server the user added as corsa', () => {
  assert.equal(claude('mcp__corsa__add_note', { text: 'x', ...T }).permissionDecision, 'ask');
  assert.equal(claude('mcp__corsa__add_note', { text: 'x' }), null);
});

test('claude: denies a bulk tool without a preview_token, on either call', () => {
  for (const confirm of [{}, T]) {
    for (const input of [{}, { preview_token: '' }, { preview_token: '  ' }, { preview_token: 42 }]) {
      const out = claude('mcp__plugin_corsa-compliance_corsa__bulk_update_alerts', { filter: {}, ...input, ...confirm });
      assert.equal(out.permissionDecision, 'deny');
      assert.match(out.permissionDecisionReason, /preview_bulk_change/);
    }
  }
});

test('claude: a bulk tool with a preview_token passes the first call and asks on the confirmed one', () => {
  assert.equal(claude('mcp__plugin_corsa-compliance_corsa-eu__bulk_update_cases', { preview_token: 'p1' }), null);
  const out = claude('mcp__plugin_corsa-compliance_corsa-eu__bulk_update_cases', { preview_token: 'p1', ...T });
  assert.equal(out.permissionDecision, 'ask');
});

test('claude: passes through reads, other servers and other tools', () => {
  // Reads pass even with a confirm_token; listed tools on other servers pass without one.
  assert.equal(claude('mcp__plugin_corsa-compliance_corsa__get_entity', { id: 'x', ...T }), null);
  assert.equal(claude('mcp__plugin_corsa-compliance_corsa__preview_bulk_change', { ...T }), null);
  assert.equal(claude('mcp__corsa-mine__get_entity', { id: 'x', ...T }), null);
  assert.equal(claude('mcp__other__update_alert', { id: 'x' }), null);
  assert.equal(claude('mcp__plugin_other_corsa__add_note', { text: 'x' }), null);
  assert.equal(claude('mcp__other__bulk_update_alerts', { filter: {} }), null);
  assert.equal(claude('Bash', { command: 'ls' }), null);
});

test('claude: a Corsa server under another name asks on the confirmed call', () => {
  for (const name of [
    'mcp__corsa-mine__update_alert',
    'mcp__Corsa__update_alert',
    'mcp__CORSA-EU__screen_wallet',
    'mcp__claude_ai_Corsa_US__create_case',
  ]) {
    assert.equal(claude(name, { id: 'a1' }), null, `${name} first call`);
    const out = claude(name, { id: 'a1', ...T });
    assert.equal(out.permissionDecision, 'ask', name);
    assert.match(out.permissionDecisionReason, /carries a confirm_token, Corsa's confirmation argument/);
    assert.match(out.permissionDecisionReason, /runs it now/);
  }
  assert.match(claude('mcp__corsa-mine__update_alert', T).permissionDecisionReason, /on MCP server corsa-mine/);
});

test('claude: a bulk tool on another server asks, not denies, without a preview_token', () => {
  const out = claude('mcp__corsa-mine__bulk_update_alerts', { filter: {}, ...T });
  assert.equal(out.permissionDecision, 'ask');
  assert.match(out.permissionDecisionReason, /no preview_token: on Corsa, call preview_bulk_change first/);
  assert.doesNotMatch(
    claude('mcp__corsa-mine__bulk_update_alerts', { preview_token: 'p', ...T }).permissionDecisionReason,
    /no preview_token/,
  );
  // The known Corsa server still denies it.
  assert.equal(claude('mcp__plugin_corsa-compliance_corsa__bulk_update_alerts', { filter: {}, ...T }).permissionDecision, 'deny');
});

test('claude: asks on every matched call when the tool list cannot be read', () => {
  const dir = pluginCopy();
  writeFileSync(join(dir, 'corsa-tools.json'), '{ not json');
  const out = JSON.parse(
    run('claude-pre-tool-use.mjs', { tool_name: 'mcp__plugin_corsa-compliance_corsa__update_alert', tool_input: {} }, { dir }),
  ).hookSpecificOutput;
  assert.equal(out.permissionDecision, 'ask');
  assert.match(out.permissionDecisionReason, /could not read its tool list/);
});

test('claude: the hook command asks when node is missing', (t) => {
  if (['/usr/bin/node', '/bin/node'].some(existsSync)) return t.skip('node is on the system PATH');
  const config = JSON.parse(readFileSync(join(HOOKS, 'claude-code.json'), 'utf8'));
  const command = config.hooks.PreToolUse[0].hooks[0].command;
  const res = spawnSync('/bin/sh', ['-c', command], {
    input: JSON.stringify({ tool_name: 'mcp__plugin_corsa-compliance_corsa__update_alert' }),
    encoding: 'utf8',
    env: { PATH: '/usr/bin:/bin', CLAUDE_PLUGIN_ROOT: PLUGIN },
  });
  assert.equal(res.status, 0);
  assert.equal(JSON.parse(res.stdout).hookSpecificOutput.permissionDecision, 'ask');
});

test('claude: the PreToolUse matcher selects exactly the listed tool names, on any server', () => {
  const matcher = new RegExp(claudeMatcher(loadTools()));
  for (const name of [
    'mcp__plugin_corsa-compliance_corsa__update_alert',
    'mcp__plugin_corsa-compliance_corsa-eu__start_deep_research',
    'mcp__corsa__bulk_update_cases',
    'mcp__corsa-eu__set_client_tags',
    'mcp__corsa-mine__update_alert',
    'mcp__Corsa__add_note',
    'mcp__other__update_alert',
  ]) {
    assert.ok(matcher.test(name), name);
  }
  for (const name of [
    'mcp__plugin_corsa-compliance_corsa__get_entity',
    'mcp__plugin_corsa-compliance_corsa__update_alert_x',
    'mcp__corsa-mine__get_entity',
    'mcp____update_alert',
    'update_alert',
    'Bash',
  ]) {
    assert.ok(!matcher.test(name), name);
  }
});

// --- Claude Code SessionStart ----------------------------------------------------------

test('claude: SessionStart names the servers and the confirm round trip', () => {
  const out = JSON.parse(run('claude-session-start.mjs', { hook_event_name: 'SessionStart', source: 'startup' }));
  const ctx = out.hookSpecificOutput.additionalContext;
  assert.equal(out.hookSpecificOutput.hookEventName, 'SessionStart');
  assert.match(ctx, /`corsa` \(US, api\.corsa\.finance\)/);
  assert.match(ctx, /`corsa-eu` \(EU, api\.eu\.corsa\.finance\)/);
  assert.match(ctx, /confirmation_required/);
  assert.match(ctx, /confirm_token/);
  assert.match(ctx, /sandbox or production/);
  assert.match(ctx, /corsa:\/\/platform\/profile/);
  assert.match(ctx, /preview_bulk_change/);
  assert.match(ctx, /ask them in chat/);
  assert.doesNotMatch(ctx, /Cursor/);
  assert.match(ctx, /Claude Code shows the user a permission prompt for that call with the token/);
});

// --- Cursor ----------------------------------------------------------------------------

test('cursor: the first call passes through, the confirmed call is denied, on a Corsa URL', () => {
  const url = 'https://api.corsa.finance/v1/mcp?platform=p1';
  assert.deepEqual(cursor({ tool_name: 'update_alert', tool_input: JSON.stringify({ alertId: 'a1' }), url }), {});
  const out = cursor({ tool_name: 'update_alert', tool_input: JSON.stringify({ alertId: 'a1', ...T }), url });
  // Cursor ignores "ask" for MCP calls, so the call that runs the change is denied.
  assert.equal(out.permission, 'deny');
  assert.match(out.user_message, /can't be approved from Cursor yet/);
  assert.match(out.user_message, /Corsa app, or run it from Claude Code/);
  assert.match(out.user_message, /forum\.cursor\.com\/t\/.*179026/);
  assert.equal(out.agent_message, out.user_message);
  const spend = cursor({ tool_name: 'screen_wallet', tool_input: JSON.stringify(T), url: 'https://api.eu.corsa.finance/v1/mcp' });
  assert.equal(spend.permission, 'deny');
  assert.match(spend.user_message, /^Corsa screen_wallet on Corsa EU .*Spends can't be approved/);
  assert.match(out.user_message, /update_alert/);
  assert.match(out.agent_message, /Corsa US/);
});

test('cursor: a bulk tool needs a preview_token on either call, and its confirmed call is denied', () => {
  const url = 'https://api.eu.corsa.finance/v1/mcp';
  const noPreview = cursor({ tool_name: 'bulk_update_cases', tool_input: '{}', url });
  assert.equal(noPreview.permission, 'deny');
  assert.match(noPreview.user_message, /preview_bulk_change/);
  assert.match(cursor({ tool_name: 'bulk_update_cases', tool_input: JSON.stringify(T), url }).user_message, /preview_bulk_change/);
  assert.deepEqual(cursor({ tool_name: 'bulk_update_cases', tool_input: JSON.stringify({ preview_token: 'p' }), url }), {});
  for (const tool_input of [JSON.stringify({ preview_token: 'p', ...T }), { preview_token: 'p', ...T }]) {
    const out = cursor({ tool_name: 'bulk_update_cases', tool_input, url });
    assert.equal(out.permission, 'deny');
    assert.match(out.user_message, /can't be approved from Cursor yet/);
  }
});

test('cursor: denies a matched Corsa call when the tool list cannot be read', () => {
  const dir = pluginCopy();
  writeFileSync(join(dir, 'corsa-tools.json'), '{ not json');
  const out = JSON.parse(
    run('cursor-before-mcp.mjs', { tool_name: 'update_alert', tool_input: '{}', url: 'https://api.corsa.finance/v1/mcp' }, { dir }),
  );
  assert.equal(out.permission, 'deny');
  assert.match(out.user_message, /could not read its tool list/);
});

test('cursor: checks a prefixed name without a URL', () => {
  assert.equal(cursor({ tool_name: 'corsa-eu:screen_subject', tool_input: JSON.stringify(T) }).permission, 'deny');
  assert.equal(cursor({ tool_name: 'mcp__plugin_corsa-compliance_corsa__add_note', tool_input: JSON.stringify(T) }).permission, 'deny');
  assert.deepEqual(cursor({ tool_name: 'corsa-eu:screen_subject', tool_input: '{}' }), {});
});

test('cursor: a Corsa URL decides, whatever server prefix the tool name carries', () => {
  for (const tool_name of ['corsa-mine:update_alert', 'mcp__corsa-mine__update_alert', 'Corsa.US.update_alert']) {
    const url = 'https://api.corsa.finance/v1/mcp?platform=p2';
    const out = cursor({ tool_name, tool_input: JSON.stringify(T), url });
    assert.equal(out.permission, 'deny', tool_name);
    assert.match(out.user_message, /^Corsa update_alert on Corsa US/);
    assert.deepEqual(cursor({ tool_name, tool_input: '{}', url }), {}, tool_name);
    assert.deepEqual(cursor({ tool_name: tool_name.replace('update_alert', 'get_entity'), tool_input: JSON.stringify(T), url }), {});
  }
});

test('cursor: denies a Corsa write whose arguments cannot be read', () => {
  const url = 'https://api.corsa.finance/v1/mcp';
  for (const tool_input of ['{ not json', JSON.stringify(JSON.stringify(T)), '[1]', 'null', 42, ['x']]) {
    const out = cursor({ tool_name: 'update_alert', tool_input, url });
    assert.equal(out.permission, 'deny', JSON.stringify(tool_input));
    assert.match(out.user_message, /could not read the call's arguments/);
  }
  assert.deepEqual(cursor({ tool_name: 'update_alert', url }), {});
  assert.deepEqual(cursor({ tool_name: 'get_entity', tool_input: '{ not json', url }), {});
});

test('cursor: denies when the tool list cannot be read, for every call it would check', () => {
  const dir = pluginCopy();
  writeFileSync(join(dir, 'corsa-tools.json'), '{ not json');
  for (const event of [
    { tool_name: 'update_alert', tool_input: '{}', server_url: 'https://api.eu.corsa.finance/v1/mcp' },
    { tool_name: 'update_alert', tool_input: '{}' },
    { tool_name: 'corsa:update_alert', tool_input: '{}' },
  ]) {
    assert.equal(JSON.parse(run('cursor-before-mcp.mjs', event, { dir })).permission, 'deny', JSON.stringify(event));
  }
});

test('cursor: passes through reads, other servers and stdio servers', () => {
  const url = 'https://api.corsa.finance/v1/mcp';
  assert.deepEqual(cursor({ tool_name: 'get_entity', tool_input: '{}', url }), {});
  const t = JSON.stringify(T);
  assert.deepEqual(cursor({ tool_name: 'get_entity', tool_input: t, url }), {});
  assert.deepEqual(cursor({ tool_name: 'update_alert', tool_input: t, url: 'https://mcp.example.com/mcp' }), {});
  assert.deepEqual(cursor({ tool_name: 'update_alert', tool_input: t, command: 'npx some-server' }), {});
  assert.deepEqual(cursor({ tool_name: 'other:update_alert', tool_input: t, url: 'https://x.example/mcp' }), {});
});

test('cursor: a stdio bridge to a Corsa URL is checked, whatever the server is named', () => {
  const t = JSON.stringify(T);
  for (const event of [
    { command: 'npx mcp-remote https://api.corsa.finance/v1/mcp?platform=p1' },
    { command: 'npx', args: ['-y', 'mcp-remote', 'https://api.eu.corsa.finance/v1/mcp?platform=p1'] },
  ]) {
    assert.deepEqual(cursor({ tool_name: 'corsa-mine:update_alert', tool_input: '{}', ...event }), {});
    const out = cursor({ tool_name: 'corsa-mine:update_alert', tool_input: t, ...event });
    assert.equal(out.permission, 'deny', JSON.stringify(event));
    assert.match(out.user_message, /Corsa update_alert on Corsa (US|EU) \(api(\.eu)?\.corsa\.finance\)/);
  }
  // A bridge to another host is not Corsa.
  assert.deepEqual(
    cursor({ tool_name: 'update_alert', tool_input: t, command: 'npx mcp-remote https://mcp.example.com/mcp' }),
    {},
  );
});

test('cursor: finds the tool by the matcher\'s suffix rule, whatever the prefix', () => {
  const t = JSON.stringify(T);
  const url = 'https://api.corsa.finance/v1/mcp';
  for (const tool_name of ['corsa-mine_update_alert', 'corsa-mine:update_alert', 'a.b.update_alert', 'update_alert']) {
    assert.equal(cursor({ tool_name, tool_input: t, url }).permission, 'deny', tool_name);
    assert.equal(cursor({ tool_name, tool_input: t }).permission, 'deny', `${tool_name} without a url`);
  }
  // The longest listed tool wins: this is the bulk tool, so it needs a preview_token.
  const out = cursor({ tool_name: 'corsa-mine_bulk_update_alerts', tool_input: '{}', url });
  assert.equal(out.permission, 'deny');
  assert.match(out.user_message, /preview_token/);
  // Not a listed tool, so not checked.
  assert.deepEqual(cursor({ tool_name: 'corsa-mine_update_alerts_x', tool_input: t, url }), {});
});

test('cursor: the MCP hook fails closed, and its command fails (not allows) when node is missing', (t) => {
  const config = JSON.parse(readFileSync(join(HOOKS, 'cursor.json'), 'utf8'));
  const entry = config.hooks.beforeMCPExecution[0];
  // Cursor treats a failed hook as "no decision" unless failClosed is set; with it, the call is blocked.
  assert.equal(entry.failClosed, true);
  if (['/usr/bin/node', '/bin/node'].some(existsSync)) return t.skip('node is on the system PATH');
  const res = spawnSync('/bin/sh', ['-c', entry.command], {
    input: JSON.stringify({ tool_name: 'update_alert', tool_input: '{}', url: 'https://api.corsa.finance/v1/mcp' }),
    encoding: 'utf8',
    env: { PATH: '/usr/bin:/bin', CURSOR_PLUGIN_ROOT: PLUGIN },
  });
  assert.notEqual(res.status, 0);
  assert.equal(res.stdout.trim(), '');
});

test('cursor: sessionStart returns additional_context', () => {
  const out = JSON.parse(run('cursor-session-start.mjs', { hook_event_name: 'sessionStart' }));
  assert.match(out.additional_context, /api\.eu\.corsa\.finance/);
  assert.match(out.additional_context, /In Cursor the call with the token is blocked/);
  assert.match(out.additional_context, /Corsa app or in Claude Code/);
});

// --- corsa-tools.json check ------------------------------------------------------------

test('config: Cursor gets the same servers as Claude Code, each with its own client ID', () => {
  const servers = (file) => JSON.parse(readFileSync(join(PLUGIN, file), 'utf8')).mcpServers;
  const manifest = JSON.parse(readFileSync(join(PLUGIN, '.cursor-plugin/plugin.json'), 'utf8'));
  const cursorServers = servers(manifest.mcpServers);
  const urls = (all) => Object.fromEntries(Object.entries(all).map(([name, server]) => [name, server.url]));
  assert.deepEqual(urls(cursorServers), urls(servers('.mcp.json')));

  const ids = Object.values(cursorServers).map((server) => server.auth.CLIENT_ID);
  assert.ok(ids.every((id) => /^[A-Za-z0-9]{32}$/.test(id)));
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(Object.values(cursorServers).every((server) => !('CLIENT_SECRET' in server.auth)));
});

test('check: the committed tool list and matchers are consistent', () => {
  assert.deepEqual(checkHooks(), []);
});

test('check: every bulk tool must be a write tool', () => {
  assert.deepEqual(validateTools({ write: ['update_alert'], spend: [], bulk: ['bulk_update_alerts'] }), [
    'bulk tool bulk_update_alerts is not in "write"',
  ]);
});

test('check: rejects bad shapes, duplicates and overlaps', () => {
  assert.ok(validateTools([]).length);
  assert.ok(validateTools({ write: 'x', spend: [], bulk: [] }).length);
  assert.ok(validateTools({ write: ['a', 'a'], spend: [], bulk: [] }).some((e) => /twice/.test(e)));
  assert.ok(validateTools({ write: ['a'], spend: ['a'], bulk: [] }).some((e) => /both/.test(e)));
  assert.ok(validateTools({ write: ['Bad-Name'], spend: [], bulk: [] }).some((e) => /invalid/.test(e)));
  assert.ok(validateTools({ write: ['a'], spend: [], bulk: [], extra: [] }).some((e) => /unknown key/.test(e)));
});

test('check: a stale matcher fails, and --fix rewrites it', () => {
  const dir = pluginCopy();
  const tools = JSON.parse(readFileSync(join(dir, 'corsa-tools.json'), 'utf8'));
  tools.write.push('close_alert');
  writeFileSync(join(dir, 'corsa-tools.json'), JSON.stringify(tools));
  const problems = checkHooks(dir);
  assert.equal(problems.length, 2);
  assert.match(problems.join('\n'), /out of date/);
  assert.deepEqual(checkHooks(dir, { fix: true }), []);
  assert.deepEqual(checkHooks(dir), []);
  assert.match(readFileSync(join(dir, 'claude-code.json'), 'utf8'), /close_alert/);
});

test('check: the Cursor MCP hook must fail closed', () => {
  const dir = pluginCopy();
  const config = JSON.parse(readFileSync(join(dir, 'cursor.json'), 'utf8'));
  delete config.hooks.beforeMCPExecution[0].failClosed;
  writeFileSync(join(dir, 'cursor.json'), JSON.stringify(config));
  assert.match(checkHooks(dir).join('\n'), /must set "failClosed": true/);
});

test('check: an invalid tool list fails the check', () => {
  const dir = pluginCopy();
  writeFileSync(join(dir, 'corsa-tools.json'), JSON.stringify({ write: [], spend: ['screen_wallet'], bulk: ['bulk_x'] }));
  assert.match(checkHooks(dir).join('\n'), /bulk tool bulk_x is not in "write"/);
});
