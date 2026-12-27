import { ownerEndpoint } from "./_shared/owner.ts";
const secret = "x".repeat(36);
function setup(status = 200, empty = false) {
  const calls: string[] = [];
  const handler = ownerEndpoint(
    (k) =>
      ({
        CRON_SECRET: secret,
        SUPABASE_URL: "https://test",
        SUPABASE_SERVICE_ROLE_KEY: "test",
      } as Record<string, string>)[k],
    (url, init) => {
      calls.push(url + " " + String(init?.body));
      if (url.endsWith("owner_claim")) {
        return Promise.resolve(Response.json(
          empty ? [] : ["songs", "reports", "photos"].map((section, i) => ({
            section,
            token: "owner-token",
            amount: i + 1,
            batch: "batch-id",
            title: "private-title",
          })),
        ));
      }
      if (url.endsWith("owner_retry")) {
        return Promise.resolve(new Response(null));
      }
      return Promise.resolve(
        Response.json({
          data: [{ status: "ok" }, { status: "ok" }, { status: "ok" }],
        }, { status }),
      );
    },
  );
  return {
    calls,
    send: (key = secret) =>
      handler(
        new Request("https://test", {
          method: "POST",
          headers: { "x-cron-secret": key },
        }),
      ),
  };
}
Deno.test("Owner endpoint requires cron and ignores empty batches", async () => {
  const { calls, send } = setup(200, true);
  if ((await send("wrong")).status !== 401 || calls.length) throw Error();
  if ((await send()).status !== 200 || calls.length !== 1) throw Error();
});
Deno.test("One private alert per category without user content", async () => {
  const { calls, send } = setup();
  const res = await send();
  if (
    !res.ok || (await res.text()).includes("owner-token") || calls.length !== 2
  ) throw Error();
  const rows = JSON.parse(calls[1].split("/send ")[1]);
  if (
    rows.length !== 3 || rows[1].data.kind !== "moderation" ||
    rows[1].data.section !== "reports" || !rows[1].body.startsWith("2 ") ||
    calls[1].includes("private-title") || calls[1].includes("batch-id")
  ) throw Error();
});
Deno.test("Retry explicit throttling but never duplicate ambiguous sends", async () => {
  for (const status of [429, 502]) {
    const { calls, send } = setup(status);
    if (
      (await send()).status !== 503 || calls.length !== (status === 429 ? 5 : 2)
    ) throw Error();
  }
});
