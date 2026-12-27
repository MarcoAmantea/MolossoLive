import { authentic, projectUrl, vaultVerifier } from "./cron.ts";
import { fetchChannel, forzaChannel, nocerinaChannel } from "./forza.ts";

type Alert = { token: string; station: string; video: string; title: string };

export function studioEndpoint(
  env = (key: string) => Deno.env.get(key),
  http: (url: string, init?: RequestInit) => Promise<Response> = fetch,
) {
  return async (req: Request) => {
    if (req.method !== "POST") return new Response(null, { status: 405 });
    const base = env("SUPABASE_URL");
    const allowed = await authentic(
      req.headers.get("x-cron-secret") ?? "",
      env("CRON_SECRET"),
      base === projectUrl ? vaultVerifier : undefined,
    );
    if (!allowed) return new Response(null, { status: 401 });
    const key = env("SUPABASE_SERVICE_ROLE_KEY") ||
      JSON.parse(env("SUPABASE_SECRET_KEYS") || "{}").default;
    if (!base || !key) {
      return Response.json({ error: "config" }, { status: 500 });
    }
    async function rpc(name: string, params: unknown = {}, timeout = 12000) {
      const result = await http(base + "/rest/v1/rpc/" + name, {
        method: "POST",
        redirect: "error",
        signal: AbortSignal.timeout(timeout),
        headers: {
          "Content-Type": "application/json",
          apikey: key,
          ...(key.startsWith("sb_secret_")
            ? {}
            : { Authorization: "Bearer " + key }),
        },
        body: JSON.stringify(params),
      });
      if (!result.ok) throw Error(name);
      const body = await result.text();
      return body ? JSON.parse(body) : null;
    }

    const stations = {
      nocerina: nocerinaChannel,
      forza: forzaChannel,
    } as const;
    const checks = await Promise.allSettled(
      Object.entries(stations).map(async ([station, channel]) => {
        const checked = new Date().toISOString();
        const show = await fetchChannel(channel, http, undefined, "studio");
        const accepted = await rpc("studio_scan", {
          p_station: station,
          p_checked: checked,
          p_video: show ? { id: show.url.slice(-11), title: show.title } : null,
        });
        return accepted ? (show ? "on" : "off") : "skipped";
      }),
    );
    const status = checks.map((c) =>
      c.status === "fulfilled" ? c.value : "unavailable"
    );
    const access = env("EXPO_ACCESS_TOKEN");
    let sent = 0, errors = 0;
    try {
      for (let i = 0; i < 10; i++) {
        const batch: Alert[] = await rpc("studio_claim");
        if (!batch.length) break;
        const response = await http("https://exp.host/--/api/v2/push/send", {
          method: "POST",
          redirect: "error",
          signal: AbortSignal.timeout(6000),
          headers: {
            "Content-Type": "application/json",
            ...(access ? { Authorization: "Bearer " + access } : {}),
          },
          body: JSON.stringify(
            batch.map(({ token, station, video, title }) => ({
              to: token,
              sound: "default",
              channelId: "studio",
              ttl: 300,
              title: "🔴 " + station.replace(/^YouTube · /, "") + " è in onda",
              body: title,
              data: { kind: "studio", videoId: video },
            })),
          ),
        });
        if (!response.ok) throw Error("Expo");
        const tickets = (await response.json()).data;
        const accepted = tickets.filter((t: { status: string }) =>
          t.status === "ok"
        ).length;
        sent += accepted;
        errors += batch.length - accepted;
        if (batch.length < 100) break;
      }
    } catch {
      errors++;
    }
    return Response.json({
      nocerina: status[0],
      forza: status[1],
      sent,
      errors,
    }, {
      status: status.every((v) => v === "unavailable") || errors ? 503 : 200,
    });
  };
}
