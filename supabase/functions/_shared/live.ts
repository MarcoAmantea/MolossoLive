import { kickoffState } from "./kickoff.ts";
import { load } from "npm:cheerio@1.2.0/slim";
import { type Game, preserveEvents, type Report, same } from "./commentary.ts";

export const partita =
  "https://www.nocerinalive.it/wp-json/nli-automation/v1/partita";
const results =
  "https://www.iamcalcio.it/campionato/27-serie-d-girone-h/risultati";
export const leagueUrl = (g: Game) =>
  results + "/giornata-" +
  Number(g.id.split("-")[2]);
export async function fetchBoard(
  url: string,
  http: (url: string, init?: RequestInit) => Promise<Response>,
) {
  const init: RequestInit = {
    redirect: "manual",
    cache: "no-store",
    signal: AbortSignal.timeout(3000),
  };
  const res = await http(url, init);
  // The current round redirects to /risultati. Still check season, round
  // and date in the returned HTML. Never follow arbitrary redirects.
  if (
    [301, 302, 307, 308].includes(res.status) &&
    new URL(res.headers.get("location") ?? "", url).href === results
  ) {
    await res.body?.cancel();
    return http(results, { ...init, redirect: "error" });
  }
  return res;
}
type Goal = Report["events"][number];
export type Signal = {
  fallback?: boolean;
  incidents?: Goal[];
  status: "live" | "finished";
  home_score: number;
  away_score: number;
  period?: Game["period"];
  since?: string;
  goals: Goal[];
};
export type SavedGame = Game & {
  competition?: string;
  desk?: { score?: boolean; events?: boolean; backup?: Goal[] };
  commentary: Report | null;
};

function score(value: unknown) {
  const m = String(value).trim().match(/^(\d{1,2})\s*[-:–]\s*(\d{1,2})$/);
  return m ? { home_score: Number(m[1]), away_score: Number(m[2]) } : null;
}
export function goal(
  side: string,
  name: string,
  time: string,
  source: string,
): Goal | undefined {
  const m = time.trim().match(/^(\d{1,3})['’′]?(?:\s*\+\s*(\d{1,2})['’′]?)?$/);
  if (!m || +m[1] < 1 || +m[1] > 120 || +m[2] > 20) return;
  const player = name.trim().replace(/\s+[A-Z]\.$/u, "");
  if (
    !/^\p{L}[\p{L} .’'-]{1,48}$/u.test(player) ||
    /sconosciuto|da confermare|annullato|unknown|marcatore|^gol$/i.test(
      player,
    ) ||
    (side !== "home" && side !== "away")
  ) return;
  return {
    kind: "goal",
    player,
    minute: +m[1],
    ...(m[2] ? { added: +m[2] } : {}),
    side,
    source,
  };
}

export function matchFeed(
  text: string,
  g: Game,
  now = Date.now(),
): Signal | undefined {
  const raw = JSON.parse(text);
  if (
    Number(raw.round) !== Number(g.id.split("-")[2]) ||
    Date.parse(raw.kickoffAt) !== Date.parse(g.kickoff) ||
    !same(raw.home, g.home) || !same(raw.away, g.away)
  ) return;
  const state = kickoffState(raw, g.kickoff, now);
  const { final, period } = state;
  const pair = score(state.score);
  if (!pair || state.held || (!final && !state.started)) return;
  const goals: Goal[] = [];
  const seen = new Set<number>();
  for (const row of Array.isArray(raw.goals) ? raw.goals : []) {
    const at = score(row?.score);
    if (
      !at || at.home_score > pair.home_score ||
      at.away_score > pair.away_score ||
      !(row.side === "home" ? at.home_score : at.away_score)
    ) continue;
    const index = at.home_score + at.away_score;
    const e = goal(
      row.side,
      String(row.scorer ?? ""),
      String(row.minute ?? ""),
      partita,
    );
    if (!e || seen.has(index)) continue;
    seen.add(index);
    if (row.ownGoal === true) e.player += " (aut.)";
    else if (row.penalty === true) e.player += " (rig.)";
    goals.push(e);
  }
  return {
    ...pair,
    status: final ? "finished" : "live",
    period: final ? undefined : period,
    goals,
  };
}

export function dataSportUrl(g: Game) {
  const [, year, round] = g.id.split("-").map(Number);
  return "https://www.datasport.it/calcio/serie-d-girone-h" + year + "-" +
    (year + 1) + "/calendario/" + round + ".html";
}

// An unplayed fixture has a dash in the score cell. We never infer FT
// from a number, an icon colour or the elapsed time.
export function dataSportFeed(text: string, g: Game): Signal | undefined {
  const $ = load(text);
  const prefix = dataSportUrl(g).replace(
    /calendario\/\d+\.html$/,
    "partita/" + Number(g.id.split("-")[2]) + "/",
  );
  const date = new Intl.DateTimeFormat("it-IT", {
    day: "numeric",
    month: "short",
    timeZone: "Europe/Rome",
  })
    .format(new Date(g.kickoff)).toLowerCase().replace(".", "");
  const found: Signal[] = [];
  $("tr").each((_, row) => {
    const cells = $(row).children("td");
    const result = cells.eq(2).find("a");
    if (
      cells.length !== 7 || result.length !== 1 ||
      !result.attr("href")?.startsWith(prefix)
    ) return;
    if (
      !same(cells.eq(1).text(), g.home) || !same(cells.eq(3).text(), g.away)
    ) return;
    if (
      cells.eq(5).text().trim().toLowerCase().replace(/^0/, "").replace(
        ".",
        "",
      ) !== date
    ) return;
    const pair = score(result.text());
    if (!pair || $(row).find("i.text-yellow").length) return;
    found.push({ ...pair, status: "live", goals: [] });
  });
  return found.length === 1 ? found[0] : undefined;
}

// Read the public matchday page only for this fixture. Never use a generic
// "today" result, the other Francavilla, or a stale edition of the league.
export function leagueFeed(
  text: string,
  g: Game,
  now: number,
): Signal | undefined {
  const $ = load(text);
  const [, year, round] = g.id.split("-").map(Number);
  if (
    !$("title").text().includes(
      "Serie D Girone H " + year + "/" + String(year + 1).slice(-2),
    ) ||
    !$("body").text().match(new RegExp("\\b" + round + "ª giornata\\b"))
  ) return;
  const rows = $('.rs-card a.row[data-league="27"]').filter((_, el) =>
    same($(el).find(".home .nm").text(), g.home) &&
    same($(el).find(".away .nm").text(), g.away) &&
    $(el).attr(g.home === "Nocerina" ? "data-club-h" : "data-club-a") === "66"
  );
  if (rows.length !== 1) return;
  const card = rows.closest(".rs-card");
  const date = new Intl.DateTimeFormat("it-IT", {
    day: "numeric",
    month: "long",
    timeZone: "Europe/Rome",
  }).format(new Date(g.kickoff));
  if (
    !card.prevAll(".rs-day").first().text().toLowerCase().trim().endsWith(
      " " + date,
    )
  ) return;
  const state = rows.attr("data-state"), phase = rows.attr("data-phase");
  const pair = score(rows.find("[data-live-score]").text());
  if (!pair || (state !== "ft" && state !== "live")) return;
  const period = state === "ft"
    ? undefined
    : phase === "interval"
    ? "break"
    : phase === "first" || phase === "second"
    ? phase
    : undefined;
  const anchor = Number(rows.attr("data-phase-start")) * 1000;
  const since = (period === "first" || period === "second") && anchor <= now &&
      now - anchor < 75 * 60000 &&
      anchor >= Date.parse(g.kickoff) + (period === "second" ? 35 : -15) * 60000
    ? new Date(anchor).toISOString()
    : undefined;
  const goals: Goal[] = [];
  for (const side of ["home", "away"] as const) {
    card.find(".rs-sc-" + side[0] + " .rs-goal").each((_, el) => {
      const m = $(el).text().trim().match(
        /^(\d{1,3}(?:\+\d{1,2})?['’′])\s+(.+)$/,
      );
      const e = m && goal(side, m[2], m[1], leagueUrl(g));
      if (e) goals.push(e);
    });
  }
  return {
    ...pair,
    status: state === "ft" ? "finished" : "live",
    period,
    since,
    goals,
  };
}

export function sameFixture(a: Game, b: Game) {
  return a.id === b.id && a.home === b.home && a.away === b.away &&
    Date.parse(a.kickoff) === Date.parse(b.kickoff);
}
function follows(a: Game | Signal, b: Game | Signal) {
  return (a.home_score ?? 0) >= (b.home_score ?? 0) &&
    (a.away_score ?? 0) >= (b.away_score ?? 0);
}
function equal(a: Game | Signal, b: Game | Signal) {
  return a.home_score === b.home_score && a.away_score === b.away_score;
}
export function selectLive(
  saved: SavedGame,
  calendar: Game | undefined,
  signals: Signal[],
  checked: string,
  decision?: {guard?:boolean;correction?:string|null},
) {
  if (calendar && (!sameFixture(calendar, saved) || calendar.kickoffHeld)) {
    return;
  }
  if (saved.status === "finished") return;
  const feeds = [...(calendar ? [calendar] : []), ...signals];
  // Never synthesize a score from separate feeds or treat the owner's
  // manual score as an automatic confirmation. Official FT can correct a goal.
  let best = feeds.find((f) =>
    f.status === "finished" &&
    (f === calendar || (follows(f,saved) && feeds.every((x) => follows(f, x))))
  );
  if (!best) {
    for (const f of feeds) {
      if (f.status !== "live" || (!saved.desk?.score && !follows(f, saved))) {
        continue;
      }
      if (!best || (follows(f, best) && !equal(f, best))) best = f;
    }
  }
  if(saved.status==="live" && !saved.desk?.score && calendar?.status!=="finished"){
    const corrected=decision?.correction && feeds.find(f=>f.status==="live" &&
      f.home_score+"-"+f.away_score===decision.correction &&
      (saved.home_score??0)+(saved.away_score??0)===(f.home_score??0)+(f.away_score??0)+1);
    if(corrected)best=corrected;
    else if(decision?.guard && best && !equal(best,saved))best=undefined;
  }
  const picked = best ??
    (!saved.desk?.score && saved.status === "live" ? saved : undefined);
  if (!picked) return;
  const rank = { first: 1, break: 2, second: 3 };
  const period = picked.status === "live"
    ? feeds.map((f) => f.period).filter((p): p is NonNullable<Game["period"]> =>
      !!p
    )
      .sort((a, b) => rank[b] - rank[a])[0]
    : undefined;
  return {
    id: saved.id,
    home: saved.home,
    away: saved.away,
    kickoff: saved.kickoff,
    competition: saved.competition ?? "Serie D · Girone H",
    observed_at: checked,
    status: picked.status,
    period: period ??
      (picked.status === "live" && saved.status === "scheduled" &&
          Date.parse(checked) - Date.parse(saved.kickoff) < 15 * 60000
        ? "first"
        : undefined),
    home_score: picked.home_score,
    away_score: picked.away_score,
  };
}

export function addSignals(
  g: Game,
  checked: string,
  signals: Signal[],
  incoming?: Report | null,
  previous?: Report | null,
) {
  let report = incoming;
  for (const f of signals) {
    if (g.home_score == null || g.away_score == null || !equal(f, g)) continue;
    const goals = f.goals.filter((e, i, list) =>
      list.findIndex((x) =>
        x.side === e.side && x.minute === e.minute && x.added === e.added
      ) === i
    );
    if (
      goals.filter((e) => e.side === "home").length > g.home_score ||
      goals.filter((e) => e.side === "away").length > g.away_score
    ) continue;
    const src: Report = {
      home: g.home_score,
      away: g.away_score,
      status: g.status,
      checked,
      events: goals,
    };
    // A provider can give a different scorer for the same goal. Local reports
    // get first choice, including when a partial report is a minute off.
    if (f.fallback) {
      const local = previous && {
        ...previous,
        events: previous.events.filter(e => !e.source?.includes("api-football.com")),
      };
      report = preserveEvents(local ?? null, report ?? { ...src, events: [] });
      const known = report.events;
      src.events = goals.filter(goal => !known.some(e =>
        e.kind==="goal" && (!e.side || e.side===goal.side) &&
        (e.minute==null || Math.abs(e.minute-(goal.minute??0))<=1)));
      src.events.push(...(f.incidents ?? []));
    }
    report = preserveEvents(src, report ?? { ...src, events: [] });
    if (f.since && g.period === f.period && (!f.fallback ||
        !(f.period==="first" ? report.first_since : report.second_since))) {
      if (f.period === "second") report.second_since = f.since;
      if (f.period === "first") report.first_since = f.since;
    }
  }
  return report;
}
