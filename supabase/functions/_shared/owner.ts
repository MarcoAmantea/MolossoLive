import { authentic, projectUrl, vaultVerifier } from "./cron.ts";

type Alert = {
  token: string;
  section: "songs" | "photos" | "reports";
  amount: number;
  batch: string;
};

export function ownerEndpoint(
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

    const labels = {
      songs: ["Un nuovo coro da ascoltare", "cori da ascoltare"],
      photos: ["Una foto da controllare", "foto da controllare"],
      reports: ["Un messaggio segnalato al Bar", "messaggi segnalati al Bar"],
    };
    try {
      const rows: Alert[] = await rpc("owner_claim");
      if (!rows.length) return Response.json({ sent: 0 });
      const access = env("EXPO_ACCESS_TOKEN");
      const response = await http("https://exp.host/--/api/v2/push/send", {
        method: "POST",
        redirect: "error",
        signal: AbortSignal.timeout(7000),
        headers: {
          "Content-Type": "application/json",
          ...(access ? { Authorization: "Bearer " + access } : {}),
        },
        body: JSON.stringify(rows.map(({ token, section, amount }) => ({
          to: token,
          title: "🛡️ MolossoLive · Area amministratore",
          body: amount === 1
            ? labels[section][0]
            : amount + " " + labels[section][1],
          sound: "default",
          ttl: 1800,
          data: { kind: "moderation", section },
        }))),
      });
      if (!response.ok && response.status !== 429) throw Error("Expo");
      const tickets = response.ok ? (await response.json()).data : [];
      let sent = 0;
      for (const [index, row] of rows.entries()) {
        const ticket = tickets[index];
        if (ticket?.status === "ok") sent++;
        else if (
          response.status === 429 ||
          (ticket?.status === "error" &&
            ticket.details?.error !== "DeviceNotRegistered")
        ) {
          await rpc("owner_retry", { batch: row.batch, category: row.section });
        }
      }
      return Response.json({ sent, errors: rows.length - sent }, {
        status: sent === rows.length ? 200 : 503,
      });
    } catch {
      return Response.json({ error: "delivery" }, { status: 503 });
    }
  };
}
