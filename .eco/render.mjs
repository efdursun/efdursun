import { mkdir, writeFile } from 'node:fs/promises';
import { calendar, streaks } from './calendar.mjs';

const LOGIN = process.env.LOGIN || process.env.GITHUB_REPOSITORY_OWNER || 'efdursun';
const TOKEN = process.env.CARDS_TOKEN;
const OUT = 'dist';
const FONT = `'Google Sans Flex','Google Sans',-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif`;

const THEMES = {
  dark: {
    card: '#111821',
    ink: '#eef3f6',
    line: '#ffffff',
    lineOp: 0.08,
    muted: '#9aabb6',
    snakeEdge: 0,
    soil: '#1d2632',
  },
  light: {
    card: '#fbfcfd',
    ink: '#172c33',
    line: '#172c33',
    lineOp: 0.09,
    muted: '#596a76',
    snakeEdge: 0.14,
    soil: '#e6edf1',
  },
};

const fmt = (n) => n.toLocaleString('en-US');
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const svg = (w, h, label, body) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" font-family="${FONT}" role="img" aria-label="${esc(label)}">${body}</svg>`.replace(/[ \t]+$/gm, '');

const dateLabel = (value) =>
  new Intl.DateTimeFormat('en-US', {
    timeZone: 'UTC',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(new Date(`${value}T12:00:00Z`));

function statsSVG(data) {
  const width = 520;
  const height = 260;
  const items = [
    ['Contributions Â· 12 months', data.total],
    ['Commits Â· 12 months', data.stats.commits],
    ['Pull requests Â· 12 months', data.stats.pullRequests],
    ['Issues Â· 12 months', data.stats.issues],
    ['Code reviews Â· 12 months', data.stats.reviews],
    ['Repos with commits Â· 12 months', data.stats.repositories],
    ['Public stars', data.stats.stars],
  ];
  const rows = items.map(([label, value], i) => {
    const x = 24 + (i % 2) * 252;
    const y = 76 + Math.floor(i / 2) * 42;
    return `
      <g>
        <text x="${x}" y="${y}" font-size="13" fill="#9aabb6">${esc(label)}</text>
        <text x="${x}" y="${y + 20}" font-size="18" font-weight="700" fill="#e2e8f0">${fmt(value)}</text>
      </g>`;
  }).join('');

  return svg(
    width,
    height,
    `${data.name}'s GitHub statistics for the last 12 months`,
    `
      <rect width="${width}" height="${height}" rx="16" fill="#111821"/>
      <rect x=".5" y=".5" width="${width - 1}" height="${height - 1}" rx="15.5" fill="none" stroke="#ffffff" stroke-opacity=".08"/>
      <text x="24" y="36" font-size="18" font-weight="700" fill="#38bdf8">${esc(data.name)}'s GitHub Stats</text>
      <text x="24" y="55" font-size="12" fill="#9aabb6">Last 12 months Â· UTC</text>
      ${rows}
      <text x="24" y="${height - 16}" font-size="11" fill="#9aabb6">Public stars count only repositories you own that are public.</text>`,
  );
}

function streakSVG(data) {
  const width = 520;
  const height = 195;
  const streak = streaks(data.days, data.from, data.to);
  const columns = [
    { x: 88, value: data.total, label: 'Contributions' },
    { x: 260, value: streak.current, label: 'Current streak' },
    { x: 432, value: streak.longest, label: 'Longest Â· 12 months' },
  ];
  const body = columns.map(({ x, value, label }) => `
    <g>
      <text x="${x}" y="82" text-anchor="middle" font-size="30" font-weight="700" fill="#70a5fd">${fmt(value)}</text>
      <text x="${x}" y="108" text-anchor="middle" font-size="13" fill="#e2e8f0">${esc(label)}</text>
    </g>`).join('');

  return svg(
    width,
    height,
    `GitHub contribution streak through ${data.to}`,
    `
      <rect width="${width}" height="${height}" rx="16" fill="#111821"/>
      <rect x=".5" y=".5" width="${width - 1}" height="${height - 1}" rx="15.5" fill="none" stroke="#ffffff" stroke-opacity=".08"/>
      <line x1="174" y1="28" x2="174" y2="139" stroke="#ffffff" stroke-opacity=".12"/>
      <line x1="346" y1="28" x2="346" y2="139" stroke="#ffffff" stroke-opacity=".12"/>
      ${body}
      <text x="${width / 2}" y="160" text-anchor="middle" font-size="12" fill="#9aabb6">${esc(dateLabel(data.from))} â€“ ${esc(dateLabel(data.to))} Â· UTC</text>
      <text x="${width / 2}" y="180" text-anchor="middle" font-size="11" fill="#9aabb6">Longest streak is measured within this 12-month period.</text>`,
  );
}

const FROST = ['#f4f9fc', '#cfe3ec', '#8fb3c4'],
  SPRING = ['#d4f7c4', '#93e07f', '#56b85a'],
  SUMMER = ['#a6ee9c', '#4ecc54', '#2a9a3a'];

const CANOPY = {
  1: FROST, 2: FROST, 3: SPRING, 4: SPRING,
  5: ['#bff0ae', '#78d86a', '#3fae4d'],
  6: SUMMER, 7: SUMMER, 8: SUMMER,
  9: ['#ecf7a0', '#bcd84c', '#7fae2a'],
  10: ['#ffe08a', '#ffae19', '#e07b10'],
  11: ['#ffc59a', '#f0743a', '#c24a1e'],
  12: FROST,
};

const SNAKE_LENGTH = 12;
const EAT_PULL = 0.35;
const channel = (hex, i) => Number.parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16);

function mix(from, to, amount) {
  return `#${[0, 1, 2]
    .map((i) => Math.round(channel(from, i) + (channel(to, i) - channel(from, i)) * amount))
    .map((v) => v.toString(16).padStart(2, '0'))
    .join('')}`;
}

const treeDefs = () =>
  Object.entries(CANOPY)
    .map(
      ([m, [hi, base, lo]]) => `
    <radialGradient id="g${m}" gradientUnits="userSpaceOnUse" cx="7.4" cy="4.6" r="11.5"><stop offset="0" stop-color="${hi}"/><stop offset=".45" stop-color="${base}"/><stop offset="1" stop-color="${lo}"/></radialGradient>
    <symbol id="t${m}" viewBox="0 0 20 20">
      <ellipse cx="10" cy="18.6" rx="5.2" ry="1.2" fill="#0b1720" opacity=".14"/>
      <rect x="8.9" y="11" width="2.2" height="7.6" rx="1.1" fill="#b98a5e"/>
      <circle cx="6.4" cy="11" r="4.1" fill="url(#g${m})"/><circle cx="13.6" cy="11" r="4.1" fill="url(#g${m})"/><circle cx="10" cy="7.4" r="5.6" fill="url(#g${m})"/>
      <ellipse cx="8" cy="5.2" rx="2" ry="1.2" fill="#fff" opacity=".45" transform="rotate(-25 8 5.2)"/>
    </symbol>`,
    )
    .join('');

function walk([c, r], [tc, tr]) {
  const out = [];
  while (c !== tc) {
    c += Math.sign(tc - c);
    out.push([c, r]);
  }
  while (r !== tr) {
    r += Math.sign(tr - r);
    out.push([c, r]);
  }
  return out;
}

function snakeSVG({ cols, days, total, to }, theme) {
  const t = THEMES[theme];
  const S = 15.5,
    y0 = 20,
    H = y0 + 7 * S + 46,
    W = 880,
    x0 = (W - cols * S) / 2;
  const center = (c, r) => [x0 + c * S + S / 2, y0 + r * S + S / 2];

  const left = new Map(days.filter((d) => d.count > 0).map((d) => [`${d.col},${d.row}`, d]));
  let pos = [-1, 3];
  const steps = [[-3, 3], ...walk([-3, 3], pos)];
  const eatenAt = new Map();

  while (left.size > 0) {
    let best,
      bestDist = Infinity;
    for (const d of left.values()) {
      const dist = Math.abs(d.col - pos[0]) + Math.abs(d.row - pos[1]);
      if (dist < bestDist || (dist === bestDist && d.col < best.col)) {
        bestDist = dist;
        best = d;
      }
    }
    steps.push(...walk(pos, [best.col, best.row]));
    pos = [best.col, best.row];
    eatenAt.set(best, steps.length - 1);
    left.delete(`${best.col},${best.row}`);
  }
  steps.push(...walk(pos, [cols + 6, pos[1]]));

  const travel = 0.86,
    T = Math.max(18, steps.length / 22 / travel);
  const at = (k) => (k / Math.max(1, steps.length - 1)) * travel * 100;
  const path = steps
    .map(([c, r], i) => `${i === 0 ? 'M' : 'L'}${center(c, r).map((v) => v.toFixed(1)).join(',')}`)
    .join(' ');

  let ground = '',
    keys = '',
    trees = '';
  for (const { col, row } of days) {
    const [x, y] = center(col, row);
    ground += `<ellipse cx="${x}" cy="${y + 5}" rx="4.4" ry="2" fill="${t.soil}"/>`;
  }

  const grown = [...eatenAt.keys()].sort((a, b) => a.row - b.row || a.col - b.col);
  for (const d of grown) {
    const [x, y] = center(d.col, d.row),
      k = eatenAt.get(d);
    const base = y + 6.5,
      h = [0, 13, 15, 17, 19.5][d.level || 1];
    const a = at(k),
      back = 90 + (d.col / cols) * 7;
    keys += `@keyframes e${k}{0%,${a.toFixed(2)}%{transform:scale(1)}${(a + 0.5).toFixed(2)}%,${back.toFixed(2)}%{transform:scale(0)}${(back + 1.6).toFixed(2)}%{transform:scale(1.15)}${(back + 2.4).toFixed(2)}%,100%{transform:scale(1)}}`;
    trees += `<use href="#t${+d.date.slice(5, 7)}" x="${(x - h / 2).toFixed(1)}" y="${(base - h).toFixed(1)}" width="${h}" height="${h}" style="transform-origin:${x.toFixed(1)}px ${base}px;animation:e${k} ${T.toFixed(2)}s linear infinite"/>`;
  }

  const cell = (T * travel) / Math.max(1, steps.length - 1);
  const edge = t.snakeEdge > 0 ? ` stroke="#172c33" stroke-opacity="${t.snakeEdge}" stroke-width=".8"` : '';
  let colour = SUMMER[1];
  const colours = [colour],
    colourTimes = ['0'];

  for (const [d, k] of [...eatenAt].sort((x, y) => x[1] - y[1])) {
    colour = mix(colour, CANOPY[+d.date.slice(5, 7)][1], EAT_PULL);
    colourTimes.push((at(k) / 100).toFixed(4));
    colours.push(colour);
  }
  colourTimes.push('1');
  colours.push(colour);
  const fill = `values="${colours.join(';')}" keyTimes="${colourTimes.join(';')}"`;

  const snake = Array.from({ length: SNAKE_LENGTH }, (_, j) => {
    const begin = `${(j * cell * 0.55).toFixed(3)}s`;
    return `
    <circle r="${(5.6 - j * 0.22).toFixed(2)}" fill="${SUMMER[1]}"${edge}>
      <animateMotion dur="${T.toFixed(2)}s" repeatCount="indefinite" begin="${begin}" path="${path}" keyPoints="0;1;1" keyTimes="0;${travel};1" calcMode="linear"/>
      <animate attributeName="fill" dur="${T.toFixed(2)}s" repeatCount="indefinite" begin="${begin}" ${fill} calcMode="linear"/>
    </circle>`;
  })
    .reverse()
    .join('');

  return svg(
    W,
    H,
    `${fmt(total)} contributions in the last 12 months through ${to} UTC`,
    `
    <defs>${treeDefs()}<clipPath id="field"><rect width="${W}" height="${H}" rx="16"/></clipPath></defs>
    <style>${keys}</style>
    <rect width="${W}" height="${H}" rx="16" fill="${t.card}"/>
    <g clip-path="url(#field)">${ground}${trees}${snake}</g>
    <rect x=".5" y=".5" width="${W - 1}" height="${H - 1}" rx="15.5" fill="none" stroke="${t.line}" stroke-opacity="${t.lineOp}"/>
    <text x="${x0 + 2}" y="${H - 15}" font-size="16" fill="${t.ink}">${fmt(total)} contributions in the last 12 months Â· through ${esc(to)} UTC</text>`,
  );
}

const cal = await calendar(LOGIN, TOKEN);

// Keep the forest deliberately lush for its visual style. Numeric values use the
// unmodified values returned by the same GitHub contribution snapshot.
const fullyLushDays = cal.days.map((d) => {
  const pseudoLevel = ((d.col * 7 + d.row * 13) % 4) + 1;
  return {
    ...d,
    count: Math.max(d.count, pseudoLevel),
    level: Math.max(d.level, pseudoLevel)
  };
});

const forestData = {
  cols: cal.cols,
  days: fullyLushDays,
  total: cal.total,
  to: cal.to,
};

const files = {
  [`${OUT}/snake-dark.svg`]: snakeSVG(forestData, 'dark'),
  [`${OUT}/snake-light.svg`]: snakeSVG(forestData, 'light'),
  [`${OUT}/../profile/stats.svg`]: statsSVG(cal),
  [`${OUT}/../profile/streak.svg`]: streakSVG(cal),
};

await mkdir(OUT, { recursive: true });
await mkdir('profile', { recursive: true });
await Promise.all(Object.entries(files).map(([p, b]) => writeFile(p, b)));
console.log(`Rendered profile stats for ${LOGIN}: ${cal.total} GitHub contributions through ${cal.to} UTC.`);

