import { client } from '@/lib/supabase';
import type { Match } from '@/services/club';

export type DeskAction = 'score' | 'clock' | 'event' | 'remove' | 'auto' | 'radio' | 'bulletin';
export type Change = {
  followClock?: boolean;
  action: DeskAction;
  params: Record<string, unknown>;
  title: string;
  detail: string;
};
export type DeskState = { game: Match; recipients?: number; queued?: number };

export async function control(id: string, game?: Match, change?: Change): Promise<DeskState> {
  const request = new AbortController();
  const timer = setTimeout(() => request.abort(), 15000);
  try {
    const args = game && change
      ? {
        ...change.params,
        rev: game.desk?.rev ?? '',
        status: game.status,
        home_score: game.home_score,
        away_score: game.away_score,
        ...(['event', 'remove', 'score'].includes(change.action)
          ? { events: game.commentary?.events ?? [] }
          : {}),
      }
      : {};
    const { data, error } = await client().rpc('live_desk', {
      p_id: id,
      p_action: change?.action ?? 'read',
      p_data: args,
    }).abortSignal(request.signal);
    if (error || data?.game?.id !== id) {
      const reason = error?.message ?? '';
      if (error?.code === '42501') throw Error('Accesso riservato al proprietario verificato.');
      if (reason.includes('desk_stale')) {
        throw Error('La partita è cambiata. Aggiorna i dati prima di riprovare.');
      }
      if (reason.includes('desk_kickoff')) {
        throw Error('Puoi dare il via da 15 minuti prima del calcio d’inizio.');
      }
      if (reason.includes('desk_other_live')) throw Error('C’è già una partita in diretta.');
      if (reason.includes('desk_duplicate')) {
        throw Error('Operazione già effettuata o troppo ravvicinata.');
      }
      if (reason.includes('desk_score')) {
        throw Error('Ci sono più marcatori che gol. Controlla il risultato.');
      }
      if (reason.includes('desk_empty')) {
        throw Error('Nessun dispositivo ha attivato gli avvisi straordinari.');
      }
      throw Error('Operazione non confermata. Aggiorna i dati e controlla la connessione.');
    }
    return data;
  } finally {
    clearTimeout(timer);
  }
}
