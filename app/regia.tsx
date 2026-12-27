import {VideoEdit} from '@/components/live/VideoLink';
import {useVisibleEffect} from '@/lib/useVisibleEffect';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Keyboard,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import {
  Bell,
  ChevronDown,
  Goal,
  Headphones,
  ListOrdered,
  Minus,
  Plus,
  RefreshCw,
  Timer,
  Trash2,
} from 'lucide-react-native';
import { useBarRole } from '@/components/BarAdmin';
import {SeasonDesk} from '@/components/SeasonDesk';
import { TabPage } from '@/components/TabPage';
import { TeamBadge } from '@/components/TeamBadge';
import { MatchClock } from '@/components/live/MatchClock';
import { s, useClub } from '@/components/Stadium';
import { a, Action, gold } from '@/components/arena/Common';
import { useFan } from '@/lib/fan';
import { clockReading, featuredMatch, type Station, youtubeId } from '@/lib/matchday';
import { type Change, control, type DeskState } from '@/services/desk';
import type { Incident, Match } from '@/services/club';

const panels = [
  ['Risultato', Goal],
  ['Tempo', Timer],
  ['Cronaca', ListOrdered],
  ['Radio/TV', Headphones],
  ['Avvisi', Bell],
] as const;
const phases = ['1° tempo', 'Intervallo', '2° tempo', 'Finale'];
const labels = { goal: 'Gol', yellow: 'Giallo', red: 'Rosso', sub: 'Cambio' };
const stamp = (g: Match) =>
  new Date(g.kickoff).toLocaleString('it-IT', {
    timeZone: 'Europe/Rome',
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
const pair = (g: Match) => g.home + ' – ' + g.away;
const num = (v: string, max: number, min = 0) => /^\d+$/.test(v) && Number(v) >= min && Number(v) <= max;
type Edit = { game: Match; ask: (change: Change) => void };

function Choices(
  { values, selected, onPick }: { values: string[]; selected: number; onPick: (n: number) => void },
) {
  return (
    <View style={c.wrap}>
      {values.map((name, i) => (
        <Pressable
          key={name}
          accessibilityRole='button'
          accessibilityState={{ selected: i === selected }}
          onPress={() => onPick(i)}
          style={[c.pill, i === selected && c.on]}
        >
          <Text style={c.label}>{name}</Text>
        </Pressable>
      ))}
    </View>
  );
}
function Field(
  { label, value, set, digits, limit = 55, hint }: {
    label: string;
    value: string;
    set: (v: string) => void;
    digits?: boolean;
    limit?: number;
    hint?: string;
  },
) {
  return (
    <View style={{ gap: 6, flexGrow: 1, flexShrink: 1 }}>
      <Text style={a.sub}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={set}
        accessibilityLabel={label}
        maxLength={limit}
        placeholder={hint}
        placeholderTextColor='#AFA1AA'
        autoCorrect={false}
        keyboardType={digits ? 'number-pad' : 'default'}
        style={c.field}
        multiline={limit === 180}
        autoCapitalize={limit > 180 ? 'none' : 'sentences'}
      />
    </View>
  );
}
function ScoreEdit({ game: g, ask }: Edit) {
  const [home, setHome] = useState(g.home_score ?? 0), [away, setAway] = useState(g.away_score ?? 0);
  function team(name: string, n: number, set: (n: number) => void) {
    return (
      <View style={{ gap: 8 }}>
        <Text style={s.label}>{name}</Text>
        <View style={s.row}>
          <Pressable
            accessibilityRole='button'
            accessibilityLabel={'Togli un gol a ' + name}
            style={c.step}
            onPress={() => set(Math.max(0, n - 1))}
          >
            <Minus color='#fff' />
          </Pressable>
          <Text style={[c.score, s.flex]}>{n}</Text>
          <Pressable
            accessibilityRole='button'
            accessibilityLabel={'Aggiungi un gol a ' + name}
            style={c.step}
            onPress={() => set(Math.min(99, n + 1))}
          >
            <Plus color={gold} />
          </Pressable>
        </View>
      </View>
    );
  }
  return (
    <>
      {team(g.home, home, setHome)}
      {team(g.away, away, setAway)}
      <Action
        disabled={home === g.home_score && away === g.away_score}
        onPress={() =>
          ask({
            action: 'score',
            params: { home, away },
            title: g.home + ' ' + home + ' – ' + away + ' ' + g.away,
            detail:
              'Risultato e cronaca tornano automatici appena la fonte conferma il punteggio. Riducendolo, elimini i gol in eccesso più recenti. In diretta un incremento può inviare la notifica gol.',
          })}
      >
        Correggi risultato
      </Action>
      <Text style={a.sub}>Per segnare un gol insieme al marcatore, usa Cronaca.</Text>
    </>
  );
}
function TimeEdit({ game: g, ask }: Edit) {
  const [initial] = useState(() => clockReading(g, Date.now()));
  const [p, phase] = useState(initial.period),
    [min, setMin] = useState(
      String(Math.floor((initial.seconds ?? (initial.period === 2 ? 2700 : 0)) / 60)),
    ),
    [sec, setSec] = useState(String((initial.seconds ?? 0) % 60).padStart(2, '0')),
    [extra, setExtra] = useState(String(initial.extra ?? ''));
  const [follow, track] = useState(initial.seconds !== undefined);
  const [reading, tick] = useState(initial);
  useVisibleEffect(useCallback(() => {
    if (!follow) return;
    tick(clockReading(g, Date.now()));
    const timer = setInterval(() => tick(clockReading(g, Date.now())), 1000);
    return () => clearInterval(timer);
  }, [follow, g]));
  const running = follow && reading.period === p && reading.seconds !== undefined;
  const phaseChanged = follow && !running;
  const shownMin = running ? String(Math.floor(reading.seconds! / 60)) : min;
  const shownSec = running ? String(reading.seconds! % 60).padStart(2, '0') : sec;
  const timed = p === 0 || p === 2, seconds = Number(shownMin) * 60 + Number(shownSec);
  const valid = !timed ||
    !phaseChanged &&
      (num(shownMin, p === 0 ? 65 : 120, p === 2 ? 45 : 0) && num(shownSec, 59) &&
        seconds <= (p === 0 ? 3900 : 7200) && (!extra || num(extra, 20, 1)));
  const opening = g.status === 'scheduled';
  return (
    <>
      {!opening && (
        <Choices
          values={phases}
          selected={p}
          onPick={(i) => {
            if (i === p) return;
            track(false);
            phase(i);
            setMin(i === 2 ? '45' : '0');
            setSec('00');
            setExtra('');
          }}
        />
      )}
      {phaseChanged && (
        <Text style={a.gold}>Fase cambiata. Aggiorna la regia per leggere il tempo attuale.</Text>
      )}
      {timed && (
        <>
          <View style={s.row}>
            <Field
              label='Minuti'
              digits
              limit={3}
              value={shownMin}
              set={(v) => {
                track(false);
                setSec(shownSec);
                setMin(v);
              }}
            />
            <Field
              label='Secondi'
              digits
              limit={2}
              value={shownSec}
              set={(v) => {
                track(false);
                setMin(shownMin);
                setSec(v);
              }}
            />
            <Field label='Recupero' digits limit={2} value={extra} set={setExtra} hint='+ min' />
          </View>
          <Text style={a.sub}>
            {opening ? 'Il via è disponibile da 15 minuti prima della gara. ' : ''}Il tempo scorre dalla
            conferma. La ripresa parte da 45:00. Lascia vuoto il recupero se non è stato annunciato.
          </Text>
        </>
      )}
      <Action
        disabled={!valid}
        onPress={() =>
          ask({
            action: 'clock',
            followClock: running,
            params: {
              phase: ['first', 'break', 'second', 'end'][p],
              seconds: timed ? seconds : 0,
              added: extra ? +extra : undefined,
              confirm: p === 3 ? 'FINE' : undefined,
            },
            title: phases[p] + (timed
              ? ' · ' + (running ? 'Tempo corrente' : min + ':' + sec.padStart(2, '0')) +
                (extra ? ' · +' + extra + '′' : '')
              : ''),
            detail: p === 3
              ? 'Confermi il finale ' + g.home_score + ' – ' + g.away_score +
                '? La diretta finisce per tutti. Verranno chiuse le radio e potranno partire le notifiche di fine partita.'
              : p === 1
              ? 'Il cronometro resterà fermo finché imposti il secondo tempo o riattivi la gestione automatica.'
              : opening
              ? 'Avvierai la diretta per tutti con il risultato di 0 – 0. Potranno partire le notifiche di inizio gara.'
              : 'Il tempo resterà manuale fino al ripristino o al finale.',
          })}
      >
        {opening
          ? 'Dai il calcio d’inizio'
          : p === 3
          ? 'Termina partita'
          : p === 1
          ? 'Mostra intervallo'
          : 'Imposta cronometro'}
      </Action>
    </>
  );
}
function EventEdit({ game, ask, onEdit }: Edit & { onEdit: () => void }) {
  const events = game.commentary?.events ?? [];
  const [index, select] = useState<number>(),
    [kind, type] = useState<Incident['kind']>('goal'),
    [side, team] = useState<'home' | 'away'>('home');
  const [minute, time] = useState(''),
    [added, extra] = useState(''),
    [player, person] = useState(''),
    [out, off] = useState(''),
    [increment, inc] = useState(false);
  const adding = index == null,
    goal = kind === 'goal',
    swap = kind === 'sub',
    bump = goal && adding && increment;
  const valid = num(minute, 120, 1) && (!added || num(added, 20)) && player.trim() &&
    (!swap || (out.trim() && out.trim() !== player.trim()));
  const kinds = Object.keys(labels) as Incident['kind'][];
  const note = game.desk?.score || bump
    ? 'Risultato e cronaca tornano automatici quando la fonte conferma il punteggio.'
    : 'La cronaca passa in manuale fino al ripristino.';
  function edit(i?: number) {
    const e = i === undefined ? undefined : events[i];
    onEdit();
    select(i);
    type(e?.kind ?? 'goal');
    team(e?.side ?? 'home');
    person(e?.player ?? '');
    off(e?.out ?? '');
    time(String(e?.minute ?? ''));
    extra(e?.added ? String(e.added) : '');
    inc(false);
  }
  return (
    <>
      <View style={s.row}>
        <Text style={[a.heading, s.flex]}>{adding ? 'Nuovo evento' : 'Modifica evento'}</Text>
        {!adding && (
          <Pressable onPress={() => edit()}>
            <Text style={a.gold}>Annulla</Text>
          </Pressable>
        )}
      </View>
      <Choices
        values={kinds.map((k) => labels[k])}
        selected={kinds.indexOf(kind)}
        onPick={(n) => {
          type(kinds[n]!);
          inc(false);
        }}
      />
      <Choices
        values={[game.home, game.away]}
        selected={side === 'home' ? 0 : 1}
        onPick={(n) => team(n ? 'away' : 'home')}
      />
      <View style={s.row}>
        <Field label='Minuto' digits limit={3} value={minute} set={time} hint='45' />
        <Field label='Recupero' digits limit={2} value={added} set={extra} hint='+ min' />
      </View>
      <Field
        label={swap ? 'Entra' : goal ? 'Marcatore' : 'Giocatore'}
        value={player}
        set={person}
        hint='Cognome'
      />
      {swap && <Field label='Esce' value={out} set={off} />}
      {goal && adding && (
        <Choices
          values={['Solo marcatore', 'Gol e +1']}
          selected={bump ? 1 : 0}
          onPick={(n) => inc(n === 1)}
        />
      )}
      <Action
        disabled={!valid}
        onPress={() =>
          ask({
            action: 'event',
            params: {
              index,
              kind,
              side,
              minute: +minute,
              added: +added,
              player: player.trim(),
              out: out.trim(),
              increment: bump,
            },
            title: minute + (added ? '+' + added : '') + '′ · ' + labels[kind] + ' · ' + game[side],
            detail: player.trim() + (swap ? ' al posto di ' + out.trim() : '') + '. ' + note +
              (bump ? ' Aggiungerai un gol al risultato.' : ' Il risultato resta invariato.') +
              (game.status === 'live' && (bump || kind === 'red' || kind === 'yellow')
                ? ' Potrà partire una notifica.'
                : ''),
          })}
      >
        {adding ? 'Pubblica evento' : 'Salva modifica'}
      </Action>
      {!!events.length && <Text style={a.sub}>Tocca un evento per correggerlo.</Text>}
      {events.map((e, i) => (
        <View key={i} style={s.row}>
          <Pressable style={[c.event, s.flex]} onPress={() => edit(i)} accessibilityRole='button'>
            <Text style={a.gold}>
              {e.minute ?? '–'}
              {e.added ? '+' + e.added : ''}′ · {labels[e.kind]}
              {e.side ? ' · ' + game[e.side] : ''}
            </Text>
            <Text style={s.label}>{e.player}{e.out ? ' ← ' + e.out : ''}</Text>
          </Pressable>
          <Pressable
            style={c.step}
            accessibilityRole='button'
            accessibilityLabel={'Rimuovi evento di ' + e.player}
            onPress={() =>
              ask({
                action: 'remove',
                params: { index: i },
                title: 'Rimuovere ' + labels[e.kind].toLowerCase() + ' di ' + e.player + '?',
                detail: note + ' Il risultato resta invariato.',
              })}
          >
            <Trash2 size={18} color='#FF8093' />
          </Pressable>
        </View>
      ))}
    </>
  );
}
function RadioEdit({ game, ask, station }: Edit & { station: Station }) {
  const value = game.desk?.[station];
  const [url, set] = useState('');
  const video = youtubeId(url.trim());
  const link = (id: string) => 'https://www.youtube.com/watch?v=' + id;
  const [error, warn] = useState(false);
  const preview = video || (value && value !== 'off' ? value : null);
  return (
    <View style={c.event}>
      <Text style={a.heading}>{station}</Text>
      <Text style={a.sub}>
        {!value
          ? 'Ricerca automatica'
          : value === 'off'
          ? 'Disattivata dalla regia'
          : 'Link manuale · ' + value}
      </Text>
      <Field
        label={'Link YouTube · ' + station}
        value={url}
        set={set}
        limit={500}
        hint='https://youtube.com/live/…'
      />
      {preview && (
        <Pressable
          style={{ paddingVertical: 8 }}
          onPress={() => Linking.openURL(link(preview)).catch(() => warn(true))}
        >
          <Text style={a.gold}>Verifica su YouTube ↗</Text>
        </Pressable>
      )}
      {error && <Text style={a.sub}>Link non raggiungibile.</Text>}
      <Action
        disabled={!video}
        onPress={() =>
          ask({
            action: 'radio',
            params: { station, video },
            title: station,
            detail:
              'Hai verificato la diretta? Il collegamento manuale sarà visibile nella finestra di gara anche se il video si interrompe. ' +
              link(video!),
          })}
      >
        Usa questa diretta
      </Action>
      <View style={c.wrap}>
        {value !== 'off' && (
          <Pressable
            style={c.pill}
            onPress={() =>
              ask({
                action: 'radio',
                params: { station, video: 'off' },
                title: 'Disattivare ' + station + '?',
                detail: 'Questa emittente sarà nascosta per la partita.',
              })}
          >
            <Text style={c.label}>Disattiva</Text>
          </Pressable>
        )}
        {!!value && <Restore section={station} ask={ask} />}
      </View>
    </View>
  );
}
function Bulletin({ ask, count }: { ask: Edit['ask']; count: number }) {
  const [msg, write] = useState('');
  return (
    <>
      <Text style={a.heading}>Avviso straordinario</Text>
      <Text style={a.sub}>
        Solo per chi ha attivato gli avvisi della regia. Dispositivi iscritti · {count}
      </Text>
      <Field
        label='Testo della notifica'
        value={msg}
        set={write}
        limit={180}
        hint='Scrivi un aggiornamento per i tifosi'
      />
      <Text style={a.sub}>{msg.length}/180 · Una sola riga</Text>
      <Action
        disabled={!count || msg.trim().length < 3 || /[\r\n]/.test(msg)}
        onPress={() =>
          ask({
            action: 'bulletin',
            params: { message: msg.trim(), confirm: 'INVIA' },
            title: 'Inviare agli iscritti?',
            detail: msg.trim() + '\n\nDispositivi iscritti · ' + count,
          })}
      >
        Anteprima e invio
      </Action>
    </>
  );
}
function Restore({ section, ask }: { section: string; ask: Edit['ask'] }) {
  return (
    <Pressable
      accessibilityRole='button'
      style={c.pill}
      onPress={() =>
        ask({
          action: 'auto',
          params: { section },
          title: 'Ripristinare la gestione automatica?',
          detail: 'La fonte potrà sostituire le tue modifiche.' +
            (section === 'events' || section === 'all'
              ? ' Gli eventi manuali saranno sostituiti dalla cronaca automatica.'
              : ''),
        })}
    >
      <Text style={c.label}>
        {section === 'all' ? 'Ripristina tutto in automatico' : 'Torna in automatico'}
      </Text>
    </Pressable>
  );
}

export default function Regia() {
  const { info } = useFan(), role = useBarRole(info?.player);
  const scroll = useRef<ScrollView>(null);
  return (
    <TabPage title='Regia Live' compact back scrollRef={scroll} keyboardAware>
      {role?.can_manage
        ? <Console toTop={() => scroll.current?.scrollTo({ y: 0, animated: true })} />
        : <Text style={a.sub}>Area riservata al proprietario verificato di MolossoLive.</Text>}
    </TabPage>
  );
}
function Console({ toTop }: { toTop: () => void }) {
  const { data, update } = useClub();
  const [chosen, select] = useState(''), [list, show] = useState(false), [tab, panel] = useState(0);
  const [state, set] = useState<DeskState>(),
    [pending, review] = useState<Change>(),
    [notice, tell] = useState(''),
    [busy, lock] = useState(false);
  const [epoch, reset] = useState(0);
  const guard = useRef(false), seq = useRef(0);
  const matches = [...data.matches].sort((a, b) => Date.parse(a.kickoff) - Date.parse(b.kickoff));
  const id = chosen || featuredMatch(matches, Date.now())?.id;
  const game = state && state.game.id === id ? state.game : undefined;
  async function load(target: string) {
    const n = ++seq.current;
    set(undefined);
    review(undefined);
    tell('');
    lock(true);
    try {
      const fresh = await control(target);
      if (n === seq.current) set(fresh);
    } catch (e) {
      if (n === seq.current) tell(e instanceof Error ? e.message : 'Regia non disponibile.');
    } finally {
      if (n === seq.current) lock(false);
    }
  }
  useEffect(() => {
    if (id) {
      select(id);
      void load(id);
    }
    return () => {
      seq.current++;
    };
  }, [id]);
  const ask = (change: Change) => {
    Keyboard.dismiss();
    tell('');
    review(change);
  };
  async function commit() {
    if (!game || !pending || busy || guard.current) return;
    guard.current = true;
    lock(true);
    const n = ++seq.current;
    try {
      let payload = pending;
      if (pending.followClock) {
        const current = clockReading(game, Date.now());
        if (
          current.seconds === undefined ||
          pending.params.phase !== (current.period === 2 ? 'second' : 'first')
        ) throw Error('La fase è cambiata. Aggiorna la regia.');
        payload = { ...pending, params: { ...pending.params, seconds: current.seconds } };
      }
      const result = await control(game.id, game, payload);
      if (n !== seq.current) return;
      set({ ...result, recipients: state?.recipients });
      reset((value) => value + 1);
      tell(
        pending.action === 'bulletin'
          ? 'Invio in coda per ' + result.queued + ' dispositivi.'
          : 'Modifica pubblicata.',
      );
      void update();
    } catch (e) {
      tell(e instanceof Error ? e.message : 'Modifica non confermata. Aggiorna i dati.');
    } finally {
      guard.current = false;
      lock(false);
      review(undefined);
      toTop();
    }
  }
  const section = ['score', 'clock', 'events'] as const;
  const activeSection = section[tab];
  const pin = activeSection && game?.desk?.[activeSection];
  const scheduled = game?.status === 'scheduled', final = game?.status === 'finished';
  const live = data.matches.find((g) => g.id === id);
  // Match the exact revision handed back by the server, never an older cached score.
  useEffect(() => {
    if (
      !game?.desk?.score || !game.desk.rev || busy || pending || !live?.desk ||
      live.desk.score || live.desk.aligned_from !== game.desk.rev
    ) return;
    set((prev) => prev?.game === game ? { ...prev, game: live } : prev);
    tell('Punteggio confermato. Risultato e cronaca di nuovo automatici.');
    if (
      live.status !== game.status || live.home_score !== game.home_score ||
      live.away_score !== game.away_score ||
      JSON.stringify(live.commentary?.events) !== JSON.stringify(game.commentary?.events)
    ) {
      reset((n) => n + 1);
    }
  }, [game, live, busy, pending]);
  const changed = game && live &&
    ((live.status !== game.status || live.home_score !== game.home_score ||
      live.away_score !== game.away_score || live.desk?.rev !== game.desk?.rev) ||
      Date.parse(live.commentary?.checked ?? '') > Date.parse(game.commentary?.checked ?? game.kickoff));
  const manual = game?.desk &&
    [
      game.desk.score && 'risultato',
      game.desk.clock && 'tempo',
      game.desk.events && 'cronaca',
      game.desk.NocerinaLive && 'NocerinaLive',
      game.desk.ForzaNocerina && 'ForzaNocerina',
    ].filter(Boolean).join(' · ');
  return (
    <>
      <SeasonDesk/>
      <View style={s.row}>
        <Pressable
          accessibilityRole='button'
          disabled={busy}
          onPress={() => show(!list)}
          style={[c.event, s.flex, s.row]}
        >
          <Text numberOfLines={1} style={[s.flex, a.gold]}>
            {game ? stamp(game) + ' · ' + game.competition : 'Scegli partita'}
          </Text>
          <ChevronDown size={16} color={gold} />
        </Pressable>
        <Pressable
          accessibilityRole='button'
          accessibilityLabel='Aggiorna regia'
          disabled={busy || !id}
          onPress={() => id && void load(id)}
          style={c.step}
        >
          <RefreshCw color='white' size={18} />
        </Pressable>
      </View>
      {list && (
        <Modal transparent onRequestClose={() => show(false)} visible animationType='fade'>
          <View style={c.shade}>
            <View style={[c.panel, { maxHeight: '85%' }]}>
              <Text style={a.heading}>Scegli partita</Text>
              <ScrollView>
                {[...matches].sort((a, b) =>
                  Math.abs(+new Date(a.kickoff) - Date.now()) -
                  Math.abs(+new Date(b.kickoff) - Date.now())
                ).map((g) => (
                  <Pressable
                    key={g.id}
                    style={c.event}
                    onPress={() => {
                      show(false);
                      select(g.id);
                      panel(0);
                    }}
                  >
                    <Text style={g.id === id ? a.gold : s.label}>{pair(g)}</Text>
                    <Text style={a.sub}>
                      {stamp(g)} · {g.status === 'live'
                        ? 'In diretta'
                        : g.status === 'finished'
                        ? 'Finale'
                        : 'In programma'}
                    </Text>
                  </Pressable>
                ))}
              </ScrollView>
              <Action secondary onPress={() => show(false)}>Chiudi</Action>
            </View>
          </View>
        </Modal>
      )}
      {!!notice && <Text accessibilityLiveRegion='polite' style={a.gold}>{notice}</Text>}
      {busy && !game && <Text style={a.sub}>Verifica della partita…</Text>}
      {game && (
        <>
          <LinearGradient colors={['#78162B', '#28131D']} style={c.board}>
            <View style={s.row}>
              <View style={c.club}>
                <TeamBadge name={game.home} size={46} />
                <Text style={c.label}>{game.home}</Text>
              </View>
              <View style={{ flex: 1.2, gap: 4 }}>
                <Text style={c.score} numberOfLines={1} adjustsFontSizeToFit>
                  {scheduled ? 'VS' : game.home_score + ' – ' + game.away_score}
                </Text>
                <MatchClock game={game} style={[a.gold, { fontSize: 12 }]} />
              </View>
              <View style={c.club}>
                <TeamBadge name={game.away} size={46} />
                <Text style={c.label}>{game.away}</Text>
              </View>
            </View>
          </LinearGradient>
          {!!manual && <Text style={a.gold}>Manuale · {manual}</Text>}
          {game.desk?.score && (
            <Text style={a.sub}>
              In attesa della conferma del punteggio. Poi risultato e cronaca tornano automatici.
            </Text>
          )}
          {!!changed && (
            <Text style={a.sub}>Nuova cronaca disponibile. Aggiorna la regia per leggerla.</Text>
          )}
          <View style={{ flexDirection: 'row', gap: 3 }}>
            {panels.map(([name, Icon], i) => (
              <Pressable
                key={name}
                accessibilityRole='tab'
                accessibilityState={{ selected: tab === i }}
                onPress={() => {
                  panel(i);
                  tell('');
                }}
                style={[c.tab, tab === i && c.on]}
              >
                <Icon size={18} color={tab === i ? 'white' : gold} />
                <Text adjustsFontSizeToFit numberOfLines={1} style={c.small}>{name}</Text>
              </Pressable>
            ))}
          </View>
          <View key={game.id + ':' + tab + ':' + epoch} style={c.panel}>
            {!!pin && activeSection && <Restore section={activeSection} ask={ask} />}
            {scheduled && (tab === 0 || tab === 2)
              ? (
                <>
                  <Text style={s.label}>Partita in programma</Text>
                  <Text style={a.sub}>
                    La regia segue la fonte automatica. Se tarda a confermare il via, avvia tu il
                    cronometro.
                  </Text>
                  <Action onPress={() => panel(1)}>Vai al cronometro</Action>
                </>
              )
              : final && (tab === 1 || tab === 3)
              ? (
                <Text style={a.sub}>
                  Gara conclusa. Puoi ancora correggere il risultato e la cronaca.
                </Text>
              )
              : tab === 0
              ? <ScoreEdit game={game} ask={ask} />
              : tab === 1
              ? <TimeEdit game={game} ask={ask} />
              : tab === 2
              ? <EventEdit onEdit={toTop} game={game} ask={ask} />
              : tab === 3
              ? (
                <>
                  {(['NocerinaLive', 'ForzaNocerina'] as const).map((station) => (
                    <RadioEdit key={station} game={game} ask={ask} station={station} />
                  ))}
                  <VideoEdit key={game.id} fixture={game.id}/>
                </>
              )
              : <Bulletin ask={ask} count={state?.recipients ?? 0} />}
          </View>
          {manual?.includes(' · ') && <Restore section='all' ask={ask} />}
          {pending && (
            <Modal
              transparent
              visible
              animationType='fade'
              onRequestClose={() => {
                if (!busy) review(undefined);
              }}
            >
              <View style={c.shade}>
                <ScrollView style={{ flexGrow: 0, width: '100%' }} keyboardShouldPersistTaps='handled'>
                  <View style={c.panel}>
                    <Text style={a.gold}>{pair(game)} · {stamp(game)}</Text>
                    <Text style={a.heading}>{pending.title}</Text>
                    <Text style={s.body}>{pending.detail}</Text>
                    <Action onPress={commit} disabled={busy}>
                      {busy
                        ? 'Attendi…'
                        : pending.action === 'bulletin'
                        ? 'Invia notifica'
                        : 'Conferma e pubblica'}
                    </Action>
                    <Action secondary onPress={() => review(undefined)} disabled={busy}>Annulla</Action>
                  </View>
                </ScrollView>
              </View>
            </Modal>
          )}
        </>
      )}
    </>
  );
}
const c = StyleSheet.create({
  panel: {
    backgroundColor: '#201B22',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#FFFFFF20',
    padding: 14,
    gap: 12,
    width: '100%',
    maxWidth: 540,
    alignSelf: 'center',
  },
  club: { flex: 1, alignItems: 'center', gap: 6 },
  board: { padding: 14, borderRadius: 20, gap: 4, borderColor: '#DF4969', borderWidth: 1 },
  wrap: { flexDirection: 'row', gap: 6, flexWrap: 'wrap' },
  pill: {
    flexGrow: 1,
    paddingHorizontal: 9,
    minHeight: 42,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 13,
    backgroundColor: '#38313C',
  },
  tab: {
    alignItems: 'center',
    flex: 1,
    paddingVertical: 10,
    gap: 6,
    borderRadius: 12,
    backgroundColor: '#29222A',
  },
  on: { backgroundColor: '#BC1638' },
  small: { fontSize: 11, color: '#FFF', fontWeight: '700' },
  label: { color: 'white', fontSize: 14, fontWeight: '700', textAlign: 'center' },
  score: {
    fontSize: 30,
    fontWeight: '900',
    color: '#FFF',
    fontVariant: ['tabular-nums'],
    textAlign: 'center',
  },
  event: { padding: 12, borderRadius: 15, gap: 8, backgroundColor: '#151218' },
  field: {
    color: 'white',
    fontSize: 16,
    minHeight: 46,
    backgroundColor: '#100F13',
    padding: 12,
    borderWidth: 1,
    borderRadius: 12,
    borderColor: '#FFFFFF30',
  },
  step: {
    width: 44,
    height: 44,
    borderRadius: 14,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#3F303A',
  },
  shade: { flex: 1, backgroundColor: '#08060BDB', justifyContent: 'center', padding: 18 },
});
