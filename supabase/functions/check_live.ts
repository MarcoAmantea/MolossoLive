// Read-only check against the actual 2026 match sheets. No DB or push credentials.
import { calendar, sources } from "./_shared/parsers.ts";
import { collectCommentary } from "./_shared/commentary.ts";
import { campano } from "./_shared/watch.ts";
import {
  addSignals,
  dataSportFeed,
  dataSportUrl,
  fetchBoard,
  matchFeed,
  partita,
} from "./_shared/live.ts";
import assert from "node:assert/strict";

const get = async (url: string) => {
  const res = await fetch(url, {
    redirect: "error",
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) throw Error(new URL(url).hostname + " " + res.status);
  return res.text();
};
const games = calendar(await get(sources.camp));
const g = games.find((x) => x.id === "d-2026-17")!;
assert.equal(g.home, "Nocerina");
assert.equal(g.away, "Francavilla");
const checked = "2026-12-20T17:30:00Z";
const [article, board, current, local] = await Promise.all([
  collectCommentary(g, checked, fetch, true),
  fetchBoard(dataSportUrl(g), fetch).then((r) => r.text()),
  get(partita),
  campano(g, Date.now(), fetch),
]);
const dataSport = dataSportFeed(board, g);
const single = matchFeed(current, g);
const merged = addSignals(
  g,
  checked,
  [single, dataSport].filter((f) => !!f),
  article,
);
const goals = merged?.events.filter((e) => e.kind === "goal").map(
  (e) => [e.minute, e.player, e.side],
);
console.log({
  dataSport: [dataSport?.home_score, dataSport?.away_score],
  campano: local?.goals.map(e=>[e.minute,e.player,e.side]),
  currentFixture: single?.goals.length,
  goals,
});
assert.equal(dataSport?.home_score, 3);
assert.equal(dataSport?.away_score, 2);
assert.equal(local?.status,"finished");
assert.deepEqual(local?.goals.map(e=>[e.minute,e.player,e.side]).reverse(),goals);
assert.equal(article?.events.filter((e) => e.kind === "goal").length, 5);
assert.deepEqual(goals, [
  [68, "Edera", "home"],
  [63, "Edera", "home"],
  [35, "Solari", "away"],
  [30, "Cabrera", "away"],
  [7, "Scafetta", "home"],
]);
if (single) assert.equal(single.goals.length, 5);
