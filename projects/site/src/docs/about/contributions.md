---
{
  title: 'Contributions',
  description: 'How to share feedback with NVIDIA Elements and how the team reviews issues and pull requests.',
  layout: 'docs.11ty.js'
}
---

# {{ title }}

Feedback from people who use Elements helps the team decide what to fix and build. AI tools make code easier to produce. Your experience with Elements shows the team what you were trying to do, where you got stuck, and why it matters.

## Share feedback

Use the [Elements feedback form]({{ELEMENTS_REPO_BASE_URL}}/issues/new/choose) to report a bug, flag a documentation gap, or suggest a feature. Check for an existing issue first. Describe what you expected, what happened or what you needed, and how it affects your work. For a bug, include a small example or steps to reproduce it. For a documentation gap, link to the affected page.

Report potential vulnerabilities through [NVIDIA's private security reporting form](https://www.nvidia.com/object/submit-security-vulnerability.html).

### Feature requests

Feature requests are welcome. File an issue before building a solution. Describe your workflow, where Elements falls short, and how the change would help. The team evaluates how the request fits the design system and handles implementation for features it takes on.

## How the team reviews issues

New public issues close automatically on submission and enter the triage queue. This keeps the open issue list focused on work the team has reviewed and chosen to track. Maintainers review feedback as capacity allows and reopen issues they decide to track. You can add a reproduction or more context on the same issue after it closes.

## For repository collaborators

GitHub reserves pull request creation for repository collaborators. The team reviews code changes and takes responsibility for design, implementation, and maintenance.

### Bug fixes

1. Use an existing issue or [file one]({{ELEMENTS_REPO_BASE_URL}}/issues/new/choose) with the details needed to reproduce the bug.
2. Follow the existing implementation guidelines and include a test that verifies the fix.
