import { fetchForza, radioWindow } from "./forza.ts";
import { collectCommentary } from "./commentary.ts";
import {
  calendar,
  media,
  roster,
  sources,
  standings,
  stream,
} from "./parsers.ts";

type Source = keyof typeof sources;
type Fetcher = (url: string, init?: RequestInit) => Promise<Response>;
type Push = {
  id: string;
  match_id: string;
  goal: number;
  token: string;
  score: string;
};
type Alert = {
  id:string; token:string; kind:"start"|"end"|"red"|"yellow"|"chat";
  match_id:string|null; message_id:string|null; nickname:string|null; detail:string;
};
function alertPayload(r:Alert) {
  const title = {
    start:"⚽ Calcio d’inizio", end:"🏁 Risultato finale",
    yellow:"🟨 Ammonizione", red:"🟥 Espulsione", chat:"Bar del Molosso · "+r.nickname,
  }[r.kind];
  return {to:r.token,title,body:r.detail,sound:"default",priority:"high",
    channelId:r.kind==="chat"?"bar":"partita",ttl:600,
    data:r.kind==="chat"?{kind:r.kind,messageId:r.message_id}:{kind:r.kind,matchId:r.match_id}};
}
type Ticket = { status: string; id?: string; details?: { error?: string } };
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
async function get(source: Source, http: Fetcher) {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const response = await http(sources[source], {
        signal: AbortSignal.timeout(7000),
        redirect: "error",
        cache: "no-store",
      });
      if (!response.ok) throw Error("Source HTTP " + response.status);
      const text = await response.text();
      if (text.length > 3000000 || !text) throw Error("Invalid size");
      return text;
    } catch {
      if (attempt === 2) throw Error(source);
      await sleep(250 * 2 ** attempt);
    }
  }
  throw Error(source);
}

export async function sendBatch(rows: (Push|Alert)[], http: Fetcher, access?: string) {
  let tickets: Ticket[] = [];
  let limited = false;
  try {
    const res = await http("https://exp.host/--/api/v2/push/send", {
      method: "POST",
      signal: AbortSignal.timeout(10000),
      redirect: "error",
      headers: {
        "Content-Type": "application/json",
        ...(access ? { Authorization: "Bearer " + access } : {}),
      },
      body: JSON.stringify(
        rows.map((r) => 'kind' in r ? alertPayload(r) : ({
          to: r.token,
          title: r.goal < 0 ? "😩 Mannaggia! Gol avversario" : "🔴⚫ Gol della Nocerina!",
          body: r.score,
          channelId: "gol",
          sound: "default",
          priority: "high",
          ttl: 900,
          data: {
            matchId: r.match_id,
            goal: Math.abs(r.goal),
            side: r.goal < 0 ? "opponent" : "nocerina",
          },
        })),
      ),
    });
    limited = res.status === 429;
    if (res.ok) tickets = (await res.json()).data ?? [];
  } catch {
    /* Missing HTTP acknowledgement is ambiguous. Do not send twice. */
  }
  return rows.map(({ id }, index) => {
    const t = tickets[index], code = t?.details?.error;
    const result = limited || code === "MessageRateExceeded"
      ? "retry"
      : code === "DeviceNotRegistered"
      ? "invalid"
      : t?.status === "ok" && t.id
      ? "accepted"
      : t?.status === "error"
      ? "failed"
      : "unknown";
    return { id, result, ticket: t?.id ?? null };
  });
}

// The random 256-bit credential lives only in Vault. Bind its verifier to this project.
const projectUrl = "https://omchlnwbwvebshcdepqa.supabase.co";
const vaultVerifier =
  "7df0917990e9574a506ec5fa26bce4a780ce31afa3b256e3252277abce8e5eb3";

async function digest(value: string) {
  const hash = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(value),
  );
  return Array.from(
    new Uint8Array(hash),
    (byte) => byte.toString(16).padStart(2, "0"),
  ).join("");
}
export async function authentic(
  token: string,
  secret: string | undefined,
  verifier: string | undefined,
) {
  if (token.length < 32 || (secret !== undefined && secret.length < 32)) {
    return false;
  }
  const expected = secret ? await digest(secret) : verifier;
  if (expected?.length !== 64) return false;
  const received = await digest(token);
  let diff = 0;
  for (let i = 0; i < 64; i++) {
    diff |= received.charCodeAt(i) ^ expected.charCodeAt(i);
  }
  return diff === 0;
}

export function endpoint(
  job: "sport" | "media",
  env = (k: string) => Deno.env.get(k),
  http: Fetcher = fetch,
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
    async function rpc(name: string, params: unknown = {}) {
      const result = await http(base + "/rest/v1/rpc/" + name, {
        method: "POST",
        redirect: "error",
        signal: AbortSignal.timeout(12000),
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
    const warnings: string[] = [];
    async function dispatchAlerts() {
      let count=0;
      for(let i=0;i<10;i++){
        const rows:Alert[]=await rpc("claim_alerts");
        if(!rows?.length)break;
        const results=await sendBatch(rows,http,env("EXPO_ACCESS_TOKEN"));
        await rpc("finish_alerts",{p_results:results});
        count+=rows.length;
        if(rows.length<100)break;
        await sleep(250);
      }
      return count;
    }
    // Same Vault authentication as the scheduled sync, without any sports fetch.
    if(job==="sport" && req.headers.get("x-molosso-job")==="alerts"){
      try { return Response.json({processed:await dispatchAlerts()}); }
      catch { return Response.json({error:"dispatch"},{status:500}); }
    }
    async function read<T>(
      source: Source,
      parse: (s: string) => T,
      backup?: Source,
    ): Promise<T | undefined> {
      try {
        return parse(await get(source, http));
      } catch {
        warnings.push(source);
        if (backup) return read(backup, parse);
      }
    }
    try {
      if (job === "media") {
        const [first, second, videos, forzaVideos, players] = await Promise.all([
          read("rss", (s) => media(s, "rss")),
          read("rss2", (s) => media(s, "rss2")),
          read("yt", (s) => media(s, "yt")),
          read("yt2", (s) => media(s, "yt2")),
          read("squad", roster),
        ]);
        const items = [
          ...new Map(
            [...(first ?? []), ...(second ?? []), ...(videos ?? []), ...(forzaVideos ?? [])].map(
              (item) => [item.url, item],
            ),
          ).values(),
        ];
        await rpc("sync_content", { p_media: items, p_players: players ?? [] });
        return Response.json({
          items: items.length,
          players: players?.length ?? 0,
          warnings,
        }, { status: !first && !second && !videos && !forzaVideos ? 502 : 200 });
      }
      const observed = new Date().toISOString();
      // The stream is independent of score ingestion and push delivery.
      const radar = read("live", stream).then(async (video) => {
        if (video !== undefined) {
          await rpc("sync_stream", { p_stream: video, p_checked: observed });
        }
      }).catch(() => {
        warnings.push("sync_stream");
      });
      const [matches, table] = await Promise.all([
        read("camp", (s) => calendar(s, observed), "results"),
        read("ranking", standings, "table"),
      ]);
      // Only poll the public channel around kickoff. Allow independent outages,
      // and leave the last confirmed row to expire if a source is unreachable.
      const forza = (async () => {
        if (!matches) return;
        const inWindow = matches.some(game => radioWindow(game, Date.parse(observed)));
        const video = inWindow ? await fetchForza(http) : null;
        await rpc("sync_stream", {p_stream:{station:"forza",video}, p_checked:observed});
      })().catch(() => { warnings.push("forza_radio"); });
      if (matches || table) {
        await rpc("sync_sport", {
          p_matches: matches ?? [],
          p_table: table ?? [],
        });
      }
      const totals: Record<string, number> = {};
      for (let i = 0; i < 10; i++) {
        const rows: Push[] = await rpc("claim_push");
        if (!rows.length) break;
        const results = await sendBatch(rows, http, env("EXPO_ACCESS_TOKEN"));
        for (const r of results) totals[r.result] = (totals[r.result] ?? 0) + 1;
        await rpc("finish_push", { p_results: results });
        if (rows.length < 100) break;
        await sleep(250);
      }
      // Keep match reporting independent from the score, alerts and radio.
      await Promise.all((matches ?? []).map(async (game) => {
        try {
          const report = await collectCommentary(game, observed, http);
          if (report) await rpc("sync_commentary", {
            p_id: game.id, p_kickoff: game.kickoff, p_report: report,
          });
        } catch {
          warnings.push("commentary");
        }
      }));
      await dispatchAlerts().catch(()=>warnings.push("alerts"));
      await Promise.all([radar,forza]);
      return Response.json({
        matches: matches?.length ?? 0,
        teams: table?.length ?? 0,
        totals,
        warnings,
      }, { status: !matches || !table ? 502 : 200 });
    } catch {
      console.error("Sync failed", job, warnings);
      return Response.json({ error: "sync failed", warnings }, { status: 500 });
    }
  };
}
