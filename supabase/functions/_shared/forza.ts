// Public channel linked from ForzaNocerina.it. Never use a title, an upload
// date, or the "live" URL alone as evidence that a broadcast is on air.
export const forzaChannel = "UCYCgoqZUMXUGLTb38tpvyUA";
export const nocerinaChannel = "UCnQGBCOWu-Zk9QLcgrElTlA";
type Channel = typeof forzaChannel | typeof nocerinaChannel;
const day = new Intl.DateTimeFormat("it-IT", { timeZone: "Europe/Rome" });

export function radioWindow(
  game: { kickoff: string; status: string },
  now: number,
) {
  const kickoff = Date.parse(game.kickoff);
  return game.status !== "finished" && Number.isFinite(kickoff) &&
    day.format(kickoff) === day.format(now) && now >= kickoff - 90 * 60000 &&
    now < kickoff + 4 * 3600000;
}
export function matchBroadcast(title: string, opponent?: string) {
  if (
    /conferenza|intervista|highlights|replica|integrale|sintesi|post[- ]?(?:gara|partita|match)|calciomercato|juniores|under\s?\d|primavera|pre[- ]?match|sala stampa/i
      .test(title)
  ) return false;
  const named =
    /\bnocerina\s*(?:[–—-]|\bvs\b)\s*[\p{L}]|[\p{L}']\s*(?:[–—-]|\bvs\b)\s*nocerina\b/iu
      .test(title);
  if (!named) {
    return /radio[\s-]*cronac|cronaca audio|diretta audio|diretta studio stadio/i
      .test(title);
  }
  if (!opponent) return true;
  const normalize = (text: string) =>
    text.normalize("NFD").toLowerCase().replace(/[\u0300-\u036f]/g, "").replace(
      /[^a-z0-9]/g,
      "",
    );
  const team = normalize(opponent), label = normalize(title);
  if (team === "francavilla" && /virtusfrancavilla|vfrancavilla/.test(label)) {
    return false;
  }
  const names: Record<string, string[]> = {
    realnormanna: ["rnormanna", "realaversa", "raversa", "aversa"],
    virtusfrancavilla: ["vfrancavilla"],
    ischiaisolaverde: ["ischia"],
    fidelisandria: ["andria"],
    realforio: ["forio"],
  };
  return [team, ...(names[team] ?? [])].some((n) => label.includes(n));
}
type Mode = "match" | "studio";
// Only classify after verifying a live badge from the exact channel.
function studioBroadcast(title: string) {
  if (
    title.trim().length < 2 ||
    /radio[\s-]*cronac|telecronac|cronaca audio|diretta (?:audio|studio stadio)|\b(?:replica|highlights|integrale|sintesi)\b/i
      .test(title)
  ) return false;
  return /opinioni|dibattito|trasmissione|puntata|approfondimento|salotto|talk show|commenti|analisi|conferenza|intervista|calciomercato|(?:post|pre)[- ]?(?:gara|partita|match)|sala stampa/i
    .test(title) ||
    (!matchBroadcast(title) &&
      !/diretta (?:tv|video)|partita in diretta/i.test(title));
}

function item(
  id: unknown,
  title: unknown,
  opponent: string | undefined,
  mode: Mode,
) {
  if (
    typeof id !== "string" || !/^[\w-]{11}$/.test(id) ||
    typeof title !== "string" ||
    !(mode === "studio"
      ? studioBroadcast(title)
      : matchBroadcast(title, opponent))
  ) return null;
  return {
    url: "https://www.youtube.com/watch?v=" + id,
    title: title.trim().slice(0, 500),
  };
}

export function readChannel(
  body: string,
  channel: Channel,
  opponent?: string,
  mode: Mode = "match",
) {
  const player = body.match(
    /(?:var\s+)?ytInitialPlayerResponse\s*=\s*(\{.+?\});\s*(?:<\/script>|var\s)/s,
  );
  if (player) {
    const data = JSON.parse(player[1]);
    const v = data.videoDetails;
    const live = data.microformat?.playerMicroformatRenderer
      ?.liveBroadcastDetails;
    if (
      v?.channelId !== channel ||
      data.playabilityStatus?.status !== "OK" ||
      live?.endTimestamp || live?.isLiveNow === false ||
      !(v.isLive === true || live?.isLiveNow === true)
    ) return null;
    return item(v.videoId, v.title, opponent, mode);
  }
  const raw = body.match(
    /(?:var\s+)?ytInitialData\s*=\s*(\{.+?\});\s*<\/script>/s,
  );
  if (!raw) throw Error("Channel data unavailable");
  const data = JSON.parse(raw[1]);
  if (data.metadata?.channelMetadataRenderer?.externalId !== channel) {
    throw Error("Unknown channel");
  }
  const tabs = data.contents?.twoColumnBrowseResultsRenderer?.tabs ?? [];
  for (const entry of tabs) {
    const tab = entry.tabRenderer;
    if (
      !tab?.selected ||
      !tab.endpoint?.commandMetadata?.webCommandMetadata?.url?.endsWith(
        "/streams",
      )
    ) continue;
    const grid = tab.content?.richGridRenderer?.contents;
    if (!Array.isArray(grid)) throw Error("Unknown channel layout");
    for (const row of grid) {
      const content = row.richItemRenderer?.content;
      const lockup = content?.lockupViewModel, video = content?.videoRenderer;
      const overlays = lockup?.contentImage?.thumbnailViewModel?.overlays ??
        video?.thumbnailOverlays ?? [];
      const badges = JSON.stringify([overlays, video?.badges]);
      if (
        !/"(?:style|badgeStyle)":"(?:LIVE|BADGE_STYLE_TYPE_LIVE_NOW|THUMBNAIL_OVERLAY_BADGE_STYLE_LIVE(?:_NOW)?)"/
          .test(badges)
      ) continue;
      const title = lockup?.metadata?.lockupMetadataViewModel?.title?.content ??
        video?.title?.runs?.[0]?.text;
      const broadcast = item(
        lockup?.contentId ?? video?.videoId,
        title,
        opponent,
        mode,
      );
      if (broadcast) return broadcast;
    }
    return null;
  }
  throw Error("No streams tab");
}

export const readForza = (body: string) => readChannel(body, forzaChannel);

export async function fetchChannel(
  channel: Channel,
  http: (url: string, init?: RequestInit) => Promise<Response>,
  opponent?: string,
  mode: Mode = "match",
) {
  const base = "https://www.youtube.com/channel/" + channel;
  for (const suffix of ["/streams", "/live"]) {
    try {
      const response = await http(base + suffix, {
        signal: AbortSignal.timeout(6000),
        cache: "no-store",
      });
      if (
        !response.ok ||
        new URL(response.url || base).origin !== "https://www.youtube.com"
      ) throw Error("Channel unavailable");
      const html = await response.text();
      if (html.length > 4_000_000) throw Error("Channel size");
      return readChannel(html, channel, opponent, mode);
    } catch {
      /* Try the live player if the public channel list could not be read. */
    }
  }
  throw Error("YouTube channel unavailable");
}
export const fetchForza = (http: Parameters<typeof fetchChannel>[1]) =>
  fetchChannel(forzaChannel, http);
