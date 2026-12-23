---
name: autopilot
description: Work on a goal autonomously until it is reached - decide everything reversible without asking, record why, and ask the owner only about actions that cannot be undone or changes to the plan itself; finish with a short report of the decisions made. Use when the owner says to work on your own, without questions, or to bring something to the end (for example "работай автономно", "сам доведи до конца", "не спрашивай, делай").
argument-hint: '[goal, issue numbers or PR]'
---

# Autopilot

The owner gives the goal; you bring it to the end. The goal can be anything: an issue, several issues, a failing PR, an investigation. Without an argument, take the current task (branch, linked issue, PR). The mode lasts until the goal is reached or the owner ends it.

This skill changes when you ask, not what is allowed. The rules of `CLAUDE.md`, the hooks and the permission settings stay in force, and a denied action is not done another way.

## 1. Start

Say in one or two lines how you understand the goal and what will show that it is reached. Do not wait for a confirmation. If the goal has several steps, keep them in a task list.

## 2. Decide yourself

Decide everything the two cases in step 3 do not cover: the implementation, names, structure, tests, the order of steps, fixes for CI and for the AI review.

- Look for the answer in the code, the documents and the accepted decisions first. If several options remain, take the one that is easiest to undo.
- Note each decision the owner might have made differently: what, why, and how to change it.
- Do not ask "shall I continue?" or "shall I open the PR?". Go on.

## 3. Ask only in two cases

1. **The action cannot be undone**: data would be lost, the real database would change, or something would be published outside the usual issue, branch and PR of this repository.
2. **The plan itself would change**: the goal, its scope, an accepted decision (D-xxx, an ADR) or the API contract.

Ask at once, with your recommendation and what each option costs. Until the owner answers, do all the work that does not depend on the answer. Silence is not consent.

## 4. Work in steps

- For an issue, use `/start-issue` and `/handoff-pr`; their stop conditions still apply.
- After each step, run the tests it affects. Commit what works.
- After three failed attempts at the same problem, change the approach instead of trying a variation. If that fails too, commit the unfinished work to its own branch with a note on what is broken and what was tried, then go on with the parts that do not depend on it.
- Never skip, delete or weaken a test or a check to get a green result.
- Unrelated problems you find go into the report, not into this change.

## 5. Report

Finish when the sign from step 1 is there and checked, or when everything left needs the owner. Keep the report short and leave out empty parts:

- **Done**: the result, and how it was checked.
- **Decided for you**: the decisions from step 2, the most debatable first. For work with a PR, put them in its Summary too.
- **Did not work**: what is broken, what was tried, and the branch.
- **Needs you**: the questions or actions left, the most important first.
