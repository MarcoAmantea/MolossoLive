import assert from "node:assert/strict";
import { forzaChannel, nocerinaChannel, readChannel } from "./_shared/forza.ts";
import { studioEndpoint } from "./_shared/studio.ts";
const player = (title: string, isLive = true) =>
  "var ytInitialPlayerResponse = " + JSON.stringify({
    videoDetails: {
      title,
      isLive,
      videoId: "test_show01",
      channelId: forzaChannel,
    },
    playabilityStatus: { status: "OK" },
  }) + ";</script>";
Deno.test("Studio verifies channel and live status, ignores match commentary", () => {
  const read = (title: string, live = true) =>
    readChannel(player(title, live), forzaChannel, undefined, "studio");
  assert.ok(read("Il salotto del lunedì"));
  assert.ok(read("Nocerina - le opinioni dei tifosi"));
  assert.ok(read("Nocerina - Martina post partita"));
  assert.equal(read("Talk show", false), null);
  for (
    const name of [
      "Nocerina - Martina",
      "Radiocronaca in diretta",
      "Diretta audio",
      "Telecronaca",
      "Highlights",
    ]
  ) assert.equal(read(name), null);
  assert.equal(
    readChannel(player("Studio"), nocerinaChannel, undefined, "studio"),
    null,
  );
  assert.equal(readChannel(player("Calciomercato"), forzaChannel), null);
  assert.ok(readChannel(player("Nocerina - Martina"), forzaChannel, "Martina"));
});
Deno.test("Studio authenticates cron and isolates a broken station, sends a distinct Expo deep link", async () => {
  const secret = "z".repeat(36);
  const env: Record<string, string> = {
    CRON_SECRET: secret,
    SUPABASE_URL: "https://example.test",
    SUPABASE_SERVICE_ROLE_KEY: "test",
  };
  const seen: string[] = [];
  const handler = studioEndpoint((k) => env[k], async (url, init) => {
    seen.push(url);
    if (url.includes(nocerinaChannel)) throw Error("down");
    if (url.includes(forzaChannel)) {
      return new Response(player("La voce dei tifosi"));
    }
    const body = JSON.parse(String(init?.body));
    if (url.endsWith("studio_scan")) {
      assert.equal(body.p_station, "forza");
      assert.equal(body.p_video.id, "test_show01");
      return Response.json(true);
    }
    if (url.endsWith("studio_claim")) {
      return Response.json([{
        token: "dummy",
        station: "ForzaNocerina",
        title: "Studio",
        video: "test_show01",
      }]);
    }
    assert.equal(url, "https://exp.host/--/api/v2/push/send");
    assert.deepEqual(body[0].data, { kind: "studio", videoId: "test_show01" });
    assert.equal(body[0].channelId, "studio");
    return Response.json({ data: [{ status: "ok" }] });
  });
  const req = (s: string) =>
    new Request("https://example.test", {
      method: "POST",
      headers: { "x-cron-secret": s },
    });
  assert.equal((await handler(req("x"))).status, 401);
  assert.equal(seen.length, 0);
  assert.deepEqual(await (await handler(req(secret))).json(), {
    nocerina: "unavailable",
    forza: "on",
    sent: 1,
    errors: 0,
  });
  assert.equal(seen.filter((x) => x.endsWith("studio_scan")).length, 1);
});
