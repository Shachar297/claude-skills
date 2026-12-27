#!/usr/bin/env node
// Render board.json into a self-contained board.html using the skill's template.
// Usage: node render-board.mjs [board.json] [board.html]
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const [, , src = 'board.json', out = 'board.html'] = process.argv;

let data;
try {
  data = JSON.parse(readFileSync(src, 'utf8'));
} catch (e) {
  console.error(`Cannot read ${src}: ${e.message}`);
  process.exit(1);
}

const errors = [];
const STATUS = new Set(['todo', 'doing', 'done']);
if (!data.project) errors.push('missing "project"');
if (!Array.isArray(data.agents) || !data.agents.length) errors.push('"agents" must be a non-empty array');
if (!Array.isArray(data.tasks)) errors.push('"tasks" must be an array');

const agentIds = new Set();
for (const a of data.agents || []) {
  if (!a.id) errors.push('agent without "id"');
  else if (agentIds.has(a.id)) errors.push(`duplicate agent id ${a.id}`);
  agentIds.add(a.id);
}
const taskIds = new Set();
for (const t of data.tasks || []) {
  if (!t.id) { errors.push(`task without "id": ${t.title || '?'}`); continue; }
  if (taskIds.has(t.id)) errors.push(`duplicate task id ${t.id}`);
  taskIds.add(t.id);
}
for (const t of data.tasks || []) {
  if (!t.title) errors.push(`${t.id}: missing title`);
  if (!agentIds.has(t.owner)) errors.push(`${t.id}: unknown owner "${t.owner}"`);
  if (!STATUS.has(t.status)) errors.push(`${t.id}: status must be todo, doing or done (got "${t.status}")`);
  for (const d of t.depends || []) {
    if (!taskIds.has(d)) errors.push(`${t.id}: depends on unknown task ${d}`);
    if (d === t.id) errors.push(`${t.id}: depends on itself`);
  }
  if (t.blocked && t.status === 'done') errors.push(`${t.id}: a done task cannot be blocked`);
}
if (errors.length) {
  console.error(`board.json has ${errors.length} problem(s):\n- ` + errors.join('\n- '));
  process.exit(1);
}

if (!data.updated) {
  const d = new Date();
  data.updated = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
const lang = data.lang || 'en';
const dir = data.dir || (/^(he|ar|fa|ur)/.test(lang) ? 'rtl' : 'ltr');
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// JSON inside <script>: escape "<" so "</script>" in a title cannot close the tag.
const json = JSON.stringify(data).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');

const tpl = readFileSync(join(here, '..', 'assets', 'board-template.html'), 'utf8');
const html = tpl
  .replace(/__TITLE__/g, () => esc(`${data.project} board`))
  .replace(/__LANG__/g, () => esc(lang))
  .replace(/__DIR__/g, () => dir)
  .replace('__BOARD_JSON__', () => json);

writeFileSync(out, html, 'utf8');
const n = s => data.tasks.filter(t => t.status === s).length;
console.log(`Wrote ${resolve(out)}: ${data.tasks.length} tasks (todo ${n('todo')}, doing ${n('doing')}, done ${n('done')}, blocked ${data.tasks.filter(t => t.blocked).length}), ${data.agents.length} agents.`);
