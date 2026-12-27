---
name: agent-team-setup
description: Scaffold a multi-agent team for a new project from one prompt, as one working unit. Writes Claude Code subagents in .claude/agents/<role>.md, a manager playbook and all project state under docs/ (manager.md, board.json + kanban board artifact with To do / In progress / Done, status.md, current_state.md, next-step.md, hand-over-brief.md), and a CLAUDE.md block that makes every session run as the manager. Use whenever the user types /agent-team-setup with a project description, or asks to "set up agents for", "create an agent team", "split this project between agents", "build a board and agents for my app", even if they don't say "skill".
---

# Agent team setup

One prompt in, a working agent team out. The prompt describes a product and, usually, the roles wanted (for example "restaurant bill-splitting app, I want frontend, backend, database, designed ANTISLOP UI").

## How the unit works

```
CLAUDE.md block ──> every session starts as the manager and reads docs/current_state.md + docs/next-step.md
docs/manager.md ──> the loop: pick ready tasks from docs/board.json, dispatch them to .claude/agents/<role>,
                    verify the handback, then update every file in docs/ and republish the board
.claude/agents/*  ─> do one task each, read docs/current_state.md, never write docs/, return a fixed handback
```

The main session is the manager. Claude Code subagents cannot start other subagents, so the manager is not a file in `.claude/agents/`; it is the playbook `docs/manager.md` that the main session follows. The manager is the only writer of `docs/`, so the files never disagree.

## What gets written

All paths are relative to the current working directory (the project root).

| File | Purpose | Updated |
|---|---|---|
| `.claude/agents/<role>.md` | One subagent per role: frontmatter + brief. Callable by name. | When roles change |
| `docs/manager.md` | The manager playbook: the loop, dispatch, verification, which file to update when. | When the process changes |
| `docs/board.json` | Every task and its status. Source of truth for tasks. | Every task change |
| `docs/board.html` | Rendered from `board.json`, published as a private artifact. | With board.json |
| `docs/status.md` | Board link and version, progress counts, who is on what, blockers, decisions, log. | Every loop step |
| `docs/current_state.md` | What exists and works right now: components, how to run and test, contracts, env var names, known issues. | After every verified handback |
| `docs/next-step.md` | The exact next moves: tasks to dispatch next and in which parallel groups, decisions waiting on the human. | End of every loop step |
| `docs/hand-over-brief.md` | Onboarding for a fresh session or a new person: goal, scope, decisions, how to continue. | End of every session |
| `CLAUDE.md` (block) | Marked block telling each session to act as the manager. | Once |

Templates for every file are in [references/templates.md](references/templates.md). Read it before writing.

## Workflow

### 1. Read the prompt

The text after `/agent-team-setup` is the project description. If it is empty or too vague to plan (no product, no goal), ask one short question and stop. Otherwise do not ask; make sensible choices and list them in the report.

Pull out: product and core user flows, roles requested, stack named (if none, choose a common, boring stack and say so), quality bars (for example "ANTISLOP" means a crafted, non-generic UI), and the language the user wrote in.

### 2. Check the target folder

Look for `.claude/agents/`, `docs/manager.md`, `docs/board.json`, `docs/status.md`, `docs/current_state.md`, `docs/next-step.md`, `docs/hand-over-brief.md`, and an existing `<!-- agent-team-setup:start -->` block in `CLAUDE.md`. If any exist, show which and ask whether to overwrite, merge (add new agents and tasks, keep log and decisions) or stop. Never overwrite silently. Agent files in `.claude/agents/` that this skill did not plan are left alone.

### 3. Plan the team

- One agent per requested role, slug in kebab-case: `frontend`, `backend`, `database`, `ui-designer`, ...
- Keep 2 to 6 agents. Add an unrequested role only when the plan clearly needs it (for example `qa` when nobody owns tests) and name it in the report as an addition.
- Give every agent a disjoint set of owned paths (for example `web/`, `api/`, `db/`, `web/src/styles/`), so agents can run in parallel without editing the same files. Shared contracts (API schema, DB schema, design tokens) have exactly one owner; the others read them. Nobody but the manager owns `docs/`.
- If the prompt asks for designed UI, the UI agent's brief tells it to load the design skills available in the session before designing (check the skills list; for example `ui-ux-pro-max`, `frontend-design`, `vectorlab-ux-skills:anti-slop`). Name only skills that actually exist.

### 4. Break the work into tasks

- 12 to 30 tasks, ids `T-01`, `T-02`, ... Each is owned by exactly one agent and small enough for one agent run (one feature slice, one schema, one screen).
- Every task has: title, owner, priority (`P1` must-have for a first usable version, `P2` should, `P3` nice), `depends` (ids), and 1 to 3 acceptance criteria that can be checked (a test passes, an endpoint returns X, a screen renders at 375px).
- Order: contracts first (data model, API contract, design tokens), then vertical slices, then polish and tests.
- All tasks start in `todo`. Nothing is marked done that was not done.

### 5. Write the files

Follow [references/templates.md](references/templates.md). Rules:

- File contents in English (code-adjacent docs), unless the user asks otherwise. The board's UI language follows the user's language: set `"lang": "he"` for Hebrew prompts, `"en"` otherwise.
- Each fact lives in one file. Task details only in `board.json`; agent files list task ids. `status.md` is history and counts, `current_state.md` is what exists now, `next-step.md` is what happens next. They link to each other instead of repeating.
- `next-step.md` at creation lists the first ready tasks (no unmet dependencies), grouped so that each group can run in parallel (different owners, disjoint paths).
- `current_state.md` at creation says nothing is built yet and records the chosen stack, planned folders and contracts to be written.
- No secrets anywhere: no keys, tokens, passwords or connection strings, not even placeholders that look real. Config goes through environment variables named in the brief, values never.
- `CLAUDE.md`: if it does not exist, create it with the block from the templates. If it exists, append the block at the end (or replace an existing block between the same markers); never change anything outside the markers.

### 6. Render and publish the board

1. Write `docs/board.json` (schema in the templates file).
2. Render it:
   ```
   node "<this skill's directory>/scripts/render-board.mjs" docs/board.json docs/board.html
   ```
   The script validates the data (unique ids, known owners and statuses, existing dependencies) and exits non-zero with a list of problems. Fix them and render again.

   **No Node.js** (`node --version` fails): do not install it without asking. Render by hand instead, which gives the same file:
   1. Check `board.json` yourself against the same rules: unique task and agent ids, every `owner` is an agent id, `status` is `todo`, `doing` or `done`, every `depends` id exists, no `done` task is `blocked`. Set `updated` to today's local date if missing.
   2. Read `assets/board-template.html` from this skill and replace: `__TITLE__` with `<project> board` (HTML-escaped), `__LANG__` with `lang`, `__DIR__` with `rtl` for he/ar/fa/ur, otherwise `ltr` (or `dir` if set), and `__BOARD_JSON__` with the board as one line of JSON in which every `<` is written as `\u003c`.
   3. Write the result to `docs/board.html` and tell the user in the report that Node.js was missing and the board was rendered by hand.
3. Publish `docs/board.html` as an artifact, if the `claude-artifacts` tools are available: call `guide` with `intent: "other"` and `topic: "pages"` once per session, then `publish_files` with `files: [{as: "index.html", path: "<absolute path to docs/board.html>"}]`, `title: "<Project> board"` and `icon: "board"`. It is created private to the user.
4. Write the returned `slug`, `version` and `url` into `docs/status.md` (Board section). The manager needs them to republish.
5. If the artifact tools are missing or the publish fails, keep the local `docs/board.html`, say so in the report, and leave the Board section with the local path only.

### 7. Check the unit

Before reporting, confirm: every task `owner` has a file `.claude/agents/<owner>.md` whose `name` matches; every agent file lists only task ids that exist in `board.json`; `next-step.md` names only ready tasks; `status.md` counts match `board.json`; the `CLAUDE.md` block points to files that exist. Fix any mismatch.

### 8. Report

Reply in the user's language, short:

- The team (agent, owns, number of tasks) as a small table.
- The board link.
- Choices you made that the user did not specify (stack, added roles), and whether `CLAUDE.md` was created or appended to.
- How to start: open a **new** session in this folder (Claude Code loads `.claude/agents/` at session start) and say "Run the next step" (Hebrew: "תריץ את הצעד הבא"). The `CLAUDE.md` block makes that session act as the manager.

## Guardrails written into every brief

These go into every agent file and into `docs/manager.md`:

- Never read, write or print secrets; `.env*`, `secrets/`, `*.pem`, `*.pfx`, `*.p12` are off limits.
- No production deployment, no destructive commands (`rm -rf`, `git push --force`, dropping databases outside a local dev DB), no permission, IAM or firewall changes. Anything like that stops and goes to the human.
- AI-written code is untrusted until a human reviews it and the required checks (tests, SAST/SCA) pass. Agents run the local tests they can; the manager never marks a task done without evidence.
- No new external services, MCP servers, plugins or webhooks unless the human approves.
- Git commit or push only when the human asks.
