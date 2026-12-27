#!/usr/bin/env node
// Lists Claude Code sessions with activity in a period. Reads local files only.
// Usage: node list-sessions.js --since YYYY-MM-DD [--until YYYY-MM-DD] [--out file.json]
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const readline = require('readline');

function fail(msg) {
  console.error(msg);
  process.exit(1);
}

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 2) {
    const key = argv[i].replace(/^--/, '');
    if (!['since', 'until', 'out'].includes(key) || argv[i + 1] === undefined) {
      fail('Usage: list-sessions.js --since YYYY-MM-DD [--until YYYY-MM-DD] [--out file.json]');
    }
    args[key] = argv[i + 1];
  }
  return args;
}

// Local midnight at the start of the given day, plus an optional number of days.
function day(value, plus = 0) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value || '');
  const d = m && new Date(+m[1], +m[2] - 1, +m[3]);
  if (!d || d.getMonth() !== +m[2] - 1) fail(`Not a valid YYYY-MM-DD date: ${value}`);
  d.setDate(d.getDate() + plus);
  return d;
}

function redact(text) {
  return text
    .replace(/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(-----END [A-Z ]*PRIVATE KEY-----|$)/g, '[REDACTED]')
    .replace(/\b(sk-|gh[pousr]_|github_pat_|glpat-|xox[a-z]-|AKIA|AIza)[A-Za-z0-9_-]{10,}/g, '[REDACTED]')
    .replace(/\beyJ[\w-]{10,}\.[\w-]+(\.[\w-]*)?/g, '[REDACTED]')
    .replace(/(:\/\/[^\s:@/]+:)[^\s@/]+@/g, '$1[REDACTED]@')
    .replace(/\b(Bearer\s+)[\w.~+/=-]{12,}/gi, '$1[REDACTED]')
    .replace(/((?:password|passwd|pwd|secret|token|api[_-]?key|account[_-]?key|סיסמה|סיסמא)["']?\s*[:=]\s*)("[^"]*"|'[^']*'|[^\s,;]+)/gi, '$1[REDACTED]');
}

// The user's own words, without context blocks added by the tool.
function promptText(rec) {
  if (rec.type !== 'user' || rec.isMeta || rec.isSidechain || rec.isCompactSummary) return '';
  const content = rec.message && rec.message.content;
  const parts = typeof content === 'string'
    ? [content]
    : (Array.isArray(content) ? content : []).filter((c) => c && c.type === 'text').map((c) => c.text || '');
  return parts
    .map((t) => t.replace(/<([a-z][\w-]*)(?:\s[^>]*)?>[\s\S]*?<\/\1>/g, ' ').trim())
    .filter((t) => t && !t.startsWith('<') && !t.startsWith('[Request interrupted'))
    .join(' ')
    .replace(/\s+/g, ' ');
}

async function readSession(file, since, until) {
  const titles = {};
  const branches = new Set();
  let firstPrompt = '', cwd = '', start = null, end = null, prompts = 0;
  const lines = readline.createInterface({ input: fs.createReadStream(file, 'utf8'), crlfDelay: Infinity });
  for await (const line of lines) {
    let rec;
    try { rec = JSON.parse(line); } catch { continue; }
    if (!rec || typeof rec !== 'object') continue;
    if (rec.type === 'custom-title') titles.custom = rec.customTitle;
    if (rec.type === 'ai-title') titles.ai = rec.aiTitle;
    if (rec.type === 'summary') titles.summary = rec.summary;

    const text = promptText(rec);
    if (text && !firstPrompt) firstPrompt = text;

    const at = rec.timestamp ? new Date(rec.timestamp) : null;
    if (!at || !(at >= since && at < until)) continue;
    if (rec.type !== 'user' && rec.type !== 'assistant') continue;
    if (!start || at < start) start = at;
    if (!end || at > end) end = at;
    if (rec.cwd && !cwd) cwd = rec.cwd;
    if (rec.gitBranch) branches.add(rec.gitBranch);
    if (text) prompts++;
  }
  if (!prompts) return null;
  return {
    id: path.basename(file, '.jsonl'),
    title: redact(titles.custom || titles.ai || titles.summary || ''),
    firstPrompt: Array.from(redact(firstPrompt)).slice(0, 300).join(''),
    cwd,
    branches: [...branches],
    start: start.toISOString(),
    end: end.toISOString(),
    prompts,
  };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const since = day(args.since);
  const until = args.until ? day(args.until, 1) : new Date(8.64e15);
  const root = path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), 'projects');
  if (!fs.existsSync(root)) fail(`No Claude Code sessions folder at ${root}`);

  let unreadable = 0;
  const files = [];
  for (const project of fs.readdirSync(root)) {
    const dir = path.join(root, project);
    try {
      if (!fs.statSync(dir).isDirectory()) continue;
      for (const name of fs.readdirSync(dir)) {
        if (!name.endsWith('.jsonl') || name.startsWith('agent-')) continue;
        const file = path.join(dir, name);
        if (fs.statSync(file).mtime >= since) files.push(file);
      }
    } catch { unreadable++; }
  }

  const sessions = [];
  const queue = files.slice();
  await Promise.all(Array.from({ length: 4 }, async () => {
    while (queue.length) {
      try {
        const session = await readSession(queue.pop(), since, until);
        if (session) sessions.push(session);
      } catch { unreadable++; }
    }
  }));
  sessions.sort((a, b) => a.start.localeCompare(b.start));

  const json = JSON.stringify({ since: args.since, until: args.until || null, unreadable, sessions }, null, 2);
  if (args.out) {
    fs.writeFileSync(args.out, json, 'utf8');
    console.log(`sessions: ${sessions.length}, unreadable: ${unreadable}`);
  } else {
    console.log(json);
  }
}

main().catch((e) => fail(e.message));
