const { handleWorkspaceSkill } = require('./workspace-skills');
const fs = require('fs');
const os = require('os');
const path = require('path');

const EXIT_CODES = { SUCCESS: 0, BUSINESS_ERROR: 1, CONFIG_ERROR: 2, NETWORK_ERROR: 3 };
const DEFAULT_BASE_URL = 'https://www.prompt-minder.com';
const CONFIG_DIR = path.join(os.homedir(), '.promptminder');
const CONFIG_PATH = path.join(CONFIG_DIR, 'config.json');
const BUNDLED_SKILLS_DIR = path.join(__dirname, '..', 'skills');

const printJson = (value, stream = process.stdout) => stream.write(`${JSON.stringify(value, null, 2)}\n`);

function fail(message, exitCode = EXIT_CODES.CONFIG_ERROR, status = null) {
  printJson({ error: { message, status } }, process.stderr);
  process.exit(exitCode);
}

function parseArgs(argv) {
  const parsed = { _: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === '--') continue;
    if (!token.startsWith('--')) { parsed._.push(token); continue; }
    const key = token.slice(2);
    const next = argv[i + 1];
    if (!next || next.startsWith('--')) { parsed[key] = true; continue; }
    parsed[key] = next;
    i += 1;
  }
  return parsed;
}

function readConfigFile() {
  try { return fs.existsSync(CONFIG_PATH) ? JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8')) : {}; }
  catch (error) { fail(`Unable to read config file at ${CONFIG_PATH}: ${error.message}`); }
}

function writeConfigFile(nextConfig) {
  try { fs.mkdirSync(CONFIG_DIR, { recursive: true }); fs.writeFileSync(CONFIG_PATH, JSON.stringify(nextConfig, null, 2)); }
  catch (error) { fail(`Unable to write config file at ${CONFIG_PATH}: ${error.message}`); }
}

function requireValue(value, message) {
  if (!value || typeof value !== 'string' || !value.trim()) fail(message);
  return value.trim();
}

async function resolvePromptContent(args) {
  const sources = [args.content && 'inline', args['content-file'] && 'file', args.stdin && 'stdin'].filter(Boolean);
  if (sources.length > 1) fail('Use only one of --content, --content-file, or --stdin');
  if (args.content !== undefined) return args.content;
  if (args['content-file']) {
    try { return fs.readFileSync(path.resolve(process.cwd(), args['content-file']), 'utf8'); }
    catch (error) { fail(`Unable to read content file: ${error.message}`); }
  }
  if (args.stdin) {
    if (process.stdin.isTTY) fail('--stdin was set but no stdin stream is available');
    const chunks = [];
    for await (const chunk of process.stdin) chunks.push(chunk);
    return Buffer.concat(chunks).toString('utf8');
  }
  return undefined;
}

async function requestJson(config, { method = 'GET', endpoint, query = null, body, teamId }) {
  const baseUrl = requireValue(config.baseUrl, 'Missing base URL.');
  const token = requireValue(config.token, 'Missing token. Pass --token or run promptminder auth login.');
  const url = new URL(endpoint, baseUrl);
  if (query) {
    for (const [k, v] of Object.entries(query)) {
      if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, String(v));
    }
  }
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), config.timeout);
  try {
    const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, ...(teamId && { 'X-Team-Id': teamId }) };
    const response = await fetch(url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal: controller.signal });
    clearTimeout(timeoutId);
    const rawText = await response.text();
    let data = null;
    if (rawText) { try { data = JSON.parse(rawText); } catch { data = { raw: rawText }; } }
    if (!response.ok) {
      fail(data?.error || data?.message || `HTTP ${response.status}`, response.status === 401 ? EXIT_CODES.CONFIG_ERROR : EXIT_CODES.BUSINESS_ERROR, response.status);
    }
    return data;
  } catch (error) {
    clearTimeout(timeoutId);
    if (error.name === 'AbortError') fail(`Request timed out after ${config.timeout}ms`, EXIT_CODES.NETWORK_ERROR);
    fail(`Network error: ${error.message}`, EXIT_CODES.NETWORK_ERROR);
  }
}

function usage() {
  return [
    'promptminder auth login --token <token>',
    'promptminder auth logout',
    'promptminder team list',
    'promptminder prompt list [--team <id>] [--tag <tag>] [--search <text>] [--page <n>] [--limit <n>]',
    'promptminder prompt get <id> [--team <id>]',
    'promptminder prompt create --title <text> [--description <text>] [--content <text> | --content-file <path> | --stdin] [--tags <csv>] [--version <text>] [--team <id>]',
    'promptminder prompt update <id> [--title <text>] [--description <text>] [--content <text> | --content-file <path> | --stdin] [--tags <csv>] [--version <text>] [--team <id>]',
    'promptminder prompt delete <id> [--team <id>] --yes',
    'promptminder tag list [--team <id>] [--include-public <true|false>]',
    'promptminder tag create --name <text> [--team <id>]',
    'promptminder tag update <id> --name <text> [--team <id>]',
    'promptminder tag delete <id> [--team <id>] --yes',
    'promptminder skill list [--team <id>] [--search <text>]',
    'promptminder skill get <id> [--team <id>] [--version <label>]',
    'promptminder skill import <directory> [--team <id>] [--title <text>] [--version <label>] [--source-url <url>] [--license <spdx>] [--source-version <ref>]',
    'promptminder skill update <id> <directory> [--team <id>] [--version <new-label>]',
    'promptminder skill install <id> [--team <id>] [--version <label>] [--target cursor-user|cursor-project|claude|codex] [--out-dir <directory>]',
    'promptminder skills list',
    'promptminder skills install [--target cursor-user|cursor-project|claude|codex] [--skill <name>] [--force]',
    'promptminder skills path',
  ].join('\n');
}

async function handleAuth(args) {
  const action = args._[1];
  if (action === 'login') {
    const token = requireValue(args.token, '--token is required');
    const validation = await requestJson({ baseUrl: DEFAULT_BASE_URL, token, timeout: Number(args.timeout || 30000) }, { endpoint: '/api/teams' });
    writeConfigFile({ token });
    return printJson({ success: true, base_url: DEFAULT_BASE_URL, teams: validation?.teams || [] });
  }
  if (action === 'logout') {
    const { token: _removed, ...rest } = readConfigFile();
    writeConfigFile(rest);
    return printJson({ success: true });
  }
  fail(`Unknown auth command: ${action || '(missing)'}\n${usage()}`);
}

async function handlePrompt(args, config) {
  const [, action, id] = args._;
  const teamId = args.team;
  if (action === 'list') return printJson(await requestJson(config, { endpoint: '/api/prompts', query: { tag: args.tag, search: args.search, page: args.page, limit: args.limit }, teamId }));
  if (action === 'get') { requireValue(id, 'prompt get requires <id>'); return printJson(await requestJson(config, { endpoint: `/api/prompts/${id}`, teamId })); }
  if (action === 'create') {
    const title = requireValue(args.title, '--title is required');
    const content = requireValue(await resolvePromptContent(args), 'prompt create requires content via --content, --content-file, or --stdin');
    return printJson(await requestJson(config, { method: 'POST', endpoint: '/api/prompts', body: { title, description: args.description, content, tags: args.tags, version: args.version }, teamId }));
  }
  if (action === 'update') {
    requireValue(id, 'prompt update requires <id>');
    const content = await resolvePromptContent(args);
    const body = Object.fromEntries([['title', args.title], ['description', args.description], ['content', content], ['tags', args.tags], ['version', args.version]].filter(([, v]) => v !== undefined));
    if (Object.keys(body).length === 0) fail('prompt update requires at least one field to change');
    return printJson(await requestJson(config, { method: 'POST', endpoint: `/api/prompts/${id}`, body, teamId }));
  }
  if (action === 'delete') {
    requireValue(id, 'prompt delete requires <id>');
    if (!args.yes) fail('Destructive commands require --yes');
    return printJson(await requestJson(config, { method: 'DELETE', endpoint: `/api/prompts/${id}`, teamId }));
  }
  fail(`Unknown prompt command: ${action || '(missing)'}\n${usage()}`);
}

async function handleTag(args, config) {
  const [, action, id] = args._;
  const teamId = args.team;
  if (action === 'list') return printJson(await requestJson(config, { endpoint: '/api/tags', query: { includePublic: args['include-public'] }, teamId }));
  if (action === 'create') return printJson(await requestJson(config, { method: 'POST', endpoint: '/api/tags', body: { name: requireValue(args.name, '--name is required'), scope: teamId ? 'team' : 'personal' }, teamId }));
  if (action === 'update') { requireValue(id, 'tag update requires <id>'); return printJson(await requestJson(config, { method: 'PATCH', endpoint: '/api/tags', query: { id }, body: { name: requireValue(args.name, '--name is required') }, teamId })); }
  if (action === 'delete') { requireValue(id, 'tag delete requires <id>'); if (!args.yes) fail('Destructive commands require --yes'); return printJson(await requestJson(config, { method: 'DELETE', endpoint: '/api/tags', query: { id }, teamId })); }
  fail(`Unknown tag command: ${action || '(missing)'}\n${usage()}`);
}

function parseFrontmatter(text) {
  const match = text.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!match) return {};
  const result = {};
  for (const line of match[1].split(/\r?\n/)) {
    const colonAt = line.indexOf(':');
    if (colonAt === -1) continue;
    result[line.slice(0, colonAt).trim()] = line.slice(colonAt + 1).trim().replace(/^['"]|['"]$/g, '');
  }
  return result;
}

const listBundledSkills = () => (fs.existsSync(BUNDLED_SKILLS_DIR)
  ? fs.readdirSync(BUNDLED_SKILLS_DIR).filter((e) => fs.existsSync(path.join(BUNDLED_SKILLS_DIR, e, 'SKILL.md')))
  : []);

function resolveTargetDir(target, cwd) {
  const home = os.homedir();
  const dirs = {
    'cursor-user': path.join(home, '.cursor', 'skills'),
    'cursor-project': path.join(cwd || process.cwd(), '.cursor', 'skills'),
    claude: path.join(home, '.claude', 'skills'),
    codex: path.join(home, '.agents', 'skills'),
  };
  if (!dirs[target]) fail(`Unknown --target "${target}". Valid values: cursor-user, cursor-project, claude, codex`);
  return dirs[target];
}

function copyDirRecursive(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src)) {
    const s = path.join(src, entry);
    const d = path.join(dest, entry);
    if (fs.statSync(s).isDirectory()) copyDirRecursive(s, d);
    else fs.copyFileSync(s, d);
  }
}

function handleSkills(args) {
  const action = args._[1];
  if (action === 'list') {
    return printJson({ skills: listBundledSkills().map((name) => ({ name, description: parseFrontmatter(fs.readFileSync(path.join(BUNDLED_SKILLS_DIR, name, 'SKILL.md'), 'utf8')).description || '' })) });
  }
  if (action === 'install') {
    const targetDir = resolveTargetDir(args.target || 'cursor-user');
    const skills = listBundledSkills();
    if (skills.length === 0) fail('No bundled skills found', EXIT_CODES.BUSINESS_ERROR);
    const toInstall = args.skill ? skills.filter((s) => s === args.skill) : skills;
    if (toInstall.length === 0) fail(`Skill "${args.skill}" not found. Available: ${skills.join(', ')}`, EXIT_CODES.BUSINESS_ERROR);
    const installed = [];
    const skipped = [];
    for (const skillName of toInstall) {
      const dest = path.join(targetDir, skillName);
      if (fs.existsSync(dest) && !args.force) { skipped.push(skillName); continue; }
      copyDirRecursive(path.join(BUNDLED_SKILLS_DIR, skillName), dest);
      installed.push(skillName);
    }
    return printJson({
      success: true, target: targetDir, installed,
      skipped: skipped.length > 0 ? skipped : undefined,
      hint: skipped.length > 0 ? 'Pass --force to overwrite existing skills.' : undefined,
    });
  }
  if (action === 'path') return printJson({ skills_dir: BUNDLED_SKILLS_DIR });
  fail(`Unknown skills command: ${action || '(missing)'}. Valid: list, install, path\n${usage()}`);
}

async function main(argv = process.argv.slice(2)) {
  const args = parseArgs(argv);
  const command = args._[0];
  if (!command || command === 'help' || args.help) { process.stdout.write(`${usage()}\n`); process.exit(EXIT_CODES.SUCCESS); }
  if (command === 'auth') return handleAuth(args);
  const config = { baseUrl: DEFAULT_BASE_URL, token: args.token || process.env.PROMPTMINDER_TOKEN || readConfigFile().token || null, timeout: Number(args.timeout || 30000) };
  if (command === 'team') {
    if (args._[1] !== 'list') fail(`Unknown team command: ${args._[1] || '(missing)'}\n${usage()}`);
    return printJson(await requestJson(config, { endpoint: '/api/teams' }));
  }
  if (command === 'prompt') return handlePrompt(args, config);
  if (command === 'tag') return handleTag(args, config);
  if (command === 'skill') return printJson(await handleWorkspaceSkill(args, config, requestJson, resolveTargetDir));
  if (command === 'skills') return handleSkills(args);
  fail(`Unknown command: ${command}\n${usage()}`);
}

const runPromptminderCli = (argv) => main(argv).catch((error) => fail(error.message, EXIT_CODES.BUSINESS_ERROR));

module.exports = { runPromptminderCli, usage, parseArgs, handleSkills, listBundledSkills, parseFrontmatter, resolveTargetDir, BUNDLED_SKILLS_DIR };
