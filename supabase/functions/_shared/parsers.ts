import { forzaChannel, nocerinaChannel } from "./forza.ts";
// Standalone npm specifier keeps both deployed entrypoints independent of CLI import maps.
// deno-lint-ignore no-import-prefix
import { load } from "npm:cheerio@1.2.0/slim";

export const sources = {
  live: "https://www.nocerinalive.it/wp-json/nli-native/v1/live",
  camp: "https://www.nocerinalive.it/wp-json/nli-native/v1/campionato",
  ranking: "https://www.nocerinalive.it/wp-json/nli-automation/v1/classifica",
  results: "https://www.nocerinalive.it/risultati-serie-d/",
  table: "https://www.nocerinalive.it/classifica-nocerina/",
  squad: "https://www.nocerinalive.it/rosa-nocerina/",
  rss: "https://www.nocerinalive.it/feed/",
  rss2: "https://www.forzanocerina.it/feed/",
  yt: "https://www.youtube.com/feeds/videos.xml?channel_id=" + nocerinaChannel,
  yt2: "https://www.youtube.com/feeds/videos.xml?channel_id=" + forzaChannel,
};
const club = "Nocerina";
const league = "Serie D · Girone H";
function fixture(
  id: string,
  kickoff: string,
  home: string,
  away: string,
  score: string,
  live: boolean,
  final: boolean,
  observed_at: string,
  competition = league,
  period?: "first" | "break" | "second",
) {
  const pair = score.trim().match(/^(\d{1,2})\s*[-–:]\s*(\d{1,2})$/);
  const status = live ? "live" : final ? "finished" : "scheduled";
  if (
    !home || !away || (home === club) === (away === club) ||
    (!pair && status !== "scheduled")
  ) throw Error("Invalid fixture");
  return {
    id,
    kickoff: new Date(kickoff).toISOString(),
    home,
    away,
    competition,
    status,
    observed_at,
    ...(period ? { period } : {}),
    home_score: status === "scheduled" ? null : Number(pair![1]),
    away_score: status === "scheduled" ? null : Number(pair![2]),
  };
}
type Match = ReturnType<typeof fixture>;
type RawMatch = {
  home: { name: string };
  away: { name: string };
  score: string;
  isLive: boolean;
  isFinal: boolean;
  phase: string;
  kickoffAt: string;
};
type Calendar = {
  season: string;
  rounds: { number: number; matches: RawMatch[] }[];
  cupMatches?: (RawMatch & { key: string; competition: string })[];
};
function seasonYear(text: string) {
  const year = Number(text?.match(/^20\d\d/)?.[0]);
  if (!year) throw Error("Invalid season");
  return year;
}
function italyTime(year: number, stamp: string) {
  const m = stamp.match(/^(\d\d)\/(\d\d)\s+(\d\d):(\d\d)$/);
  if (!m) throw Error("Invalid date");
  const nominal = Date.UTC(year, +m[2] - 1, +m[1], +m[3], +m[4]);
  const zone = new Intl.DateTimeFormat("en", {
    timeZone: "Europe/Rome",
    timeZoneName: "shortOffset",
  })
    .formatToParts(nominal).find((p) => p.type === "timeZoneName")?.value;
  return new Date(nominal - Number(zone?.replace("GMT", "")) * 3600000)
    .toISOString();
}
export function calendar(body: string, observed = new Date().toISOString()) {
  const matches: Match[] = [];
  if (body.trimStart().startsWith("{")) {
    const data: Calendar = JSON.parse(body);
    const year = seasonYear(data.season);
    const add = (m: RawMatch, key: string, competition?: string) => {
      if (![m.home.name, m.away.name].includes(club)) return;
      const phase = (m.phase ?? "").toLowerCase().trim().replace(/[-_ ]/g, "");
      const period = /^(ht|halftime|intervallo|break)$/.test(phase)
        ? "break"
        : /^(secondhalf|secondotempo|ripresa|2h|2t)$/.test(phase)
        ? "second"
        : /^(firsthalf|primotempo|1h|1t)$/.test(phase)
        ? "first"
        : undefined;
      const ended = m.isFinal || m.phase === "final";
      matches.push(
        fixture(
          key,
          m.kickoffAt,
          m.home.name,
          m.away.name,
          m.score,
          !ended && (m.isLive || m.phase === "live" || !!period),
          ended,
          observed,
          competition,
          ended ? undefined : period,
        ),
      );
    };
    for (const round of data.rounds) {
      for (const m of round.matches) add(m, "d-" + year + "-" + round.number);
    }
    for (const m of data.cupMatches ?? []) {
      if (/^[a-z0-9-]+$/.test(m.key)) {
        add(m, year + "-" + m.key, m.competition);
      }
    }
  } else {
    const $ = load(body);
    $(".nli-web-calendar details").each((_, el) => {
      const summary = $(el).find("summary").text().match(/^(\d+).*?(20\d\d)/);
      if (!summary) return;
      $(el).find("li.nli-web-molossi").each((_, row) => {
        const item = $(row),
          teams = item.children("span"),
          strong = item.find("strong");
        const time = item.find("small").text().trim();
        const year = Number(summary[2]),
          season = year - (Number(time.slice(3, 5)) < 7 ? 1 : 0);
        const score = strong.clone().children().remove().end().text().trim();
        const live = item.hasClass("nli-match-live") ||
          strong.hasClass("nli-match-live") ||
          item.attr("data-nli-live") === "1";
        matches.push(
          fixture(
            "d-" + season + "-" + summary[1],
            italyTime(year, time),
            teams.first().text().trim(),
            teams.last().text().trim(),
            score,
            live,
            item.attr("data-nli-confirmed-score") === "1" ||
              strong.hasClass("nli-match-final"),
            observed,
          ),
        );
      });
    });
  }
  if (
    !matches.length || new Set(matches.map((m) => m.id)).size !== matches.length
  ) throw Error("Invalid calendar");
  return matches;
}

export function stream(body: string) {
  const data = JSON.parse(body);
  if (typeof data.live !== "boolean" || data.available === false) {
    throw Error("No stream status");
  }
  if (
    !data.live ||
    /inactive|scheduled|finished|ended|offline/i.test(data.status ?? "")
  ) return null;
  if (
    !/^[\w-]{11}$/.test(data.videoId) || typeof data.title !== "string" ||
    data.title.trim().length < 2
  ) {
    throw Error("Invalid broadcast");
  }
  const started = Date.parse(data.startedAt || data.scheduledAt);
  return {
    url: "https://www.youtube.com/watch?v=" + data.videoId,
    title: data.title.trim().slice(0, 500),
    published_at: Number.isFinite(started)
      ? new Date(started).toISOString()
      : null,
  };
}

export function standings(body: string) {
  type Row = {
    season: number;
    position: number;
    team: string;
    played: number;
    won: number;
    drawn: number;
    lost: number;
    difference: number;
    points: number;
  };
  const rows: Row[] = [];
  if (body.trimStart().startsWith("{")) {
    const data = JSON.parse(body);
    if (data.stale) throw Error("Stale standings");
    for (const r of data.rows) {
      rows.push({
        season: seasonYear(data.season),
        position: rows.length + 1,
        team: r.name,
        played: r.played,
        won: r.won,
        drawn: r.drawn,
        lost: r.lost,
        difference: r.goalsFor - r.goalsAgainst,
        points: r.points,
      });
    }
  } else {
    const $ = load(body),
      season = seasonYear($(".nli-standings__season").first().text().trim());
    $(".nli-standings__table tbody tr").each((_, r) => {
      const c = $(r).children().map((_, v) => $(v).text().trim()).get();
      rows.push({
        season,
        position: +c[0],
        team: c[1],
        played: +c[2],
        won: +c[3],
        drawn: +c[4],
        lost: +c[5],
        difference: Number(c[6].replace("−", "-")),
        points: +c[7],
      });
    });
  }
  if (
    !rows.some((r) => r.team === club) ||
    new Set(rows.map((r) => r.team)).size !== rows.length ||
    rows.some((r) =>
      !r.team ||
      ![r.played, r.points, r.difference, r.position, r.won, r.drawn, r.lost]
        .every(Number.isInteger) ||
      r.won + r.drawn + r.lost !== r.played
    )
  ) throw Error("Invalid standings");
  return rows;
}

export function roster(body: string) {
  const $ = load(body),
    season = seasonYear(
      $(".nli-roster-hero h1").text().match(/20\d{2}/)?.[0] ?? "",
    );
  const players = $("article.nli-roster-card[id^=calciatore-]").map((_, r) => ({
    season,
    name: $(r).find("h3").text().trim(),
    role: $(r).find(".nli-roster-role").text().trim(),
  })).get().filter((p) => p.name && p.role);
  if (players.length < 11) throw Error("Incomplete roster");
  // The season roster lags the match reports for rounds 15 and 16.
  // Keep the original UUID if the same name is later published in the roster.
  if (season === 2026) {
    players.unshift(
      { season, name: "Luca Russo", role: "Difensore" },
      { season, name: "Mattia Pretato", role: "Difensore" },
      { season, name: "Enrico Pipitone", role: "Centrocampista" },
      { season, name: "Abou Diop", role: "Attaccante" },
    );
  }
  return [...new Map(players.map((p) => [p.name, p])).values()];
}

export function media(
  xml: string,
  key: "yt" | "yt2" | "rss" | "rss2",
  now = Date.now(),
) {
  const video = key === "yt" || key === "yt2", $ = load(xml, { xml: true });
  const feed = $(video ? "feed > entry" : "rss > channel > item");
  if (!feed.length) throw Error("Empty feed");
  const rows = [];
  for (const node of feed.toArray()) {
    const item = $(node),
      field = (name: string) => item.children(name).first().text().trim();
    const title = load(field("title"), null, false).text().trim();
    const date = Date.parse(field(video ? "published" : "pubDate"));
    if (
      !Number.isFinite(date) || date > now + 300000 ||
      now - date > 30 * 86400000 || title.length < 2 || title.length > 500
    ) continue;
    const kind = /highlights?|sintesi|gol della/i.test(title)
      ? "highlights"
      : /conferenz|sala stampa/i.test(title)
      ? "conferenza"
      : /intervist|ai microfoni|post[ -]?gara/i.test(title)
      ? "intervista"
      : video
      ? "video"
      : "articolo";
    if (
      !video &&
      !/nocerin|moloss|rossoner|serie d|girone h/i.test(
        title + " " + item.children("category").text(),
      )
    ) continue;
    const id = field("yt\\:videoId");
    if (
      video &&
      (!/^[\w-]{11}$/.test(id) ||
        field("yt\\:channelId") !==
          new URL(sources[key]).searchParams.get("channel_id"))
    ) continue;
    let url: URL;
    try {
      url = new URL(
        video ? "https://www.youtube.com/watch?v=" + id : field("link"),
      );
    } catch {
      continue;
    }
    if (
      url.origin !== new URL(sources[key]).origin || url.username ||
      url.password
    ) continue;
    url.hash = "";
    for (const k of [...url.searchParams.keys()]) {
      if (/^(utm_|fbclid|gclid)/i.test(k)) url.searchParams.delete(k);
    }
    rows.push({
      url: url.href,
      kind,
      title,
      source: video
        ? (key === "yt2"
          ? "YouTube · ForzaNocerina"
          : "YouTube · Nocerina Live")
        : key === "rss"
        ? "NocerinaLive"
        : "ForzaNocerina",
      published_at: new Date(date).toISOString(),
    });
  }
  return [...new Map(rows.map((r) => [r.url, r])).values()];
}
