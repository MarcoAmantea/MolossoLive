// Public channel linked from ForzaNocerina.it. Never use a title, an upload
// date, or the "live" URL alone as evidence that a broadcast is on air.
export const forzaChannel = "UCYCgoqZUMXUGLTb38tpvyUA";
const base = "https://www.youtube.com/channel/" + forzaChannel;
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
function item(id: unknown, title: unknown) {
  if (
    typeof id !== "string" || !/^[\w-]{11}$/.test(id) ||
    typeof title !== "string"
  ) return null;
  if (
    !/radio[\s-]*cronac|cronaca audio|diretta audio|nocerina\s*(?:[–—-]|\bvs\b)\s*\w|[\wÀ-ÿ']\s*(?:[–—-]|\bvs\b)\s*nocerina\b/i
      .test(title) ||
    /conferenza|intervista|highlights|replica|integrale|sintesi|post[- ]?(?:gara|partita)|calciomercato/i
      .test(title)
  ) return null;
  return {
    url: "https://www.youtube.com/watch?v=" + id,
    title: title.trim().slice(0, 500),
  };
}

export function readForza(body: string) {
  const player = body.match(
    /(?:var\s+)?ytInitialPlayerResponse\s*=\s*(\{.+?\});\s*(?:<\/script>|var\s)/s,
  );
  if (player) {
    const data = JSON.parse(player[1]);
    const v = data.videoDetails;
    const live = data.microformat?.playerMicroformatRenderer
      ?.liveBroadcastDetails;
    if (
      v?.channelId !== forzaChannel ||
      data.playabilityStatus?.status !== "OK" ||
      live?.endTimestamp || live?.isLiveNow === false ||
      !(v.isLive === true || live?.isLiveNow === true)
    ) return null;
    return item(v.videoId, v.title);
  }
  const raw = body.match(
    /(?:var\s+)?ytInitialData\s*=\s*(\{.+?\});\s*<\/script>/s,
  );
  if (!raw) throw Error("Channel data unavailable");
  const data = JSON.parse(raw[1]);
  if (data.metadata?.channelMetadataRenderer?.externalId !== forzaChannel) {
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
      const broadcast = item(lockup?.contentId ?? video?.videoId, title);
      if (broadcast) return broadcast;
    }
    return null;
  }
  throw Error("No streams tab");
}

export async function fetchForza(
  http: (url: string, init?: RequestInit) => Promise<Response>,
) {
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
      return readForza(html);
    } catch {
      /* Try the live player if the public channel list could not be read. */
    }
  }
  throw Error("ForzaNocerina unavailable");
}
