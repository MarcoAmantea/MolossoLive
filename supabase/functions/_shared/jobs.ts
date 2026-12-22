import { footballPoll } from "./football.ts";
import { boards, campano, instrument, type Decision } from "./watch.ts";
import {
  fetchChannel,
  forzaChannel,
  matchBroadcast,
  nocerinaChannel,
  radioWindow,
} from "./forza.ts";
import {
  blogKickoff,
  commentaryPosts,
  collectCommentary,
  dueForReport,
  type Game,
  preserveEvents,
  type readCommentary,
  syncPeriod,
} from "./commentary.ts";
import {
  calendar,
  media,
  roster,
  sources,
  standings,
  stream,
} from "./parsers.ts";

import { addSignals, dataSportFeed, dataSportUrl, fetchBoard, leagueFeed, leagueUrl, matchFeed, partita, type SavedGame as Saved, selectLive, sameFixture } from "./live.ts";
type Source = keyof typeof sources;
type Fetcher = (url: string, init?: RequestInit) => Promise<Response>;
type Push = {
  id: string;
  match_id: string;
  goal: number;
  token: string;
  score: string;
};
// The queue uses +n for Nocerina's nth goal and -n for the opponents'.
// Never attach a name to an incomplete sequence or a different scoreboard.
type Snapshot = {
  game: Game;
  report: NonNullable<ReturnType<typeof readCommentary>>;
};
export function withScorer(row: Push, snapshot?: Snapshot): Push {
  if (!snapshot) return row;
  const { game, report } = snapshot;
  if (
    row.match_id !== game.id || game.home_score !== report.home ||
    game.away_score !== report.away ||
    row.score !==
      game.home + " " + report.home + "–" + report.away + " " + game.away
  ) return row;
  const side = (game.home === "Nocerina") === (row.goal > 0) ? "home" : "away";
  const goals = report.events.filter((e) =>
    e.kind === "goal" && e.side === side
  ).reverse();
  if (goals.length !== report[side]) return row;
  const event = goals[Math.abs(row.goal) - 1];
  if (
    !event?.minute ||
    goals.some((e) =>
      e !== event && e.minute === event.minute &&
      (e.added ?? 0) === (event.added ?? 0)
    )
  ) return row;
  return {
    ...row,
    score: row.score + " · " + event.minute +
      (event.added ? "+" + event.added : "") + "′ " + event.player,
  };
}
type Alert = {
  id: string;
  token: string;
  kind: "start" | "end" | "red" | "yellow" | "chat" | "bulletin" | "schedule";
  match_id: string | null;
  message_id: string | null;
  nickname: string | null;
  detail: string;
  bar_style?: string | null;
};
// The score is a snapshot from the queue, not the current (possibly later) match.
function margin(score: string) {
  const match = /^(.+?) (\d+)–(\d+) (.+?)$/.exec(score.split(" · ")[0]);
  if (!match) return null;
  const delta = Number(match[2]) - Number(match[3]);
  if (match[1] === "Nocerina") return delta;
  return match[4] === "Nocerina" ? -delta : null;
}

function goalTitle(row: Push) {
  const gap = margin(row.score);
  if (row.goal < 0) {
    if (gap === 0) return "😩 Mannaggia, ci hanno ripresi!";
    if (gap === -1) return "😤 Gol avversario. Jà, reagiamo!";
    if (gap !== null && gap > 0) return "😬 Gol avversario. Teniamo duro!";
    return "😣 Gol avversario. Forza Molossi!";
  }
  if (gap === 0) return "🔴⚫ GOOOL! L’abbiamo ripresa!";
  if (gap === 1) return "🔥 GOOOL! Nocerina avanti!";
  if (gap !== null && gap < 0) return "⚽ GOOOL! Accorciamo, jà!";
  if (gap !== null && gap > 1) return "🐶 GOOOL! Il Molosso morde ancora!";
  return "🔴⚫ GOOOL della Nocerina!";
}

function matchTitle(kind: string, detail: string) {
  const gap = margin(detail);
  switch (kind) {
    case "schedule": return "🔴⚫ Cambio di programma, Molossi!";
    case "start": return "🏟️ Si gioca! Forza Nocerina!";
    case "end":
      if (gap === null) return "🏁 Fischio finale";
      if (gap === 0) return "🤝 Finisce pari. Sempre con te!";
      return gap > 0 ? "🎉 È nostra! Vince la Nocerina!" : "🏁 Finita. A testa alta, Molossi!";
    case "yellow": return "🟨 Giallo! Occhio al prossimo fallo";
    case "red": return detail.endsWith(" · Nocerina")
      ? "🟥 Rosso al Molosso. Ora serve la Curva!"
      : "🟥 Cartellino rosso! Fuori dal campo";
    default: return "📣 MolossoLive · Avviso";
  }
}

function barTitle(style: string | null | undefined, nickname: string | null, id: string) {
  const name = nickname?.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, "").trim() || "Un tifoso";
  switch (style) {
    case "announcement": return "📢 " + name + " · Annuncio del Bar";
    case "gift_to_me": return "🎁 " + name + " ti offre un regalo!";
    case "gift": return "🍻 " + name + " offre al Bar!";
    case "voice": return "🎙️ " + name + " · Voce dal Bar";
    case "sticker": return "🐶 " + name + " · Adesivo della Sud";
    case "reply_to_me": return "💬 " + name + " ti ha risposto!";
    case "reply": return "↪️ " + name + " risponde al Bar";
    default: {
      const variants = ["☕ " + name + " al bancone", "🔴⚫ " + name + " · Bar del Molosso", "💬 " + name + " dal Bar"];
      // Consistent across recipients and retries, without reading the message.
      return variants[(id.charCodeAt(0) || 0) % variants.length];
    }
  }
}

function alertPayload(r: Alert) {
  const title = r.kind === "chat"
    ? barTitle(r.bar_style, r.nickname, r.message_id || r.id)
    : matchTitle(r.kind, r.detail);
  return {
    to: r.token,
    title,
    body: r.detail,
    sound: "default",
    priority: "high",
    channelId: r.kind === "chat" ? "bar" : "partita",
    ttl: 600,
    data: r.kind === "chat"
      ? { kind: r.kind, messageId: r.message_id }
      : { kind: r.kind, matchId: r.match_id },
  };
}
type Ticket = { status: string; id?: string; details?: { error?: string } };
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
async function get(source: Source, http: Fetcher, once = false) {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const response = await http(sources[source], {
        signal: AbortSignal.timeout(once && (source === "camp" || source === "results") ? 3000 : 7000),
        redirect: "error",
        cache: "no-store",
      });
      if (!response.ok) throw Error("Source HTTP " + response.status);
      const text = await response.text();
      if (text.length > 3000000 || !text) throw Error("Invalid size");
      return text;
    } catch {
      if (once || attempt === 2) throw Error(source);
      await sleep(250 * 2 ** attempt);
    }
  }
  throw Error(source);
}

export async function sendBatch(
  rows: (Push | Alert)[],
  http: Fetcher,
  access?: string,
) {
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
        rows.map((r) =>
          "kind" in r ? alertPayload(r) : ({
            to: r.token,
            title: goalTitle(r),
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
          })
        ),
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
  const pausedUntil = new Map<string,number>();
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
    const warnings: string[] = [];
    async function dispatchAlerts() {
      let count = 0;
      for (let i = 0; i < 10; i++) {
        const rows: Alert[] = await rpc("claim_alerts_v2");
        if (!rows?.length) break;
        const results = await sendBatch(rows, http, env("EXPO_ACCESS_TOKEN"));
        await rpc("finish_alerts", { p_results: results });
        count += rows.length;
        if (rows.length < 100) break;
        await sleep(250);
      }
      return count;
    }
    async function dispatchGoals(
      snapshots: Map<string, Snapshot>,
      reports: Promise<unknown>,
    ) {
      const totals: Record<string, number> = {};
      for (let i = 0; i < 10; i++) {
        const rows: Push[] = await rpc("claim_push");
        if (!rows.length) break;
        // Allow a short window for the parallel commentary fetch, once per batch run.
        if (i === 0 && rows.some((row) => withScorer(row,snapshots.get(row.match_id))===row)) {
          await Promise.race([reports, sleep(1800)]);
        }
        const enriched = rows.map((row) =>
          withScorer(row, snapshots.get(row.match_id))
        );
        const results = await sendBatch(
          enriched,
          http,
          env("EXPO_ACCESS_TOKEN"),
        );
        for (const r of results) totals[r.result] = (totals[r.result] ?? 0) + 1;
        await rpc("finish_push", { p_results: results });
        if (rows.length < 100) break;
        await sleep(250);
      }
      return totals;
    }
    // A verified owner write schedules this request through Vault after commit.
    if (job === "sport" && req.headers.get("x-molosso-job") === "desk") {
      try {
        const id = (await req.json()).match;
        if (typeof id !== "string" || !/^[a-z0-9-]{3,80}$/.test(id)) {
          return new Response(null, { status: 400 });
        }
        const snapshots = new Map<string, Snapshot>();
        const details = (async () => {
          const res = await http(
            base + "/rest/v1/matches?id=eq." + id +
              "&select=id,home,away,home_score,away_score,commentary,desk",
            {
              redirect: "error",
              signal: AbortSignal.timeout(1800),
              headers: {
                apikey: key,
                ...(key.startsWith("sb_secret_")
                  ? {}
                  : { Authorization: "Bearer " + key }),
              },
            },
          );
          if (!res.ok) return;
          const game = (await res.json())[0];
          if (game?.commentary?.events) {
            snapshots.set(id, { game, report: game.commentary });
          }
        })().catch(() => {});
        const [alerts, goals] = await Promise.all([
          dispatchAlerts(),
          dispatchGoals(snapshots, details),
        ]);
        return Response.json({ alerts, goals });
      } catch {
        return Response.json({ error: "dispatch" }, { status: 500 });
      }
    }
    // Same Vault authentication as the scheduled sync, without any sports fetch.
    if (job === "sport" && req.headers.get("x-molosso-job") === "alerts") {
      try {
        return Response.json({ processed: await dispatchAlerts() });
      } catch {
        return Response.json({ error: "dispatch" }, { status: 500 });
      }
    }
    const mode = job === "sport" ? req.headers.get("x-molosso-job") : null;
    const scores = mode === "score" || mode === "score-report";
    const split = scores || mode === "radio" || mode === "table";
    let retryAfter = 0;
    const hostPause = new Set<string>();
    if(scores) {
      try{
        for(const [host,value] of Object.entries(JSON.parse(req.headers.get("x-source-pauses")??"{}"))){
          const until=Number(value);
          if(Number.isSafeInteger(until) && until>Date.now() && until<=Date.now()+86460000)
            pausedUntil.set(host,Math.max(until,pausedUntil.get(host)??0));
        }
      }catch{warnings.push("source_pauses");}
    }
    const watch=instrument(http);
    const sourceHttp: Fetcher = async (url, init) => {
      const host = new URL(url).hostname;
      if (hostPause.has(host) || (scores && (pausedUntil.get(host)??0)>Date.now())) throw Error("Rate limited");
      const response = await watch.fetch(url, init);
      if (response.status === 429 || response.status === 403 || (response.status === 503 && (split || response.headers.has("Retry-After")))) {
        const value = response.headers.get("Retry-After") || "";
        const delay = /^\d+$/.test(value) ? Number(value) : Math.ceil((Date.parse(value) - Date.now()) / 1000);
        const cooldown = Math.max(response.status === 403 ? 300 : 60, Number.isFinite(delay) ? Math.min(delay, 86400) : 0);
        retryAfter=Math.max(retryAfter,cooldown);
        hostPause.add(host);
        if(scores) pausedUntil.set(host,Date.now()+cooldown*1000);
      }
      return response;
    };
    const limits = () => retryAfter ? { backoff: true, retryAfter } : {};
    async function read<T>(
      source: Source,
      parse: (s: string) => T,
      backup?: Source,
    ): Promise<T | undefined> {
      try {
        return parse(await get(source, sourceHttp, split));
      } catch {
        warnings.push(source);
        if (backup) return read(backup, parse);
      }
    }
    try {
      if (job === "media") {
        const [first, second, videos, forzaVideos, players] = await Promise.all(
          [
            read("rss", (s) => media(s, "rss")),
            read("rss2", (s) => media(s, "rss2")),
            read("yt", (s) => media(s, "yt")),
            read("yt2", (s) => media(s, "yt2")),
            read("squad", roster),
          ],
        );
        const items = [
          ...new Map(
            [
              ...(first ?? []),
              ...(second ?? []),
              ...(videos ?? []),
              ...(forzaVideos ?? []),
            ].map(
              (item) => [item.url, item],
            ),
          ).values(),
        ];
        await rpc("sync_content", { p_media: items, p_players: players ?? [] });
        return Response.json({
          items: items.length,
          players: players?.length ?? 0,
          warnings,
        }, {
          status: !first && !second && !videos && !forzaVideos ? 502 : 200,
        });
      }
      const observed = new Date().toISOString();
      const now = Date.parse(observed);
      const current = async (): Promise<Saved[]> => {
        const url = new URL(base + "/rest/v1/matches");
        url.searchParams.set(
          "select",
          "id,kickoff,status,home,away,home_score,away_score,competition,commentary,desk",
        );
        url.searchParams.set(
          "kickoff",
          "gte." + new Date(now - (scores ? 14 * 24 : 72) * 3600000).toISOString(),
        );
        url.searchParams.append(
          "kickoff",
          "lte." + new Date(now + 90 * 60000).toISOString(),
        );
        const res = await http(url.href, {
          redirect: "error",
          signal: AbortSignal.timeout(6000),
          headers: {
            apikey: key,
            ...(key.startsWith("sb_secret_")
              ? {}
              : { Authorization: "Bearer " + key }),
          },
        });
        if (!res.ok) throw Error("Match snapshot");
        const rows = await res.json();
        if (!Array.isArray(rows)) throw Error("Match snapshot");
        return rows;
      };
      const snapshot = () => current().catch(() => {
        warnings.push("snapshot");
        return [] as Saved[];
      });
      // Both extra feeds start as soon as the DB fixture is known. A stale
      // "scheduled" calendar must not prevent kickoff detection.
      const savedGames = scores ? snapshot() : undefined;
      const signalsFor = async (rows: Saved[]) => {
        const g = rows.find(m => /^d-\d{4}-\d{1,2}$/.test(m.id) &&
          m.status !== "finished" && now-Date.parse(m.kickoff) >= -15*60000 &&
          now-Date.parse(m.kickoff) <= 4*3600000);
        if (!g) return;
        const age = now - Date.parse(g.kickoff);
        const preflight=age<0 && (age< -14*60000 || age> -60000);
        const missing=(g.home_score??0)+(g.away_score??0)>(g.commentary?.events.filter(e=>e.kind==="goal").length??0);
        const blog = mode==="score-report" && (preflight || (g.status==="scheduled" && age>=0 && age<=15*60000) || g.status==="live")
          ? commentaryPosts(g,observed,sourceHttp).catch(()=>{warnings.push("kickoff_blog");return [];})
          : undefined;
        async function signal(url:string, parse: typeof matchFeed | typeof leagueFeed, label:string) {
          try {
            const response = await fetchBoard(url, sourceHttp);
            if (!response.ok) throw Error();
            const body = await response.text();
            if(body.length>1500000) throw Error();
            return parse(body,g!,now);
          } catch {
            warnings.push(label);
          }
        }
        const probeLocal=preflight || age>=0 && mode==="score-report" &&
          (missing || age<180000 || Math.floor(age/1000)%30<15);
        const data = await Promise.all([
          signal(partita,matchFeed,"partita"),
          signal(dataSportUrl(g),dataSportFeed,"datasport"),
          env("ENABLE_IAMCALCIO")==="true" ? signal(leagueUrl(g),leagueFeed,"iamcalcio") : undefined,
          footballPoll(g,now,env("API_FOOTBALL_KEY"),watch.fetch,rpc,warnings),
          probeLocal?campano(g,now,sourceHttp).catch(()=>{warnings.push("campano");return undefined;}):undefined,
        ]);
        if(preflight && blog)await blog;
        if(age< -120000)data.fill(undefined);
        return { game:g, feeds:data.filter(f=>!!f), sources:boards.filter((_,i)=>data[i]), data, blog,probeLocal };
      };
      const [schedule, table, extra] = await Promise.all([
        (!split || scores) ? read("camp", (s) => calendar(s, observed), scores ? undefined : "results") : undefined,
        (!split || mode === "table") ? read("ranking", standings, "table") : undefined,
        savedGames?.then(signalsFor),
      ]);
      let matches = schedule;
      if(extra?.blog && extra.game.status==="scheduled" && !extra.feeds.length && !schedule?.some(m=>m.id===extra.game.id && (m.status!=="scheduled" || m.kickoffHeld || !sameFixture(m,extra.game)))){
        const start = blogKickoff(extra.game,await extra.blog,now);
        if(start) {
          extra.feeds.push(start);
          extra.sources.push("kickoff_blog");
        }
      }
      if(scores && !schedule && !extra?.feeds.length) matches = await read("results",(s)=>calendar(s,observed));
      if (extra) {
        const index = matches?.findIndex(m=>m.id===extra.game.id) ?? -1;
        const row = extra.game;
        const fixture=matches?.[index];
        let decision: Decision|undefined;
        try {
          decision=await rpc("note_live_poll",{p_id:row.id,p_kickoff:row.kickoff,p_seen:observed,
            p_feeds:watch.report(row,schedule?.find(m=>m.id===row.id),extra.data,warnings)},650);
        }catch{warnings.push("live_samples");}
        const live = selectLive(row,fixture,extra.feeds,observed,decision);
        if (row.status !== live?.status || live.home_score !== row.home_score ||
            live.away_score !== row.away_score || warnings.length) {
          const state = (m?:Game) => m && [m.status,m.home_score,m.away_score,m.period];
          console.info("match-sources", {id:row.id, observed, calendar:state(matches?.[index]),
            feeds:extra.data.map(f=>f && [f.status,f.home_score,f.away_score,f.period,f.goals.length]),
            selected:state(live), owner:!!row.desk?.score, warnings});
        }
        if(live && (matches || extra.feeds.length)) {
          matches ??= [];
          if(index<0) matches.push(live);
          else matches[index]=live;
        }
      }
      if (mode === "table") {
        if (table) await rpc("sync_sport", { p_matches: [], p_table: table });
        return Response.json({ teams: table?.length ?? 0, warnings, ...limits() }, { status: table ? 200 : 502 });
      }
      // Authenticated, read-only smoke test. Never sync, claim or send notifications.
      if (req.headers.get("x-molosso-job") === "check") {
        const last = matches?.filter((m) => m.status === "finished").sort((
          a,
          b,
        ) => Date.parse(b.kickoff) - Date.parse(a.kickoff))[0];
        const channels = await Promise.all(
          ([nocerinaChannel, forzaChannel] as const).map(async (id) => {
            try {
              return { id, onAir: !!(await fetchChannel(id, http)) };
            } catch {
              return { id, error: "channel unavailable" };
            }
          }),
        );
        const latest = last
          ? await collectCommentary(last, observed, watch.fetch, true).catch(() =>
            null
          )
          : null;
        const checks = last?.id.startsWith("d-") ? await Promise.all([
          fetchBoard(partita,watch.fetch).then(r=>r.text()).then(s=>matchFeed(s,last)?.goals.length).catch(()=>"error"),
          fetchBoard(dataSportUrl(last),watch.fetch).then(async r=>{
            if(!r.ok)return "HTTP "+r.status;
            const pair=dataSportFeed(await r.text(),last);
            return pair ? pair.home_score+"-"+pair.away_score : null;
          }).catch(()=>"error"),
          campano(last,now,watch.fetch).then(s=>s?.goals.length??null).catch(()=>"error"),
        ]) : [];
        return Response.json({
          channels,
          regionalGoals:checks[2]??null, providerConfigured:!!env("API_FOOTBALL_KEY")?.trim(),
          probes:watch.samples,
          matchFeedGoals:checks[0]??null, dataSportScore:checks[1]??null,
          match: last?.id,
          goals: latest?.events.filter((e) => e.kind === "goal").map((e) =>
            e.player
          ),
          warnings,
        });
      }
      const stored = await savedGames ?? ((!matches || matches.some((g) =>
        dueForReport(g, observed) || radioWindow(g, now))) ? await snapshot() : []);
      const repair = (g:Game) => {
        if (!scores || g.status!=="finished" || extra) return false;
        const age = now-Date.parse(g.kickoff);
        if(age>72*3600000 && new Date(now).getUTCMinutes()>=5) return false;
        const row = stored.find(s=>sameFixture(s,g));
        return age>5*3600000 && age<=14*86400000 && !!row && !row.desk?.events &&
          (row.commentary?.events.filter(e=>e.kind==="goal").length??0)<(g.home_score??0)+(g.away_score??0);
      };
      const fixtures = matches?.map((g) => {
        const local = stored.find((m) =>
          m.id === g.id && Date.parse(m.kickoff) === Date.parse(g.kickoff)
        );
        if (!local?.desk || !local.status) {
          return g;
        }
        if (
          local.status === "finished" ||
          (g.status === "scheduled" && local.status === "live")
        ) {
          return local;
        }
        return local.desk.score
          ? { ...g, home_score: local.home_score, away_score: local.away_score }
          : g;
      }) ?? stored;
      const game = fixtures.find((g) =>
        radioWindow(g, now)
      );
      const opponent = game?.home === "Nocerina" ? game.away : game?.home;
      async function radio(
        channel: typeof nocerinaChannel | typeof forzaChannel,
      ) {
        if (!matches && !game) return;
        const forza = channel === forzaChannel;
        let video: ReturnType<typeof stream> | { url: string; title: string } =
          null;
        if (game) {
          const direct = fetchChannel(channel, sourceHttp, opponent).catch(() => {
            warnings.push(forza ? "forza_youtube" : "nocerina_youtube");
            return undefined;
          });
          const feed = forza ? undefined : await read("live", stream);
          const youtube = await direct;
          if (youtube === undefined && feed === undefined) return; // keep last confirmation until it expires
          video = youtube ?? (feed && matchBroadcast(feed.title, opponent) &&
              (!feed.published_at ||
                (Date.parse(feed.published_at) <= now + 60000 &&
                  Date.parse(feed.published_at) >=
                    Date.parse(game.kickoff) - 3 * 3600000))
            ? feed
            : null);
        }
        await rpc("sync_stream", {
          p_stream: forza ? { station: "forza", video } : video,
          p_checked: observed,
        });
      }
      const radios = scores ? Promise.resolve() : Promise.all(
        ([nocerinaChannel, forzaChannel] as const).map((channel) =>
          radio(channel).catch(() =>
            warnings.push(
              channel === forzaChannel ? "forza_radio" : "sync_stream",
            )
          )
        ),
      );
      if (mode === "radio") {
        await radios;
        return Response.json({ warnings, ...limits() }, { status: warnings.includes("snapshot") ? 502 : 200 });
      }
      if (matches || table) {
        // A stale HTML backup may supply live scores, never a new scheduled time.
        await rpc("sync_sport", {
          p_matches: warnings.includes("camp") ? matches?.filter(g => g.status !== "scheduled") ?? [] : matches ?? [],
          p_table: table ?? [],
        });
      }
      const snapshots = new Map<string, Snapshot>();
      const reports = Promise.all(
        fixtures.filter((g) => dueForReport(g, observed) || repair(g)).map(
          async (fixture) => {
            try {
              let saved = stored.find((g) =>
                g.id === fixture.id &&
                Date.parse(g.kickoff) === Date.parse(fixture.kickoff)
              );
              // sync_sport may just have released the score and timeline. Use the
              // committed timeline, not its pre-goal backup, for the first merge.
              if (
                saved?.desk?.score && saved.desk.events &&
                matches?.some((g) =>
                  g.id === fixture.id && g.home_score === fixture.home_score &&
                  g.away_score === fixture.away_score &&
                  g.status !== "scheduled"
                )
              ) {
                saved = (await current()).find((g) =>
                  g.id === fixture.id &&
                  Date.parse(g.kickoff) === Date.parse(fixture.kickoff)
                );
                if (!saved) return;
              }
              // Never merge owner edits into the feed restored by "Torna in automatico".
              const previous = saved?.desk?.events && saved.commentary
                ? { ...saved.commentary, events: saved.desk.backup ?? [] }
                : saved?.commentary;
              // Check the blog every other live tick, immediately on score changes.
              const changed = !saved || saved.home_score !== fixture.home_score ||
                saved.away_score !== fixture.away_score || saved.status !== fixture.status;
              const feeds = extra && sameFixture(fixture,extra.game) ? extra.feeds : [];
              const missing=(fixture.home_score??0)+(fixture.away_score??0)>(previous?.events.filter(e=>e.kind==="goal").length??0);
              const quick = mode === "score" && !changed;
              if (quick && !feeds.length && (!fixture.period || fixture.period === previous?.phase)) return;
              const fast = addSignals(fixture,observed,feeds.filter(f=>!f.fallback));
              if (fast && !saved?.desk?.events) {
                snapshots.set(fixture.id,{game:fixture,report:fast});
              }
              // A new score triggers an immediate independent lookup while
              // dispatchGoals keeps its bounded wait for enrichment.
              const recover=(changed && missing && extra && !extra.probeLocal && sameFixture(fixture,extra.game)) ||
                (missing && fixture.status==="finished" && (repair(fixture) || (now-Date.parse(fixture.kickoff)<4*3600000 && new Date(now).getUTCMinutes()%10===0)));
              const [incoming,regional] = await Promise.all([quick ? null : collectCommentary(fixture, observed, sourceHttp, repair(fixture),
                extra && sameFixture(fixture,extra.game) ? await extra.blog : undefined)
                .catch(() => {
                  warnings.push("commentary");
                  return null;
                }),recover ? campano(fixture,now,sourceHttp).catch(()=>undefined) : undefined]);
              const enriched=regional ? [regional,...feeds] : feeds;
              const fallback = fixture.status==="finished" && previous?.status==="live" &&
                previous.home===fixture.home_score && previous.away===fixture.away_score
                ? {...previous,status:"finished",phase:"end" as const,checked:observed} : null;
              const report = syncPeriod(
                fixture,
                observed,
                previous ?? null,
                addSignals(fixture,observed,enriched,incoming,previous) ?? fallback,
              );
              if (!report) {
                warnings.push("commentary_pending");
                return;
              }
              const merged = preserveEvents(previous ?? null, report);
              if (!saved?.desk?.events) {
                snapshots.set(fixture.id, { game: fixture, report: merged });
              }
              if (
                merged.events.filter((e) => e.kind === "goal").length <
                  (fixture.home_score ?? 0) + (fixture.away_score ?? 0)
              ) warnings.push("scorers_pending");
              await rpc("sync_commentary", {
                p_id: fixture.id,
                p_kickoff: fixture.kickoff,
                p_report: merged,
              });
            } catch {
              warnings.push("commentary");
            }
          },
        ),
      );
      // Start/end notifications do not depend on the blog. Check again
      // for cards only after the new commentary is committed.
      const kick = scores && fixtures.some(g=>g.status==="live" && stored.some(s=>s.id===g.id && s.status==="scheduled"))
        ? dispatchAlerts().catch(()=>warnings.push("alerts")) : undefined;
      const totals = await dispatchGoals(snapshots, reports);
      await Promise.all([radios, reports,kick]);
      await dispatchAlerts().catch(() => warnings.push("alerts"));
      return Response.json({
        matches: matches?.length ?? 0,
        teams: table?.length ?? 0,
        totals,
        warnings,
        ...(extra ? { fixture:extra.game.id, liveSources:extra.sources } : {}),
        ...(scores ? {pauses:Object.fromEntries([...pausedUntil].filter(([,until])=>until>Date.now()))} : {}),
        ...(scores && (schedule || extra) ? {} : limits()),
      }, { status: (!matches && !extra) || (!scores && !table) ? 502 : 200 });
    } catch {
      console.error("Sync failed", job, warnings);
      return Response.json({ error: "sync failed", warnings }, { status: 500 });
    }
  };
}
