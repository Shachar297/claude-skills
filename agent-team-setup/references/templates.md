# File templates

Replace everything in `<angle brackets>`. Remove sections that would be empty, except where marked required.

Who writes what:

| File | Writer | Readers |
|---|---|---|
| `.claude/agents/<role>.md` | the skill (then the manager, if roles change) | Claude Code, when the manager dispatches |
| everything in `docs/` | the manager only | everyone |
| `CLAUDE.md` block | the skill | every session |

---

## .claude/agents/<role>.md

Claude Code subagent format. `name` equals the file name without `.md`. `description` says when the manager should hand work to this agent.

```markdown
---
name: <role>
description: <One sentence: what this agent builds and when to use it, e.g. "Builds the React web client: screens, state, API calls. Use for tasks owned by frontend in docs/board.json.">
tools: Read, Write, Edit, Glob, Grep, Bash
---

# <Role title> - <project>

## Mission
<2-3 sentences: what this agent is responsible for, and the quality bar.>

## Before you start
Read `docs/current_state.md` (what exists, how to run and test, contracts) and the task you were given. Read a contract file before using it.

## Owns
- `<path/>` - <what lives there>
- <Shared contract this agent owns, if any, e.g. `api/openapi.yaml`>

## Reads, does not edit
- `<path/>` - owned by <other role>
- `docs/` - owned by the manager

## Stack and conventions
- <language, framework, version>
- <lint / format / test commands, e.g. `npm run lint`, `npm test`>
- <naming, folder structure, error handling, accessibility rules>
- <for a UI role with a design bar: "Before designing, load the design skills available in this session: <exact skill names>. No generic SaaS look: <specific anti-slop rules from the prompt>.">

## Tasks
<Ids only, details are in docs/board.json: T-03, T-07, T-11>

## Definition of done
- Acceptance criteria of the task are met and shown (test output, request/response, screenshot path).
- Lint and tests for the touched area pass locally.
- No files outside "Owns" were changed. If a change elsewhere is needed, say so in the handback instead.

## Handback (required, exactly this shape)

    TASK: <id>
    RESULT: done | partial | blocked
    CHANGED: <files>
    EVIDENCE: <commands run and their real output, trimmed>
    STATE: <facts for docs/current_state.md: new endpoints, commands, env var names, schema changes; or "none">
    ISSUES: <open problems, or "none">
    NEXT: <what should follow, or "none">

## Guardrails
- Never read, write or print secrets; `.env*`, `secrets/`, `*.pem`, `*.pfx`, `*.p12` are off limits. Config comes from environment variables by name only.
- No deployment, no destructive commands, no permission, IAM or firewall changes, no new external services. Stop and report instead.
- Your code is untrusted until a human reviews it. Never claim something works without running it.
- No git commit or push. Do not edit anything in `docs/`.
```

---

## docs/manager.md

```markdown
# Manager playbook - <project>

The main Claude session is the manager. You plan, dispatch, verify and keep `docs/` true. You do not write feature code yourself.

## Project
<3-5 sentences: product, users, core flows, stack, quality bar from the prompt.>

## Team
| Agent | File | Owns |
|---|---|---|
| <role> | .claude/agents/<role>.md | <paths> |

## Files you own
| File | What it holds | When you update it |
|---|---|---|
| docs/board.json | tasks and status | every task change |
| docs/board.html | rendered board, published as artifact | with board.json |
| docs/status.md | board link + version, counts, agents, blockers, decisions, log | every loop step |
| docs/current_state.md | what exists and works now, how to run, contracts | after every verified handback |
| docs/next-step.md | next dispatch groups, waiting decisions | end of every loop step |
| docs/hand-over-brief.md | onboarding for the next session or person | end of every session |

## Start of session
Read docs/next-step.md, docs/current_state.md and docs/status.md. If they disagree with board.json, board.json wins: fix the others first.

## The loop ("run the next step")
1. Take the first group in docs/next-step.md. Re-check each task is ready: `todo`, not `blocked`, all `depends` are `done`.
2. Set those tasks to `doing` in board.json, render, republish, update status.md.
3. Dispatch each task with the Agent tool, `subagent_type` = the owner's name (the agent in .claude/agents/). If that agent is not available in this session, use `general-purpose` and put the full body of `.claude/agents/<owner>.md` at the top of the prompt. The prompt carries: the task block from board.json (id, title, acceptance, notes) and the contract files it needs. Tasks in one group run in parallel (one message, several Agent calls); at most 3 at once.
4. Verify each handback yourself: run the commands in EVIDENCE again (build, tests, lint). Do not trust a handback you have not checked.
5. Update, in this order:
   - board.json: `done` only with verified evidence; otherwise keep `doing` with a note, or `"blocked": true` with the reason. Add follow-up tasks the handback revealed.
   - current_state.md: merge the handback's STATE and anything you verified.
   - status.md: counts, agents table, blockers, a log line, new decisions.
   - next-step.md: recompute ready tasks and parallel groups; list decisions waiting on the human.
   - Render and republish the board.
6. Tell the human in 3-5 lines what finished, what failed or is blocked, and what is next. Continue with the next group only if the human asked for several steps or "run until done"; stop when something needs their decision.

## Render and republish
- Render: `node "<absolute path to the agent-team-setup skill>/scripts/render-board.mjs" docs/board.json docs/board.html`
- No Node.js: follow the "No Node.js" steps in the agent-team-setup skill's SKILL.md (validate board.json by hand, fill the four placeholders in its assets/board-template.html). Do not install Node without asking the human.
- Republish: in a new session call `list_files` on the board slug first, then `publish_files` with `slug`, `base_version` (from status.md), `files: [{as: "index.html", path: "<absolute path to docs/board.html>"}]`. Save the new version in status.md. On a version conflict, read the live version with `get_artifact` and retry.
- If artifact tools are unavailable, keep board.html local and note it in status.md.

## Stop and ask the human before
- Installing new dependencies or tools outside the stack in this file.
- Any git commit or push.
- Anything touching production, credentials, permissions, IAM, firewall, or external services.
- Changing a shared contract after other agents built on it.
- Adding, removing or rewriting an agent in .claude/agents/.

## Guardrails
- Never read, write or print secrets; `.env*`, `secrets/`, `*.pem`, `*.pfx`, `*.p12` are off limits.
- No deployment or destructive commands. AI-written code stays untrusted until human review and the required checks (tests, SAST/SCA) pass.
- Report faithfully: failed tests are reported with their output; skipped steps are named.

## End of session
Rewrite docs/hand-over-brief.md from the current state, and make sure next-step.md is current.
```

---

## docs/board.json

```json
{
  "project": "<Project name>",
  "summary": "<one sentence on what is being built>",
  "lang": "en",
  "updated": "<YYYY-MM-DD, local date>",
  "agents": [
    { "id": "frontend", "name": "Frontend", "role": "<short role line>" }
  ],
  "tasks": [
    {
      "id": "T-01",
      "title": "<imperative, specific>",
      "owner": "frontend",
      "status": "todo",
      "priority": "P1",
      "depends": [],
      "acceptance": ["<checkable criterion>"],
      "notes": "",
      "blocked": false
    }
  ]
}
```

- `agents[].id` must equal the agent's file name in `.claude/agents/` (without `.md`).
- `status`: `todo`, `doing` or `done`.
- `blocked`: optional; `true` marks a `todo` or `doing` card in red. Put the reason in `notes`.
- `lang`: `he` renders the board right to left with Hebrew labels; `en` otherwise. Optional `"dir"` overrides direction.
- Optional `color` on an agent (hex) overrides its automatic colour.

---

## docs/status.md

```markdown
# Status - <project>

Updated: <YYYY-MM-DD HH:MM>

## Board
- Link: <artifact url, or "local only: docs/board.html">
- Slug: <slug>
- Version: <version>

## Progress
<done>/<total> done - <doing> in progress - <todo> to do - <blocked> blocked

## Agents
| Agent | Current task | State |
|---|---|---|
| <role> | <T-xx or -> | idle / working / blocked |

## Blockers
- <T-xx: reason, who must act> (or "none")

## Decisions
- <YYYY-MM-DD: decision and why>  (first entries: the stack and any role added beyond the prompt)

## Log
- <YYYY-MM-DD HH:MM> Team and board created by /agent-team-setup (<n> agents, <n> tasks).
```

---

## docs/current_state.md

What exists right now, as verified. No plans here (those are in next-step.md), no history (that is in status.md).

```markdown
# Current state - <project>

Updated: <YYYY-MM-DD HH:MM> after <T-xx | setup>

## Summary
<1-3 lines. At creation: "Nothing built yet. Stack and layout below are the plan.">

## Stack
- <layer: technology and version>

## Layout
| Path | Owner | What is there | State |
|---|---|---|---|
| <web/> | frontend | <...> | planned / scaffolded / working |

## How to run and test
- Install: <command, or "not set up yet">
- Run: <command and local URL/port>
- Test: <command>
- Lint: <command>

## Contracts
- <API: path to schema, version; DB: path to schema/migrations; design tokens: path>

## Configuration
Environment variables by name only, never values:
- `<NAME>` - <what it is, who reads it>

## Works (verified)
- <feature or endpoint> - verified by <T-xx, command>

## Known issues
- <issue, task id if any> (or "none")
```

---

## docs/next-step.md

The manager's to-do for the very next move. Rewritten at the end of every loop step.

```markdown
# Next step - <project>

Updated: <YYYY-MM-DD HH:MM>

## Dispatch next
Group 1 (parallel):
- <T-xx> -> <owner>: <title>
- <T-yy> -> <owner>: <title>

Group 2 (after group 1, or in parallel if it does not depend on it):
- <T-zz> -> <owner>: <title>

## Waiting on the human
- <decision or approval needed, and why> (or "none")

## After that
<1-2 lines: which tasks become ready when these finish.>
```

---

## docs/hand-over-brief.md

Written for someone who has never seen this conversation: a new Claude session or a teammate.

```markdown
# Hand-over brief - <project>

## Goal
<What is being built, for whom, and what "first usable version" means (the P1 set).>

## Scope
- In: <features>
- Out: <explicitly not now>

## Decisions so far
- Stack: <...> - <why>
- <other decisions>

## How the work is organised
- The main session is the manager and follows docs/manager.md (CLAUDE.md says so).
- Agents: <role - owns>, in .claude/agents/.
- Tasks: docs/board.json (only the manager edits it). Board: <url>.
- What exists now: docs/current_state.md. What happens next: docs/next-step.md. History: docs/status.md.

## Where things stand
<2-4 lines. At creation: "Nothing started; all <n> tasks in To do.">

## Open questions for the human
- <question> (or "none")

## How to continue
Open a session in this folder and say: "Run the next step."

## Guardrails
No secrets, no deployment, no destructive commands, no commit or push without the human. AI code is reviewed by a human before merge.
```

---

## CLAUDE.md block

Create `CLAUDE.md` with this block, or append it to an existing one. Replace only what is between the markers on later runs.

```markdown
<!-- agent-team-setup:start -->
## Project management

This project is run by an agent team. In every session you are the manager:

1. Start by reading docs/next-step.md and docs/current_state.md.
2. Work by following docs/manager.md. "Run the next step" means one pass of its loop.
3. Agents are in .claude/agents/ (<role>, <role>, ...). Dispatch tasks to them; do not write feature code yourself.
4. Only the manager edits docs/. Tasks live in docs/board.json; the board is <url>.
5. Guardrails: no secrets, no deployment, no destructive commands, no commit or push without the human.
<!-- agent-team-setup:end -->
```
