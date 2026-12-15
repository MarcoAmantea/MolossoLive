import { load } from "npm:cheerio@1.2.0/slim";

type Game = {
  id: string;
  kickoff: string;
  home: string;
  away: string;
  status: string;
  home_score: number | null;
  away_score: number | null;
};
type Entry = {
  link: string;
  date: string;
  modified?: string;
  content: { rendered: string };
};
type Side = "home" | "away";
type Event = {
  kind: "goal" | "sub" | "yellow" | "red";
  player: string;
  out?: string;
  side?: Side;
  minute: number | null;
  added?: number;
  source: string;
};
const rome = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Europe/Rome",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
const day = (g: Game) => rome.format(new Date(g.kickoff));
const key = (s: string) =>
  s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(
    /[^a-z0-9]/g,
    "",
  );
const aliases: Record<string, string[]> = {
  virtusfrancavilla: ["vfrancavilla"],
  fidelisandria: ["andria"],
  realnormanna: ["rnormanna", "realaversa", "raversa", "puteolirealnormanna"],
  ischiaisolaverde: ["ischia", "ischiaisolaverde"],
  realforio: ["rforio"],
};
function same(raw: string, name: string) {
  const k = key(name), v = key(raw);
  return v === k || !!aliases[k]?.includes(v);
}
function team(g: Game, raw: string): Side | undefined {
  const k = key(raw);
  if (!k) return;
  if (same(k, g.home)) return "home";
  if (same(k, g.away)) return "away";
  const h = key(g.home).startsWith(k), a = key(g.away).startsWith(k);
  if (h !== a) return h ? "home" : "away";
}
function clean(s: string) {
  return s.replace(/[\u200b\uFEFF]/g, "").replace(/[’′°´]/g, "'").replace(
    /[–—]/g,
    "-",
  ).replace(/\s+/g, " ").trim();
}
function lines(html: string) {
  const $ = load(
    html.replace(/(<\/strong>)\s*<br\s*\/?>/gi, "$1 ").replace(
      /<br\s*\/?>|<\/(?:p|li|h\d|div)>/gi,
      "$&\n",
    ),
  );
  $("style,script,iframe").remove();
  return $.root().text().split(/\n|●/).map(clean).filter(Boolean);
}
const name = String
  .raw`[A-ZÀ-Þ][\p{L}'-]*(?:\s+(?:di |de )?[A-ZÀ-Þ][\p{L}'-]*){0,2}`;
const person = new RegExp("^(" + name + ")", "u");
const minute =
  /^(\d{1,3})(?:\s*'?\s*\+\s*(\d{1,2})'?|\s*')\s*(?:([ps])\.?\s*t\.?\s+)?/i;
function when(raw: string, half = false) {
  const m = raw.match(minute);
  if (!m) return;
  const n = Number(m[1]), extra = Number(m[2] || 0);
  if (!n || n > 130 || extra > 20) return;
  const second = m[3] ? m[3].toLowerCase() === "s" : half;
  const value = n + (second ? 45 : 0);
  if (value > 130) return;
  return { minute: value, added: extra, rest: raw.slice(m[0].length).trim() };
}
function goalList(text: string, g: Game, source: string) {
  const events: Event[] = [];
  let h = 0, a = 0;
  for (const item of text.split(/[,;]\s*/)) {
    const at = when(item.trim());
    if (!at) continue;
    const { minute, added, rest } = at;
    const player = rest.replace(/^(?:aut\.|rig\.)\s*/i, "").match(person)?.[1];
    if (!player) continue;
    const pair = rest.match(/\((\d+)\s*-\s*(\d+)\)/);
    const code = rest.match(/\(([A-Za-z. ]{1,8})\)/)?.[1];
    let side = code ? team(g, code) : undefined;
    if (pair) {
      const nextH = Number(pair[1]), nextA = Number(pair[2]);
      if (nextH === h + 1 && nextA === a) side = "home";
      if (nextA === a + 1 && nextH === h) side = "away";
      h = nextH;
      a = nextA;
    }
    if (!side && (g.home_score === 0) !== (g.away_score === 0)) {
      side = g.home_score ? "home" : "away";
    }
    const note = /\baut\./i.test(rest)
      ? " (aut.)"
      : /rigore|rig\./i.test(rest)
      ? " (rig.)"
      : "";
    events.push({
      kind: "goal",
      player: player + note,
      side,
      minute,
      added,
      source,
    });
  }
  return events;
}

// Store discrete facts only. Never copy article text or link to a third-party host.
export function readCommentary(g: Game, posts: Entry[], checked: string) {
  if (
    g.status === "scheduled" || g.home_score == null || g.away_score == null
  ) return null;
  const date = day(g);
  let goals: Event[] = [], events: Event[] = [];
  const explicitGoals: Event[] = [];
  let phase: "first" | "break" | "second" | "end" | undefined;
  let clock: { minute: number; added: number } | undefined;
  const people = new Map<string, Side | null>();
  function remember(player: string, side: Side) {
    const k = key(player);
    people.set(k, people.has(k) && people.get(k) !== side ? null : side);
  }
  const texts: { source: string; rows: string[] }[] = [];
  const total = g.home_score + g.away_score;
  // A full single-match report is stronger than the multi-game roundup.
  let priority = 0;
  function accept(list: Event[], rank = 1) {
    if (
      !list.length || list.length > total || list.length < goals.length ||
      (list.length === goals.length && rank <= priority)
    ) return;
    if (
      list.filter((e) => e.side === "home").length > g.home_score! ||
      list.filter((e) => e.side === "away").length > g.away_score!
    ) return;
    goals = list;
    priority = rank;
  }
  let haveSheet = false;
  for (const post of posts) {
    const source = post?.link;
    if (
      !source ||
      !/^https:\/\/(?:www\.nocerinalive\.it|calciowebpuglia\.it)\//.test(
        source,
      ) ||
      post.date?.slice(0, 10) !== date ||
      typeof post.content?.rendered !== "string" ||
      /pagelle|pronostici|probabili-formazioni|radiocronaca|highlights|conferenza-stampa/i
        .test(source)
    ) continue;
    if (
      !/nocerina/i.test(source.split(".it/")[1] ?? "") &&
      !/nocerina/i.test(post.content.rendered)
    ) continue;
    const rows = lines(post.content.rendered);
    // The round roundup includes other fixtures. Require the exact pair, order and score.
    for (const row of rows) {
      const match = row.match(
        /^([A-Za-zÀ-ÿ.' ]+?)\s*-\s*([A-Za-zÀ-ÿ.' ]+?)\s+(\d+)\s*-\s*(\d+)\s*\[([^\]]+)\]/,
      );
      if (!match || !same(match[1], g.home) || !same(match[2], g.away)) {
        continue;
      }
      if (+match[3] === g.home_score && +match[4] === g.away_score) {
        accept(goalList(match[5], g, source));
      }
    }
    const slug = key(source.split("/").filter(Boolean).pop() ?? "");
    const opponent = g.home === "Nocerina" ? g.away : g.home;
    const names = [key(opponent), ...(aliases[key(opponent)] ?? [])];
    const linked = names.some((n) =>
      slug.includes(g.home === "Nocerina" ? "nocerina" + n : n + "nocerina")
    );
    const sheet = rows.flatMap((row) =>
      row.split(
        /\s+(?=(?:NOCERINA|[A-ZÀ-Þ][A-ZÀ-Þ' ]{2,24})\s*(?:\([\d-]+\))?\s*[:\-])/,
      )
    );
    const sections = sheet.flatMap((line) => {
      const match = line.match(
        /^([\p{L}.' ]{3,32}?)\s*(?:\([\d -]+\))?\s*[:\-]\s*(.+)$/u,
      );
      if (!match || match[2].split(",").length < 6) return [];
      const side = same(match[1], g.home)
        ? "home"
        : same(match[1], g.away)
        ? "away"
        : undefined;
      return side ? [{ side: side as Side, body: match[2] }] : [];
    });
    const paired = sections.some((x) => x.side === "home") &&
      sections.some((x) => x.side === "away");
    if (!linked && !paired) continue;
    if (
      source.startsWith("https://calciowebpuglia.it/") && (!paired || haveSheet)
    ) continue;
    if (paired) haveSheet = true;
    if (
      key(opponent) === "francavilla" &&
      /virtusfrancavilla|vfrancavilla/.test(slug)
    ) continue;
    if (/girone-h-i-risultati|altri-campi|giornata-del-girone/.test(source)) {
      continue;
    }
    texts.push({ source, rows });
    for (const { side, body } of sections) {
      const squad = body.split(
        /a disp|panchina|all(?:enatore)?[.:]|marcatori|arbitro|reti:/i,
      )[0];
      for (const token of squad.split(/[,;]/)) {
        const part = token.trim(),
          out = part.replace(/^[A-Z]\.\s*/, "").match(person)?.[1];
        if (!out) continue;
        remember(out, side);
        const change = part.match(/\((?:dal\s+)?([0-9].*?)\)/i);
        const time = change && when(change[1]);
        const player = time?.rest.match(person)?.[1];
        if (player && time) {
          remember(player, side);
          events.push({
            kind: "sub",
            player,
            out,
            minute: time.minute,
            added: time.added,
            side,
            source,
          });
        }
      }
    }
  }
  for (const { source, rows } of texts) {
    let half = false, relative = false;
    // Some live blogs put the second half first and the most recent minute at the top.
    const marker = (line: string) =>
      /^(?:primo tempo|secondo tempo|ripresa)\s*[:\-]?$/i.test(line);
    const split = rows.findIndex(marker);
    const ordered = split === -1 ? rows : rows.slice(0, split);
    if (split !== -1) {
      for (const second of [false, true]) {
        const idx = rows.findIndex((line) =>
          marker(line) && /^primo/i.test(line) !== second
        );
        if (idx < 0) continue;
        let end = idx + 1;
        while (end < rows.length && !marker(rows[end])) end++;
        const segment = rows.slice(idx + 1, end);
        const minutes = segment.map((l) =>
          when(l.replace(/^[^\p{L}\d]+/u, ""))?.minute
        ).filter((n): n is number => !!n);
        if (minutes.length > 1 && minutes[0] > minutes[minutes.length - 1]) {
          segment.reverse();
        }
        ordered.push(rows[idx], ...segment);
      }
    }
    for (const row of ordered) {
      const recap = row.match(/(?:^|\s)(?:marcatori|reti)\s*[:-]\s*(.+)/i);
      if (recap) {
        accept(
          goalList(recap[1].split(/arbitro|ammoniti|espulsi/i)[0], g, source),
          source.includes("nocerinalive.it/") ? 2 : 1,
        );
      }
      for (
        const match of row.matchAll(
          /(?:^|note\s*[:\-]\s*|\.\s+)(ammoniti|espulsi)(?:\s*[:\-]\s*|\s+)([^.:;]+)/gi,
        )
      ) {
        for (const piece of match[2].split(/,\s*|\s+e\s+/)) {
          const cardTime = when(piece.trim());
          if (cardTime) {
            const player = cardTime.rest.match(person)?.[1];
            if (player) {
              events.push({
                kind: /espuls/i.test(match[1]) ? "red" : "yellow",
                player,
                minute: cardTime.minute,
                added: cardTime.added,
                side: team(g, cardTime.rest.match(/\(([^)]+)\)/)?.[1] ?? "") ??
                  people.get(key(player)) ?? undefined,
                source,
              });
            }
            continue;
          }
          const player = piece.trim().match(person)?.[1];
          if (
            !player || player.length < 2 ||
            (/^[A-ZÀ-Þ ]+$/.test(player) && player.includes(" ")) ||
            /^(?:Nessuno|Recupero|Marcatori|Espulsi|Sostituzioni)$/i.test(
              player,
            )
          ) continue;
          const side = team(g, piece.match(/\(([^)]+)\)/)?.[1] ?? "") ??
            people.get(key(player)) ?? undefined;
          if (
            !side && !piece.includes("(") &&
            !/^\s*(ammoniti|espulsi)\s*:/i.test(row)
          ) continue;
          events.push({
            kind: /espuls/i.test(match[1]) ? "red" : "yellow",
            player,
            side,
            minute: null,
            source,
          });
        }
      }
      if (
        !/live|diretta-testuale|cronaca-in-diretta/i.test(
          source.split(".it/")[1] ?? "",
        )
      ) continue;
      if (/^(?:⏸\s*)?intervallo\b/i.test(row)) {
        phase = "break";
        continue;
      }
      if (marker(row) && /^(secondo tempo|ripresa)\b/i.test(row)) {
        half = true;
        relative = true;
        phase = "second";
        continue;
      }
      if (marker(row) && /^primo tempo\b/i.test(row)) {
        phase = "first";
        continue;
      }
      const raw = row.replace(/^[^\p{L}\d]+/u, "");
      if (
        half && /^(?:4[6-9]|[5-9]\d)'/.test(raw) &&
        (!clock || clock.minute <= 46 || phase === "break")
      ) relative = false;
      const at = when(raw, relative);
      if (!at) continue;
      const { minute, added, rest } = at;
      const text = rest.replace(/^\|[^|]*?\d+\s*-\s*\d+\s*/, "");
      const interval =
        /(termina|fine|finisce|chiude).*primo tempo|si va (?:all'intervallo|negli spogliatoi)/i
          .test(text);
      if (interval) {
        phase = "break";
        continue;
      }
      if (
        /(?:termina|finisce).*(?:gara|incontro|partita)|triplice fischio/i.test(
          text,
        )
      ) {
        phase = "end";
        continue;
      }
      phase = half || minute > 46 ||
          /inizia (?:il secondo tempo|la ripresa)/i.test(text)
        ? "second"
        : "first";
      clock = { minute, added };
      const score = text.match(
        /(?:^|\s)(?:gol (?:di|del(?:la)? [\p{L} ]+ di)|rete di|segna)\s+/iu,
      );
      if (
        score &&
        !/annullat|sfiora|mancat|nega|evita|rischia|quasi|occasion/i.test(text)
      ) {
        const player = text.slice((score.index ?? 0) + score[0].length).match(
          person,
        )?.[1];
        if (player) {
          explicitGoals.push({
            kind: "goal",
            player,
            side: people.get(key(player)) ?? undefined,
            minute,
            added,
            source,
          });
        }
      }
      const card = text.match(
        /(?:ammonit[oa]|espuls[oa]|(?:giallo|rosso) per)\s+(?:nuovamente\s+|ancora\s+)?/i,
      );
      if (card) {
        const idx = card.index ?? 0;
        const before = text.slice(0, idx).replace(/\s+(?:viene|è)\s*$/i, "")
          .trim();
        const after = text.slice(idx + card[0].length);
        const player = after.match(person)?.[1] ?? before.match(person)?.[1];
        if (player) {
          const side = team(g, after.match(/\(([^)]+)\)/)?.[1] ?? "") ??
            people.get(key(player)) ?? undefined;
          const kind =
            /espuls|rosso|doppia ammonizione|secondo giallo/i.test(text)
              ? "red"
              : "yellow";
          events.push({ kind, player, side, minute, added, source });
        }
      }
      const sub = text.match(/sostitui?sce\s+(.+)/i);
      if (sub) {
        const prefix = text.slice(0, sub.index).toLowerCase();
        const side: Side | undefined =
          prefix.trimEnd().endsWith(g.home.toLowerCase())
            ? "home"
            : prefix.trimEnd().endsWith(g.away.toLowerCase())
            ? "away"
            : undefined;
        const swaps = sub[1].split(/[.;]/)[0].split(
          /\s+e\s+(?=[^,;]+?\s+con\s+)/,
        );
        const pairs = (sub[1].match(/\s+con\s+/g) ?? []).length === 1
          ? [sub[1]]
          : swaps;
        for (const pair of pairs) {
          const [offs, ons] = pair.split(/\s+con\s+/);
          if (!ons) continue;
          const outgoing = offs.split(/\s+e\s+/),
            incoming = ons.split(/\s+e\s+/);
          for (const [i, item] of outgoing.entries()) {
            const out = item.trim().match(person)?.[1],
              player = incoming[i]?.trim().match(person)?.[1];
            if (out && player) {
              events.push({
                kind: "sub",
                player,
                out,
                minute,
                added,
                source,
                side: side ?? people.get(key(out)) ?? undefined,
              });
            }
          }
        }
      }
      const swap = text.replace(/^Entra/, "entra").replace(/^Esce/, "esce")
        .match(
          new RegExp(
            "(entra|esce) (" + name + ")[, ]+(?:al posto di|per|esce|entra) (" +
              name + ")",
            "u",
          ),
        );
      if (swap) {
        const [out, player] = swap[1] === "entra"
          ? [swap[3], swap[2]]
          : [swap[2], swap[3]];
        events.push({
          kind: "sub",
          player,
          out,
          minute,
          added,
          side: people.get(key(out)) ?? undefined,
          source,
        });
      }
    }
  }
  if (!goals.length) accept(explicitGoals);
  // A clean sheet also disambiguates a scorer when there is no lineup yet.
  if ((g.home_score === 0) !== (g.away_score === 0)) {
    for (const goal of goals) goal.side ??= g.home_score ? "home" : "away";
  }
  for (const event of events) {
    if (event.kind === "sub" && event.side) remember(event.player, event.side);
  }
  // Prefer timed reports over the undated card summary. Never infer a player from the score.
  const unique = new Map<string, Event>();
  for (const e of [...goals, ...events]) {
    if (e.player.length > 55 || !e.player.trim()) continue;
    if (!e.side && e.kind !== "goal") {
      e.side = people.get(key(e.player)) ?? undefined;
    }
    const k = e.kind + ":" + key(e.player) +
      (e.kind === "goal" ? ":" + e.minute + ":" + e.added : "");
    const previous = unique.get(k);
    if (e.kind === "red" && !e.side) {
      e.side = unique.get("yellow:" + key(e.player))?.side;
    }
    if (!previous || (!previous.minute && e.minute)) unique.set(k, e);
  }
  events = [...unique.values()].sort((a, b) =>
    (b.minute ?? -1) - (a.minute ?? -1) || (b.added ?? 0) - (a.added ?? 0)
  ).slice(0, 100);
  if (!events.length && !phase && !clock) return null;
  return {
    status: g.status,
    home: g.home_score,
    away: g.away_score,
    checked,
    phase,
    ...clock,
    events,
  };
}

export async function collectCommentary(
  g: Game,
  checked: string,
  http: (url: string, init?: RequestInit) => Promise<Response>,
) {
  const age = Date.parse(checked) - Date.parse(g.kickoff);
  if (g.status === "scheduled" || age < -15 * 60000 || age > 5 * 3600000) {
    return;
  }
  const date = day(g);
  const hosts = ["https://www.nocerinalive.it", "https://calciowebpuglia.it"];
  const results = await Promise.allSettled(hosts.map(async (host) => {
    const term = host === hosts[0] ? "" : "&search=nocerina";
    const url = host + "/wp-json/wp/v2/posts?after=" + date +
      "T00:00:00&before=" + date +
      "T23:59:59&per_page=50&_fields=link,date,content,modified" + term;
    const response = await http(url, {
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(7000),
    });
    if (!response.ok) throw Error("Unavailable");
    const raw = await response.text();
    if (raw.length > 3000000) throw Error("Response too large");
    const entries: Entry[] = JSON.parse(raw);
    if (!Array.isArray(entries)) throw Error("Invalid posts");
    return entries.filter((p) => p?.link?.startsWith(host + "/"));
  }));
  if (results.every((r) => r.status === "rejected")) {
    throw Error("No commentary service");
  }
  // If the main publication is unreachable, keep the last live snapshot.
  if (results[0].status === "rejected" && g.status === "live") {
    throw Error("Commentary temporarily unavailable");
  }
  const posts = results.flatMap((r) => r.status === "fulfilled" ? r.value : []);
  return readCommentary(g, posts, checked);
}
