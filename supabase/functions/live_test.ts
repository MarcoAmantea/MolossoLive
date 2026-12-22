import assert from "node:assert/strict";
import {
  addSignals,
  dataSportFeed,
  dataSportUrl,
  fetchBoard,
  leagueFeed,
  leagueUrl,
  matchFeed,
  partita,
  type SavedGame,
  selectLive,
} from "./_shared/live.ts";
import {
  blogKickoff,
  preserveEvents,
  readCommentary,
  syncPeriod,
} from "./_shared/commentary.ts";
import { calendar, sources } from "./_shared/parsers.ts";
import { endpoint } from "./_shared/jobs.ts";

const g: SavedGame = {
  id: "d-2026-17",
  kickoff: "2026-12-20T14:00:00Z",
  home: "Nocerina",
  away: "Francavilla",
  status: "scheduled",
  home_score: null,
  away_score: null,
  commentary: null,
};
const now = Date.parse(g.kickoff) + 180000, at = new Date(now).toISOString();
const feed = {
  round: 17,
  kickoffAt: g.kickoff,
  home: g.home,
  away: g.away,
  score: "0-0",
  isLive: true,
  phase: "live",
};
function board(
  state = "live",
  phase = "first",
  pair = "0 - 0",
  start = Date.parse(g.kickoff),
  fixture = g,
) {
  const day = new Intl.DateTimeFormat("it-IT", {
    timeZone: "Europe/Rome",
    day: "numeric",
    month: "long",
  }).format(new Date(fixture.kickoff));
  return '<html><head><title>Risultati Serie D Girone H 2026/27</title></head><body>17ª giornata <div class="rs-day">Domenica ' +
    day +
    '</div><div class="rs-card"><a class="row" data-club-h="66" data-league="27" data-state="' +
    state + '" data-phase="' + phase + '" data-phase-start="' + start / 1000 +
    '"><div class="home"><span class="nm">Nocerina</span></div><div data-live-score>' +
    pair +
    '</div><div class="away"><span class="nm">Francavilla</span></div></a></div></body></html>';
}
Deno.test("Three minutes late: live flag can precede the score in either feed", () => {
  for (const score of ["", null, "-", "ORE 15:00", "15:00"]) {
    const raw = { ...feed, phase: "first", score };
    const start = matchFeed(JSON.stringify(raw), g, now)!;
    assert.equal(start.home_score, 0);
    const primary = calendar(
      JSON.stringify({
        season: "2026/27",
        rounds: [{
          number: 17,
          matches: [{
            ...raw,
            home: { name: g.home },
            away: { name: g.away },
          }],
        }],
      }),
      at,
    )[0];
    assert.equal(primary.status, "live");
    const match = selectLive(g, primary, [start], at)!;
    const first = syncPeriod(match, at, null, null)!;
    assert.equal(Date.parse(first.first_since!), Date.parse(g.kickoff));
    const later = syncPeriod(
      match,
      new Date(now + 123000).toISOString(),
      first,
      null,
    )!;
    assert.equal(later.first_since, first.first_since);
    assert.equal(matchFeed(JSON.stringify(raw), g, now + 3600000), undefined);
  }
  const delayed = matchFeed(
    JSON.stringify({ ...feed, phase: "postponed" }),
    g,
    now,
  );
  assert.equal(delayed, undefined);
  const active = matchFeed(JSON.stringify(feed), g, now)!;
  assert.equal(
    selectLive(g, { ...g, kickoffHeld: true }, [active], at),
    undefined,
  );
  assert.equal(
    selectLive(g, { ...g, kickoff: new Date(now + 300000).toISOString() }, [
      active,
    ], at),
    undefined,
  );
  assert.equal(
    matchFeed(
      JSON.stringify({ ...feed, score: "", goals: [{ score: "1-0" }] }),
      g,
      now,
    ),
    undefined,
  );
});
Deno.test("Only a dated, explicit live kickoff from the right fixture is accepted", () => {
  const post = {
    date: "2026-12-20T14:40:00",
    modified_gmt: "2026-12-20T14:01:00",
    link: "https://www.nocerinalive.it/live-nocerina-francavilla-0-0/",
    content: { rendered: "<p>1’ Partiti!</p>" },
  };
  assert.equal(blogKickoff(g, [post], now)?.status, "live");
  assert.equal(blogKickoff(g, [post], Date.parse(g.kickoff) - 1), undefined);
  for (
    const candidate of [
      { ...post, modified_gmt: "2026-12-20T13:50:00" },
      { ...post, link: post.link.replace("francavilla", "virtus-francavilla") },
      { ...post, link: post.link.replace("/live-", "/radiocronaca-live-") },
      { ...post, content: { rendered: "PRIMO TEMPO" } },
      { ...post, content: { rendered: "1’ Partiti! Gara sospesa" } },
      { ...post, content: { rendered: "Si parte!" } },
    ]
  ) assert.equal(blogKickoff(g, [candidate], now), undefined);
});
Deno.test("A published minute corrects the opening clock estimate", () => {
  const match = selectLive(g, g, [{
    status: "live",
    home_score: 0,
    away_score: 0,
    period: "first",
    goals: [],
  }], at)!;
  const report = syncPeriod(match, at, null, {
    status: "live",
    home: 0,
    away: 0,
    phase: "first",
    minute: 1,
    events: [],
    checked: at,
  });
  const elapsed = now - Date.parse(report!.first_since!);
  assert(elapsed >= 0 && elapsed < 60000);
});
Deno.test("No invented kickoff or cross-match scores, current round redirect is restricted", async () => {
  assert.equal(leagueFeed(board("up", "up"), g, now), undefined);
  assert.equal(
    leagueFeed(board().replace("Francavilla", "Virtus Francavilla"), g, now),
    undefined,
  );
  assert.equal(
    leagueFeed(board().replace("20 dicembre", "19 dicembre"), g, now),
    undefined,
  );
  assert.equal(leagueFeed(board().replace("17ª", "18ª"), g, now), undefined);
  assert.equal(matchFeed(JSON.stringify({ ...feed, round: 16 }), g), undefined);
  assert.equal(
    matchFeed(
      JSON.stringify({ ...feed, isLive: false, phase: "scheduled" }),
      g,
    ),
    undefined,
  );
  assert.equal(selectLive(g, g, [], at), undefined);
  let count = 0;
  await fetchBoard(leagueUrl(g), async () => {
    count++;
    return Response.redirect("https://example.org/", 301);
  });
  assert.equal(count, 1);
});
Deno.test("Third minute, break, restart, late primary feed and duplicate confirmation", () => {
  const first = leagueFeed(board(), g, now)!;
  const live = selectLive(g, g, [first], at)!;
  assert.equal(live.status, "live");
  assert.equal(
    addSignals(live, at, [first])?.first_since,
    new Date(g.kickoff).toISOString(),
  );
  const goal = matchFeed(
    JSON.stringify({
      ...feed,
      score: "1-0",
      goals: [{
        scorer: "Scafetta F.",
        side: "home",
        minute: "7'",
        score: "1-0",
      }],
    }),
    g,
  )!;
  const ahead = selectLive({ ...g, ...live }, live, [goal, first], at)!;
  assert.equal(ahead.home_score, 1);
  const old = addSignals(ahead, at, [goal])!;
  assert.equal(old.events[0].player, "Scafetta");
  assert.equal(
    selectLive({ ...g, ...ahead }, live, [first], at)?.home_score,
    1,
  );
  assert.equal(
    selectLive({ ...g, ...ahead }, ahead, [goal], at)?.home_score,
    1,
  );
  const owner = { ...g, ...ahead, desk: { score: true } };
  assert.equal(selectLive(owner, live, [first], at)?.home_score, 0);
  assert.equal(selectLive(owner, live, [goal], at)?.home_score, 1);
  const interval = leagueFeed(board("live", "interval", "1 - 0"), g, now)!;
  const ht = selectLive({ ...g, ...ahead }, ahead, [interval], at)!;
  assert.equal(ht.period, "break");
  const restart = now + 3600000;
  const second = leagueFeed(
    board("live", "second", "1 - 0", restart),
    g,
    restart + 250000,
  )!;
  const playing = selectLive({ ...g, ...ht }, ht, [second], at)!;
  assert.equal(playing.period, "second");
  assert.equal(
    syncPeriod(playing, at, old, addSignals(playing, at, [second]))
      ?.second_since,
    new Date(restart).toISOString(),
  );
  const corrected = { ...live, status: "finished" };
  assert.equal(
    selectLive({ ...g, ...ahead }, corrected, [goal], at)?.home_score,
    0,
  );
});
Deno.test("December 20: grouped goals and missing names survive a second score change", () => {
  const end = { ...g, status: "finished", home_score: 3, away_score: 2 };
  const sheet = {
    date: "2026-12-20T17:22:00",
    link: "https://www.nocerinalive.it/nocerina-francavilla-3-2/",
    content: {
      rendered:
        "<p>Marcatori – 7’ Scafetta (N), 30’ Cabrera (F), 35’ Solari (F), 63’ e 68’ Edera (N).</p>",
    },
  };
  const full = readCommentary(end, [sheet], "2026-12-20T17:30:00Z")!;
  assert.deepEqual(full.events.map((e) => e.minute), [68, 63, 35, 30, 7]);
  const earlier = { ...full, home: 1, events: full.events.slice(2) };
  const partial = { ...full, events: full.events.slice(0, 2) };
  assert.deepEqual(preserveEvents(earlier, partial).events, full.events);
  assert.equal(preserveEvents(full, { ...full, events: [] }).events.length, 5);
  assert.equal(
    preserveEvents(full, { ...full, home: 2, events: [] }).events.length,
    0,
  );
});
function dataSportPage(saved: SavedGame, result: string) {
  const date = new Intl.DateTimeFormat("it-IT", {
    day: "numeric",
    month: "short",
    timeZone: "Europe/Rome",
  }).format(new Date(saved.kickoff));
  return '<table><tr><td><i class="text-green"></i></td><td>Nocerina</td><td><a href="https://www.datasport.it/calcio/serie-d-girone-h2026-2027/partita/17/nocerina_francavilla.html">' +
    result + "</a></td><td>Francavilla</td><td>Stadio</td><td>" + date +
    "</td><td>h.15:00</td></tr></table>";
}
Deno.test("DataSport distinguishes a published nil-nil from a pending or mismatched match", () => {
  assert.equal(dataSportFeed(dataSportPage(g, "-"), g), undefined);
  const html = dataSportPage(g, "0-0");
  assert.equal(dataSportFeed(html, g)?.status, "live");
  for (
    const stale of [
      html.replace("text-green", "text-yellow"),
      html.replace("20 dic", "19 dic"),
      html.replace("Francavilla", "Virtus Francavilla"),
      html.replace("/17/", "/18/"),
      html + html,
    ]
  ) {
    assert.equal(dataSportFeed(stale, g), undefined);
  }
});
Deno.test("Third minute end-to-end: a whistle in a dated live blog can lead both scoreboards; delays veto it", async () => {
  const kickoff = new Date(Date.now() - 181000).toISOString();
  const date = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Rome" })
    .format(new Date(kickoff));
  const secret = "z".repeat(48);
  const env = (
    key: string,
  ) => ({
    SUPABASE_URL: "https://stub.invalid",
    SUPABASE_SERVICE_ROLE_KEY: "test",
    CRON_SECRET: secret,
  }[key]);
  for (const stage of ["waiting", "whistle", "postponed"]) {
    const writes: SavedGame[] = [];
    const run = endpoint("sport", env, async (url, init) => {
      if (url === sources.camp) {
        return Response.json({
          season: "2026/27",
          rounds: [{
            number: 17,
            matches: [{
              kickoffAt: kickoff,
              home: { name: g.home },
              away: { name: g.away },
              score: "ORE 15:00",
              phase: stage === "postponed" ? "postponed" : "scheduled",
            }],
          }],
        });
      }
      if (url.includes("/rest/v1/matches?")) {
        return Response.json([{ ...g, kickoff }]);
      }
      if (url === partita) {
        return Response.json({
          ...feed,
          kickoffAt: kickoff,
          isLive: false,
          phase: "scheduled",
          score: "-",
        });
      }
      if (url === dataSportUrl(g)) {
        return new Response(dataSportPage({ ...g, kickoff }, "-"));
      }
      if (url.includes("nocerinalive.it/wp-json/wp/v2/posts?")) {
        return Response.json([{
          link: "https://www.nocerinalive.it/live-nocerina-francavilla-0-0/",
          date: date + "T14:00:00",
          modified_gmt: kickoff.slice(0, 19),
          content: {
            rendered: stage === "waiting"
              ? "<p>PRIMO TEMPO</p>"
              : "<p>1’ Partiti!</p>",
          },
        }]);
      }
      if (url.endsWith("sync_sport")) {
        writes.push(...JSON.parse(String(init?.body)).p_matches);
      }
      return Response.json([]);
    });
    const res = await run(
      new Request("https://stub.invalid", {
        method: "POST",
        headers: { "x-molosso-job": "score-report", "x-cron-secret": secret },
      }),
    );
    assert.equal(res.status, 200);
    assert.equal(writes.length, 1);
    assert.equal(writes[0].status, stage === "whistle" ? "live" : "scheduled");
    assert.equal(writes[0].home_score, stage === "whistle" ? 0 : null);
  }
});
Deno.test("Score job starts from independent board during 429; later scorer is read without a blog", async () => {
  const kickoff = new Date(Date.now() - 180000).toISOString();
  const saved = { ...g, kickoff };
  const secret = "x".repeat(48);
  const env = (
    key: string,
  ) => ({
    SUPABASE_URL: "https://stub.invalid",
    SUPABASE_SERVICE_ROLE_KEY: "test",
    CRON_SECRET: secret,
  }[key]);
  for (const down of [true, false]) {
    let sport, commentary;
    const run = endpoint("sport", env, async (url, init) => {
      if (url === sources.camp) {
        return down ? new Response(null, { status: 429 }) : Response.json({
          season: "2026/2027",
          rounds: [{
            number: 17,
            matches: [{
              kickoffAt: kickoff,
              home: { name: g.home },
              away: { name: g.away },
              score: "",
              phase: "scheduled",
            }],
          }],
        });
      }
      if (url.includes("/rest/v1/matches?")) return Response.json([saved]);
      if (url === dataSportUrl(g)) {
        return new Response(dataSportPage(saved, "0-0"));
      }
      if (url === partita) {
        return down ? new Response(null, { status: 429 }) : Response.json({
          ...feed,
          kickoffAt: kickoff,
          score: "1-0",
          goals: [{
            side: "home",
            minute: "2'",
            scorer: "Rossi",
            score: "1-0",
          }],
        });
      }
      if (url.includes("/wp-json/wp/v2/posts?")) {
        return new Response(null, { status: 503 });
      }
      if (url.endsWith("sync_sport")) {
        sport = JSON.parse(String(init?.body)).p_matches[0];
      }
      if (url.endsWith("sync_commentary")) {
        commentary = JSON.parse(String(init?.body)).p_report;
      }
      return Response.json([]);
    });
    const res = await run(
      new Request("https://stub.invalid", {
        method: "POST",
        headers: { "x-molosso-job": "score", "x-cron-secret": secret },
      }),
    );
    assert.equal(res.status, 200);
    assert.equal((await res.json()).backoff, undefined);
    assert.equal((sport as unknown as SavedGame).status, "live");
    assert.equal((sport as unknown as SavedGame).home_score, down ? 0 : 1);
    if (!down) {
      assert.equal(
        (commentary as unknown as { events: { player: string }[] }).events[0]
          .player,
        "Rossi",
      );
    }
  }
});
