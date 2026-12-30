const triageLabel = 'pending-triage';
const noticeMarker = '<!-- elements-issue-intake -->';
const notice = [
  noticeMarker,
  'Thanks for sharing feedback with Elements. New public issues enter the triage queue and close automatically. This keeps the open issue list focused on reports the team has chosen to track.',
  'Maintainers review feedback as capacity allows and may reopen this issue if they decide to track it.',
  'If you have a reproduction or more context, please add it to this thread.',
  'See the [contribution guide](https://nvidia.github.io/elements/docs/about/contributions/) for how Elements reviews feedback.'
].join('\n\n');

export async function triageNewIssue(github, { repo, payload }) {
  const { number, user } = payload.issue;
  const issue = { ...repo, issue_number: number };
  const { data } = await github.rest.repos.getCollaboratorPermissionLevel({ ...repo, username: user.login });

  if (!requiresTriage(data.permission)) return;

  const timeline = await readOpenIntakeTimeline(github, issue, user.id);
  if (!timeline) return;

  const { data: labels } = await github.rest.issues.addLabels({ ...issue, labels: [triageLabel] });
  if (!labels.some(({ name }) => name === triageLabel)) {
    throw new Error('GitHub did not apply the pending-triage label.');
  }

  if (!timeline.some(isIntakeNotice)) {
    await github.rest.issues.createComment({ ...issue, body: notice });
  }

  if (await readOpenIntakeTimeline(github, issue, user.id)) {
    await github.rest.issues.update({ ...issue, state: 'closed', state_reason: 'not_planned' });
  }
}

function requiresTriage(permission) {
  switch (permission) {
    case 'write':
    case 'maintain':
    case 'admin':
      return false;
    case 'none':
    case 'read':
    case 'triage':
      return true;
    default:
      throw new Error('GitHub returned an unexpected repository permission for the issue author.');
  }
}

async function readOpenIntakeTimeline(github, issue, authorId) {
  const { data } = await github.rest.issues.get(issue);
  if (data.state !== 'open') return;

  const timeline = await github.paginate(github.rest.issues.listEventsForTimeline, { ...issue, per_page: 100 });
  const latestStateChange = timeline.findLast(({ event }) => event === 'closed' || event === 'reopened');
  if (latestStateChange?.event === 'closed') return;

  // The author can reopen an issue they closed. A reopen by someone else signals review.
  if (timeline.some(({ event, actor }) => event === 'reopened' && actor?.id !== authorId)) return;

  return timeline;
}

function isIntakeNotice({ event, user, body }) {
  return event === 'commented' && user?.login === 'github-actions[bot]' && body?.startsWith(noticeMarker);
}
