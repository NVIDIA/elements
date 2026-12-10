import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const signoff = /^Signed-off-by: \S.* <[^<>\s]+>$/im;
const objectId = /^(?:[\da-f]{40}|[\da-f]{64})$/;
const zeroId = /^0+$/;

function git(args, input) {
  return execFileSync('git', args, { encoding: 'utf8', input, stdio: ['pipe', 'pipe', 'pipe'] });
}

function checkMessage(file) {
  const trailers = git(['interpret-trailers', '--parse', '--no-divider'], readFileSync(file));
  if (!signoff.test(trailers)) {
    throw new Error('The commit message needs a Signed-off-by trailer. Retry the commit with --signoff (-s).');
  }
}

function findMissingObjects(tips) {
  if (!tips.length) {
    return [];
  }
  return git(['cat-file', '--batch-check'], tips.join('\n') + '\n')
    .split('\n')
    .filter(line => line.endsWith(' missing'))
    .map(line => line.split(' ', 1)[0]);
}

function getPublishedTips(location) {
  try {
    const tips = [
      ...new Set(
        git(['ls-remote', '--refs', '--', location])
          .split('\n')
          .filter(Boolean)
          .map(ref => ref.split('\t', 1)[0])
      )
    ];
    const missing = findMissingObjects(tips);
    if (missing.length) {
      // Fetch objects without updating tracking refs or FETCH_HEAD.
      git(
        [
          'fetch',
          '--no-tags',
          '--no-prune',
          '--no-prune-tags',
          '--no-write-fetch-head',
          '--no-recurse-submodules',
          '--no-auto-maintenance',
          '--refmap=',
          '--stdin',
          '--',
          location
        ],
        missing.join('\n') + '\n'
      );
    }
    return tips;
  } catch (error) {
    throw new Error('Could not read published history from the push destination. Check remote access and retry.', {
      cause: error
    });
  }
}

function findUnsignedCommits(input, location) {
  const tips = [];
  const receiverTips = [];
  for (const line of input.split('\n').filter(Boolean)) {
    const [, local, , previous] = line.split(' ');
    if (!objectId.test(local) || !objectId.test(previous)) {
      throw new Error('Git sent an invalid pre-push ref update.');
    }
    if (!zeroId.test(local)) {
      tips.push(local);
    }
    if (!zeroId.test(previous)) {
      receiverTips.push(previous);
    }
  }
  if (!tips.length) {
    return [];
  }

  let publishedTips;
  try {
    publishedTips = getPublishedTips(location);
  } catch (error) {
    const missing = new Set(findMissingObjects(receiverTips));
    const knownPublishedTips = receiverTips.filter(tip => !missing.has(tip));
    // The receiver's available tips may exclude less history, so every possibly new commit must pass.
    if (scanUnsignedCommits(tips, knownPublishedTips).length === 0) {
      return [];
    }
    throw error;
  }
  return scanUnsignedCommits(tips, publishedTips);
}

function scanUnsignedCommits(tips, publishedTips) {
  const exclusions = publishedTips.map(tip => `^${tip}`);
  const commits = git(
    ['log', '--no-show-signature', '-z', '--format=%H%x00%s%x00%(trailers:key=Signed-off-by,unfold)', '--stdin', '--'],
    [...tips, ...exclusions].join('\n') + '\n'
  ).split('\0');

  const unsigned = [];
  for (let i = 0; i + 2 < commits.length; i += 3) {
    const [id, subject, trailers] = commits.slice(i, i + 3);
    if (!signoff.test(trailers)) {
      unsigned.push(`  ${id} ${JSON.stringify(subject)}`);
    }
  }
  return unsigned;
}

function runPrePush(remote, location) {
  const input = readFileSync(0);
  const unsigned = findUnsignedCommits(input.toString('utf8'), location);
  if (unsigned.length) {
    throw new Error(
      [
        'Add a Signed-off-by trailer to each commit listed below before pushing.',
        ...unsigned,
        'For the latest commit, use git commit --amend --no-edit --signoff. Use an interactive rebase to amend earlier commits.'
      ].join('\n')
    );
  }

  // Git LFS needs the original ref-update stream, including deletion records.
  const lfs = spawnSync('git', ['lfs', 'pre-push', remote, location], {
    input,
    stdio: ['pipe', 'inherit', 'inherit']
  });
  if (lfs.error) {
    throw new Error(`Could not run Git LFS. ${lfs.error.message}`);
  }
  process.exitCode = lfs.status ?? 1;
}

try {
  const [mode, ...args] = process.argv.slice(2);
  if (mode === '--message' && args.length === 1) {
    checkMessage(args[0]);
  } else if (mode === '--pre-push' && args.length === 2) {
    runPrePush(...args);
  } else {
    throw new Error('Usage: git-hooks.js --message <file> or --pre-push <remote> <location>');
  }
} catch (error) {
  console.error(`Git hook failed. ${error.message}`);
  process.exitCode = 1;
}
