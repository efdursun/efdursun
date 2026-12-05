const DAY = 86_400_000;

const dateOnly = (date) => date.toISOString().slice(0, 10);

function subtractCalendarYear(date) {
  const year = date.getUTCFullYear() - 1;
  const month = date.getUTCMonth();
  const day = date.getUTCDate();
  const copy = new Date(date);
  copy.setUTCFullYear(year);
  if (copy.getUTCMonth() !== month) copy.setUTCDate(0);
  return copy;
}

export function rollingWindow(now = new Date()) {
  const to = new Date(now);
  const from = subtractCalendarYear(to);
  return {
    from: from.toISOString(),
    to: to.toISOString(),
    fromDate: dateOnly(from),
    toDate: dateOnly(to),
  };
}

async function graphql(token, query, variables) {
  const response = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      'User-Agent': 'efdursun-profile-stats',
    },
    body: JSON.stringify({ query, variables }),
    signal: AbortSignal.timeout(20_000),
  });

  const scopes = response.headers.get('x-oauth-scopes');
  if (scopes && !scopes.split(',').some((scope) => scope.trim() === 'read:user')) {
    throw new Error('CARDS_TOKEN is missing the required read:user permission for private contribution counts.');
  }

  let payload;
  try {
    payload = await response.json();
  } catch {
    throw new Error(`GitHub GraphQL returned invalid JSON (HTTP ${response.status}).`);
  }

  if (!response.ok) {
    throw new Error(`GitHub GraphQL request failed (HTTP ${response.status}).`);
  }
  if (payload.errors?.length) {
    throw new Error(payload.errors.map(({ message }) => message).join('; '));
  }
  return payload.data;
}

const PROFILE_QUERY = `
  query ProfileStats($login: String!, $from: DateTime!, $to: DateTime!, $after: String) {
    user(login: $login) {
      name
      contributionsCollection(from: $from, to: $to) {
        contributionCalendar {
          totalContributions
          weeks {
            contributionDays {
              contributionCount
              contributionLevel
              date
            }
          }
        }
        totalCommitContributions
        totalIssueContributions
        totalPullRequestContributions
        totalPullRequestReviewContributions
        totalRepositoriesWithContributedCommits
      }
      repositories(
        first: 100
        after: $after
        affiliations: OWNER
        privacy: PUBLIC
      ) {
        nodes { stargazerCount }
        pageInfo { hasNextPage endCursor }
      }
    }
  }
`;

const LEVELS = {
  NONE: 0,
  FIRST_QUARTILE: 1,
  SECOND_QUARTILE: 2,
  THIRD_QUARTILE: 3,
  FOURTH_QUARTILE: 4,
};

export async function calendar(login, token, now = new Date()) {
  if (!token) {
    throw new Error('CARDS_TOKEN is required. Store a GitHub token with read:user permission as a repository secret.');
  }

  const window = rollingWindow(now);
  let after = null;
  let stars = 0;
  let firstPage = null;

  do {
    const data = await graphql(token, PROFILE_QUERY, {
      login,
      from: window.from,
      to: window.to,
      after,
    });
    const user = data?.user;
    if (!user) throw new Error(`GitHub user â€œ${login}â€ was not found or is not readable.`);
    firstPage ??= user;
    stars += user.repositories.nodes.reduce((sum, repo) => sum + repo.stargazerCount, 0);
    after = user.repositories.pageInfo.hasNextPage
      ? user.repositories.pageInfo.endCursor
      : null;
  } while (after);

  const collection = firstPage.contributionsCollection;
  const sourceCalendar = collection?.contributionCalendar;
  if (!sourceCalendar || !Number.isInteger(sourceCalendar.totalContributions)) {
    throw new Error('GitHub did not return a valid contribution calendar.');
  }

  const days = sourceCalendar.weeks.flatMap((week, col) =>
    week.contributionDays.map((day, row) => ({
      date: day.date,
      count: day.contributionCount,
      level: LEVELS[day.contributionLevel] ?? 0,
      col,
      row,
    })),
  );

  return {
    cols: sourceCalendar.weeks.length,
    days,
    total: sourceCalendar.totalContributions,
    from: window.fromDate,
    to: window.toDate,
    name: firstPage.name || login,
    stats: {
      commits: collection.totalCommitContributions,
      issues: collection.totalIssueContributions,
      pullRequests: collection.totalPullRequestContributions,
      reviews: collection.totalPullRequestReviewContributions,
      repositories: collection.totalRepositoriesWithContributedCommits,
      stars,
    },
  };
}

export function streaks(days, fromDate, throughDate) {
  const ordered = days
    .filter((day) => day.date >= fromDate && day.date <= throughDate)
    .sort((a, b) => a.date.localeCompare(b.date));
  let longest = 0;
  let run = 0;
  const activeDates = new Set();

  for (const day of ordered) {
    if (day.count > 0) {
      run += 1;
      longest = Math.max(longest, run);
      activeDates.add(day.date);
    } else {
      run = 0;
    }
  }

  let current = 0;
  const today = new Date(`${throughDate}T00:00:00Z`);
  const yesterday = dateOnly(new Date(today.getTime() - DAY));
  let cursor = activeDates.has(throughDate) ? throughDate : yesterday;

  while (activeDates.has(cursor)) {
    current += 1;
    cursor = dateOnly(new Date(Date.parse(`${cursor}T00:00:00Z`) - DAY));
  }

  return { current, longest };
}

