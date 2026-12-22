import assert from "node:assert/strict";
import { footballPoll, footballSignal } from "./_shared/football.ts";
import { addSignals, type SavedGame, selectLive } from "./_shared/live.ts";
import { endpoint } from "./_shared/jobs.ts";
import { sources } from "./_shared/parsers.ts";

const g: SavedGame = {
  id: "d-2026-18",
  home: "Ebolitana",
  away: "Nocerina",
  status: "scheduled",
  kickoff: "2027-01-06T13:30:00Z",
  home_score: null,
  away_score: null,
  commentary: null,
};
const teams = {
  home: { name: g.home, id: 28203 },
  away: { name: g.away, id: 9548 },
};
const start = Date.parse(g.kickoff);
function fixture(short: string, elapsed: number) {
  return {
    fixture: {
      id: 1626019,
      date: g.kickoff,
      status: { short, elapsed },
      periods: { first: start / 1000 + 12 },
    },
    league: { id: 433, season: 2026 },
    teams,
    goals: { home: 0, away: 0 },
  };
}
Deno.test("Automatic kickoff, half time, restart, full time and postponed fixture", () => {
  for (
    const [code, min, period] of [["1H", 1, "first"], ["HT", 48, "break"], [
      "2H",
      64,
      "second",
    ], ["FT", 114, undefined]] as const
  ) {
    const t = start + min * 60000;
    const signal = footballSignal(fixture(code, min), g, t)!;
    const selected = selectLive(g, g, [signal], new Date(t).toISOString());
    assert.equal(selected?.period, period);
    assert.equal(selected?.status, code === "FT" ? "finished" : "live");
    if (code === "1H") assert.equal(Date.parse(signal.since!), start + 12000);
    assert.equal(
      selectLive(g, { ...g, kickoffHeld: true }, [signal], g.kickoff),
      undefined,
    );
  }
  for (const code of ["NS", "PST", "SUSP", "CANC", "FT", "HT", "2H", "TBD"]) {
    assert.equal(footballSignal(fixture(code, 0), g, start), undefined);
  }
  const f = fixture("1H", 1);
  for (
    const row of [
      { ...f, league: { id: 432, season: 2026 } },
      { ...f, teams: { ...teams, home: { id: 4, name: "Ischia" } } },
      { ...f, league: { id: 433, season: 2025 } },
      { ...f, goals: { home: -1, away: 0 } },
      { ...f, fixture: { ...f.fixture, date: "2027-01-05T13:30:00Z" } },
    ]
  ) {
    assert.equal(footballSignal(row, g, start), undefined);
  }
});
Deno.test("Local scorer takes precedence, with cards, substitutions and no duplicate goal", () => {
  const now = start + 80 * 60000;
  const event = {
    type: "Goal",
    detail: "Normal Goal",
    team: teams.home,
    time: { elapsed: 36, extra: null },
    player: { name: "S. Klosko" },
  };
  const data = {
    ...fixture("2H", 65),
    goals: { home: 1, away: 0 },
    events: [event, {
      ...event,
      type: "Card",
      detail: "Yellow Card",
      player: { name: "A. Rossi" },
    }, {
      ...event,
      type: "subst",
      player: { name: "B. Verdi" },
      assist: { name: "C. Bianchi" },
    }, { ...event, detail: "Missed Penalty" }],
  };
  const feed = footballSignal(data, g, now)!;
  const game = { ...g, ...feed };
  const report = addSignals(game, g.kickoff, [feed])!;
  assert.equal(report.events.length, 3);
  assert.equal(report.events.find((e) => e.kind === "sub")?.out, "Verdi");
  assert.equal(report.events.find((e) => e.kind === "sub")?.player, "Bianchi");
  assert.equal(report.events.find((e) => e.kind === "yellow")?.player, "Rossi");
  const local = {
    ...report,
    events: [{
      ...feed.goals[0],
      player: "Solari",
      minute: 35,
      source: "local",
    }],
  };
  for (const [incoming, previous] of [[local, null], [null, local]]) {
    const merged = addSignals(game, g.kickoff, [feed], incoming, previous)!;
    assert.deepEqual(
      merged.events.filter((e) => e.kind === "goal").map((e) => e.player),
      ["Solari"],
    );
  }
  assert.equal(
    selectLive({ ...g, status: "live", home_score: 2, away_score: 0 }, g, [
      feed,
    ], g.kickoff)?.home_score,
    2,
  );
});
Deno.test("No quota, no key, API plan failure, ambiguous fixtures and cached ID", async () => {
  let calls = 0;
  const next = fixture("1H", 1);
  for (const mode of ["quota", "no-key", "plan", "duplicate", "known"]) {
    const warnings: string[] = [];
    const res = await footballPoll(
      g,
      start,
      mode === "no-key" ? undefined : "test",
      async (url, init) => {
        calls++;
        assert.equal(new Headers(init?.headers).get("x-apisports-key"), "test");
        assert.equal(init?.redirect, "error");
        assert.ok(
          url.endsWith(
            mode === "known" ? "?id=1626019" : "?live=all&league=433",
          ),
        );
        return Response.json({
          errors: mode === "plan" ? { plan: "blocked" } : [],
          response: mode === "duplicate" ? [next, next] : [next],
        });
      },
      async () =>
        mode === "quota"
          ? null
          : { sent: g.kickoff, fixture: mode === "known" ? 1626019 : null },
      warnings,
    );
    assert.equal(!!res, mode === "known");
    assert.equal(warnings.length, mode === "plan" ? 1 : 0);
  }
  assert.equal(calls, 3);
});
Deno.test("End to end: calendar still pending, local boards unavailable, API confirms 0-0 then away goal", async () => {
  const secret = "x".repeat(48);
  const kickoff = new Date(Date.now() - 110000).toISOString();
  for (const away of [0, 1]) {
    const writes: SavedGame[] = [];
    let report = "";
    const run = endpoint(
      "sport",
      (k) => ({
        CRON_SECRET: secret,
        SUPABASE_URL: "https://stub.invalid",
        SUPABASE_SERVICE_ROLE_KEY: "test",
        API_FOOTBALL_KEY: "private-test",
      }[k]),
      async (url, init) => {
        if (url === sources.camp) {
          return Response.json({
            season: "2026/2027",
            rounds: [{
              number: 18,
              matches: [{
                kickoffAt: kickoff,
                score: "",
                phase: "scheduled",
                ...teams,
              }],
            }],
          });
        }
        if (url.includes("/rest/v1/matches?")) {
          return Response.json([{
            ...g,
            kickoff,
            ...(away ? { status: "live", home_score: 0, away_score: 0 } : {}),
          }]);
        }
        if (url.endsWith("claim_football_poll")) {
          return Response.json({ sent: kickoff, fixture: null });
        }
        if (url.startsWith("https://v3.football.api-sports.io/")) {
          const f = fixture("1H", 2);
          return Response.json({
            errors: [],
            response: [{
              ...f,
              fixture: { ...f.fixture, date: kickoff },
              goals: { home: 0, away },
              events: away
                ? [{
                  type: "Goal",
                  detail: "Normal Goal",
                  team: teams.away,
                  time: { elapsed: 2 },
                  player: { name: "S. Edera" },
                }]
                : [],
            }],
          });
        }
        if (!url.startsWith("https://stub.invalid")) {
          return new Response(null, { status: 429 });
        }
        if (url.endsWith("sync_sport")) {
          writes.push(...JSON.parse(String(init?.body)).p_matches);
        }
        if (url.endsWith("sync_commentary")) {
          report = String(init?.body);
        }
        return Response.json([]);
      },
    );
    const res = await run(
      new Request("https://stub.invalid", {
        method: "POST",
        headers: { "x-molosso-job": "score", "x-cron-secret": secret },
      }),
    );
    const msg = await res.json();
    assert.equal(res.status, 200);
    assert.equal(msg.backoff, undefined);
    assert.ok(msg.liveSources.includes("api_football"));
    assert.equal(writes.length, 1);
    assert.equal(writes[0].status, "live");
    assert.equal(writes[0].away_score, away);
    if (away) assert.match(report, /Edera/);
  }
});
