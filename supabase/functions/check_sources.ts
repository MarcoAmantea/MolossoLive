// Read-only smoke test. No Supabase credentials and no push requests.
import assert from "node:assert/strict";
import { endpoint } from "./_shared/jobs.ts";
import { calendar, sources, standings } from "./_shared/parsers.ts";
const secret = crypto.randomUUID();
const env = (
  key: string,
) => ({
  SUPABASE_URL: "https://stub.invalid",
  SUPABASE_SERVICE_ROLE_KEY: "test",
  CRON_SECRET: secret,
}[key]);
const payloads: Record<string, unknown> = {};
async function http(url: string, init?: RequestInit) {
  if (url.startsWith("https://stub.invalid/rest/v1/rpc/")) {
    if (url.endsWith("claim_push")) return Response.json([]);
    Object.assign(payloads, JSON.parse(String(init?.body)));
    return new Response(null);
  }
  if (!Object.values(sources).includes(url)) throw Error("Unexpected request");
  return await fetch(url, init);
}
for (const name of ["sport", "media"] as const) {
  const handle = endpoint(name, env, http);
  const res = await handle(
    new Request("https://stub.invalid", {
      method: "POST",
      headers: { "x-cron-secret": secret },
    }),
  );
  const summary = await res.json();
  console.log(name, summary);
  assert.equal(res.status, 200);
  assert.deepEqual(summary.warnings, []);
}
const games = calendar(await (await fetch(sources.results)).text());
const teams = standings(await (await fetch(sources.table)).text());
const primary = payloads.p_matches as typeof games;
const ranked = payloads.p_table as typeof teams;
assert.ok(
  games.every((g) =>
    primary.some((p) => g.id === p.id && g.home === p.home && g.away === p.away)
  ),
);
assert.equal(teams.length, ranked.length);
console.log("HTML fallback", games.length, teams.length);
