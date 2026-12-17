---
name: agent-upkeep
description: Use for scheduled or requested upkeep in the Elements monorepo. Scheduled rounds reduce ESLint suppressions, adopt one disabled rule, or raise coverage for one file. A manual request can also target a quarantined test.
---

# Agent Upkeep

Run one reviewable round and produce at most one pull request. Follow the user’s scope and authorization for manual requests.

## Hard Constraints

These are not suggestions. If you violate any constraint, stop the run and report instead of opening a pull request.

1. **One task per run.** The selection script chooses the task type and target.
2. A coverage round stays within one source file and its tests. A bug round stays within one tightly coupled module. Lint Mode A adopts one rule. Lint Mode B may fix up to 10 suppressed violations in one ESLint package context.
3. Keep up to 150 changed lines and four changed files per round, excluding generated suppressions. Mode A excludes files changed mechanically by ESLint from the file cap. Their lines still count. Mode B may touch up to 10 selected source files within the 150-line cap. Use a smaller batch if needed.
4. **No public API changes.** Do not add, rename, or remove exported symbols, custom element tags, properties, attributes, slots, events, CSS custom properties, or CSS parts. Do not edit `package.json` exports. If a fix requires an API change, stop and report instead.
5. **No dependency changes.** Do not add, remove, or bump any dependency.
6. **No behavior change on refactors.** Coverage, type, and lint tasks must be behavior-preserving. Only the bug task may change behavior, and only in the way its failing test describes.
7. **CI must pass locally before you open the pull request.** Never dismiss a failure as unrelated.
8. **Stop if an unmerged `topic/upkeep/*` branch exists on the remote.** The selection script enforces this constraint to guarantee one pull request at a time without an API.

## Prepare the Run

1. Read the root `AGENTS.md` and run `git status --short --branch`. Preserve existing work. Use a clean checkout for scheduled work.
2. Fetch `origin`, resolve the current default branch, and base the work on it. Never push directly to the default branch.
3. Verify GitHub access with `gh auth status` before relying on GitHub metadata or preparing a pull request.

## Deterministic Selection

Scheduled rounds alternate between coverage and lint. Run `mise exec -- pnpm run ci:all` to establish the CI baseline and generate coverage summaries. A forced lint or bug selection can run without coverage summaries.

After that preparation, run the selection script before inspecting or choosing a task. Always treat it as the source of truth for what to work on:

```shell
mise exec -- node .agents/skills/agent-upkeep/scripts/select-task.js
```

Before ranking coverage candidates, the script validates each coverage summary against the source and configuration files in its project. It ignores missing, unreadable, or older summaries. If no summary is fresh, the coverage task emits nothing, and the rotation continues.

The script is authoritative for:

- task type rotation and priority order
- in-flight detection, read from unmerged `topic/upkeep/*` branches on the remote
- the list of lint rules that are currently off and their difficulty ranking
- candidate discovery and ranking for every task
- the guardrail values echoed back to you

When a scheduled task has no eligible work, the selector tries the other task in the rotation. Read the JSON fields `task`, `target`, and `rationale`, plus `targets` for lint Mode B. If the script returns `selected: false`, report the reason and stop.

If the script exits non-zero without printing valid JSON because an environmental operation failed, make one safe recovery attempt for that operation and rerun the selector once. If the retry fails, stop and report the original failure, the recovery attempt, and the retry result without opening a pull request. Do not use recovery to override a `selected: false` result or second-guess task selection.

To force a task type during development, pass `--task=coverage|lint|bug`. Scheduled runs must not pass this flag.

## Task: coverage

Raise unit test coverage for a **single source file** that is below the 90% threshold.

- Read the [authoring-tests skill](/.agents/skills/authoring-tests/SKILL.md) and follow its guidance before writing any test.
- Regenerate the selected project's coverage before editing to record the baseline: `cd <project> && mise exec -- pnpm run test:coverage`.
- The script picks the file with the smallest number of uncovered lines, because that yields the smallest pull request. Trust it.
- Add tests to the existing `*.test.ts` beside the source file. Do not create a new test file unless none exists.
- After editing the tests, rerun `mise exec -- pnpm run test:coverage` from the selected project to refresh `coverage-summary.json`.
- Cover real behavior through the public component surface. Do not test private fields, do not call `#private` methods reflectively, and do not add tests that only exist to move the number.
- If the uncovered lines are unreachable or defensive, the correct change may be to delete the dead branch rather than test it. Prefer deletion when the branch is genuinely unreachable, and say so in the pull request body.
- **Done when** the metric that made the target eligible improves, other coverage holds, and `pnpm run test` passes.

<!-- vale Vale.Spelling = NO -->

## Task: lint

Prefer reducing existing [ESLint bulk suppressions](https://eslint.org/docs/latest/use/suppressions). When the selector finds no eligible entries, it may choose one disabled rule for adoption.

For either mode, use the selector's `workingDirectory` and `suppressionsFile`. Match that package's normal ESLint config and file scope. The examples use `.` for packages whose normal command lints the whole directory. Omit the ESLint cache when inspecting, generating, or pruning suppressions so the results reflect current types and declarations.

If typed lint reports unresolved imports or error-typed values, verify that the required declarations exist and that the normal lint graph builds them before treating those findings as source debt.

### Mode A: adopt

Only rules marked `'off'` under the incremental-adoption marker in the shared TypeScript config are eligible.

1. Set the selected rule to `'error'`. ESLint bulk suppressions require error severity.
2. In each selected package, collect diagnostics and any mechanical fixes for that rule. Create a temporary empty baseline if the explicit suppression path requires an existing file.

   ```shell
   mise exec -- pnpm exec eslint --format json --suppressions-location <suppressionsFile> .
   ```

3. Apply safe mechanical fixes for the selected rule when they fit the diff cap. Keep any hand edits within one source file or tightly coupled module. Generate suppressions for the remaining findings in each package:

   ```shell
   mise exec -- pnpm exec eslint --suppressions-location <suppressionsFile> --suppress-rule <rule> .
   ```

4. Remove any temporary empty baseline. If a package gained a suppression file, include it in the lint task's Wireit inputs. Check that existing counts for other rules are intact.

Mode A is complete when the selected rule is an error, remaining findings appear in the generated baseline, and verification passes.

### Mode B: burn down

The selector ranks the smallest suppression groups first and fills one package's batch. Each entry in `targets` gives a repository-relative file, rule, baseline `count`, and `maxFixes` for this round. A single group may be partially fixed. The top-level `target` and `rule` identify the first entry in the batch.

1. Run the package's ESLint command with `--format json` and inspect each selected file's `suppressedMessages` for the reported rule. Use the live diagnostics to locate fixes. Count only diagnostics removed by a source fix.
2. Fix up to each entry's `maxFixes` and up to 10 reported violations in total. Use a smaller subset if the fixes grow beyond the scope or diff cap. Preserve behavior and types.
3. Prune from the reported `workingDirectory` using the full normal lint scope:

   ```shell
   mise exec -- pnpm exec eslint --prune-suppressions --suppressions-location <suppressionsFile> .
   ```

4. Review the generated suppression diff by file and rule. Require a reduction of 1–10 from the selected source fixes and confirm no count increased. If pruning reveals unrelated stale counts, verify their baseline and report them separately from source fixes. Run normal package lint again.

For type-safety rules, use the [authoring-typescript skill](/.agents/skills/authoring-typescript/SKILL.md). Prefer precise types and runtime narrowing. Avoid inline disables, assertions that bypass checks, and new suppressions in Mode B. ESLint can exit nonzero after a successful fix until pruning removes its unused suppression. Use `--prune-suppressions` to resolve that condition.

<!-- vale Vale.Spelling = YES -->

## Task: bug

Use `--task=bug` for an explicit request to fix a quarantined test. Fix **one** behavioral bug in one module.

Use **quarantined tests** as candidates: an unconditional `it.skip` or `test.skip` in a test file. Each skipped test describes behavior that should work and does not, which makes it a good unattended task. The repository already contains the acceptance criterion, so you are not inventing scope.

The script names the target as `<file>:<line>`.

`.skipIf(...)` is a capability guard, not a bug. The script excludes it. Do not change those tests.

The selector also excludes `.todo` and `.fails`. A todo task would require an existing executable body, conversion to a normal test, and a pre-fix failure. A failing-test task would require removing `.fails`, confirming failure under normal semantics, and then making the normal test pass. Do not permit either kind until the selector output provides these distinct steps.

If the script finds no quarantined test, report that result and stop.

### Procedure

1. **Confirm the failure first.** Un-skip the test and run it. It must fail.
2. If it passes immediately, the bug is already fixed. That is still a valid pull request: remove the `.skip`, say so, and stop editing. Because this changes only test maintenance, use a `chore` commit and do not trigger an empty package release.
3. If you cannot make it fail, the quarantine is not reproducible. Re-apply the skip, stop, and report what you tried.
4. Otherwise make the smallest change that turns the test green.
5. Do not refactor surrounding code, do not fix adjacent issues, do not tidy imports.
6. Do not weaken the test to make it pass. If you change an assertion to match broken behavior, stop.

The script ranks quarantined **visual** tests last because you cannot update visual baselines. If the script selects one and the fix needs a new baseline, stop, and report it for a human.

**Done when**: the test either fails before the production fix and passes after, or passes immediately and needs only removal of `.skip`. In both cases, do not change its assertions or any other test, and require the full project CI to pass.

## Verify the Change

Read the affected package's `DEVELOPMENT.md` or the internals development guide. Run the package's documented lint command, then the focused tests and type checks relevant to the edit. For a shared rule adoption, lint each affected package. Root CI covers the standard build, lint, and test graph. Run a package-specific check outside that graph when the change affects what it measures.

Format changed suppression files with the repository formatter. Review the source diff and generated counts, then run the complete CI and cache check:

```shell
mise exec -- pnpm run ci:all
git diff --check
```

Report failed or unavailable checks with evidence. Compare a suspected existing failure with the baseline before attributing it. Keep visual baselines outside the upkeep patch.

## Statelessness

The selector recalculates candidates from the checkout, remote branches, and UTC task rotation. Keep progress in the source and suppression files.

That works because **the fix removes the candidate**:

| Task        | Why selection stops                                                     |
| ----------- | ----------------------------------------------------------------------- |
| lint mode A | the adopted rule leaves the off list                                    |
| lint mode B | suppression counts decrease, and fully fixed entries leave the baseline |
| bug         | the un-skipped test is no longer quarantined                            |
| coverage    | the file rises past the 90% threshold                                   |

The selector can revisit coverage below threshold and partially fixed suppression groups. Check the current baseline before choosing another improvement.

## Commit and Pull Request

Publish only when the user or the scheduled invocation authorizes a pull request.

1. Create a branch using the selected task and a short descriptor:

   ```text
   topic/upkeep/<task>/<short-hyphenated-descriptor>
   ```

   Always use the `topic/upkeep/` prefix. The next run lists unmerged `topic/upkeep/*` branches on the remote to detect work in flight, so a branch named anything else defeats the one-at-a-time guardrail. The rest of the name is for humans; make it describe the target.

2. Inspect the complete final diff and stage only files belonging to the selected task.
3. Create a commit that follows `commitlint.config.js`:

   - type is `fix` when the bug task changes production behavior; use `chore` for every other task, including an already-fixed bug where the only change removes `.skip`
   - include a scope. Use the project directory name under `projects/`, except use `internals` for anything under `projects/internals/` and `docs` for `projects/site`. `commitlint.config.js` holds the authoritative list; if your target does not map to one of its values, use `internals`.
   - subject is lower case, has no trailing period, and contains at most 100 characters
   - include a `Signed-off-by:` trailer

   Example:

   ```text
   chore(core): cover disabled state branches in badge

   Adds unit tests for the two uncovered branches in badge.ts,
   raising line coverage from 84% to 96%. No behavior change.

   Signed-off-by: Elements Upkeep Agent <upkeep@example.com>
   ```

4. Push the topic branch and open a ready-for-review pull request targeting the default branch. Apply the `upkeep` label and use a concise body that states:

   1. the selected task and why, quoting the script's `rationale`;
   2. the before and after measurement, with numbers;
   3. an explicit statement that no public API changed; and
   4. anything you deliberately left alone.

   Keep the body to those facts unless a reviewer needs more context.

5. Verify the remote branch, ready-for-review state, title, label, and body before finishing. Remove transient setup failures and other statements that later became false. If GitHub write access or repository policy prevents publishing, leave a validated, pull-request-ready local branch or patch and report the exact blocker.

## Stop Conditions

Report and open nothing when any of these hold:

- the selection script returns `selected: false`
- the selection script still exits non-zero after its one permitted environmental recovery attempt
- an unmerged `topic/upkeep/*` branch already exists on the remote
- the change would exceed the diff cap or change public API, except Mode A suppressions-only adoption when `--fix` does not fit the cap
- a test fails and you cannot fix it inside the task's scope
- the bug is not reproducible, or fixing it would need a new visual baseline
- you want to add an inline `eslint-disable` comment, a cast, or a hand-written suppression to make CI pass. Keep Mode A `--suppress-rule` files; they do not trigger this stop

Stopping is a successful run. Report what you tried, what blocked you, and what you need to proceed. Never widen the task merely to produce a pull request, and never open a pull request you would not approve yourself.

## References

- [Authoring Tests](/.agents/skills/authoring-tests/SKILL.md)
- [Authoring TypeScript](/.agents/skills/authoring-typescript/SKILL.md)
- [Audit Code](/.agents/skills/audit-code/SKILL.md)
- [Audit Accessibility](/.agents/skills/audit-accessibility/SKILL.md)
- [Testing Guidelines](/projects/site/src/docs/internal/guidelines/testing.md)
- [TypeScript Guidelines](/projects/site/src/docs/internal/guidelines/typescript.md)
