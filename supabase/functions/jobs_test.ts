import { parseScorers } from "./_shared/scorers.ts";
import { nocerinaChannel, matchBroadcast, forzaChannel, readForza, radioWindow } from "./_shared/forza.ts";
import assert from "node:assert/strict";
import { syncPeriod, dueForReport, preserveEvents, collectCommentary, readCommentary } from "./_shared/commentary.ts";
import {
  calendar,
  media,
  sources,
  standings,
  stream,
} from "./_shared/parsers.ts";
import { authentic, endpoint, sendBatch, withScorer } from "./_shared/jobs.ts";

Deno.test("Girone H rejects empty or wrong editions and preserves tied players",()=>{
  const teams=["Nocerina","Martina","Bisceglie","Nardo'","Melfi","Ischia","Turris","Palmese","Francavilla"];
  const rows=teams.map(t=>'<span>TEST PLAYER</span><span>(<a href="/rosa-squadra/team/1-00021/2026">'+t+'</a>)</span>').join(" | ");
  const page="<html><body>Serie D girone H — Stagione 2026/2027<table><tr><td>1</td><td>"+rows+"</td></tr></table></body></html>";
  assert.equal(parseScorers(page,2026).length,9);
  assert.throws(()=>parseScorers(page,2025));
  assert.throws(()=>parseScorers(page.replace(rows,""),2026));
 });
const league = JSON.stringify({
  season: "2026/2027",
  rounds: [{
    number: 17,
    matches: [
      {
        home: { name: "Nocerina" },
        away: { name: "Ospiti" },
        kickoffAt: "2026-12-20T14:30:00+01:00",
        score: "1-0",
        isLive: true,
      },
    ],
  }],
});
const table = JSON.stringify({
  season: "2026/2027",
  rows: [{
    name: "Nocerina",
    points: 21,
    played: 16,
    won: 6,
    drawn: 3,
    lost: 7,
    goalsFor: 19,
    goalsAgainst: 20,
  }],
});
const html =
  '<div class="nli-web-calendar"><details><summary>17ª giornata · 20 Dicembre 2026</summary><li class="nli-web-molossi"><span>Nocerina</span><strong>ORE 14:30<small>20/12 14:30</small></strong><span>Ospiti</span></li></details></div>';
const rssItem =
  "<item><title><![CDATA[Intervista Nocerina]]></title><link>https://www.nocerinalive.it/intervista/?utm_source=test</link><pubDate>" +
  new Date().toUTCString() + "</pubDate></item>";
const rss = "<rss><channel>" + rssItem + rssItem + "</channel></rss>";
const yt =
  '<feed xmlns:yt="http://www.youtube.com/xml/schemas/2015"><entry><yt:videoId>l67jgjRmEow</yt:videoId><yt:channelId>UCnQGBCOWu-Zk9QLcgrElTlA</yt:channelId><title>Nardò - Nocerina | Highlights</title><published>' +
  new Date().toISOString() + "</published></entry></feed>";
const push = {
  id: "test",
  match_id: "d-2026-17",
  token: "test-device",
  goal: 1,
  score: "Nocerina 1–0 Ospiti",
};
const secret = "x".repeat(48);
const env = (
  k: string,
) => ({
  SUPABASE_URL: "https://stub.invalid",
  SUPABASE_SERVICE_ROLE_KEY: "test",
  CRON_SECRET: secret,
}[k]);
const request = () =>
  new Request("https://stub.invalid", {
    method: "POST",
    headers: { "x-cron-secret": secret },
  });
Deno.test("HTML scheduled, confirmed, time zone and stable ID across JSON", () => {
  const scheduled = calendar(html)[0];
  assert.equal(scheduled.kickoff, "2026-12-20T13:30:00.000Z");
  assert.equal(scheduled.home_score, null);
  const final = calendar(
    html.replace("<li ", '<li data-nli-confirmed-score="1" ').replace(
      "ORE 14:30",
      "2-1",
    ),
  )[0];
  assert.equal(final.status, "finished");
  assert.equal(final.home_score, 2);
  assert.equal(final.id, calendar(league)[0].id);
});
Deno.test("JSON live and standings, invalid inputs", () => {
  assert.equal(calendar(league)[0].status, "live");
  assert.equal(standings(table)[0].difference, -1);
  assert.throws(() => calendar("<html/>"));
  assert.throws(() => standings("{}"));
});
Deno.test("RSS duplicates, tracking, old entries, external links", () => {
  assert.equal(media(rss, "rss").length, 1);
  assert.equal(
    media(rss, "rss")[0].url,
    "https://www.nocerinalive.it/intervista/",
  );
  assert.equal(media(rss, "rss", Date.now() + 31 * 86400000).length, 0);
  assert.equal(
    media(rss.replaceAll("nocerinalive.it", "example.org"), "rss").length,
    0,
  );
});
Deno.test("YouTube Atom categories and channel filter", () => {
  assert.equal(media(yt, "yt")[0].kind, "highlights");
  assert.equal(
    media(yt.replace("Highlights", "Conferenza stampa"), "yt")[0].kind,
    "conferenza",
  );
  assert.equal(media(yt.replace("UCnQ", "xxxx"), "yt").length, 0);
});
Deno.test("Vault pin accepts the credential only, explicit Edge secret overrides it", async () => {
  const hash = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(secret),
  );
  const pin = Array.from(
    new Uint8Array(hash),
    (byte) => byte.toString(16).padStart(2, "0"),
  ).join("");
  assert.equal(await authentic(secret, undefined, pin), true);
  assert.equal(await authentic(pin, undefined, pin), false);
  assert.equal(await authentic(secret, undefined, undefined), false);
  assert.equal(await authentic(secret, "a".repeat(48), pin), false);
  assert.equal(await authentic(secret, secret, undefined), true);
});
Deno.test("Edge endpoints reject unauthorized calls and GET", async () => {
  for (const job of ["sport", "media"] as const) {
    const handle = endpoint(job, env);
    assert.equal(
      (await handle(new Request("https://stub.invalid"))).status,
      405,
    );
    assert.equal(
      (await handle(new Request("https://stub.invalid", { method: "POST" })))
        .status,
      401,
    );
  }
});
Deno.test("Both teams get distinct high-priority alerts with a visible score and match link", async () => {
  const score = "Nocerina 1–1 Brindisi";
  const rows = [{ ...push, score }, {
    ...push,
    score,
    id: "visitor",
    goal: -1,
  }];
  let sent: Record<string, unknown>[] = [];
  const tickets = await sendBatch(rows, (_url, init) => {
    sent = JSON.parse(String(init?.body));
    return Promise.resolve(Response.json({
      data: rows.map((row) => ({ status: "ok", id: row.id })),
    }));
  });
  assert.equal(sent.length, 2);
  assert.match(String(sent[0].title), /GOOOL! L’abbiamo ripresa/);
  assert.match(String(sent[1].title), /Mannaggia, ci hanno ripresi/);
  for (const [i, message] of sent.entries()) {
    assert.equal(message.body, score);
    assert.equal(message.priority, "high");
    assert.equal(message.channelId, "gol");
    assert.equal(message.sound, "default");
    assert.deepEqual(message.data, {
      matchId: push.match_id,
      goal: 1,
      side: i ? "opponent" : "nocerina",
    });
    assert.equal(tickets[i].result, "accepted");
  }
});
Deno.test("Expo rate limits, ambiguous failures and invalid token", async () => {
  assert.equal(
    (await sendBatch(
      [push],
      () => Promise.resolve(new Response(null, { status: 429 })),
    ))[
      0
    ].result,
    "retry",
  );
  assert.equal(
    (await sendBatch([push], () => {
      return Promise.reject(Error());
    }))[0].result,
    "unknown",
  );
  assert.equal(
    (await sendBatch([push], async () =>
      await Promise.resolve(Response.json({
        data: [{ status: "error", details: { error: "DeviceNotRegistered" } }],
      }))))[0].result,
    "invalid",
  );
});
Deno.test("Only an active, valid broadcast becomes a stream", () => {
  const item = {
    live: true,
    status: "live",
    videoId: "RtPAo0SSz9Q",
    title: "Diretta stadio",
  };
  assert.equal(
    stream(JSON.stringify(item))?.url,
    "https://www.youtube.com/watch?v=RtPAo0SSz9Q",
  );
  assert.equal(stream(JSON.stringify({ ...item, live: false })), null);
  assert.equal(stream(JSON.stringify({ ...item, status: "scheduled" })), null);
  assert.throws(() =>
    stream(JSON.stringify({ ...item, videoId: "../invalid" }))
  );
});
Deno.test("Simultaneous handlers, single Expo POST with one atomic claim", async () => {
  let claimed = false, calls = 0, finished = 0;
  const handle = endpoint("sport", env, async (url, init) => {
    await Promise.resolve();
    if (url === sources.camp) return new Response(league);
    if (url === sources.live) return Response.json({ live: false });
    if (url.endsWith("sync_stream")) return new Response(null);
    if (url === sources.ranking) return new Response(table);
    const payload = JSON.parse(String(init?.body));
    if (url.endsWith("sync_sport")) {
      assert.equal(payload.p_matches[0].status, "live");
      return new Response(null);
    }
    if (url.endsWith("claim_alerts_v2")) return Response.json([]);
    if (url.endsWith("claim_push")) {
      if (claimed) return Response.json([]);
      claimed = true;
      return Response.json([push]);
    }
    if (url.endsWith("push/send")) {
      calls++;
      assert.equal(payload[0].data.matchId, push.match_id);
      return Response.json({ data: [{ status: "ok", id: "ticket" }] });
    }
    if (url.endsWith("finish_push")) {
      finished++;
      assert.equal(payload.p_results[0].result, "accepted");
      return new Response(null);
    }
    throw Error(url);
  });
  const responses = await Promise.all([handle(request()), handle(request())]);
  assert.deepEqual(responses.map((r) => r.status), [200, 200]);
  assert.equal(calls, 1);
  assert.equal(finished, 1);
});
Deno.test("Both channels and feeds stay independent, including generic shows and replays", async () => {
  const other = yt.replace("UCnQGBCOWu-Zk9QLcgrElTlA",forzaChannel)
    .replace("l67jgjRmEow","0123456789a").replace("Nardò - Nocerina | Highlights","DNA rossonero");
  assert.equal(media(yt,"yt2").length,0);
  assert.equal(media(other,"yt").length,0);
  assert.equal(media(other,"yt2")[0].kind,"video");
  const second=rss.replaceAll("nocerinalive.it","forzanocerina.it");
  for(const partial of [false,true]){
    let saved: {kind:string;source:string}[]=[];
    const handle=endpoint("media",env,(url,init)=>{
      if(url.endsWith("sync_content")){
        saved=JSON.parse(String(init?.body)).p_media;
        return Promise.resolve(new Response(null));
      }
      const body=url===sources.yt2?other:partial?"broken":url===sources.yt?yt:
        url===sources.rss?rss:url===sources.rss2?second:"broken";
      return Promise.resolve(new Response(body));
    });
    const res=await handle(request());
    assert.equal(res.status,200);
    assert.deepEqual(saved.map(v=>v.source),partial?["YouTube · ForzaNocerina"]:
      ["NocerinaLive","ForzaNocerina","YouTube · Nocerina Live","YouTube · ForzaNocerina"]);
  }
});
Deno.test("Media handler tolerates a malformed source", async () => {
  const handle = endpoint("media", env, async (url, init) => {
    await Promise.resolve();
    if (url === sources.rss) return new Response(rss);
    if (url === sources.yt) return new Response(yt);
    if (url.endsWith("sync_content")) {
      assert.equal(JSON.parse(String(init?.body)).p_media.length, 2);
      return new Response(null);
    }
    return new Response("broken");
  });
  const result = await handle(request());
  assert.equal(result.status, 200);
  assert.equal((await result.json()).items, 2);
});
Deno.test("Retries, HTML fallback and DB error propagation", async () => {
  let attempts = 0;
  const handle = endpoint("sport", env, async (url) => {
    await Promise.resolve();
    if (url === sources.camp) {
      attempts++;
      return new Response(null, { status: 503 });
    }
    if (url === sources.results) return new Response(html);
    if (url === sources.live) return Response.json({ live: false });
    if (url === sources.ranking) return new Response(table);
    return new Response(null, { status: 500 });
  });
  assert.equal((await handle(request())).status, 500);
  assert.equal(attempts, 3);
});

const fixture = {
  id: "test-1",
  home: "Nardò",
  away: "Nocerina",
  kickoff: "2026-12-13T13:30:00Z",
  status: "live",
  home_score: 0,
  away_score: 2,
};
const checked = "2026-12-13T15:05:00Z";
const blog = (html: string, slug = "live-nardo-nocerina") => ({
  date: "2026-12-13T14:00:00",
  link: "https://www.nocerinalive.it/" + slug + "/",
  content: { rendered: html },
});

Deno.test("Italian roundup isolates the exact match, stoppage time and confirmed goals", () => {
  const text = blog(
    "<p>● TURRIS-NOCERINA 0-2 [11′ Test (N)]<br>● NARDO’-NOCERINA 0-2 [45’+2′ Vitelli (N), 75′ Edera (N)]</p>",
    "girone-h-i-risultati-in-diretta",
  );
  const report = readCommentary(fixture, [text], checked)!;
  assert.deepEqual(
    report.events.map((e) => [e.player, e.minute, e.added, e.side]),
    [["Edera", 75, 0, "away"], ["Vitelli", 45, 2, "away"]],
  );
  assert.equal(
    readCommentary({ ...fixture, away_score: 0 }, [text], checked),
    null,
  );
  assert.equal(
    readCommentary(fixture, [{ ...text, date: "2026-12-12" }], checked),
    null,
  );
  assert.equal(
    readCommentary(fixture, [{
      ...text,
      link: "https://www.nocerinalive.it.fake.invalid/x",
    }], checked),
    null,
  );
  assert.equal(
    readCommentary(fixture, [
      blog("<p>5′ Ammonito Test</p>", "live-nocerina-virtus-francavilla"),
    ], checked),
    null,
  );
});
Deno.test("Chronicle reads two halves in either order and preserves both substitutions", () => {
  const first =
    "<p>PRIMO TEMPO</p><p>20′ ammonito Rossi (Noc)</p><p>46′ termina il primo tempo</p>";
  const second =
    "<p>SECONDO TEMPO</p><p>40′ espulso Rossi (Noc)</p><p>7′ la Nocerina sostituisce Edera e Vitelli con Di Nolfo e Romano</p>";
  for (const body of [first + second, second + first]) {
    const report = readCommentary(fixture, [blog(body)], checked)!;
    assert.equal(report.phase, "second");
    assert.equal(report.minute, 85);
    assert.deepEqual(
      report.events.map((e) => [e.minute, e.kind, e.player, e.out, e.side]),
      [
        [85, "red", "Rossi", undefined, "away"],
        [52, "sub", "Di Nolfo", "Edera", "away"],
        [52, "sub", "Romano", "Vitelli", "away"],
        [20, "yellow", "Rossi", undefined, "away"],
      ],
    );
  }
  assert.equal(readCommentary(fixture, [blog(first)], checked)?.phase, "break");
});
Deno.test("Absolute match minutes, missed chances and cancellations", () => {
  const report = readCommentary(fixture, [
    blog(
      "<p>Secondo tempo</p><p>49′ Gol annullato a Russo</p><p>62′ Gol di Vitelli</p><p>75′ Gol di Edera</p><p>90′+5 Ammonito Cecchi</p>",
    ),
  ], checked)!;
  assert.equal(report.minute, 90);
  assert.equal(report.added, 5);
  assert.deepEqual(report.events.map((e) => e.player), [
    "Cecchi",
    "Edera",
    "Vitelli",
  ]);
});
Deno.test("No news requests before kickoff or for old fixtures, independent fallback on outage", async () => {
  let requests = 0;
  const http = (url: string) => {
    requests++;
    if (url.startsWith("https://calciowebpuglia.it/")) {
      return Promise.reject(Error("offline"));
    }
    return Promise.resolve(Response.json([blog("<p>30′ Ammonito Russo</p>")]));
  };
  await collectCommentary({ ...fixture, status: "scheduled" }, checked, http);
  await collectCommentary(fixture, "2026-12-14T20:30:00Z", http);
  assert.equal(requests, 0);
  const report = await collectCommentary(fixture, checked, http);
  assert.equal(requests, 2);
  assert.equal(report?.events[0].player, "Russo");
});
Deno.test("Single-match recap supersedes an ambiguous roundup, and cards keep the stated minute", () => {
  const report = readCommentary(fixture, [
    blog(
      "NARDO-NOCERINA 0-2 [12′ Rossi (N), 80′ Tizio (N)]",
      "girone-h-i-risultati",
    ),
    blog(
      "<p>Marcatori: 13′ pt Vitelli (Noc), 35′ st Edera (Noc)</p><p>Espulsi: 8′ st Verdi (Nar)</p>",
    ),
  ], checked)!;
  assert.deepEqual(report.events.map((e) => [e.player, e.minute, e.side]), [
    ["Edera", 80, "away"],
    ["Verdi", 53, "home"],
    ["Vitelli", 13, "away"],
  ]);
});
Deno.test("Match job syncs the live report without changing the score or generating alerts", async () => {
  const now = new Date();
  const day = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Rome" })
    .format(now);
  const info = JSON.parse(league);
  const game = info.rounds[0].matches[0];
  game.kickoffAt = now.toISOString();
  let writes = 0;
  const handle = endpoint("sport", env, (url, init) => {
    if (url === sources.camp) return Promise.resolve(Response.json(info));
    if (url === sources.live) {
      return Promise.resolve(Response.json({ live: false }));
    }
    if (url === sources.ranking) return Promise.resolve(new Response(table));
    if (url.includes("/wp-json/wp/v2/posts?")) {
      return Promise.resolve(Response.json([
        {
          ...blog("<p>6′ Gol di Vitelli</p>", "live-nocerina-ospiti"),
          date: day,
        },
      ]));
    }
    if (url.endsWith("claim_push")) return Promise.resolve(Response.json([]));
    if (url.endsWith("sync_commentary")) {
      const payload = JSON.parse(String(init?.body));
      assert.equal(payload.p_report.events[0].player, "Vitelli");
      assert.equal(payload.p_report.events[0].side, "home");
      assert.equal(payload.p_report.home, 1);
      assert.equal(payload.p_id, "d-2026-17");
      writes++;
    }
    return Promise.resolve(new Response(null));
  });
  const result = await handle(request());
  assert.equal(result.status, 200);
  assert.equal(writes, 1);
});
Deno.test("Chat dispatch skips sports, carries nickname and message, authenticates the job",async()=>{
  const req=request();
  req.headers.set("x-molosso-job","alerts");
  const calls:string[]=[];
  const handle=endpoint("sport",env,(url,init)=>{
    calls.push(url.split("/").pop()!);
    if(url.endsWith("claim_alerts_v2"))return Promise.resolve(Response.json([{id:"a",token:"test",kind:"chat",nickname:"Marco",detail:"Forza!",message_id:"m"}]));
    if(url.endsWith("push/send")){
      const [payload]=JSON.parse(String(init?.body));
      assert.equal(payload.channelId,"bar");assert.match(payload.title,/Marco/);
      assert.equal(payload.body,"Forza!");assert.deepEqual(payload.data,{kind:"chat",messageId:"m"});
      return Promise.resolve(Response.json({data:[{status:"ok",id:"ticket"}]}));
    }
    return Promise.resolve(new Response(null));
  });
  assert.equal((await handle(new Request(req.url,{method:"POST",headers:{"x-molosso-job":"alerts"}}))).status,401);
  assert.equal((await handle(req)).status,200);
  assert.deepEqual(calls,["claim_alerts_v2","send","finish_alerts"]);
});
Deno.test("Match event alerts target the right match and Android channel",async()=>{
  let payload:{title:string;channelId:string;data:{matchId:string}}[]=[];
  await sendBatch((["start","yellow","red","end"] as const).map(kind=>({id:kind,kind,token:"test",
    match_id:"match-1",nickname:null,message_id:null,detail:"Nocerina"})),(_url,init)=>{
    payload=JSON.parse(String(init?.body));return Promise.resolve(Response.json({data:[]}));
  });
  assert.equal(new Set(payload.map(p=>p.title)).size,4);
  assert.ok(payload.every(p=>p.channelId==="partita"&&p.data.matchId==="match-1"));
});
Deno.test("ForzaNocerina only accepts an active match broadcast on its own channel",()=>{
  const game={kickoff:"2026-12-20T13:30:00Z",status:"scheduled"};
  const now=Date.parse(game.kickoff);
  assert.ok(radioWindow(game,now-30*60000));
  assert.ok(!radioWindow(game,now-2*3600000));
  assert.ok(!radioWindow({...game,status:"finished"},now));
  const title="NARDÒ-NOCERINA, la diretta";
  const videoId="Ufd3UllckCk";
  const test=(style:string,name=title)=>{
    const lockupViewModel={
      contentId:videoId,metadata:{lockupMetadataViewModel:{title:{content:name}}},
      contentImage:{thumbnailViewModel:{overlays:[{thumbnailBadgeViewModel:{badgeStyle:style}}]}}
    };
    const tabRenderer={selected:true,endpoint:{commandMetadata:{webCommandMetadata:{url:"/@nocerinachannel/streams"}}},
      content:{richGridRenderer:{contents:[{richItemRenderer:{content:{lockupViewModel}}}]}}};
    return "var ytInitialData = "+JSON.stringify({metadata:{channelMetadataRenderer:{externalId:forzaChannel}},
      contents:{twoColumnBrowseResultsRenderer:{tabs:[{tabRenderer}]}}})+";</script>";
  };
  const live="THUMBNAIL_OVERLAY_BADGE_STYLE_LIVE";
  assert.equal(readForza(test(live))?.title,title);
  for(const style of ["DEFAULT","UPCOMING","THUMBNAIL_OVERLAY_BADGE_STYLE_DEFAULT"])assert.equal(readForza(test(style)),null);
  for(const name of ["Conferenza Nardò-Nocerina","Nardò-Nocerina | INTEGRALE","DNA rossonero"])assert.equal(readForza(test(live,name)),null);
  assert.throws(()=>readForza(test(live).replace(forzaChannel,"unknown")));
  const player="var ytInitialPlayerResponse = "+JSON.stringify({videoDetails:{title,videoId,channelId:forzaChannel,isLive:true},playabilityStatus:{status:"OK"}})+";</script>";
  assert.equal(readForza(player)?.title,title);
  assert.equal(readForza(player.replace("true","false")),null);
  assert.equal(readForza(player.replace(forzaChannel,"other")),null);
});
Deno.test("Italian summaries accept either order, a single scorer and second-half timestamps",()=>{
  const game={...fixture,home_score:2};
  const post=blog("<p>Nardò – Nocerina: 2 – 2</p><p>Reti: Rossi 5 pt; Cardella 16 pt; Cardella 29 pt; Rossi 30 st</p>","due-doppiette");
  assert.deepEqual(readCommentary(game,[post],checked)?.events.map(e=>e.minute),[75,29,16,5]);
  assert.equal(readCommentary({...fixture,away_score:1},[blog("Marcatore: 77′ Sosa (Noc).")],checked)?.events[0].player,"Sosa");
  assert.equal(readCommentary(fixture,[blog("Marcatori: 2′ Nocerina (marcatore da confermare)")],checked),null);
});
Deno.test("Delayed recap only uses this fixture, never goals from another game",()=>{
  const game={...fixture,id:"d-2026-16",status:"finished"};
  const post={...blog("<h2>Nardò-Nocerina 0-2</h2><p>Marcatori: 60′ Vitelli, 75′ Edera.</p><h2>Martina-Turris 0-2</h2><p>Marcatori: 20′ Rossi, 52′ Verdi.</p>","girone-h-replay-della-16a-giornata"),date:"2026-12-15T12:15:00"};
  assert.deepEqual(readCommentary(game,[post],checked)?.events.map(e=>e.player),["Edera","Vitelli"]);
  assert.equal(readCommentary({...game,id:"d-2026-15"},[post],checked),null);
  assert.ok(dueForReport(game,"2026-12-15T10:00:00Z"));
  assert.ok(dueForReport(game,"2026-12-15T10:04:59Z"));
  assert.ok(!dueForReport(game,"2026-12-15T10:05:00Z"));
  assert.ok(!dueForReport(game,"2026-12-16T14:00:00Z"));
});
Deno.test("Partial news outage keeps confirmed facts and accepts a fresh red card",async()=>{
  const previous=readCommentary(fixture,[blog("Reti: 60′ Vitelli, 75′ Edera")],checked)!;
  const report=await collectCommentary(fixture,checked,(url)=>{
    if(url.includes("nocerinalive"))return Promise.reject(Error("down"));
    return Promise.resolve(Response.json([{...blog("<p>Nardò: Rossi, B, C, D, E, F, G</p><p>Nocerina: Vitelli, B, C, D, E, F, G</p><p>Espulsi: 43′ st Rossi (Nar)</p>"),link:"https://calciowebpuglia.it/2026/12/13/123"}]));
  });
  assert.ok(report);
  assert.deepEqual(preserveEvents(previous,report).events.map(e=>e.player),["Rossi","Edera","Vitelli"]);
  assert.equal(preserveEvents(previous,{...report,away:1}).events.length,1);
});
Deno.test("Two simultaneous live channels sync independently when the website is offline",async()=>{
  const data=JSON.parse(league);
  const match=data.rounds[0].matches[0];
  match.kickoffAt=new Date().toISOString();
  match.away.name="Francavilla";
  const urls:string[]=[];
  const handle=endpoint("sport",env,async(url,init)=>{
    if(url===sources.camp)return Response.json(data);
    if(url===sources.ranking)return new Response(table);
    if(url===sources.live)return Response.json({live:false});
    if(url.startsWith("https://www.youtube.com/channel/")){
      const channelId=url.split("/")[4];
      const first=channelId===nocerinaChannel;
      const title=first?"DIRETTA STUDIO STADIO | Nocerina - Francavilla":"NOCERINA-FRANCAVILLA, la diretta";
      return new Response("var ytInitialPlayerResponse = "+JSON.stringify({videoDetails:{title,videoId:first?"aaaaaaaaaaa":"bbbbbbbbbbb",channelId,isLive:true},playabilityStatus:{status:"OK"}})+";</script>");
    }
    if(url.endsWith("sync_stream")){
      const {p_stream:row}=JSON.parse(String(init?.body));
      urls.push((row.station==="forza"?row.video:row).url);
      return new Response(null);
    }
    return Response.json([]);
  });
  assert.equal((await handle(request())).status,200);
  assert.deepEqual(urls.sort(),["https://www.youtube.com/watch?v=aaaaaaaaaaa","https://www.youtube.com/watch?v=bbbbbbbbbbb"]);
  assert.ok(!matchBroadcast("Nocerina - V. Francavilla","Francavilla"));
  assert.ok(!matchBroadcast("Nardò - Nocerina, la diretta","Francavilla"));
  assert.ok(!matchBroadcast("Il post gara di Nocerina-Francavilla","Francavilla"));
  assert.ok(matchBroadcast("DIRETTA STUDIO STADIO | Nocerina - R. Aversa","Real Normanna"));
});
Deno.test("Push scorer matches side, goal index, score and complete attribution",()=>{
  const report=readCommentary(fixture,[blog("Reti: 60′ Vitelli, 75′ Edera")],checked)!;
  const row={id:"test",token:"dummy",match_id:fixture.id,goal:2,score:"Nardò 0–2 Nocerina"};
  const snapshot={game:fixture,report};
  assert.equal(withScorer(row,snapshot).score,"Nardò 0–2 Nocerina · 75′ Edera");
  assert.equal(withScorer({...row,goal:1},snapshot).score,"Nardò 0–2 Nocerina · 60′ Vitelli");
  assert.equal(withScorer({...row,goal:-1},snapshot).score,row.score);
  assert.equal(withScorer(row).score,row.score);
  assert.equal(withScorer({...row,score:"Nardò 0–1 Nocerina"},snapshot).score,"Nardò 0–1 Nocerina");
  assert.equal(withScorer({...row,goal:1},{game:fixture,report:{...report,events:report.events.slice(0,1)}}).score,row.score);
  const awayGame={...fixture,home:"Nocerina",away:"Nardò"};
  const other={...row,goal:-2,score:"Nocerina 0–2 Nardò"};
  assert.equal(withScorer(other,{game:awayGame,report}).score,"Nocerina 0–2 Nardò · 75′ Edera");
});
Deno.test("Real blog formats report multiple changes, a card and a goal at the interval",()=>{
  const game={...fixture,away_score:1};
  const source=blog("<p>MINUTO 35: Ammonizione per Romano dei rossoneri</p><p>45′ PAREGGIO DELLA NOCERINA: cross di Vitelli e colpo di testa di Cardella che mette in rete. Termina il primo tempo.</p>");
  const first=readCommentary(game,[source],checked)!;
  assert.equal(first.phase,"break");
  assert.deepEqual(first.events.map(e=>[e.player,e.kind,e.minute]),[["Cardella","goal",45],["Romano","yellow",35]]);
  const subs=readCommentary(game,[blog("<p>MINUTO 61: Cambi per la Nocerina esce Rossi entra Romano, esce Neri entra Lombardo. Per il Nardò esce Bianchi entra Russo.</p>")],checked)!;
  assert.deepEqual(subs.events.map(e=>[e.side,e.out,e.player]),[["away","Rossi","Romano"],["away","Neri","Lombardo"],["home","Bianchi","Russo"]]);
});
Deno.test("A corrected result never reuses a cancelled goal",()=>{
  const before=readCommentary(fixture,[blog("Reti: 60′ Vitelli, 75′ Edera")],checked)!;
  const after=readCommentary({...fixture,away_score:1},[blog("<p>60′ Gol di Vitelli</p><p>75′ Gol di Edera annullato</p><p>80′ Non viene ammonito Russo</p>")],checked)!;
  assert.deepEqual(preserveEvents(before,after).events.map(e=>e.player),["Vitelli"]);
});
Deno.test("Matchday replay: pregame, two stations, goal push, cards, outage and final whistle",async()=>{
 const data=JSON.parse(league);
 const match=data.rounds[0].matches[0];
 const now=new Date();
 const date=new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Rome"}).format(now);
 match.kickoffAt=now.toISOString();
 match.away.name="Francavilla";
 let period=0;
 const stations:Record<string,string|null>={};
 const sent:string[]=[];
 let last:any=null;
 let claimed=false;
 const run=endpoint("sport",env,async(url,init)=>{
   const payload=init?.body?JSON.parse(String(init.body)):null;
   if(url===sources.camp)return Response.json(data);
   if(url===sources.ranking)return new Response(table);
   if(url===sources.live)return Response.json({live:false});
   if(url.includes("/rest/v1/matches?"))return Response.json([{...match,id:"d-2026-17",kickoff:match.kickoffAt,commentary:last}]);
   if(url.startsWith("https://www.youtube.com/channel/")){
     const channelId=url.split("/")[4],first=channelId===nocerinaChannel;
     const title=first?"DIRETTA STUDIO STADIO: Nocerina - Francavilla":"NOCERINA-FRANCAVILLA, la diretta";
     const isLive=period===1 || (!first&&period===2);
     return new Response("var ytInitialPlayerResponse = "+JSON.stringify({videoDetails:{title,videoId:first?"aaaaaaaaaaa":"bbbbbbbbbbb",channelId,isLive},playabilityStatus:{status:"OK"}})+";</script>");
   }
   if(url.endsWith("sync_stream")){
     const row=payload.p_stream;
     stations[row?.station??"nli"]=(row?.station?row.video:row)?.url??null;
     return new Response(null);
   }
   if(url.includes("/wp-json/wp/v2/posts?")){
     if(!url.includes("nocerinalive"))return Response.json([]);
     const detail=period===1?"<p>10′ Gol di Vitelli</p>":"<p>10′ Gol di Vitelli</p><p>21′ Ammonito Rossi (F)</p><p>41′ Espulso Russo (N)</p><p>42′ Esce Edera entra Verdi</p>";
     return Response.json([{...blog(detail,"live-nocerina-francavilla"),date}]);
   }
   if(url.endsWith("sync_commentary"))last=payload.p_report;
   if(url.endsWith("claim_push")&&period===1&&!claimed){
      claimed=true;
      return Response.json([{...push,score:"Nocerina 1–0 Francavilla",goal:1}]);
   }
   if(url.startsWith("https://exp.host/")){
     sent.push(payload[0].body);
     return Response.json({data:[{status:"ok",id:"fake-ticket"}]});
   }
   return Response.json([]);
 });
 for(period=0;period<4;period++){
   match.isLive=period===1||period===2;
   match.isFinal=period===3;
   assert.equal((await run(request())).status,200);
   assert.equal(!!stations.nli,period===1);
   assert.equal(!!stations.forza,period===1||period===2);
   if(period===0)assert.equal(last,null);
   if(period===2)assert.deepEqual(last.events.map((e:{kind:string})=>e.kind),["sub","red","yellow","goal"]);
 }
 assert.equal(last.status,"finished");
 assert.deepEqual(sent,["Nocerina 1–0 Francavilla · 10′ Vitelli"]);
});
Deno.test("Announced stoppage time, break and restart are distinct and durable",()=>{
 const initial=blog("<p>Primo tempo</p><p>45′ concessi quattro minuti di recupero</p><p>45′+2 Ammonito Rossi</p>");
 const one=readCommentary(fixture,[initial],checked)!;
 assert.equal(one.first_added,4);
 assert.equal(one.phase,"first");
 assert.equal(one.added,2);
 const interval=readCommentary(fixture,[blog(initial.content.rendered+"<p>49′ termina il primo tempo</p>")],checked)!;
 assert.equal(interval.phase,"break");
 assert.equal(syncPeriod(fixture,checked,interval,one)?.phase,"break");
 assert.equal(syncPeriod(fixture,checked,interval,null)?.phase,"break");
 const two=readCommentary(fixture,[blog("<p>SECONDO TEMPO</p><p>1′ si riparte</p>")],checked);
 const restarted=syncPeriod(fixture,checked,interval,two)!;
 assert.equal(restarted.second_since,new Date(checked).toISOString());
 assert.equal(restarted.phase,"second");
 assert.equal(restarted.first_added,4);
 const later="2026-12-13T15:50:00Z";
 const added=readCommentary(fixture,[blog("<p>Secondo tempo</p><p>45′ l’arbitro concede 5 minuti di recupero</p>")],later);
 const stop=syncPeriod(fixture,later,restarted,added)!;
 assert.equal(stop.second_added,5);
 assert.equal(stop.second_since,new Date(checked).toISOString());
 assert.equal(stop.minute,90);
 assert.equal(readCommentary(fixture,[blog("<p>90+4′ Espulso Russo</p>")],later)?.second_added,undefined);
 assert.equal(readCommentary(fixture,[blog("<p>Intervallo</p>")],checked)?.phase,"break");
 assert.equal(readCommentary(fixture,[blog("<p>Triplice fischio</p>")],checked)?.phase,"end");
});
Deno.test("Calendar can confirm half time or the restart without a live blog",()=>{
 const data=JSON.parse(league);
 const raw=data.rounds[0].matches[0];
 raw.isLive=false;
 raw.phase="HT";
 const game=calendar(JSON.stringify(data),checked)[0];
 assert.equal(game.status,"live");
 const pause=syncPeriod(game,checked,null,null);
 assert.equal(pause?.phase,"break");
 raw.phase="second_half";
 const second=calendar(JSON.stringify(data),checked)[0];
 const next=syncPeriod(second,checked,pause,null);
 assert.equal(next?.phase,"second");
 assert.equal(next?.second_since,new Date(checked).toISOString());
});
Deno.test("Owner dispatch requires Vault, respects alert kinds and avoids sports scraping",async()=>{
 let claimed=false;
 const sent:string[]=[];
 const handle=endpoint("sport",env,async(url,init)=>{
   if(url.includes("/rest/v1/matches?"))return Response.json([]);
   if(url.endsWith("claim_push"))return Response.json([]);
   if(url.endsWith("claim_alerts_v2")){
     if(claimed)return Response.json([]);
     claimed=true;
     return Response.json([{id:"x",token:"fixture",kind:"bulletin",detail:"Cambio di orario",match_id:"d-2026-17"}]);
   }
   if(url.endsWith("finish_alerts"))return new Response(null);
   if(url.startsWith("https://exp.host/")){
     const [message]=JSON.parse(String(init?.body));
     sent.push(message.title,message.body,message.data.matchId,message.channelId);
     return Response.json({data:[{status:"ok"}]});
   }
   throw Error("Unexpected route");
 });
 const job=(token:string)=>new Request("https://stub.invalid",{method:"POST",headers:{"x-molosso-job":"desk","x-cron-secret":token},body:JSON.stringify({match:"d-2026-17"})});
 assert.equal((await handle(job(""))).status,401);
 assert.equal((await handle(job(secret))).status,200);
 assert.deepEqual(sent,["📣 MolossoLive · Avviso","Cambio di orario","d-2026-17","partita"]);
});
Deno.test("A score confirmation preserves the owner's scorer until the feed supplies a name", async () => {
  const leagueData = JSON.parse(league);
  const kickoff = new Date(Date.now() - 7 * 60000).toISOString();
  leagueData.rounds[0].matches[0].kickoffAt = kickoff;
  const goal = {kind:"goal",side:"home",minute:6,player:"Vitelli",source:"regia"};
  const local = {id:"d-2026-17",kickoff,home:"Nocerina",away:"Ospiti",home_score:1,away_score:0,
    status:"live",commentary:{home:1,away:0,status:"live",checked:kickoff,events:[goal]}};
  let synced = false;
  const reports: unknown[] = [];
  const handle = endpoint("sport", env, async (url, init) => {
    if (url === sources.camp) return Response.json(leagueData);
    if (url === sources.ranking) return new Response(table);
    if (url.includes("/rest/v1/matches?")) return Response.json([{...local,
      desk:synced?{rev:"2",aligned_from:"1"}:{rev:"1",score:true,events:true,backup:[]}}]);
    if (url.endsWith("sync_sport")) synced=true;
    if (url.endsWith("sync_commentary")) reports.push(JSON.parse(String(init?.body)).p_report.events);
    return Response.json([]);
  });
  assert.equal((await handle(request())).status,200);
  assert.deepEqual(reports,[[goal]]);
});
Deno.test("Push tone follows the scoreboard, even away, and chat style comes from the queue", async () => {
  const games = [
    {goal:1,score:"Trasferta 0–1 Nocerina · 45+1′ Rossi"},
    {goal:1,score:"Nocerina 1–2 Rivali"},
    {goal:-1,score:"Rivali 1–2 Nocerina"},
  ].map(item=>({...push,...item}));
  const styles=["reply_to_me","voice","gift_to_me","sticker","text","announcement"];
  const chat=styles.map(bar_style=>({id:"a",token:"test",kind:"chat" as const,nickname:"Peppe",
    detail:"Forza!",message_id:"m",match_id:null,bar_style}));
  let sent:{title:string;body:string;data:unknown}[]=[];
  await sendBatch([...games,...chat],(_url,init)=>{
    sent=JSON.parse(String(init?.body));return Promise.resolve(Response.json({data:[]}));
  });
  assert.match(sent[0].title,/avanti/);
  assert.equal(sent[0].body,games[0].score);
  assert.match(sent[1].title,/Accorciamo/);
  assert.match(sent[2].title,/Teniamo duro/);
  assert.match(sent[3].title,/Peppe ti ha risposto/);
  assert.equal(new Set(sent.slice(3).map(r=>r.title)).size,styles.length);
  for(const payload of sent.slice(3)){
    assert.equal(payload.body,"Forza!");
    assert.deepEqual(payload.data,{kind:"chat",messageId:"m"});
  }
});

Deno.test("Match jobs isolate the fast score path, radio, standings and rate limits",async()=>{
 const data=JSON.parse(league);
 const m=data.rounds[0].matches[0];
 m.kickoffAt=new Date().toISOString();
 const hit:string[]=[];
 let pause=false;
 const run=endpoint("sport",env,async(url,init)=>{
   hit.push(url);
   if(url===sources.camp)return pause?new Response(null,{status:429,headers:{"retry-after":"170"}}):Response.json(data);
   if(url===sources.ranking)return new Response(table);
   if(url.includes("/rest/v1/matches?"))return Response.json([{...calendar(JSON.stringify(data))[0],commentary:null}]);
   if(url.includes("/wp-json/wp/v2/posts?"))return Response.json([]);
   if(url.endsWith("claim_push")||url.endsWith("claim_alerts_v2"))return Response.json([]);
   if(url===sources.live)return Response.json({live:false});
   if(url.includes("youtube.com"))return new Response(null,{status:404});
   if(url.includes("/rest/v1/rpc/"))return new Response(null);
   throw Error("unexpected request "+url);
 });
 async function tick(mode:string){
   hit.length=0;
   return run(new Request("https://stub.invalid",{method:"POST",headers:{"x-molosso-job":mode,"x-cron-secret":secret}}));
 }
 assert.equal((await tick("score")).status,200);
 assert.deepEqual(hit.filter(x=>x.startsWith("https://www.")).sort(),[sources.camp,
   "https://www.nocerinalive.it/wp-json/nli-automation/v1/partita",
   "https://www.datasport.it/calcio/serie-d-girone-h2026-2027/calendario/17.html"].sort());
 assert(hit.some(x=>x.endsWith("sync_sport")));
 assert.equal((await tick("score-report")).status,200);
 assert.equal(hit.filter(x=>x.includes("/wp-json/wp/v2/posts?")).length,3);
 assert(hit.some(x=>x.startsWith("https://www.tuttocalciocampano.it/")));
 assert.equal((await tick("table")).status,200);
 assert(hit.includes(sources.ranking)&&!hit.includes(sources.camp));
 assert.equal((await tick("radio")).status,200);
 assert(!hit.includes(sources.camp)&&hit.includes(sources.live));
 pause=true;
 const failed=await tick("score");
 assert.equal(failed.status,200);
 const throttled=await failed.json();
 assert.equal(throttled.backoff,undefined);
 assert(throttled.pauses["www.nocerinalive.it"]>Date.now()+160000);
 assert.equal(hit.filter(x=>x===sources.camp).length,1);
 assert(!hit.includes(sources.results));
 await tick("score");
 assert(!hit.includes(sources.camp));
 assert(hit.some(x=>x.startsWith("https://www.datasport.it/")));
});
Deno.test("Schedule changes use the match channel and deep link",async()=>{
 const rows:any[]=[{id:"s",kind:"schedule",match_id:"d-2026-17",token:"test",detail:"Nocerina – Francavilla alle 15:00"}];
 let payload:any;
 await sendBatch(rows,async(_url,init)=>{
   payload=JSON.parse(String(init?.body))[0];
   return Response.json({data:[{status:"ok",id:"fixture"}]});
 });
 assert.equal(payload.title,"🔴⚫ Cambio di programma, Molossi!");
 assert.equal(payload.body,rows[0].detail);
 assert.equal(payload.channelId,"partita");
 assert.equal(payload.data.matchId,"d-2026-17");
});
