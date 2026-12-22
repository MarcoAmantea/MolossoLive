import assert from "node:assert/strict";
import { campanoSignal, instrument } from "./_shared/watch.ts";
import { type SavedGame, selectLive, type Signal } from "./_shared/live.ts";
import { footballPoll } from "./_shared/football.ts";
import { readCommentary } from "./_shared/commentary.ts";

const g: SavedGame = {
  id: "d-2026-18",
  home: "Ebolitana",
  away: "Nocerina",
  kickoff: "2027-01-06T13:30:00Z",
  home_score: null,
  away_score: null,
  status: "scheduled",
  commentary: null,
};
const start = Date.parse(g.kickoff);
const sheet = (row: string) => ({
  date: "2027-01-06T10:00:00",
  modified_gmt: "2027-01-06T13:45:00",
  link: "https://www.tuttocalciocampano.it/serie-d-aggiornamenti-live/",
  content: { rendered: "<p>SERIE D GIRONE H</p><p>" + row + "</p>" },
});
Deno.test("Regional results must identify the exact pair, date and group. A bare 0-0 never starts a match", () => {
  const now = start + 16 * 60000;
  for (
    const row of [
      "Ebolitana - Nocerina 0-0 (ORE 14:30)",
      "Nocerina - Ebolitana 1-0",
      "Ebolitana - Nocerina 0-1 FINALE",
      "Ebolitana - Nocerina 0-1 (78’ Edera)",
      "Ebolitana - Nocerina 0-1 SOSPESA",
      "GIRONE I<br>Ebolitana - Nocerina 0-1",
    ]
  ) {
    assert.equal(campanoSignal(g, [sheet(row)], now), undefined);
  }
  const p = sheet("Ebolitana – Nocerina 0-2 (7′ e 13′ Edera)");
  assert.equal(
    campanoSignal(g, [{ ...p, date: "2026-01-06" }], now),
    undefined,
  );
  assert.equal(campanoSignal(g, [p, p], now), undefined);
  assert.deepEqual(
    campanoSignal(g, [p], now)?.goals.map((e) => [e.player, e.side, e.minute]),
    [["Edera", "away", 7], ["Edera", "away", 13]],
  );
});
Deno.test("Preflight discovers the fixture without starting the clock or publishing a score", async () => {
  const log: unknown[] = [];
  const res = await footballPoll(g, start - 890000, "test", async (url) => {
    assert.ok(url.endsWith("?date=2027-01-06"));
    return Response.json({
      errors: [],
      response: [{
        league: { id: 433, season: 2026 },
        teams: {
          home: { id: 28203, name: "Ebolitana" },
          away: { id: 9548, name: "Nocerina" },
        },
        fixture: { id: 1626019, date: g.kickoff, status: { short: "1H" } },
        goals: { home: 0, away: 1 },
      }],
    });
  }, async (name, params) => {
    if (name === "claim_football_poll") return { sent: "stamp", fixture: null };
    log.push(params);
  }, []);
  assert.equal(res, undefined);
  assert.deepEqual(log, [{
    p_sent: "stamp",
    p_fixture: 1626019,
    p_state: "ready",
    p_home: null,
    p_away: null,
  }]);
});
Deno.test("Select only corroborated corrections, suppress stale rebound and respect the desk", () => {
  const saved = { ...g, status: "live", home_score: 0, away_score: 1 };
  const low: Signal = {
    status: "live",
    home_score: 0,
    away_score: 0,
    goals: [],
  };
  const high: Signal = { ...low, away_score: 1 };
  const decision = { correction: "0-0" };
  assert.equal(selectLive(saved, g, [low], g.kickoff)?.away_score, 1);
  assert.equal(selectLive(saved, g, [low], g.kickoff, decision)?.away_score, 0);
  assert.equal(
    selectLive({ ...saved, away_score: 0 }, g, [high], g.kickoff, {
      guard: true,
    })?.away_score,
    0,
  );
  assert.equal(
    selectLive(
      { ...saved, desk: { score: true } },
      g,
      [high, low],
      g.kickoff,
      decision,
    )?.away_score,
    1,
  );
});
Deno.test("Only paired match sheets from the opponent's press can contribute incidents", () => {
  const post = {
    ...sheet(""),
    link: "https://www.puntosportstadio.it/?p=1",
    content: {
      rendered:
        "<p>EBOLITANA: Rossi, Bianchi, Verdi, Galli, Neri, Blu</p><p>NOCERINA: Bruni, Valle, Costa, Pelle, Rizzo, Moretti</p><p>AMMONITI: Rossi (E)</p>",
    },
  };
  const match = { ...g, status: "live", home_score: 0, away_score: 0 };
  assert.ok(
    readCommentary(match, [post], g.kickoff)?.events.some((e) =>
      e.kind === "yellow" && e.player === "Rossi" && e.side === "home"
    ),
  );
  assert.equal(
    readCommentary(match, [{
      ...post,
      content: {
        rendered: post.content.rendered.replace("EBOLITANA", "ISCHIA"),
      },
    }], g.kickoff),
    null,
  );
});
Deno.test("Measurements never retain request headers or full URLs", async () => {
  const w = instrument(async () => Response.json({}));
  await w.fetch("https://v3.football.api-sports.io/fixtures?id=1234", {
    headers: { "x-apisports-key": "do-not-log" },
  });
  const report = w.report(g, g, [undefined, undefined, undefined, {
    status: "live",
    home_score: 1,
    away_score: 1,
    goals: [],
  }], []);
  assert.equal(report.api_football.score, "1-1");
  assert.equal(report.api_football.http, 200);
  assert.doesNotMatch(JSON.stringify(report), /do-not-log|1234|https/);
});
