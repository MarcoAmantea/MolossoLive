import {
  day,
  type Entry,
  type Game,
  goalList,
  lines,
  same,
} from "./commentary.ts";
import { type Fixture, matches } from "./football.ts";
import { scorersURL } from "./scorers.ts";

export const calendarURL =
  "https://www.nocerinalive.it/wp-json/nli-native/v1/campionato";
export const apiURL = "https://www.api-football.com/";
const key = (s: string) =>
  s.toLowerCase().normalize("NFD").replace(/[^a-z0-9]/g, "");
type Row = { name: string; team: string; goals: number };
type Proof = { url: string; score: string; own: number };
export type Sheet = {
  season: number;
  source: string;
  checked_at: string;
  scorers: Row[];
  coverage: { base: number; done: Record<string, Proof>; pending: number };
};
type Match = Game & { home_score: number; away_score: number; ref: string };
type Goal = {
  side: "home" | "away";
  player: string;
  minute: number;
  own: boolean;
  assist?: string;
};
type Report = { url: string; goals: Goal[] };
type Calendar = {
  season: string;
  competition: string;
  rounds: {
    number: number;
    matches: {
      home: { name: string };
      away: { name: string };
      isFinal: boolean;
      score: string;
      kickoffAt: string;
    }[];
  }[];
};

export function finals(c: Calendar, s: Sheet, now: number) {
  const clubs = new Set(s.scorers.map((p) => p.team));
  if (
    s.season !== 2026 || s.source !== scorersURL(s.season) ||
    s.coverage?.base !== 16 || clubs.size !== 18 ||
    c.season !== s.season + "/" + (s.season + 1) ||
    c.competition !== "Serie D · Girone H" || c.rounds.length !== 34
  ) throw Error("season");
  const out: Match[] = [];
  const seen = new Set<string>();
  for (const r of c.rounds) {
    if (
      !Number.isInteger(r.number) || r.number < 1 || r.number > 34 ||
      r.matches.length !== 9
    ) throw Error("round");
    for (const m of r.matches) {
      const home = m.home.name, away = m.away.name;
      const ref = home + "|" + away;
      if (
        home === away || !clubs.has(home) || !clubs.has(away) || seen.has(ref)
      ) throw Error("club");
      seen.add(ref);
      if (
        r.number <= s.coverage.base || m.isFinal !== true ||
        !/^(\d{1,2})-(\d{1,2})$/.test(m.score) ||
        !(Date.parse(m.kickoffAt) < now - 80 * 60000)
      ) continue;
      const [home_score, away_score] = m.score.split("-").map(Number);
      out.push({
        ref,
        id: "d-" + s.season + "-" + r.number,
        home,
        away,
        home_score,
        away_score,
        kickoff: m.kickoffAt,
        status: "finished",
      });
    }
  }
  return out.sort((a, b) => Date.parse(b.kickoff) - Date.parse(a.kickoff));
}

function complete(g: Match, goals: Goal[]) {
  return goals.length === g.home_score + g.away_score &&
    goals.filter((x) => x.side === "home").length === g.home_score &&
    goals.filter((x) => x.side === "away").length === g.away_score &&
    goals.every((x) =>
      Number.isInteger(x.minute) && x.minute > 0 && x.minute < 140 &&
      (x.own ||
        /^[\p{L}][\p{L}'’ -]{1,65}$/u.test(x.player) &&
          !/^aut$|ignoto|sconosciuto|unknown/i.test(x.player))
    );
}
export function newspaper(
  g: Match,
  rows: string[],
  url: string,
): Report | undefined {
  for (const line of rows) {
    const m = line.match(
      /^(.{2,38}?)\s*-\s*(.{2,38}?)\s+(\d{1,2})\s*-\s*(\d{1,2})\s*[(\[](.+)[)\]]/,
    );
    if (
      !m || !same(m[1], g.home) || !same(m[2], g.away) ||
      +m[3] !== g.home_score || +m[4] !== g.away_score
    ) continue;
    const text = m[5].split(/\)\s*(?:FINALE|GIOCATA|ORE)/i)[0].replace(
      /\b([A-Z])\.\s+(?=[A-Z])/g,
      "$1 ",
    )
      .replace(/aut\.\s*(?=\()/gi, "aut. Autorete ");
    const events = goalList(text, g, url);
    if (events.some((x) => !x.side || !x.minute)) continue;
    const goals = events.map((x) => ({
      side: x.side!,
      minute: x.minute!,
      player: x.player.replace(/ \(.+$/, "").trim(),
      own: x.player.endsWith("(aut.)"),
    }));
    if (complete(g, goals)) return { url, goals };
  }
}

export function apiReport(g: Match, f: Fixture): Report | undefined {
  if (
    !matches(f, g) || f.fixture.status.short !== "FT" ||
    f.goals.home !== g.home_score || f.goals.away !== g.away_score
  ) return;
  const goals: Goal[] = [];
  for (const e of f.events ?? []) {
    if (e.type !== "Goal" || e.detail === "Missed Penalty") continue;
    const side = e.team.id === f.teams.home.id
      ? "home"
      : e.team.id === f.teams.away.id
      ? "away"
      : null;
    if (!side || !["Normal Goal", "Penalty", "Own Goal"].includes(e.detail)) {
      return;
    }
    goals.push({
      side,
      minute: e.time.elapsed,
      player: (e.player?.name ?? "").replace(/^([A-Z]\.\s*)+/u, ""),
      own: e.detail === "Own Goal",
      assist: e.detail === "Normal Goal"
        ? e.assist?.name?.replace(/^([A-Z]\.\s*)+/u, "")
        : undefined,
    });
  }
  if (complete(g, goals)) return { url: apiURL, goals };
}

// Names on the first new round cross-checked against the team sheets.
// Keys are club-specific: the two Francavillas and homonyms stay distinct.
const names: Record<string, string> = {
  "Real Normanna|gesposito": "Esposito Giuseppe",
  "Real Normanna|esposito": "Esposito Giuseppe",
  "Real Forio|sepe": "Sepe Alfonso",
  "Fidelis Andria|gentile": "Gentile Cristian",
  "Bisceglie|lagonigro": "Lagonigro Pierluigi",
  "Virtus Francavilla|barranco": "Barranco Bruno Ignacio",
  "Virtus Francavilla|citi": "Citi Alessandro",
  "Brindisi|messina": "Messina Antonio",
  "Turris|cardella": "Cardella Federico",
  "Francavilla|solari": "Solari Klosko Maximiliano Augusto",
  "Francavilla|klosko": "Solari Klosko Maximiliano Augusto",
  "Francavilla|solariklosko": "Solari Klosko Maximiliano Augusto",
};
function identify(rows: Row[], team: string, label: string) {
  const k = key(label);
  if (names[team + "|" + k]) return names[team + "|" + k];
  const options = rows.filter((p) =>
    p.team === team && (key(p.name) === k || key(p.name).startsWith(k) &&
        p.name.split(" ").some((_, i, a) =>
          key(a.slice(0, i + 1).join(" ")) === k
        ))
  );
  if (options.length > 1) return;
  return options[0]?.name ?? label;
}

export function update(s: Sheet, games: Match[], reports: Map<string, Report>) {
  const scorers = s.scorers.map((p) => ({ ...p }));
  const done = { ...s.coverage.done };
  let pending = 0;
  for (const g of games) {
    const score = g.home_score + "-" + g.away_score;
    if (done[g.ref]) {
      if (done[g.ref].score !== score) pending++;
      continue;
    }
    const report = score === "0-0"
      ? { goals: [], url: calendarURL }
      : reports.get(g.ref);
    if (!report || !complete(g, report.goals)) {
      pending++;
      continue;
    }
    const credits = report.goals.filter((x) => !x.own).map((x) => ({
      team: g[x.side],
      name: identify(scorers, g[x.side], x.player),
    }));
    if (credits.some((c) => !c.name)) {
      pending++;
      continue;
    }
    for (const c of credits) {
      const p = scorers.find((p) => p.name === c.name && p.team === c.team);
      if (p) p.goals++;
      else scorers.push({ name: c.name!, team: c.team, goals: 1 });
    }
    done[g.ref] = {
      score,
      url: report.url,
      own: report.goals.length - credits.length,
    };
  }
  scorers.sort((a, b) =>
    b.goals - a.goals || a.name.localeCompare(b.name, "it")
  );
  return { ...s, scorers, coverage: { ...s.coverage, done, pending } };
}

export type Credit = {
  match_id: string;
  credit_no: number;
  player: string;
  source: string;
};
export function assists(
  g: Match,
  report: Report,
  roster: string[],
  posts: Entry[],
  api?: Report,
) {
  const side = g.home === "Nocerina"
    ? "home"
    : g.away === "Nocerina"
    ? "away"
    : null;
  if (!side) return [];
  const opponent = side === "home" ? g.away : g.home;
  const goals = (r: Report) =>
    r.goals.filter((x) => x.side === side).sort((a, b) => a.minute - b.minute);
  const team = goals(report), events = api ? goals(api) : [];
  const options = roster.map((full) => ({
    full,
    label: full.replace(/^\S+\s+/, ""),
  }));
  const resolve = (label: string) => {
    const hits = options.filter((p) =>
      key(p.full) === key(label) || key(p.label) === key(label)
    );
    return hits.length === 1 ? hits[0].label : undefined;
  };
  const score = g.home_score + "-" + g.away_score;
  const lastGoal = [...report.goals].sort((a, b) => a.minute - b.minute).at(-1);
  const sentences = posts.filter((p) => {
    const slug = key(new URL(p.link).pathname);
    return slug.includes("nocerina") &&
      !(opponent === "Francavilla" && slug.includes("virtusfrancavilla")) &&
      !/juniores|primavera|under\d|femminile|coppa|giovanili|replay/.test(slug);
  }).flatMap((p) => {
    const slug = key(new URL(p.link).pathname);
    const paired = slug.includes(key(opponent)) ||
      (opponent === "Ischia Isola Verde" && slug.includes("ischia")) ||
      (opponent === "Real Normanna" && slug.includes("realaversa"));
    return lines(p.content.rendered).flatMap((row) =>
      row.split(/[.!?]/).map((s) => ({
        url: p.link,
        text: s.toLowerCase(),
        paired,
        date: p.date.slice(0, 10),
      }))
    );
  });
  const credits: Credit[] = [];
  for (const [i, goal] of team.entries()) {
    const scorer = resolve(goal.player);
    if (!scorer || goal.own) continue;
    const proposed = new Map<string, string>();
    const event = events[i];
    if (
      event?.assist && resolve(event.player) === scorer &&
      Math.abs(goal.minute - event.minute) <= 2
    ) {
      const label = resolve(event.assist);
      if (label && label !== scorer) proposed.set(label, apiURL);
    }
    for (const { url, text, paired, date } of sentences) {
      if (
        !/\b(?:assist|serve|servito|cross|imbecca|suggerimento)\b/.test(text) ||
        /annullat|sfiora|manca|palo|parat|respint|traversa|fuorigioco|sbaglia|sprec|quasi|rimpallo/
          .test(text)
      ) continue;
      const final = text.match(/\bdefinitivo\s+(\d{1,2}-\d{1,2})\b/);
      if (
        final &&
        (final[1] !== score || goal !== lastGoal ||
          report.goals.filter((x) => x.minute === goal.minute).length !== 1)
      ) continue;
      if (!paired && (!final || date !== day(g))) continue;
      const time = text.match(/(?:^|\s)(\d{1,2})'/);
      if (time && Math.abs(+time[1] - goal.minute) > 2) continue;
      if (
        !time && !final &&
        team.filter((x) => key(x.player) === key(goal.player)).length > 1
      ) continue;
      const seq =
        text.replace(/['’]/g, " ").match(/[\p{L}-]+/gu)?.map(key).join(" ") ??
          "";
      if (
        !/gol\b|rete\b|batte\b|insacca\b|firma\b|segna\b|realizza\b|assist\b|pareggia\b/
          .test(seq)
      ) continue;
      const target = scorer.split(" ").map(key).join(" ");
      for (const { label } of options) {
        if (!resolve(label) || label === scorer) continue;
        const name = label.split(" ").map(key).join(" ");
        const patterns = [
          name + " autore dell assist che ha permesso a " + target +
          " di (?:segnare|realizzare|firmare)",
          name +
          " (?:serve|imbecca|tocca per|(?:confeziona|disegna|regala) (?:un |l )?assist (?:prezioso |perfetto )?per) " +
          target,
          target +
          " (?:servito da |(?:su |sfrutta |raccoglie )(?:l assist di |assist di |cross di |suggerimento di ))" +
          name,
          "(?:assist|cross|suggerimento) di " + name + " per " + target,
        ];
        if (
          patterns.some((pattern) =>
            new RegExp("\\b" + pattern + "\\b").test(seq)
          )
        ) proposed.set(label, url);
      }
    }
    if (proposed.size === 1) {
      const [player, source] = [...proposed][0];
      credits.push({ match_id: g.id, credit_no: i + 1, player, source });
    }
  }
  return credits;
}

async function json(url: string, hostKey?: string) {
  const res = await fetch(url, {
    headers: hostKey ? { "x-apisports-key": hostKey } : {},
    redirect: "error",
    signal: AbortSignal.timeout(8500),
  });
  if (!res.ok) throw Error("http " + res.status);
  const raw = await res.text();
  if (raw.length > 3200000) throw Error("size");
  return JSON.parse(raw);
}
export const calendar = () => json(calendarURL) as Promise<Calendar>;
export async function news(date: string) {
  const until = new Date(Date.parse(date) + 2 * 86400000).toISOString().slice(
    0,
    10,
  );
  const groups = await Promise.allSettled(
    [
      "https://www.tuttocalciocampano.it",
      "https://www.nocerinalive.it",
      "https://calciowebpuglia.it",
    ].map(async (host, i) => {
      const posts = await json(
        host + "/wp-json/wp/v2/posts?after=" + date + "T00:00:00&before=" +
          (i === 1 ? until : date) +
          "T23:59:59&per_page=50&_fields=link,date,content,modified_gmt" +
          (i === 1 ? "" : "&search=nocerina"),
      );
      return (posts as Entry[]).filter((p) =>
        p?.link?.startsWith(host + "/") &&
        typeof p.content?.rendered === "string"
      );
    }),
  );
  return groups.flatMap((r) => r.status === "fulfilled" ? r.value : []);
}
export function localReports(games: Match[], posts: Entry[]) {
  const reports = new Map<string, Report>();
  for (const p of posts) {
    const rows = lines(p.content.rendered);
    if (
      !rows.some((l) => /girone\s+h\b/i.test(l)) &&
      !/girone-h|serie-d-.*live/.test(p.link)
    ) continue;
    for (const g of games) {
      if (reports.has(g.ref) || day(g) !== p.date.slice(0, 10)) continue;
      const r = newspaper(g, rows, p.link);
      if (r) reports.set(g.ref, r);
    }
  }
  return reports;
}
type Rest = <T>(path: string, body?: unknown) => Promise<T>;
async function details(date: string, games: Match[], rest: Rest, key: string) {
  const reports = new Map<string, Report>();
  if (!key || !await rest<boolean>("rpc/claim_stats_poll", { p_day: date })) {
    return reports;
  }
  const fixtures = async (q: string) => {
    const raw = await json(
      "https://v3.football.api-sports.io/fixtures?" + q,
      key,
    );
    if (!Array.isArray(raw?.response) || Object.keys(raw.errors ?? {}).length) {
      throw Error("api");
    }
    return raw.response as Fixture[];
  };
  const daily = await fixtures("date=" + date);
  const ids = daily.filter((f) =>
    f.fixture?.status?.short === "FT" && games.some((g) => matches(f, g))
  ).map((f) => f.fixture.id);
  if (!ids.length || ids.length > 18) return reports;
  const rows = await fixtures(
    ids.length === 1 ? "id=" + ids[0] : "ids=" + ids.join("-"),
  );
  for (const g of games) {
    const hit = rows.filter((f) => ids.includes(f.fixture.id) && matches(f, g));
    if (hit.length !== 1) continue;
    const report = apiReport(g, hit[0]);
    if (report) reports.set(g.ref, report);
  }
  return reports;
}
export async function syncLeague(
  s: Sheet,
  rest: Rest,
  apiKey: string,
  now = new Date(),
) {
  const games = finals(await calendar(), s, now.getTime());
  if (games.length < Object.keys(s.coverage.done).length) {
    throw Error("calendar incomplete");
  }
  const due = games.filter((g) => {
    if (!s.coverage.done[g.ref]) return true;
    const age = now.getTime() - Date.parse(g.kickoff);
    return (g.home === "Nocerina" || g.away === "Nocerina") &&
      (age < 2 * 86400000 || age < 7 * 86400000 && now.getUTCHours() % 6 === 0);
  });
  const days = [...new Set(due.map(day))];
  // Always try the latest match and rotate older missing sheets without starving postponed games.
  const dates = days.length > 2
    ? [
      days[0],
      days[1 + Math.floor(now.getTime() / 3600000) % (days.length - 1)],
    ]
    : days;
  const reports = new Map<string, Report>(),
    credits: Credit[] = [],
    warnings: string[] = [];
  const roster = dates.length
    ? (await rest<{ name: string }[]>(
      "players?select=name&season=eq." + s.season,
    )).map((p) => p.name)
    : [];
  for (const date of dates) {
    const list = due.filter((g) => day(g) === date);
    const posts = await news(date);
    const local = localReports(list, posts);
    const needApi = list.some((g) =>
      !local.has(g.ref) || g.home === "Nocerina" || g.away === "Nocerina"
    );
    const api = needApi
      ? await details(date, list, rest, apiKey).catch(() => {
        warnings.push("stats_api");
        return new Map<string, Report>();
      })
      : new Map<string, Report>();
    for (const g of list) {
      const r = local.get(g.ref) ?? api.get(g.ref);
      if (!r) continue;
      reports.set(g.ref, r);
      credits.push(...assists(g, r, roster, posts, api.get(g.ref)));
    }
  }
  const next = update(s, games, reports);
  if (next.coverage.pending) warnings.push("stats_pending");
  await rest("rpc/store_scorers", {
    p_snapshot: {
      ...next,
      previous: s.checked_at,
      checked_at: now.toISOString(),
    },
  });
  if (credits.length) {
    await rest("season_assists?on_conflict=match_id,credit_no", credits);
  }
  return {
    rows: next.scorers.length,
    finals: Object.keys(next.coverage.done).length,
    pending: next.coverage.pending,
    assistCandidates: credits.length,
    warnings,
  };
}
