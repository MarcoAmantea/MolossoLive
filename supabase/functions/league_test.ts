import {
  apiReport,
  assists,
  localReports,
  type Sheet,
  update,
} from "./_shared/league.ts";
import type { Fixture } from "./_shared/football.ts";
function check(ok: unknown): asserts ok {
  if (!ok) throw Error("check failed");
}
const match = {
  ref: "Nocerina|Francavilla",
  home: "Nocerina",
  away: "Francavilla",
  home_score: 3,
  away_score: 2,
  id: "d-2026-17",
  status: "finished",
  kickoff: "2026-12-20T14:00:00Z",
};
const url = "https://www.tuttocalciocampano.it/serie-d-test-live/";
const post = (rendered: string, link = url) => ({
  date: "2026-12-20T17:00:00",
  link,
  content: { rendered },
});
const article = post(
  "<p>Serie D Girone H</p><p>Nocerina - FC Francavilla 3-2 (7' Scafetta(N), 30' Cabrera(F), 35' Solari(F), 63' e 68' Edera(N)) FINALE</p>",
);
const baseline: Sheet = {
  season: 2026,
  checked_at: "2026-12-17",
  source: "",
  coverage: { done: {}, base: 16, pending: 0 },
  scorers: [
    { team: "Nocerina", name: "Edera Simone", goals: 1 },
    { team: "Francavilla", name: "Cabrera Padilla Ivory", goals: 1 },
    { team: "Nocerina", name: "Cardella Federico", goals: 7 },
  ],
};
const roster = [
  "Simone Edera",
  "Bertony Renelus",
  "Francesco Scafetta",
  "Riccardo Vitelli",
];
Deno.test("Girone H: doubles, transfers, own goals and retries", () => {
  const ischia = {
    ...match,
    ref: "Ischia Isola Verde|Turris",
    home: "Ischia Isola Verde",
    away: "Turris",
    home_score: 2,
    away_score: 1,
  };
  const og = {
    ...match,
    ref: "Martina|Gladiator",
    home: "Martina",
    away: "Gladiator",
    home_score: 0,
    away_score: 1,
  };
  const games = [match, ischia, og];
  const reports = localReports(games, [
    article,
    post(
      "<p>Ischia - Turris 2-1 (37' Cardella(T), 48' e 65' Vitale(I)) FINALE</p><p>Martina - Gladiator 0-1 (68' autogol Dieng) FINALE</p>",
    ),
  ]);
  const result = update(baseline, games, reports);
  check(!result.coverage.pending && result.coverage.done[og.ref].own === 1);
  check(result.scorers.find((p) => p.name === "Edera Simone")?.goals === 3);
  check(
    result.scorers.find((p) => p.team === "Turris")?.name ===
      "Cardella Federico",
  );
  check(
    result.scorers.find((p) =>
      p.name === "Cardella Federico" && p.team === "Nocerina"
    )?.goals === 7,
  );
  check(result.scorers.reduce((s, p) => s + p.goals, 0) === 17);
  check(
    JSON.stringify(update(result, games, reports)) === JSON.stringify(result),
  );
});
Deno.test("No credit on incomplete reports, wrong dates, teams or score", () => {
  const reports = localReports([match], [
    { ...article, date: "2026-12-19" },
    post(article.content.rendered.replace("FC", "Virtus")),
    post(article.content.rendered.replace("63' e ", "")),
    post(article.content.rendered.replace("3-2", "3-3")),
  ]);
  check(
    !reports.size && update(baseline, [match], reports).coverage.pending === 1,
  );
});
Deno.test("Assist belongs to a single goal, conflicting or ambiguous credits withheld", () => {
  const report = localReports([match], [article]).get(match.ref)!;
  const link = "https://www.nocerinalive.it/nocerina-francavilla-3-2/";
  const a = post(
    "Al 7' Vitelli serve Scafetta che batte il portiere. Renelus confeziona un assist prezioso per Edera.",
    link,
  );
  const b = post("Al 7' Renelus serve Scafetta che batte il portiere.", link);
  const c = post("Al 7' Edera serve Scafetta che sfiora il gol.", link);
  const r = assists(match, report, roster, [a, a, c]);
  check(r.length === 1 && r[0].player === "Vitelli" && r[0].credit_no === 1);
  check(!assists(match, report, roster, [a, b]).length);
  check(!assists(match, report, [...roster, "Vito Vitelli"], [a]).length);
  const last = post(
    "Renelus, autore dell'assist che ha permesso a Edera di realizzare la rete del definitivo 3-2.",
    "https://www.nocerinalive.it/nocerina-intervista/",
  );
  const result = assists(match, report, roster, [last]);
  check(
    result.length === 1 && result[0].player === "Renelus" &&
      result[0].credit_no === 3,
  );
  check(
    !assists(match, report, roster, [{ ...last, date: "2026-12-21" }]).length,
  );
  check(
    !assists(match, report, roster, [
      post(last.content.rendered.replace("3-2", "2-2"), link),
    ]).length,
  );
});
Deno.test("API-Football only on a matching final, no substitution or missed penalty assists", () => {
  const g = { ...match, home_score: 1, away_score: 0 };
  const home = { id: 9548, name: "Nocerina" };
  const goal = {
    team: home,
    type: "Goal",
    detail: "Normal Goal",
    time: { elapsed: 7, extra: null },
    player: { name: "F. Scafetta" },
    assist: { name: "R. Vitelli" },
  };
  const f: Fixture = {
    fixture: { id: 123, date: g.kickoff, status: { short: "FT", elapsed: 90 } },
    league: { id: 433, season: 2026 },
    teams: { home, away: { id: 10, name: "Francavilla" } },
    goals: { home: 1, away: 0 },
    events: [goal, { ...goal, type: "subst" }, {
      ...goal,
      detail: "Missed Penalty",
    }],
  };
  const r = apiReport(g, f);
  check(r && assists(g, r, roster, [], r)[0].player === "Vitelli");
  check(
    !apiReport(match, f) &&
      !apiReport(g, { ...f, league: { id: 432, season: 2026 } }),
  );
  f.fixture.status.short = "2H";
  check(!apiReport(g, f));
});
