import { day, type Game, same } from "./commentary.ts";
import { goal, type Signal } from "./live.ts";

export const footballSource = "https://www.api-football.com/";
const endpoint = "https://v3.football.api-sports.io/fixtures?";
type Fetcher = (url: string, init?: RequestInit) => Promise<Response>;
type Rpc = (name: string, params: unknown, timeout: number) => Promise<unknown>;
type Club = { id: number; name: string };
export type Fixture = {
  fixture: {
    id: number;
    date: string;
    status: { short: string; elapsed: number | null };
    periods?: { first?: number; second?: number };
  };
  league: { id: number; season: number };
  teams: { home: Club; away: Club };
  goals: { home: number; away: number };
  events?: Array<
    {
      team: Club;
      time: { elapsed: number; extra: number | null };
      type: string;
      detail: string;
      player: { name: string };
      assist?: { name: string | null };
    }
  >;
};

export function matches(f: Fixture, g: Game) {
  return f?.league?.id === 433 &&
    f.league.season === Number(g.id.split("-")[1]) &&
    Number.isSafeInteger(f.fixture?.id) && f.fixture.id > 0 &&
    Math.abs(Date.parse(f.fixture.date) - Date.parse(g.kickoff)) <=
      45 * 60000 &&
    (["home", "away"] as const).every((side) => {
      const club = f.teams?.[side];
      return Number.isInteger(club?.id) && typeof club?.name === "string" &&
        (g[side] === "Nocerina"
          ? club.id === 9548
          : club.id !== 9548 && same(club.name, g[side]));
    });
}

export function footballSignal(
  f: Fixture,
  g: Game,
  now: number,
): Signal | undefined {
  if (!matches(f, g)) return;
  const phase = f.fixture.status?.short;
  if (!["1H", "HT", "2H", "FT"].includes(phase)) return;
  const age = now - Date.parse(g.kickoff);
  if (
    age < 0 || age > 150 * 60000 || (phase === "FT" && age < 85 * 60000) ||
    (["HT", "2H"].includes(phase) && age < 40 * 60000)
  ) return;
  const home = f.goals?.home, away = f.goals?.away;
  if (![home, away].every((n) => Number.isInteger(n) && n >= 0 && n <= 99)) {
    return;
  }
  const period = phase === "1H"
    ? "first"
    : phase === "HT"
    ? "break"
    : phase === "2H"
    ? "second"
    : undefined;
  const start = period === "first" || period === "second"
    ? f.fixture.periods?.[period]
    : undefined;
  const since = start && start * 1000 <= now &&
      start * 1000 >= Date.parse(g.kickoff) - 120000 &&
      (period === "first" || start * 1000 >= Date.parse(g.kickoff) + 40 * 60000)
    ? new Date(start * 1000).toISOString()
    : undefined;
  const goals: Signal["goals"] = [];
  const incidents: Signal["goals"] = [];
  for (const e of Array.isArray(f.events) ? f.events : []) {
    if (!e || !["Goal", "Card", "subst"].includes(e.type)) continue;
    const side = e.team?.id === f.teams.home.id
      ? "home"
      : e.team?.id === f.teams.away.id
      ? "away"
      : null;
    if (
      !side || !Number.isInteger(e.time?.elapsed) ||
      typeof e.player?.name !== "string"
    ) continue;
    const time = String(e.time.elapsed) +
      (e.time.extra ? "+" + e.time.extra : "");
    const entry = goal(
      side,
      e.player.name.replace(/^([A-Z]\.\s*)+/u, ""),
      time,
      footballSource,
    );
    if (!entry) continue;
    if (e.type === "Card") {
      const kind = e.detail === "Yellow Card"
        ? "yellow"
        : e.detail === "Red Card" || e.detail === "Second Yellow card"
        ? "red"
        : null;
      if (kind) incidents.push({ ...entry, kind });
      continue;
    }
    if (e.type === "subst") {
      // API-Football uses player for the player withdrawn and assist for the replacement.
      if (typeof e.assist?.name === "string") {
        const incoming = goal(
          side,
          e.assist.name.replace(/^([A-Z]\.\s*)+/u, ""),
          time,
          footballSource,
        );
        if (incoming) {
          incidents.push({ ...incoming, kind: "sub", out: entry.player });
        }
      }
      continue;
    }
    if (!["Normal Goal", "Penalty", "Own Goal"].includes(e.detail)) continue;
    if (e.detail === "Penalty") entry.player += " (rig.)";
    if (e.detail === "Own Goal") entry.player += " (aut.)";
    goals.push(entry);
  }
  // An incomplete list can shift the identity of the last scorer in a push.
  if (
    goals.filter((e) => e.side === "home").length !== home ||
    goals.filter((e) => e.side === "away").length !== away
  ) goals.length = 0;
  return {
    fallback: true,
    status: phase === "FT" ? "finished" : "live",
    home_score: home,
    away_score: away,
    period,
    since,
    goals,
    incidents,
  };
}

// Called in parallel with the local feeds. No provider failure can pause the main cron.
export async function footballPoll(
  g: Game,
  now: number,
  key: string | undefined,
  http: Fetcher,
  rpc: Rpc,
  warnings: string[],
) {
  if (
    !key?.trim() || now < Date.parse(g.kickoff) - 900000 ||
    now - Date.parse(g.kickoff) > 150 * 60000
  ) return;
  let sent: string | undefined,
    fixture: number | null = null,
    state = "error",
    signal: Signal | undefined;
  try {
    const claim = await rpc("claim_football_poll", {
      p_id: g.id,
      p_kickoff: g.kickoff,
    }, 750) as { sent: string; fixture: number | null } | null;
    if (!claim?.sent) return;
    sent = claim.sent;
    const id = claim.fixture;
    const warmup = now < Date.parse(g.kickoff);
    const path = warmup
      ? "date=" + day(g)
      : id !== null && Number.isSafeInteger(id) && id > 0
      ? "id=" + id
      : "live=all&league=433";
    const response = await http(endpoint + path, {
      headers: { "x-apisports-key": key.trim() },
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(warmup ? 4500 : 1600),
    });
    if (!response.ok) throw Error();
    const raw = await response.json();
    if (
      !raw?.errors || Object.keys(raw.errors).length ||
      !Array.isArray(raw.response)
    ) throw Error();
    const games = raw.response.filter((row: Fixture) =>
      (!id || row?.fixture?.id === id) && matches(row, g)
    );
    if (games.length !== 1) {
      state = "unconfirmed";
      return;
    }
    const game: Fixture = games[0];
    fixture = game.fixture.id;
    if (warmup) {
      state = "ready";
      return;
    }
    signal = footballSignal(game, g, now);
    state = signal ? game.fixture.status.short : "unconfirmed";
    return signal;
  } catch {
    warnings.push("api_football");
  } finally {
    if (sent) {
      await rpc("record_football_poll", {
        p_sent: sent,
        p_fixture: fixture,
        p_state: state,
        p_home: signal?.home_score ?? null,
        p_away: signal?.away_score ?? null,
      }, 500)
        .catch(() => warnings.push("api_football_log"));
    }
  }
}
