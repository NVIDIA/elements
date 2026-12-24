# Build, Infrastructure, and CI/CD

This is an outline of the tooling that runs the Elements monorepo. This tooling powers a fully automated continuous deployment of many npm packages as well as documentation. This configuration enables:

- Building 30+ libraries, packages and starter projects
- 3500+ unit tests, visual regressions tests and performance lighthouse tests
- Fully automated deployment, versioning and publishing of packages and documentation

The **CI pipeline takes an average of ~10 minutes** from the moment a PR merges to deploying and becoming available to end users. The average clone, install, and build of the **CI pipeline locally takes about ~1-2 min** on a MacBook M series.

The local CI job is the same CI job run in GitHub Actions, this ensures that if it passes locally, there is a high probability it passes in CI without issue.

## GitHub Features and Integrations

The Elements repo uses standard GitHub tooling to run its CI/CD pipeline. The [`.github/workflows/ci.yml`](https://github.com/NVIDIA/elements/blob/main/.github/workflows/ci.yml) contains the configuration for the entire pipeline.

- [GitHub Pages Hosting](https://docs.github.com/en/pages)

  Deploy static site hosting with GitHub Actions workflows.

- [GitHub Actions CI/CD](https://docs.github.com/en/actions)

  Automated workflows for building, testing, and deploying on every push and pull request.

- [GitHub Actions Caching](https://docs.github.com/en/actions/writing-workflows/choosing-what-your-workflow-does/caching-dependencies-to-speed-up-workflows)

  The pipeline leverages GitHub Actions cache to cache pnpm installations between jobs, which drastically improves CI speed.

- [Issue Templates](https://docs.github.com/en/communities/using-templates-to-encourage-useful-issues-and-pull-requests)

  Issues templates provide an easy way for users to file bugs or feature requests. This helps ensure the teams get the information they need to have a productive discussion with users.

- [Code Scanning / Security Audits](https://docs.github.com/en/code-security/code-scanning)

  Security audits such as runtime, dependency, and secret detection scanning.

- [Git LFS (Large File System)](https://docs.github.com/en/repositories/working-with-files/managing-large-files/about-git-large-file-storage)

  Standardized way to source control large files without bloating git history. Useful for visual regression baseline images.

- [GitHub Actions Runners](https://docs.github.com/en/actions/using-github-hosted-runners)

  GitHub-hosted runners for executing CI/CD workflows.

- [GitHub Actions Artifacts](https://docs.github.com/en/actions/writing-workflows/choosing-what-your-workflow-does/storing-and-sharing-data-from-a-workflow)

  Ability to upload job build artifacts and outputs that other jobs or CI jobs can reference.

- [GitHub Releases](https://docs.github.com/en/repositories/releasing-projects-on-github/about-releases)

  Tag artifacts with specific Git tags for standardized release artifact history and tracking.

- [GitHub Actions Secrets](https://docs.github.com/en/actions/security-for-github-actions/security-guides/using-secrets-in-github-actions)

  Standardized way to store API keys/secrets.

- [Dependency Updates](https://docs.github.com/en/code-security/dependabot)

  Automated dependency updates and security vulnerability alerts.

- [Publishing with existing Git Tags with Semantic Release](https://github.com/semantic-release/semantic-release/blob/master/docs/usage/configuration.md#existing-version-tags)

  Configure Semantic Release to recognize pre-existing version tags so releases continue from the correct version after migration.

- [Commit Signatures and Verification](https://docs.github.com/en/authentication/managing-commit-signature-verification/about-commit-signature-verification)

  Cryptographically sign commits to verify author identity and ensure code integrity across the supply chain.

- [Immutable Releases](https://docs.github.com/en/code-security/how-tos/secure-your-supply-chain/establish-provenance-and-integrity/preventing-changes-to-your-releases)

  Prevent anyone from modifying or deleting published releases, so downstream consumers always install the exact artifacts reviewers approved and tested.

- [Code Quality Check](https://docs.github.com/en/code-security/how-tos/secure-at-scale/configure-enterprise-security/configure-specific-tools/allow-github-code-quality-in-enterprise)

  Enforce automated code quality gates on pull requests to catch issues before they merge to main.

- [Custom Keyword Detections](https://docs.github.com/en/code-security/how-tos/secure-your-secrets/customize-leak-detection/defining-custom-patterns-for-secret-scanning)

  Define custom secret scanning patterns to detect internal tokens, API keys, or proprietary identifiers that GitHub's built-in patterns may not cover.

- [Enable DCO](https://github.com/apps/dco)

  Enforce the Developer Certificate of Origin on all pull requests, requiring contributors to sign off on their commits to certify they have the right to submit the code.

- [Code of Conduct](https://docs.github.com/en/communities/setting-up-your-project-for-healthy-contributions/adding-a-code-of-conduct-to-your-project)

  Establish community standards and expectations for contributor behavior in an open source project.

- [Secret Scanning and Push Protection](https://docs.github.com/en/code-security/how-tos/secure-your-secrets/prevent-future-leaks/enabling-push-protection-for-your-repository)

  Block pushes that contain detected secrets before they reach the remote, preventing accidental credential leaks in the repository history.

- [Dependency Monitoring and Alerts](https://docs.github.com/en/code-security/how-tos/secure-your-supply-chain/secure-your-dependencies/configuring-dependabot-alerts)

  Receive alerts when dependencies have known security vulnerabilities so maintainers can patch or upgrade them promptly.

- [Action Dependency Updates](https://docs.github.com/en/code-security/how-tos/secure-your-supply-chain/secure-your-dependencies/keeping-your-actions-up-to-date-with-dependabot)

  Keep GitHub Actions workflow dependencies up to date automatically, reducing exposure to vulnerabilities in third-party actions.

- [Public Issue Intake](https://nvidia.github.io/elements/docs/about/contributions/)

  Land the issue form and workflow on the default branch and create the `pending-triage` label before enabling public Issues. Set pull request creation to **Collaborators only**.

  Review the [triage queue](https://github.com/NVIDIA/elements/issues?q=is%3Aissue+label%3Apending-triage). Reopen issues the team chooses to track and remove the label when you finish reviewing each issue.

- [Private Security Disclosures](https://docs.github.com/en/code-security/how-tos/report-and-fix-vulnerabilities/privately-reporting-a-security-vulnerability)

  Allow external security researchers to report vulnerabilities privately, giving maintainers time to patch before public disclosure.

- [Encrypted Secrets](https://docs.github.com/en/actions/security-for-github-actions/security-guides/using-secrets-in-github-actions)

  Store sensitive values like API keys and tokens securely, accessible only to GitHub Actions workflows at runtime.

- [Trusted Publishers](https://docs.npmjs.com/trusted-publishers)

  Link the GitHub repository directly to npm so GitHub Actions can publish packages through OIDC tokens without storing long-lived npm credentials.

## Build

The following are the repo wide tools that apply to all source code and projects.

- [mise](https://mise.en.dev/)

  mise installs and activates the repository toolchain from `mise.toml`, including Node.js, pnpm, Vale, Go, Git LFS, and Hugo. CI uses the same manifest through the shared setup action.

- [pnpm Package Manager](https://pnpm.io/)

  pnpm is a NodeJS package manager that enables highly cacheable and fast installs of Node packages.

- [Wireit](https://github.com/google/wireit)

  Wireit provides a way to unify node based build tooling across the repo, enabling build caching and dependency based build systems like Bazel.

  Wireit tracks incremental freshness separately from output caching. `WIREIT_CACHE=none` turns off the output cache but can still leave a script fresh. To force a project script to run, clear that project's Wireit state before invoking the script:

  ```shell
  mise exec -- git clean -dfX -- .wireit
  mise exec -- pnpm run build
  ```

- [Semantic Release](https://github.com/semantic-release/semantic-release)

  An open source tool for managing automatic publishing and deployment of libraries and packages following semver. Executes a release in the CI environment after every successful build. No human is directly involved in the release process and the tool guarantees releases remain unromantic and unsentimental.

- [Vite](https://vite.dev/)

  A open source tool for compiling and building web applications. Built on Rollup and ESBuild to provide a large plugin ecosystem and fast builds.

## Linting/Formatting

- [Husky](https://github.com/typicode/husky)

  Husky provides Git hooks to run pre code check ins such as linting and commit formatting. This reduces the turnaround time catching errors before they land in a CI job.

- [Lint Staged](https://github.com/lint-staged/lint-staged)

  Provides a way to lint and format source code only within Git staging.

- [`oxfmt`](https://oxc.rs/docs/guide/usage/formatter.html)

  Ensures consistent code formatting for the entire repo.

- [Vale](https://vale.sh/)

  Prose linter for documentation and JSDoc comments. Enforces consistent technical writing using the Google developer documentation style guide and write-good rules. Configuration is in `.vale.ini` with custom vocabulary and rules in `config/vale/styles/`. Vale runs against non-test `*.md` and `*.ts` files in configured project source directories and `.agents/`. Pre-commit and CI use the same target filter. mise installs the Vale binary for local development and CI.

## Testing

- [Playwright](https://playwright.dev/)

  Used for real browser unit testing and visual regression testing.

- [Vitest](https://vitest.dev/)

  Built on Vite, Vitest provides testing tools and runners to execute automated tests. These tests can be unit tests, e2e tests or visual snapshots.

- [Lighthouse](https://github.com/GoogleChrome/lighthouse)

  An open source project providing a suite of e2e tests for performance, accessibility, and general best practices for web development.

## Repo Configuration

The following GitHub settings optimize code quality and stability within the repo.

- [Protected Tags](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/managing-repository-settings/configuring-tag-protection-rules)

  Ensure Git tags cannot be overridden or accidentally deleted. This is important for stability and Semantic Release based releases.

- [Branch Protection Rules](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches)

  Protects the `main` branch and requires going through the PR Review/CI Pipeline process.

- [Branch Protection: Require Linear History](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches#require-linear-history)

  Enforce that PRs must be rebased before merging. This ensures a clean Git history with no merge commits. This also ensures there is a 1:1 match of a commit and its release.

- [Branch Protection: Require Status Checks](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches#require-status-checks-before-merging)

  Ensure the PR passes the CI pipeline which includes automated unit, integration, and performance tests.

- [GitHub Pages](https://docs.github.com/en/pages)

  Provides an easy to deploy static host for documentation and UI applications.

- [Scheduled Workflows](https://docs.github.com/en/actions/writing-workflows/choosing-when-your-workflow-runs/events-that-trigger-workflows#schedule)

  Scheduled workflows run nightly builds of the documentation as well as full runs of [Lighthouse CI](https://github.com/GoogleChrome/lighthouse-ci) against each of the 50+ components in the Elements library.

- [IndexNow](https://www.indexnow.org/)

The Pages deployment workflow notifies IndexNow after it publishes documentation updates. Before merging changes that enable this workflow, add an `INDEXNOW_KEY` repository Actions secret containing 8 to 128 letters, numbers, or dashes. The workflow publishes the verification file under the Pages project path, submits only changed sitemap URLs, and retains each notification payload for 30 days so maintainers can rerun a failed notification job.

## Workflow dependency lockfile

All workflows use [GitHub Actions dependency locking](https://docs.github.com/en/actions/concepts/security/workflow-dependency-lockfiles). The generated `.github/workflows/actions.lock` records the commits and repository identities for direct and transitive action dependencies. Workflow files use readable version tags. The shared setup action uses `$/` so it runs from the workflow's commit and the generator can lock its dependencies.

Install the GitHub CLI extension with an authenticated `gh`, then regenerate the lockfile whenever you add a workflow or change an action reference:

```shell
mise exec -- gh extension install github/gh-actions-lock --pin v0.4.1
mise exec -- gh actions-lock
mise exec -- gh actions-lock --verify
```

Commit the workflow, composite action, and generated lockfile changes together. Never edit `actions.lock` by hand. The required `ci` job runs `--verify` to check dependency coverage and upstream provenance. For a local coverage check without network access, use `mise exec -- gh actions-lock --verify-local`.

`Dependabot` updates the lockfile with action version updates for workflows already in the lockfile. To advance an existing floating reference, review the upstream changes before running `mise exec -- gh actions-lock --relock`. Review changed commits and investigate any changed `owner_id` or `repo_id` before merging.

GitHub checks allowed action policies against the locked commit. The repository allows GitHub-authored actions; the organization also allows `slackapi/slack-github-action@*` and explicitly approves the locked `jdx/mise-action` commit. Check organization approval before updating mise. A policy entry that allows only a tag does not allow its locked commit.

After this migration merges, administrators can enable **Require lockfile** under the repository's Actions settings to enforce coverage for future workflows. Keep the existing `ci` required check.

## Dependency review

The required `ci` job runs [dependency review](https://github.com/actions/dependency-review-action) before dependency installation on pull requests and merge queue candidates. It blocks changes that introduce dependencies with known high or critical vulnerabilities in runtime, development, or unknown dependency scopes.

For pull requests, the action compares the base and head commit hashes. For `merge_group` events, it compares the queue candidate's `base_sha` and `head_sha`. These explicit references ensure the queue check reviews the combined dependency changes in the integration revision. Pushes, scheduled runs, and manual runs skip this step.

The action uses the job's read-only repository access, retries dependency snapshot warnings, and writes findings to the job logs and summary. It does not post PR comments or check licenses. A review failure fails the existing `ci` check, so no additional required check needs configuration in GitHub. Update or replace a flagged dependency before merging; retry a run when a temporary snapshot or API failure caused the failure.

When updating the dependency review action, regenerate and verify the [workflow dependency lockfile](#workflow-dependency-lockfile) with the workflow change.

## Artifact uploads

The `ci` job finishes IndexNow preparation before starting artifact uploads so each upload reads complete files. Build artifacts, the Pages artifact, and the IndexNow manifest then upload concurrently with `background: true`. The final **Wait for artifact uploads** step uses `wait-all:` to collect their results. An upload failure fails `ci` and blocks dependent release and Pages deployment jobs.

Build artifacts upload for pushes to `main` and manual publication requests on `main`. Pages and IndexNow artifacts also upload for manual runs on `main` without a package release. Pull request, merge queue, and scheduled runs skip these uploads. The release job downloads `build-artifacts` from the same workflow run into `projects`; Pages deployment consumes the Pages artifact.

### Single-file JSON artifacts

The workflow uploads these files with `actions/upload-artifact` using `archive: false`:

| Artifact name            | Producer       | Consumer and restored path                                | Retention |
| ------------------------ | -------------- | --------------------------------------------------------- | --------- |
| `indexnow-manifest.json` | `ci`           | `deploy-pages`: `indexnow/current/indexnow-manifest.json` | 1 day     |
| `server.json`            | `release`      | `publish-mcp`: `projects/cli/server.json`                 | 1 day     |
| `payload.json`           | `deploy-pages` | `notify-indexnow`: `indexnow/payload.json`                | 30 days   |

Unzipped artifacts use the uploaded filename as their artifact name. Keep the `name` input for each upload and every matching download name equal to that filename. This also ensures `overwrite: true` targets the correct artifact for the IndexNow files. Each upload uses an exact file path and `if-no-files-found: error` so a missing file fails the producing job.

Use `actions/download-artifact` v8 or later to restore these files into the paths in the table. The build artifact contains the package outputs in a ZIP archive, and the Pages upload action prepares the format GitHub Pages requires.

### Verify artifact changes

On a publication run from `main`, check that the three `ci` uploads overlap and that the wait step completes before the job succeeds. Confirm that release, Pages deployment, MCP publication, and IndexNow notification find their expected artifacts. Use a manual run on `main` without publication to verify the Pages and IndexNow path. Review upload durations across comparable runs before reporting a performance improvement.

## Merge queue

The `ci` and `lighthouse` jobs run on pull requests and `merge_group.checks_requested` events. Both jobs check out `github.sha`, so they test the same integration revision, including the latest `main` and earlier entries in the queue. Keep these check names when editing the workflow because the main ruleset requires them. Queue runs validate changes without publishing packages or Pages.

### Enable the queue

Merge the workflow changes before requiring the queue in GitHub. In the ruleset for `main`:

1. Keep the required approval, linear history, rebase-only merge method, and the `ci` and `lighthouse` checks from GitHub Actions.
2. Enable **Require merge queue** and select **Rebase** as the queue merge method.
3. Start with build concurrency **1**, minimum and maximum merge limits **1**, **Only merge non-failing pull requests** enabled, and a **45-minute** check timeout.
4. Check for overlapping classic branch protections. GitHub cannot enable a queue on a classic rule whose branch pattern contains `*`.
5. Keep routine merges in the queue. Limit bypass access to the identities needed for release commits and emergency recovery.

Review a PR, then select **Merge when ready**. GitHub waits for the requirements, validates the queue candidate, and lands its individual commits with rebase merging. The original PR branch does not need to be rewritten for queue validation. GitHub creates new SHAs when rebase merging.

### Verify the rollout

Use a test repository to check two individually passing PRs whose combined changes fail. The second candidate must fail before reaching `main`. Also verify that an update to `main` or a queued PR causes fresh candidate validation, missing checks block merging, conflicts remove entries, and queue runs never publish packages or Pages. Include a run that produces release commits: the next candidate must include those changes. Check the resulting history for merge commits and dry-run the scope-based releases before increasing concurrency.

Retry an unchanged candidate only for a transient failure. Re-running an old workflow retains its original revision; it does not validate against a newer `main`. If the base changes, let the queue create a new candidate and run CI again.

For rollback, stop enqueueing and remove pending entries. Enable **Require branches to be up to date before merging** before disabling the queue. Keep approvals, required checks, and rebase-only history.

See [GitHub merge queue configuration](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/configuring-pull-request-merges/managing-a-merge-queue) and [release concurrency](./RELEASE.md#concurrent-merges).

## Release

[Semantic Release](https://github.com/semantic-release/semantic-release) is an open source tool for managing automatic publishing and deployment of libraries and packages following [SEMVER](https://semver.org/). This enables a fix or feature to be available within minutes of it merging and passing the CI automated tests. To integrate into GitHub, complete the following:

- Generate a `GITHUB_TOKEN` (automatically available in GitHub Actions)
- Generate an `NPM_TOKEN` via npm [trusted publishers](https://docs.npmjs.com/trusted-publishers) or access token
- Add `NPM_TOKEN` to the [repository secrets](https://docs.github.com/en/actions/security-for-github-actions/security-guides/using-secrets-in-github-actions)
- Follow standard [Semantic Release](https://github.com/semantic-release/semantic-release) tooling/configuration. To see an example of this look at the Elements [release.config.cjs](https://github.com/NVIDIA/elements/blob/main/release.config.cjs) file.

## Git LFS

To add large static assets such as images and video use Git LFS.

1. Add the asset paths to the `.gitattributes` file. Be sure to commit the update to `.gitattributes` first.

```shell
# example path
projects/site/assets/**/*.webm filter=lfs diff=lfs merge=lfs -text
projects/site/assets/**/*.webp filter=lfs diff=lfs merge=lfs -text
```

2. Once you commit `.gitattributes`, add the assets as a followup commit to ensure Git LFS stores them.
