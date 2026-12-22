import {
  day,
  type Entry,
  type Game,
  goalList,
  lines,
  same,
} from "./commentary.ts";
import { sameFixture, type SavedGame, type Signal } from "./live.ts";
const host = "https://www.tuttocalciocampano.it";
type Fetcher = (url: string, init?: RequestInit) => Promise<Response>;

// A roundup contains dozens of different matches. Never reuse a result across
// games, infer a scorer from the surrounding text or start from a bare 0-0.
export function campanoSignal(
  g: Game,
  posts: Entry[],
  now: number,
): Signal | undefined {
  const age = now - Date.parse(g.kickoff);
  if (!g.id.startsWith("d-") || age < 0) return;
  const found: Signal[] = [];
  for (const post of posts) {
    if (
      post?.date?.slice(0, 10) !== day(g) ||
      !post.link?.startsWith(host + "/serie-d-") ||
      !/aggiornamenti-live|diretta-live|risultati-live/.test(post.link) ||
      !post.link.match(
        /^https:\/\/www\.tuttocalciocampano\.it\/[a-z0-9-]+\/?$/,
      ) ||
      typeof post.content?.rendered !== "string"
    ) continue;
    const stamp = Date.parse((post.modified_gmt ?? "") + "Z");
    if (
      !Number.isFinite(stamp) || stamp > now + 30000 ||
      stamp < Date.parse(g.kickoff) - 60000
    ) continue;
    let group = false;
    for (const row of lines(post.content.rendered)) {
      const header = row.match(/\bgirone\s+([a-i])\b/i);
      if (header) {
        group = header[1].toUpperCase() === "H";
        continue;
      }
      if (
        !group || !/nocerina/i.test(row) ||
        /rinviat|sospes|annullat|interrott|a tavolino/i.test(row)
      ) continue;
      const pair = row.match(
        /^([\p{L}.' ]{2,42}?)\s*-\s*([\p{L}.' ]{2,42}?)\s+(\d{1,2})\s*-\s*(\d{1,2})(?:\s+|$)(.*)$/u,
      );
      if (!pair || !same(pair[1], g.home) || !same(pair[2], g.away)) continue;
      const home = Number(pair[3]), away = Number(pair[4]);
      const rest = pair[5].replace(/\s*\(ore\s+[\d.:]+\)\s*$/i, "");
      const final = /\bFINALE\s*$/i.test(rest);
      const interval = /\b(?:INTERVALLO|FINE PRIMO TEMPO)\s*$/i.test(rest);
      if (final && age < 85 * 60000 || interval && age < 40 * 60000) continue;
      if (
        home + away === 0 && !final && !interval &&
        !/^(?:IN CORSO|PRIMO TEMPO|SECONDO TEMPO|\d{1,3}')$/i.test(rest)
      ) continue;
      const text = rest.match(/^\((.+)\)(?:\s|$)/)?.[1] ?? "";
      const goals = goalList(
        text,
        { ...g, home_score: home, away_score: away },
        post.link,
      );
      if (goals.some((e) => (e.minute ?? 0) > age / 60000 + 4)) continue;
      if (
        goals.length !== home + away || goals.filter((e) =>
            e.side === "home"
          ).length !== home ||
        goals.filter((e) => e.side === "away").length !== away
      ) goals.length = 0;
      found.push({
        status: final ? "finished" : "live",
        home_score: home,
        away_score: away,
        goals,
        period: interval ? "break" : undefined,
      });
    }
  }
  return found.length === 1 ? found[0] : undefined;
}
export async function campano(g: Game, now: number, http: Fetcher) {
  const date = day(g);
  const url = host + "/wp-json/wp/v2/posts?after=" + date +
    "T00:00:00&before=" + date +
    "T23:59:59&search=nocerina&per_page=15&_fields=link,date,content,modified_gmt";
  const r = await http(url, {
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(2400),
  });
  if (!r.ok) throw Error("campano");
  const body = await r.text();
  if (body.length > 1500000) throw Error("size");
  const posts = JSON.parse(body);
  if (!Array.isArray(posts)) throw Error("invalid");
  return campanoSignal(g, posts, now);
}

export const boards = [
  "partita",
  "datasport",
  "iamcalcio",
  "api_football",
  "campano",
];
type Sample = {
  ms?: number;
  http?: number;
  score?: string;
  phase?: string;
  goals?: number;
  state?: string;
};
export type Decision = { guard?: boolean; correction?: string | null };
export function instrument(http: Fetcher) {
  const samples: Record<string, Sample> = {};
  const fetch: Fetcher = async (url, init) => {
    const u = new URL(url);
    const name = u.hostname === "www.nocerinalive.it"
      ? (u.pathname.endsWith("/partita")
        ? "partita"
        : u.pathname.endsWith("/campionato")
        ? "camp"
        : u.pathname.includes("/wp/v2/posts")
        ? "blog"
        : undefined)
      : ({
        "www.datasport.it": "datasport",
        "www.iamcalcio.it": "iamcalcio",
        "www.tuttocalciocampano.it": "campano",
        "calciowebpuglia.it": "puglia",
        "www.puntosportstadio.it": "punto",
        "v3.football.api-sports.io": "api_football",
      } as Record<string, string>)[u.hostname];
    if (!name) return http(url, init);
    const start = Date.now();
    const sample: Sample = {};
    samples[name] = sample;
    try {
      const r = await http(url, init);
      sample.http = r.status;
      return r;
    } catch (e) {
      sample.state = "unavailable";
      throw e;
    } finally {
      sample.ms = Math.max(0, Date.now() - start);
    }
  };
  function report(
    g: SavedGame,
    calendar: Game | undefined,
    data: (Signal | undefined)[],
    warnings: string[],
  ) {
    function add(name: string, s?: Signal | Game) {
      if (!s) return;
      const item = samples[name] ??= {};
      item.phase = s.period ?? s.status;
      if (
        s.status !== "scheduled" && s.home_score != null && s.away_score != null
      ) item.score = s.home_score + "-" + s.away_score;
      if ("goals" in s) item.goals = s.goals.length;
    }
    if (calendar && sameFixture(g, calendar) && !calendar.kickoffHeld) {
      add("camp", calendar);
    }
    data.forEach((s, i) => add(boards[i], s));
    for (const name of warnings) {
      if (samples[name]) samples[name].state = "error";
    }
    return samples;
  }
  return { fetch, report, samples };
}
