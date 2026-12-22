import { load } from "npm:cheerio@1.2.0/slim";

export type Game = {
  kickoffHeld?: boolean;
  period?: "first" | "break" | "second";
  id: string;
  kickoff: string;
  home: string;
  away: string;
  status: string;
  home_score: number | null;
  away_score: number | null;
};
export type Entry = {
  link: string;
  date: string;
  modified_gmt?: string;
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
export const day = (g: Game) => rome.format(new Date(g.kickoff));
const key = (s: string) =>
  s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(
    /[^a-z0-9]/g,
    "",
  );
const aliases: Record<string, string[]> = {
  francavilla: ["fcfrancavilla","francavillainsinni","francavillas"],
  nardo: ["acnardo"],
  gravina: ["fbcgravina"],
  martina: ["martinafranca"],
  virtusfrancavilla: ["vfrancavilla"],
  fidelisandria: ["andria"],
  realnormanna: ["rnormanna", "realaversa", "raversa", "puteolirealnormanna"],
  ischiaisolaverde: ["ischia", "ischiaisolaverde"],
  realforio: ["rforio"],
};
export function same(raw: string, name: string) {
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
export function lines(html: string) {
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
// Announced minimum is distinct from an event at 45+N or 90+N.
function extraTime(text: string) {
  const words: Record<string, number> = {
    un: 1,
    uno: 1,
    due: 2,
    tre: 3,
    quattro: 4,
    cinque: 5,
    sei: 6,
    sette: 7,
    otto: 8,
    nove: 9,
    dieci: 10,
  };
  const m = text.toLowerCase().match(
    /\b(\d{1,2}|un|uno|due|tre|quattro|cinque|sei|sette|otto|nove|dieci)\s*(?:minut[oi]|min\.?|')\s*(?:di\s+)?recupero\b/,
  ) ??
    text.toLowerCase().match(
      /\brecupero\s*(?:di|:)?\s*\+?\s*(\d{1,2}|un|uno|due|tre|quattro|cinque|sei|sette|otto|nove|dieci)\b/,
    );
  if (!m) return;
  const n = words[m[1]] ?? Number(m[1]);
  if (n > 0 && n <= 20) return n;
}
export function goalList(text: string, g: Game, source: string) {
  const events: Event[] = [];
  let h = 0, a = 0;
  // A match sheet can credit several minutes to the same player.
  const items = text.split(/[,;]\s*/).flatMap((item) => {
    const times: string[] = [];
    let tail = item.trim();
    while (times.length < 10) {
      const m = tail.match(minute);
      if (!m) break;
      times.push(m[0].trim());
      tail = tail.slice(m[0].length);
      if (!/^e\s+\d/i.test(tail)) break;
      tail = tail.slice(1).trim();
    }
    return times.length > 1 && person.test(tail)
      ? times.map((t) => t + " " + tail)
      : [item];
  });
  for (const item of items) {
    // Some match sheets use "Gigliotti 30 st" rather than "30' st Gigliotti".
    const tail = item.trim().match(
      /^([\p{L} '-]+?)\s+(\d{1,2})'?\s*([ps])\.?t\.?$/iu,
    );
    const at = when(
      tail ? tail[2] + "' " + tail[3] + "t " + tail[1] : item.trim(),
    );
    if (!at) continue;
    const { minute, added, rest } = at;
    const player = rest.replace(
      /^(?:aut\.|autogol|rig\.|deviazione di|autorete di)\s*/i,
      "",
    ).match(person)?.[1];
    if (
      !player || same(player, g.home) || same(player, g.away) ||
      /da confermare|da verificare|sconosciuto|annullat/i.test(rest)
    ) continue;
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
    const note = /\baut\.|autogol|deviazione di|autorete di/i.test(rest)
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
export function readCommentary(
  g: Game,
  posts: Entry[],
  checked: string,
): Report | null {
  if (
    g.status === "scheduled" || g.home_score == null || g.away_score == null
  ) return null;
  const date = day(g);
  const twoDaysLater = new Date(Date.parse(date) + 2 * 86400000).toISOString()
    .slice(0, 10);
  let goals: Event[] = [], events: Event[] = [];
  const explicitGoals: Event[] = [];
  let phase: "first" | "break" | "second" | "end" | undefined;
  let first_added: number | undefined, second_added: number | undefined;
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
      !/^https:\/\/(?:www\.nocerinalive\.it|calciowebpuglia\.it|www\.puntosportstadio\.it)\//.test(
        source,
      ) ||
      !post.date || post.date.slice(0, 10) < date ||
      post.date.slice(0, 10) >
        (g.status === "finished" ? twoDaysLater : date) ||
      typeof post.content?.rendered !== "string" ||
      /pagelle|pronostici|probabili-formazioni|radiocronaca|highlights|conferenza-stampa/i
        .test(source)
    ) continue;
    if (
      !/nocerina/i.test(source.split(".it/")[1] ?? "") &&
      !/nocerina/i.test(post.content.rendered)
    ) continue;
    const rows = lines(post.content.rendered);
    // A delayed league recap contains several matches. Only inspect the
    // scorers immediately after the exact pair and confirmed result.
    if (/girone-h-replay|risultati-e-tabellini/i.test(source)) {
      if (!g.id.startsWith("d-")) continue;
      const round = source.match(/(\d+)(?:a|%c2%aa)-giornata/i);
      if (round && +round[1] !== +g.id.split("-").at(-1)!) continue;
      for (let i = 0; i < rows.length; i++) {
        const match = rows[i].match(
          /^([\p{L}.' ]+?)\s*-\s*([\p{L}.' ]+?)\s+(\d+)\s*-\s*(\d+)\s*(.*)$/u,
        );
        if (
          !match || !same(match[1], g.home) || !same(match[2], g.away) ||
          +match[3] !== g.home_score || +match[4] !== g.away_score
        ) continue;
        const summary = (match[5] || rows[i + 1] || "").match(
          /^(?:marcator[ei]|reti)\s*[:-]\s*(.+)/i,
        );
        if (summary) accept(goalList(summary[1], g, source), 2);
      }
      continue;
    }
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
    if (
      post.date.slice(0, 10) !== date &&
      !source.startsWith("https://www.nocerinalive.it/")
    ) continue;
    if (/girone-h-i-risultati|altri-campi|giornata-del-girone/.test(source)) {
      continue;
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
    const exactScore = rows.some((row) => {
      const score = row.match(
        /^([\p{L}.' ]+?)\s*-\s*([\p{L}.' ]+?)\s*:?\s+(\d+)\s*-\s*(\d+)$/u,
      );
      return score && same(score[1], g.home) && same(score[2], g.away) &&
        +score[3] === g.home_score && +score[4] === g.away_score;
    });
    if (!linked && !paired && !exactScore) continue;
    if (post.date.slice(0, 10) !== date && !paired) continue;
    if (
      !source.startsWith("https://www.nocerinalive.it/") && (!paired || haveSheet)
    ) continue;
    if (paired) haveSheet = true;
    if (
      key(opponent) === "francavilla" &&
      /virtusfrancavilla|vfrancavilla/.test(slug)
    ) continue;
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
    let half = false, relative = false, firstSection = false;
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
      const recap = row.match(/(?:^|\s)(?:marcator[ei]|reti)\s*[:-]\s*(.+)/i);
      if (recap) {
        accept(
          goalList(recap[1].split(/arbitro|ammoniti|espulsi/i)[0], g, source),
          source.includes("nocerinalive.it/") ? 3 : 1,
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
        !/live|^ft-|diretta-testuale|cronaca-in-diretta/i.test(
          source.split(".it/")[1] ?? "",
        )
      ) continue;
      const notice = row.replace(/^[^\p{L}\d]+/u, "").trim();
      if (
        /^(?:intervallo\b|fine (?:del )?primo tempo\b|termina il primo tempo\b|duplice fischio\b)/i
          .test(notice)
      ) {
        phase = "break";
        continue;
      }
      if (
        /^(?:triplice fischio|fine (?:della )?partita|finisce (?:la gara|la partita))\b/i
          .test(notice)
      ) {
        phase = "end";
        continue;
      }
      if (
        (marker(row) && /^(secondo tempo|ripresa)\b/i.test(row)) ||
        /^(?:inizia|al via|comincia) (?:il secondo tempo|la ripresa)/i.test(
          notice,
        )
      ) {
        half = true;
        relative = true;
        firstSection = false;
        clock = undefined;
        phase = "second";
        continue;
      }
      if (marker(row) && /^primo tempo\b/i.test(row)) {
        firstSection = true;
        phase = "first";
        continue;
      }
      const raw = row.replace(/^[^\p{L}\d]+/u, "")
        .replace(/^minuto\s+(\d{1,3}(?:\+\d+)?)\s*:\s*/i, "$1' ");
      if (
        half && /^(?:4[6-9]|[5-9]\d)'/.test(raw) &&
        (!clock || clock.minute <= 46 || phase === "break")
      ) relative = false;
      const at = when(raw, relative);
      if (!at) {
        const extra = extraTime(notice);
        if (extra && clock && clock.minute >= 43) {
          if (half || clock.minute >= 88) second_added = extra;
          else first_added = extra;
        }
        continue;
      }
      const { minute, added, rest } = at;
      const text = rest.replace(/^\|[^|]*?\d+\s*-\s*\d+\s*/, "");
      const second = half ||
        (!firstSection &&
          (minute >= 55 || (minute >= 46 && phase === "break"))) ||
        /inizia (?:il secondo tempo|la ripresa)/i.test(text);
      const extra = extraTime(text);
      if (extra) {
        if (second && minute >= 88) second_added = extra;
        else if (!second && minute >= 43) first_added = extra;
      }
      const interval =
        /(termina|fine|finisce|chiude).*primo tempo|si va (?:all'intervallo|negli spogliatoi)|duplice fischio|^intervallo\b/i
          .test(text);
      if (interval) {
        phase = "break";
      }
      if (
        /(?:termina|finisce).*(?:gara|incontro|partita)|triplice fischio/i.test(
          text,
        )
      ) {
        phase = "end";
      } else if (!interval) {
        phase = second ? "second" : "first";
      }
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
      // Common match blogs announce the team first, then the scorer.
      const lead = text.match(/^([\p{L} ']+?)\s+in vantaggio\s*:\s*(.+)$/iu) ??
        text.match(
          /^(?:pareggio|gol|raddoppio) (?:del(?:la)?|dell')\s*([\p{L} ']+?)\s*:\s*(.+)$/iu,
        );
      if (!score && lead && !/annullat|sfiora|quasi|occasion/i.test(text)) {
        const side = team(g, lead[1].replace(/\s+di nuovo$/i, ""));
        const detail = lead[2].replace(
          /^(?:dagli undici metri|su rigore|direttamente su punizione|ancora)\s+/i,
          "",
        );
        const scorer = detail.match(
          new RegExp(
            "^(" + name +
              ")\\s+(?:su |di |dopo |spiazza|batte|trasforma|segna|insacca|firma|con |vince |lanciato |mette |entra |che |la pareggia)",
            "u",
          ),
        ) ??
          detail.match(
            new RegExp(
              "(?:è |colpo di testa di |trovano il pari con |concludono l'azione con |si trova )(" +
                name + ") (?:ad? |che )",
              "u",
            ),
          ) ??
          detail.match(new RegExp("(" + name + ") di testa insacca", "u"));
        if (
          side && scorer && !same(scorer[1], g.home) && !same(scorer[1], g.away)
        ) {
          explicitGoals.push({
            kind: "goal",
            player: scorer[1] +
              (/undici metri|su rigore/i.test(text) ? " (rig.)" : ""),
            side,
            minute,
            added,
            source,
          });
        }
      }
      const card = text.match(
        /(?:ammonit[oa]|espuls[oa]|(?:ammonizione|espulsione|giallo|rosso) per)\s+(?:nuovamente\s+|ancora\s+)?/i,
      );
      if (
        card &&
        !/non (?:viene )?(?:ammonit|espuls)|rischia|revocat|annullat|chiede (?:il )?(?:rosso|giallo)/i
          .test(text)
      ) {
        const idx = card.index ?? 0;
        const before = text.slice(0, idx).replace(/\s+(?:viene|è)\s*$/i, "")
          .trim();
        const after = text.slice(idx + card[0].length);
        const player = after.match(person)?.[1] ??
          (before.match(person)?.[1] === before ? before : undefined);
        if (player && !same(player, g.home) && !same(player, g.away)) {
          const side = team(g, after.match(/\(([^)]+)\)/)?.[1] ?? "") ??
            people.get(key(player)) ?? undefined;
          const kind =
            /espuls|\brosso\b|doppia ammonizione|secondo giallo/i.test(text)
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
      const swaps = text.replace(
        /\b(Entra|Esce)\b/g,
        (verb) => verb.toLowerCase(),
      ).matchAll(
        new RegExp(
          "\\b(entra|esce) (?:il bomber )?(" + name +
            ")[, ]+(?:al posto di|per|esce|entra) (" + name + ")",
          "gu",
        ),
      );
      for (const swap of swaps) {
        const [out, player] = swap[1] === "entra"
          ? [swap[3], swap[2]]
          : [swap[2], swap[3]];
        const context = text.slice(0, swap.index);
        const club = [
          ...context.matchAll(
            /\bper (?:la |il |l')?([\p{L} ']{2,36}?)\s+(?=entra\b|esce\b|$)/giu,
          ),
        ].at(-1)?.[1];
        const side = team(g, club ?? "") ?? people.get(key(out)) ?? undefined;
        events.push({ kind: "sub", player, out, minute, added, side, source });
      }
    }
  }
  accept(explicitGoals, 0);
  for (const goal of goals) {
    const player = goal.player.split(" (")[0];
    const side = people.get(key(player));
    if (g.home_score && g.away_score && side && !goal.side) {
      goal.side = goal.player.includes("(aut.)")
        ? (side === "home" ? "away" : "home")
        : side;
    }
  }
  // A clean sheet also disambiguates a scorer when there is no lineup yet.
  if ((g.home_score === 0) !== (g.away_score === 0)) {
    for (const goal of goals) goal.side ??= g.home_score ? "home" : "away";
  }
  for (const event of events) {
    if (event.kind === "sub" && event.side) {
      remember(event.player, event.side);
      if (event.out) remember(event.out, event.side);
    }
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
    first_added,
    second_added,
    ...clock,
    events,
  };
}

// A stream often starts during warm-up. Only accept an actual kickoff
// announcement in a fresh, fixture-specific live blog.
export function blogKickoff(g: Game, posts: Entry[], now: number) {
  const start = Date.parse(g.kickoff);
  if (g.status !== "scheduled" || g.kickoffHeld || now < start || now > start + 15*60000) return;
  for (const post of posts) {
    const changed = Date.parse((post.modified_gmt ?? "") + "Z");
    if (!Number.isFinite(changed) || changed < start-60000 || changed>now+15000 ||
        post.date?.slice(0,10)!==day(g) || typeof post.content?.rendered!=="string") continue;
    const slug = post.link?.match(/^https:\/\/(?:www\.nocerinalive\.it|calciowebpuglia\.it)\/(?:\d+\/)*([^/?#]+)\/?$/i)?.[1];
    if (!slug || !/live|diretta-testuale|cronaca-in-diretta/i.test(slug) ||
        /radio|video|probabili|prepartita|risultati|giovanili|juniores|under-|primavera/i.test(slug)) continue;
    const normalized = key(slug);
    const variants = (club:string)=>[key(club),...(aliases[key(club)]??[])];
    if (!variants(g.home).some(h=>variants(g.away).some(a=>{
      const [before,after] = normalized.split(h+a);
      return /^(live|direttatestuale|cronacaindiretta)?$/.test(before) &&
        after!==undefined && (!after || /^(?:\d|live|direttatestuale|cronacaindiretta)/.test(after));
    }))) continue;
    const rows = lines(post.content.rendered);
    if (rows.some(s=>/rinviat|sospes|annullat|secondo tempo|fine primo tempo|\b(?:gol|rete|vantaggio)\b/i.test(s))) continue;
    const whistle = rows.some(s=>/^(?:(?:[01]'|minuto\s+[01])\s*[:|.-]?\s*(?:partiti|si parte|inizia la gara|inizia la partita|inizia il primo tempo)|gara iniziata|partita iniziata|l'arbitro (?:ha fischiato|fischia) l'inizio)(?:[!.]|$)/i.test(s));
    if (whistle) return {status:"live" as const,period:"first" as const,home_score:0,away_score:0,goals:[]};
  }
}

export async function collectCommentary(
  g: Game,
  checked: string,
  http: (url: string, init?: RequestInit) => Promise<Response>,
  historical = false,
  prefetched?: Entry[],
) {
  const age = Date.parse(checked) - Date.parse(g.kickoff);
  if (
    g.status === "scheduled" || age < -15 * 60000 ||
    (!historical && age > (g.status === "finished" ? 72 : 5) * 3600000)
  ) {
    return;
  }
  const posts = prefetched ?? await commentaryPosts(g,checked,http);
  return readCommentary(g, posts, checked);
}
export async function commentaryPosts(
  g: Game, checked: string, http: (url: string, init?: RequestInit) => Promise<Response>,
) {
  const date = day(g);
  const until =
    g.status === "finished" && day({ ...g, kickoff: checked }) > date
      ? new Date(Date.parse(date) + 2 * 86400000).toISOString().slice(0, 10)
      : date;
  const hosts = ["https://www.nocerinalive.it", "https://calciowebpuglia.it"];
  const age = Date.parse(checked) - Date.parse(g.kickoff);
  if (g.id.startsWith("d-") && (g.status==="finished" || age<0 ||
      Math.floor(age/1000)%90<15 || (g.home_score??0)+(g.away_score??0)>0 && Math.floor(age/1000)%60<10)) {
    hosts.push("https://www.puntosportstadio.it");
  }
  const results = await Promise.allSettled(hosts.map(async (host) => {
    const term = host === hosts[0] ? "" : "&search=nocerina";
    const route = host === hosts[2] ? "/?rest_route=/wp/v2/posts&after=" : "/wp-json/wp/v2/posts?after=";
    const url = host + route + date +
      "T00:00:00&before=" + (host === hosts[0] ? until : date) +
      "T23:59:59&per_page=50&_fields=link,date,content,modified,modified_gmt" + term;
    const response = await http(url, {
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(g.status === "finished" ? 7000 : 2600),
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
  return results.flatMap((r) => r.status === "fulfilled" ? r.value : []);
}
/** Cover the entire first idle polling interval, even when it starts at :04. */
export function dueForReport(g: Game, checked: string) {
  const age = Date.parse(checked) - Date.parse(g.kickoff);
  if (g.status === "scheduled" || age < -15 * 60000) return false;
  return age <= 5 * 3600000 ||
    (g.status === "finished" && age <= 72 * 3600000 &&
      new Date(checked).getUTCMinutes() < 5);
}

export type Report = {
  status: string;
  home: number;
  away: number;
  checked: string;
  events: Event[];
  phase?: "first" | "break" | "second" | "end";
  minute?: number;
  added?: number;
  first_added?: number;
  second_added?: number;
  first_since?: string;
  second_since?: string;
};

// Persist a shared restart estimate across polls and devices. A missing
// article cannot demote a confirmed break or a second half to the first.
export function syncPeriod(
  g: Game,
  checked: string,
  previous: Report | null,
  incoming: Report | null | undefined,
): Report | null {
  if (g.status !== "live" || g.home_score == null || g.away_score == null) {
    return incoming ?? null;
  }
  const old = previous?.status === "live" ? previous : null;
  if (!incoming && !g.period && !old) return null;
  const base = incoming ??
    {
      status: g.status,
      home: g.home_score,
      away: g.away_score,
      checked,
      events: [],
    };
  const report: Report = { ...base };
  const order = { first: 1, break: 2, second: 3, end: 4 };
  let phase = incoming?.phase;
  if (g.period && (!phase || order[g.period] > order[phase])) phase = g.period;
  if (old?.phase && (!phase || order[old.phase] > order[phase])) {
    phase = old.phase;
  }
  report.phase = phase;
  report.first_since = incoming?.first_since ?? old?.first_since;
  // The first observation can arrive minutes after kickoff. Anchor once,
  // using the first published minute if it contradicts the scheduled time.
  const seen = Date.parse(checked);
  const scheduled = Date.parse(g.kickoff);
  const age = seen - scheduled;
  if (phase==="first" && !report.first_since && !old && age>=-120000 && age<=15*60000) {
    const minute = Math.max(incoming?.minute??0,
      ...report.events.map(e=>e.minute??0));
    const floor = Math.max(0,minute-1)*60000;
    if (minute>0 && minute<=45 && floor<=age+120000) {
      report.first_since = new Date(seen - Math.max(floor,Math.min(age,minute*60000-1000))).toISOString();
    } else if (age<=5*60000) {
      report.first_since = new Date(Math.min(scheduled,seen)).toISOString();
    }
  }
  report.first_added = incoming?.first_added ?? old?.first_added;
  report.second_added = incoming?.second_added ?? old?.second_added;
  if (phase !== incoming?.phase) {
    report.minute = old?.phase === phase ? old?.minute : undefined;
    report.added = old?.phase === phase ? old?.added : undefined;
  }
  if (phase === "second") {
    const played = Math.max(0, (report.minute ?? 46) - 46);
    report.second_since = incoming?.second_since ?? old?.second_since ??
      new Date(Date.parse(checked) - played * 60000).toISOString();
  }
  return report;
}

/** Avoid erasing a confirmed list when only a partial source is reachable.
 * A score correction invalidates all earlier goals. */
export function preserveEvents(previous: Report | null, report: Report) {
  if (!Array.isArray(previous?.events)) return report;
  const noCorrection = previous.home <= report.home &&
    previous.away <= report.away;
  const priorGoals = previous.events.filter((e) => e.kind === "goal");
  const events = [...report.events];
  const fresh = events.filter((e) => e.kind === "goal");
  if (noCorrection && fresh.length < report.home + report.away) {
    // Keep confirmed earlier goals across a score increase or delayed names.
    // A newly published full sheet always wins, including corrections.
    for (const goal of priorGoals) {
      if (fresh.length >= report.home + report.away) break;
      if (fresh.some((e) =>
        (!e.side || !goal.side || e.side === goal.side) &&
        (e.minute === goal.minute && (e.added ?? 0) === (goal.added ?? 0) ||
          (key(e.player) === key(goal.player) &&
            Math.abs((e.minute ?? 0) - (goal.minute ?? 0)) <= 1))
      )) continue;
      if (goal.side && fresh.filter((e) => e.side === goal.side).length >= report[goal.side]) continue;
      events.push(goal);
      fresh.push(goal);
    }
  }
  const updatedSources = new Set(report.events.map((e) => e.source));
  for (const old of previous.events) {
    if (old.kind === "goal" || updatedSources.has(old.source)) continue;
    const index = events.findIndex((e) =>
      e.kind === old.kind && key(e.player) === key(old.player)
    );
    if (index < 0) events.push(old);
    else if (!events[index].minute && old.minute) events[index] = old;
  }
  return {
    ...report,
    events: events.sort((a, b) =>
      (b.minute ?? -1) - (a.minute ?? -1) || (b.added ?? 0) - (a.added ?? 0)
    ).slice(0, 100),
  };
}
