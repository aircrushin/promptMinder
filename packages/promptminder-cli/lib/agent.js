const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { parseArgs } = require('./cli');

const CLI_PATH = path.resolve(__dirname, '../bin/promptminder.js');

function fail(message) {
  process.stderr.write(`${JSON.stringify({ error: { message } }, null, 2)}\n`);
  process.exit(1);
}

function requireString(value, message) {
  if (!value || typeof value !== 'string' || !value.trim()) fail(message);
  return value.trim();
}

function pushOption(command, key, value) {
  if (value !== undefined && value !== null && value !== '') command.push(`--${key}`, String(value));
}

function readJsonInput(args) {
  const sources = [args.input && 'inline', args['input-file'] && 'file', args.stdin && 'stdin'].filter(Boolean);
  if (sources.length > 1) fail('Use only one of --input, --input-file, or --stdin');
  if (sources.length === 0) return {};
  let raw = '';
  if (args.input) raw = args.input;
  else if (args['input-file']) {
    try { raw = fs.readFileSync(path.resolve(process.cwd(), args['input-file']), 'utf8'); }
    catch (error) { fail(`Unable to read input file: ${error.message}`); }
  } else {
    if (process.stdin.isTTY) fail('--stdin was set but no stdin stream is available');
    raw = fs.readFileSync(0, 'utf8');
  }
  if (!raw.trim()) return {};
  try { return JSON.parse(raw); } catch (error) { fail(`Invalid JSON input: ${error.message}`); }
}

function buildCommand(action, spec, input) {
  const command = [...action.split('.')];
  for (const field of spec.pos || []) command.push(requireString(input[field], `${action} requires "${field}"`));
  for (const field of spec.req || []) pushOption(command, field, requireString(input[field], `${action} requires "${field}"`));
  if (spec.yes) command.push('--yes');
  for (const opt of spec.opts || []) {
    const [flag, key = flag] = Array.isArray(opt) ? opt : [opt];
    pushOption(command, flag, input[key]);
  }
  if (spec.requireChange && command.length === 3) fail(`${action} requires at least one field to change`);
  return command;
}

const SKILL_OPTS = ['team', 'search', 'version', 'title', 'target', 'out-dir', 'source-url', 'license', 'source-version'];
const ACTION_SPECS = {
  'skill.list': { opts: SKILL_OPTS },
  'skill.get': { pos: ['id'], opts: SKILL_OPTS },
  'skill.import': { pos: ['directory'], opts: SKILL_OPTS },
  'skill.update': { pos: ['id', 'directory'], opts: SKILL_OPTS },
  'skill.install': { pos: ['id'], opts: SKILL_OPTS },
  'team.list': { opts: ['team'] },
  'prompt.list': { opts: ['team', 'tag', 'search', 'page', 'limit'] },
  'prompt.get': { pos: ['id'], opts: ['team'] },
  'prompt.create': { req: ['title', 'content'], opts: ['description', 'tags', 'version', 'team'] },
  'prompt.update': { pos: ['id'], opts: ['title', 'description', 'content', 'tags', 'version', 'team'], requireChange: true },
  'prompt.delete': { pos: ['id'], yes: true, opts: ['team'] },
  'tag.list': { opts: ['team', ['include-public', 'includePublic']] },
  'tag.create': { req: ['name'], opts: ['team'] },
  'tag.update': { pos: ['id'], req: ['name'], opts: ['team'] },
  'tag.delete': { pos: ['id'], yes: true, opts: ['team'] },
};

function usage() {
  return [
    'promptminder-agent <action> [--input <json> | --input-file <path> | --stdin]', '', 'Actions:',
    '  skill.list | skill.get | skill.import | skill.update | skill.install',
    '  team.list', '  prompt.list', '  prompt.get', '  prompt.create', '  prompt.update', '  prompt.delete',
    '  tag.list', '  tag.create', '  tag.update', '  tag.delete', '', 'Examples:',
    '  promptminder-agent prompt.list',
    '  promptminder-agent prompt.get --input "{\\"id\\":\\"prompt-id\\"}"',
    '  cat payload.json | promptminder-agent prompt.create --stdin',
  ].join('\n');
}

function runPromptminderAgentCli(argv = process.argv.slice(2)) {
  const args = parseArgs(argv);
  const action = args._[0];
  if (!action || action === 'help' || args.help) { process.stdout.write(`${usage()}\n`); process.exit(0); }
  const spec = ACTION_SPECS[action];
  if (!spec) fail(`Unknown action: ${action}`);
  const command = buildCommand(action, spec, readJsonInput(args));
  const result = spawnSync(process.execPath, [CLI_PATH, ...command], { stdio: 'inherit', env: process.env });
  if (result.error) fail(`Unable to execute CLI: ${result.error.message}`);
  process.exit(result.status === null ? 1 : result.status);
}

module.exports = { runPromptminderAgentCli, usage };
