# Templates

Use these layouts for the files in `.app-review/`. Keep IDs stable across files and rounds so items can be traced from finding -> work item -> release note -> QA result.

ID scheme: findings `F<round>-<nn>` (F1-07), work items `W<round>-<nn>` (W1-03, list source findings), carried items keep their original ID.

---

## findings.md

```markdown
# Round N - User findings
Persona: <who I am acting as and what I am trying to get done>
Environment: <frontend URL, backend URL, commit/branch, test account used (no secrets)>
Coverage: <pages visited x/y, endpoints exercised x/y, anything skipped and why>

## Summary
- Total: <n> (Bugs <n>, UX <n>, Missing features <n>, API <n>, Performance <n>, Accessibility <n>, Security <n>)
- Top 5 pain points: ...
- Overall impression: <2-4 sentences>

## Findings

### F1-01 - <short precise title>
- Area: <page/route + component> | <METHOD /api/path>
- Type: Bug | UX | Missing feature | API | Performance | Accessibility | Security | Content
- Severity: Critical | High | Medium | Low
- Steps to reproduce:
  1. ...
- Actual: ...
- Expected / desired: ...
- Evidence: <console error, status + trimmed body, screenshot path>
- Notes: <suggested direction, related findings>
```

## board.md

```markdown
# Round N - Product board

## Scope of this round
In: W1-01..W1-12 | Deferred: W1-13.. (reason) | Needs user decision: ...

## Work items
Leave out the Tracker ID column when the board is only in local files.

| ID | Tracker ID | Title | Role | Priority | Effort | Depends on | Source |
|----|------------|-------|------|----------|--------|------------|--------|

### W1-01 - <title>
- Story: As a <persona> I want <capability> so that <benefit>
- Acceptance criteria:
  - [ ] Given ..., when ..., then ...
- Role: Frontend | Backend | Full-stack | UX/UI | QA automation | DevOps | Security | Data
- Priority: P0 | P1 | P2 | P3   Effort: S | M | L
- Source findings: F1-03, F1-11
- Notes: <technical hints, risks>

## Needs user decision
- <item> - options and trade-off
```

## release-notes.md (per round, for QA)

```markdown
# Round N - Release notes for QA
Build: <branch/commit> | How to run: <commands>

## Verification results (dev)
- Build: <command> - pass/fail
- Lint / type-check: <command> - pass/fail
- Tests: <command> - <passed>/<total>, <new tests added>

## Delivered
### W1-01 - <title>
- What changed: ...
- Where: <page / endpoint / files>
- How to verify: 1. ... 2. ...
- Tests: <test files/cases added>
- Limitations: ...

## Not finished
- W1-09 - <reason>
```

## qa-report.md

```markdown
# Round N - QA sanity report
Tested build: <branch/commit> | Date: <date>

| ID | Title | Result | Evidence / notes |
|----|-------|--------|------------------|
| W1-01 | ... | Pass | ... |

## Smoke regression (core journeys)
| Journey | Result | Notes |

## Reopened / carried to next round
- W1-05 - <what failed>
```

## RELEASE_NOTES.md (final)

```markdown
# <App name> - Release notes (<date>)

## Summary
<What improved, in 3-5 sentences.> Rounds run: <n>/3. Stopped because: <user satisfied | round limit>.
Found <n> | Delivered <n> | Deferred <n> | Needs decision <n>

## New features
- <title> (W1-02) - <one line, user-facing>
## Improvements
## Bug fixes
## API changes
- <METHOD /path> - <change, breaking? migration notes>

## Quality
- Tests added: <n> | Final build/lint/tests: <results with commands>
- QA: <pass n / fail n> - smoke regression: <result>

## Known issues
## Remaining backlog
| ID | Title | Priority | Role |
## Needs your decision

## Review notice
All changes were produced by an AI agent and must go through human code review and any security and QA checks that apply to this project before merge or release. Nothing was committed, pushed, deployed or written to a task tracker unless stated above.
```
