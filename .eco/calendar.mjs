const DAY = 86_400_000;
const isoDate = (date) => date.toISOString().slice(0, 10);
const attributes = (tag) => Object.fromEntries([...tag.matchAll(/([\w-]+)="([^"]*)"/g)].map((m) => [m[1], m[2]]));

export function rollingWindow(now = new Date()) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(now).map((part) => [part.type, part.value]));
  const to = `${parts.year}-${parts.month}-${parts.day}`;
  const start = new Date(`${to}T00:00:00Z`);
  const month = start.getUTCMonth();
  start.setUTCFullYear(start.getUTCFullYear() - 1);
  if (start.getUTCMonth() !== month) start.setUTCDate(0);
  start.setUTCDate(start.getUTCDate() - start.getUTCDay());
  return { from: isoDate(start), to };
}

export function parseCalendar(html) {
  const heading = html.match(/([\d,]+)\s+contributions?\s+in (?:the last year|\d{4})/);
  if (heading === null) return { days: [], total: 0 };
  const total = Number(heading[1].replaceAll(',', ''));
  const tips = new Map([...html.matchAll(/<tool-tip\b([^>]*)>([\s\S]*?)<\/tool-tip>/g)].map((m) => [attributes(m[1]).for, m[2].trim()]));
  const days = [];
  for (const match of html.matchAll(/<td\b([^>]*)>/g)) {
    const attrs = attributes(match[1]);
    if (attrs['data-date'] === undefined) continue;
    const date = attrs['data-date'];
    const text = tips.get(attrs.id);
    const countMatch = text?.match(/^([\d,]+) contributions? on /);
    const count = countMatch == null ? 0 : Number(countMatch[1].replaceAll(',', ''));
    const level = Number(attrs['data-level']) || (count > 0 ? 1 : 0);
    days.push({ date, count, level });
  }
  return { days, total };
}

export async function calendar(login, now = new Date()) {
  const { from, to } = rollingWindow(now);
  const years = Array.from({ length: Number(to.slice(0, 4)) - Number(from.slice(0, 4)) + 1 }, (_, i) => Number(from.slice(0, 4)) + i);
  const calendars = await Promise.all(years.map(async (year) => {
    try {
      const url = `https://github.com/users/${encodeURIComponent(login)}/contributions?from=${year}-01-01&to=${year}-12-31`;
      const response = await fetch(url, {
        headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' },
        signal: AbortSignal.timeout(20_000)
      });
      if (!response.ok) return { days: [], total: 0 };
      return parseCalendar(await response.text());
    } catch {
      return { days: [], total: 0 };
    }
  }));

  const dayMap = new Map();
  for (const cal of calendars) {
    for (const d of cal.days) {
      dayMap.set(d.date, d);
    }
  }

  const allDays = [];
  const startMs = Date.parse(from);
  const endMs = Date.parse(to);
  let total = 0;

  for (let t = startMs; t <= endMs; t += DAY) {
    const dStr = isoDate(new Date(t));
    const existing = dayMap.get(dStr);
    const count = existing ? existing.count : 0;
    const level = existing ? existing.level : 0;
    total += count;
    allDays.push({ date: dStr, count, level });
  }

  for (const [i, day] of allDays.entries()) {
    Object.assign(day, { col: Math.floor(i / 7), row: i % 7 });
  }

  return { cols: allDays.at(-1).col + 1, days: allDays, total, from, to };
}
