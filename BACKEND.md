# MolossoLive · Stato del backend

## Diretta del Girone H · 22 dicembre 2026

Il server confronta il calendario di NocerinaLive, [il feed della singola partita](https://www.nocerinalive.it/wp-json/nli-automation/v1/partita), DataSport, Tutto Calcio Campano e API-Football. Nella finestra di campionato, da 15 minuti prima a 4 ore dopo il calcio d’inizio, controlla le fonti finché la partita è attiva. Le cronache provengono anche da CalcioWebPuglia e Punto Sport Stadio. Per questi tabellini servono la data giusta e le formazioni delle due squadre. I AM CALCIO rimane disabilitato per HTTP 403.

Per installazioni esistenti applicare in ordine le migrazioni `20261222105305_api_football_live.sql` e `20261222111907_live_source_watch.sql`, impostare `API_FOOTBALL_KEY` nei segreti delle Edge Functions e distribuire `sync-match-and-notify`. La chiave è facoltativa e rimane sul server. L’integrazione cerca il Girone H (433) e la Nocerina (9548) per data, poi usa l’ID della gara o cerca tra le partite in corso. Il limite interno è di 92 chiamate nelle 24 ore mobili. Al massimo due tentativi prima della gara. Il controllo si intensifica durante l’attesa del fischio iniziale, dopo una rete senza nome e se i tabelloni tardano. All’intervallo rallenta e poi accelera in vista della ripresa. La riserva per il finale può allungare gli intervalli.

- Un trattino o l’orario da soli lasciano la gara in programma. Se NocerinaLive segnala esplicitamente l’inizio o il primo tempo, tra 2 minuti prima e 15 minuti dopo l’orario previsto, si può partire da 0–0 anche se manca il punteggio e non ci sono reti pubblicate. Una variazione di orario o un rinvio segnalato dal calendario impediscono di usare il vecchio incontro.
- Nei primi 15 minuti, finché la partita è in programma, `score-report` verifica anche gli annunci espliciti del fischio iniziale nelle cronache testuali datate. Si controllano giorno, ora di aggiornamento e ordine delle squadre. L’avvio di uno streaming da solo non vale come conferma.
- DataSport può confermare il risultato. Per togliere una rete in diretta occorrono due editori concordi, una conferma ripetuta a distanza di almeno 8 secondi e almeno una fonte che abbia già riportato la rete. Le due pagine NocerinaLive valgono un solo voto. Per tre minuti dopo una rettifica automatica una singola fonte può essere in ritardo e non ripristina il gol. Una notifica già consegnata rimane sul telefono. La regia mantiene la precedenza e il cronometro rimane una stima.
- Un gol può arrivare prima del nome del marcatore. La cronaca conserva le reti precedenti e recupera le attribuzioni dai tabellini. Per le gare concluse con reti mancanti il recupero può ripetersi fino a 14 giorni dopo la partita.
- I log `match-sources` elencano nell’ordine partita NocerinaLive, DataSport, I AM CALCIO opzionale, API-Football e Tutto Calcio Campano. Il controllo autenticato `check` restituisce le risposte HTTP e confronta i tabellini dell’ultima gara senza inviare notifiche. Le attese HTTP sono gestite per sito. Per diagnosticare ritardi dal pannello SQL, sostituire l’ID nell’esempio con quello della gara. Il ritardo è relativo alla prima rilevazione dello stesso punteggio. Il tempo della richiesta misura l’attesa degli header. I campioni sono conservati per circa 14 giorni con pulizia durante i controlli.

```sql
select source,score,detected,delay_seconds,max_request_ms
from private.live_lags where match_id='d-2026-18' order by detected;
select seen,feeds,degraded,correction from private.live_samples
where match_id='d-2026-18' order by seen desc limit 25;
select sent_at,fixture,state,home_score,away_score from private.football_polls
where match_id='d-2026-18' order by sent_at desc limit 25;
```
- Con l’app in primo piano la ricezione Realtime è affiancata da un controllo del solo calendario ogni 15 secondi durante la gara, ogni 5 se il canale si scollega. Prima della conferma il tempo mostrato dal Matchday misura solo il ritardo rispetto all’orario previsto.

Verifiche dalla radice del progetto con Deno. Il secondo comando confronta le fonti pubbliche del 3–2 del 20 dicembre senza scritture o invii.

```powershell
deno test --config supabase/functions/deno.json --allow-read --allow-env supabase/functions/jobs_test.ts supabase/functions/live_test.ts supabase/functions/football_test.ts supabase/functions/watch_test.ts
deno run --config supabase/functions/deno.json --allow-net=www.nocerinalive.it,www.datasport.it,calciowebpuglia.it,www.tuttocalciocampano.it,www.puntosportstadio.it supabase/functions/check_live.ts
```

## Calendario e controlli del 17 dicembre 2026

Distribuire prima `sync-match-and-notify` con i comandi separati, poi applicare la migrazione `20261217103812_adaptive_matchday.sql`. Per una nuova installazione configurare Vault e infine eseguire `supabase/cron.sql`. Il job preesistente viene aggiornato senza crearne uno parallelo.

- `private.match_tick()` verifica ogni minuto se c’è una gara imminente. Da 92 minuti prima fino a fine gara passa a un controllo interno ogni 5 secondi. Nessun telefono interroga direttamente i siti.
- Il punteggio si aggiorna ogni 5 minuti lontano dalla gara, ogni minuto nell’ultima ora e ogni 15 secondi negli ultimi quindici minuti. Dal calcio d’inizio previsto interroga ogni 5 secondi per 15 minuti anche se manca la conferma. In diretta continua ogni 5 secondi, all’intervallo ogni 15 fino al minuto 55 dall’orario previsto, poi ogni 5. Se la gara non parte, l’attesa rallenta prima a 15 e poi a 60 secondi. La finestra termina dopo 4 ore.
- La cronaca si controlla circa ogni 10 secondi durante il gioco e al cambio di punteggio o fase. Radio e classifica sono chiamate indipendenti, rispettivamente ogni 30 e 120 secondi nella finestra di gara. Il primo controllo utile dopo il fischio finale riflette la disponibilità dei dati a monte.
- `private.match_polls` contiene gli ultimi ID di richiesta per `score`, `radio` e `table`. Per verificare gli esiti collegare `request_id` a `net._http_response.id`. Una richiesta ancora in corso fa saltare il giro successivo per quello stesso compito. Errori ripetuti e limiti HTTP riducono la frequenza.
- Un anticipo o posticipo aggiorna subito il calendario. La notifica `schedule` usa il consenso `start` e parte solo dopo una seconda lettura coerente. Il primo inserimento, le variazioni annullate prima della conferma e le partite già iniziate sono esclusi. Le date sono espresse nel fuso Europe/Rome.

## Media delle due testate

La migrazione `20261215203237_media_video.sql` abilita la categoria generica `video` per puntate e partite integrali. La versione 3 di `sync-media` sincronizza gli RSS di entrambe le testate e i canali [ForzaNocerina e Nocerina Channel](https://www.youtube.com/channel/UCYCgoqZUMXUGLTb38tpvyUA) e [Nocerina Live](https://www.youtube.com/channel/UCnQGBCOWu-Zk9QLcgrElTlA). Metodo di autenticazione e cadenza oraria invariati. Ogni feed viene letto indipendentemente. In caso di problemi verificare i campi warnings della risposta, in particolare `rss2` e `yt2` per ForzaNocerina. La prima importazione ha letto 48 contenuti senza avvisi e mantenuto l’archivio esistente.

## Radiocronache

La migrazione `20261215175036_radio_stations.sql` e le versioni successive della funzione `sync-match-and-notify` sono attive. Il controllo delle radio è indipendente dal punteggio e si attiva ogni 30 secondi nella finestra della gara. La RPC `sync_stream` mantiene gli argomenti precedenti per NocerinaLive. Per ForzaNocerina riceve il campo station con valore forza e il campo video, nullo a fine diretta. Le app possono leggere i dati ma solo il servizio può scrivere.

La funzione controlla anche la [scheda Live di Nocerina Live](https://www.youtube.com/channel/UCnQGBCOWu-Zk9QLcgrElTlA/streams) e il suo servizio pubblico. La finestra va da 90 minuti prima a 4 ore dopo l'orario previsto, durante lo stesso giorno italiano e fino allo stato finale. I controlli delle emittenti sono indipendenti. Con l'autenticazione del cron, l'intestazione `x-molosso-job: check` su una POST a `sync-match-and-notify` restituisce in sola lettura lo stato dei canali e i marcatori trovati per l'ultima partita conclusa. Non invia notifiche e non modifica il database.

Il canale di [ForzaNocerina e Nocerina Channel](https://www.forzanocerina.it/2026/09/nocerina-ischia-la-radiocronaca-sui-nostri-canali-5-61615/) usa YouTube. La funzione legge gli indicatori pubblici della [scheda Live](https://www.youtube.com/channel/UCYCgoqZUMXUGLTb38tpvyUA/streams) nella finestra della gara. Se la pagina non è leggibile prova la pagina del player del canale. Cambiamenti al formato o restrizioni di YouTube possono impedire il rilevamento. Controllare `forza_radio` in warnings e provare `deno run --allow-net=www.youtube.com,consent.youtube.com check_radio.ts` in supabase/functions. Le prove automatiche verificano i due formati e il rifiuto delle repliche.

## Arena Rossonera

La migrazione `20261215172742_arena_rossonera.sql` è già applicata al progetto MolossoLive. Per un database nuovo è inclusa anche nello schema iniziale. La funzione `public.arena` usa il ruolo authenticated con sessione anonima e l’identità del Bar. Il nome pubblico è quello dell’ultimo messaggio visibile o un alias automatico. Se si perdono i dati della sessione anonima, una nuova installazione può creare una nuova identità.

Il server usa Europe/Rome per tiri, inviti e bustine. La settimana parte il lunedì e la stagione il 1° luglio. I punteggi dei pronostici sono ricavati da `matches` senza processi pianificati aggiuntivi. Un trigger assegna ai nuovi messaggi del Bar il distintivo attivo. Gli inviti sono visibili nell’Arena e non inviano messaggi in chat.

La schermata aggiorna i dati all’apertura, al rientro e ogni 45 secondi quando è attiva. Le prove in `supabase/tests/database.mjs` verificano anche richieste simultanee, profili distinti, limiti giornalieri e scambi.

## Approvare i cori dei tifosi

1. Apri [Table Editor](https://supabase.com/dashboard/project/omchlnwbwvebshcdepqa/editor), scegli la tabella **cori** e filtra **stato** su **in_attesa**. Copia il valore della colonna **file**.
2. In [Storage](https://supabase.com/dashboard/project/omchlnwbwvebshcdepqa/storage/buckets) apri il bucket privato **cori**, cerca quel nome e ascolta il file o scaricalo. Verifica contenuto e titolo. Una proposta senza file può corrispondere a un caricamento ancora in corso o interrotto.
3. Torna nella riga e imposta **stato** su **approvato** o **rifiutato**. Il pubblico vede i brani approvati alla riapertura del Canzoniere. Per ritirare un brano già approvato passa a **rifiutato**. Un link già firmato può durare ancora 30 minuti. Le copie già scaricate restano sui dispositivi.
4. Per liberare spazio elimina gli audio rifiutati da **Storage**. La modifica dello stato non cancella i file. Il limite è 12 MB per file, 3 richieste per identità e fino a 40 proposte in attesa nelle ultime 24 ore. Anche i tentativi interrotti occupano una prenotazione.

## Notifiche selettive e cori · 15 dicembre 2026

Migrazioni `20261215164737_notification_preferences` e `20261215164741_moderated_chants`. La versione 4 di `sync-match-and-notify` mantiene l’autenticazione di Vault. A ogni messaggio con almeno un destinatario il trigger richiede l’invio dopo il commit con pg_net e l’intestazione x-molosso-job impostata su alerts. Il servizio non consulta i risultati durante questa chiamata. Il ciclo sportivo funge da recupero per gli eventi pendenti. La coda privata non duplica il testo della chat. Le preferenze risiedono sul dispositivo registrato in push_tokens. Gli utenti che avevano già abilitato i gol conservano questa scelta.

## Cronaca e conferma del calcio d’inizio · 15 dicembre 2026

Applicata la migrazione `20261215102439_match_commentary` prima della versione 3 di `sync-match-and-notify`. Negli altri ambienti rispettare questo ordine. La funzione usa il controllo sportivo a frequenza variabile. Per le gare confermate in corso o concluse, da 15 minuti prima dell’orario previsto fino a cinque ore dopo, cerca gli articoli del giorno italiano su NocerinaLive e CalcioWebPuglia. Per le gare concluse riprova poi allo scoccare di ogni ora entro 72 ore dal calcio d'inizio. Legge anche i riepiloghi dei due giorni successivi. La presenza dei dati dipende dalla copertura della singola partita. L’elaborazione del testo è automatica e le fonti potrebbero discordare. In caso di errore di raccolta, controllare `warnings` per la voce `commentary`.

La colonna `live_since` memorizza la prima conferma della diretta. La RPC `sync_commentary` consente solo al servizio di scrivere `matches.commentary` a parità di gara, orario, stato e punteggio. Il campo `checked` data l’ultima variazione del contenuto. L'aggiornamento della cronaca non cambia il punteggio. Il trigger degli avvisi gestisce i cartellini confermati a gara in corso. Il messaggio del gol può includere minuto e giocatore se la cronaca è disponibile entro la breve attesa del primo lotto (1,8 secondi), con la stessa gara, lo stesso risultato e la sequenza completa delle reti della squadra. In caso contrario parte il normale avviso sul risultato. Le diagnostiche `commentary_pending` e `scorers_pending` segnalano rispettivamente cronaca assente e marcatori incompleti. Le app ricevono gli eventi con la pubblicazione Realtime già attiva per `matches`.

Il 16 dicembre 2026 sono stati controllati i risultati di 16 gare di campionato e della gara di Coppa con la Turris. L'archivio in `constants/offline.json` conserva la provenienza di ogni evento. Per Nocerina–Real Forio sono stati usati i minuti e i nomi del [tabellino del Real Forio](https://www.realforio.it/partite/nocerina-real-forio-2014/). I rigori di spareggio restano separati dalle reti di gioco.

## Gol di entrambe le squadre · 15 dicembre 2026

Distribuita la versione 2 di `sync-match-and-notify`, seguita dalla migrazione `20261215100401_goals_both_teams`. La coda privata distingue il gol numero n della Nocerina (+n) da quello avversario (−n). Il payload inviato ai telefoni usa un numero positivo e specifica `side` e `matchId`. La preferenza della campanella vale per entrambe le squadre. Per aggiornare in altri ambienti, distribuire prima la funzione e solo dopo applicare la migrazione. Non rieseguire lo schema intero.

Gli avvisi visibili hanno priorità alta, suono predefinito e durata di 15 minuti. Il sistema operativo può ritardare la consegna. Per verificare la ricezione su un telefono, abilitare il canale gol e osservare un evento reale a schermo spento senza forzare l’arresto dell’app. Non modificare partite vere per generare avvisi di prova.

## Backend online · 15 dicembre 2026

Il progetto [MolossoLive](https://supabase.com/dashboard/project/omchlnwbwvebshcdepqa) è attivo nella regione eu-west-1. Gli accessi anonimi sono abilitati. La configurazione mobile locale in `.env.local` usa solo le due variabili pubbliche richieste. Nessuna compilazione o pubblicazione dell’APK.

### Distribuzione

- Prima delle migrazioni il database non conteneva oggetti applicativi, utenti, file, segreti Vault o migrazioni. Ho salvato lo stato logico iniziale dello schema applicativo vuoto, con privilegi e catalogo, e un archivio separato dei sorgenti. Non è stato eseguito un dump completo dei componenti gestiti da Supabase. Per le modifiche future, ora che esistono dati reali, effettuare un backup completo e verificarne il ripristino.
- Le quattro migrazioni sono state applicate attraverso il connettore Supabase. I file locali sono stati allineati alle versioni registrate da Supabase. Lo schema cumulativo rimane invariato. Non eseguire nuovamente schema.sql.
  - `20261214235441_molossolive.sql`
  - `20261214235448_matchday.sql`
  - `20261214235452_pagelle.sql`
  - `20261214235455_bar_del_molosso.sql`
- Le 9 tabelle pubbliche hanno RLS attiva. Le 7 tabelle pubblicate su Realtime sono matches, standings, players, news_videos, rating_totals, chat_messages e chat_hidden.
- Le Edge Functions sync-match-and-notify e sync-media sono attive. Il job molosso-match adatta la frequenza alla gara. Il job molosso-media parte al minuto zero di ogni ora. Le fonti esterne possono introdurre ritardi.
- Vault contiene molosso_url e molosso_cron. La chiave casuale di 256 bit è stata generata nel database. Per questo progetto il codice delle funzioni verifica l’impronta SHA-256 della chiave dedicata senza includerne il valore. Le richieste senza il segreto ricevono HTTP 401. Non serve impostare CRON_SECRET ora. Se presente, questa variabile Edge ha precedenza e deve coincidere con il valore nel Vault. Per ruotare il segreto, aggiornare anche il verificatore e distribuire nuovamente le funzioni. Limitare gli accessi SQL diretti alla coda interna di pg_net, che contiene le intestazioni durante l’invio.
- Il collegamento è avvenuto tramite il connettore con accesso al progetto. La CLI sul PC non è autenticata. Docker e Podman risultano assenti. Il login CLI e il motore per i dump sono da predisporre se si usa scripts/deploy-backend.ps1 per interventi futuri.

### Verifiche

Le due funzioni hanno restituito HTTP 200 al primo invio e al ciclo automatico delle 01:00 italiane del 15 dicembre 2026, senza avvisi. Sono stati letti tramite Data API 35 incontri, 18 squadre, 27 giocatori attivi e 23 contenuti multimediali. L’anteprima in Chrome ha caricato Live, Media e Pagelle da Supabase. Due client di test sullo stesso canale separato hanno verificato l’ingresso e l’uscita via Presence. Nessun messaggio di prova è stato scritto nella chat.

I controlli su ruoli e permessi hanno confermato il blocco delle letture senza sessione di push_tokens, fan_ratings e chat_messages. Anche con sessione il client non può leggere i token né importare risultati. Supabase segnala le policy compatibili con gli utenti anonimi, incluse quelle di chat e voti e quelle delle tabelle di sistema cron. L’app usa volutamente sessioni anonime. Prima della distribuzione pubblica verificare i limiti antiabuso e che private, net, vault e cron restino esclusi dalla Data API.

Passati TypeScript senza emissione, 27 test mobile, 11 test Deno, il controllo dei due entrypoint e i test su PostgreSQL temporaneo con tutte le migrazioni. Le verifiche di concorrenza per invio, segnalazioni e voti sono state svolte sul database temporaneo.

### Android, Firebase ed Expo

- [Firebase MolossoLive](https://console.firebase.google.com/project/molossolive/settings/general) ha un’app Android con identificativo `it.molossolive.app`. Il file client `google-services.json` deve rimanere nella cartella dell’app. L’identificativo è registrato su Firebase. La disponibilità su Google Play non è stata verificata.
- [Expo MolossoLive](https://expo.dev/accounts/subzillamark/projects/molossolive) usa il progetto EAS `68587d84-38d5-42f7-be2d-3c52bace93d6`. Il profilo `preview` prepara un APK interno. Il profilo `production` prepara un Android App Bundle per lo store. In entrambi gli ambienti ho verificato la corrispondenza delle due variabili pubbliche con il [progetto Supabase](https://supabase.com/dashboard/project/omchlnwbwvebshcdepqa) usato sul PC.
- L’account Google `expo-fcm` usa il ruolo dedicato `MolossoExpoPush`, che concede solo `cloudmessaging.messages.create` su questo progetto. La chiave privata è stata creata in memoria e caricata nelle credenziali Android FCM v1 di Expo. Non servono chiavi private nei file dell’app.

### Verifiche Android

Firebase ha restituito HTTP 200 nella [modalità di convalida senza consegna](https://firebase.google.com/docs/reference/fcm/rest/v1/projects.messages/send). Ho verificato su Expo la corrispondenza della credenziale e controllato il canale Android `gol` usato anche dalla funzione Supabase. Sono passati il controllo TypeScript, 27 test dell’app e 18 controlli Expo Doctor.

### Prima prova sul telefono

1. Quando autorizzi la compilazione, usa il profilo Android `preview`. Al primo avvio della compilazione EAS servirà una chiave di firma Android. Per una prima installazione si può farla generare a Expo. Conservala per gli aggiornamenti della stessa app.
2. Installa l’APK su un telefono Android fisico, apri MolossoLive e consenti le notifiche. Nella scheda Live verifica che la campanella sia attiva.
3. Controlla la registrazione su Supabase senza esporre il token. Prova un avviso destinato solo al telefono di test, con l’app aperta, in background e chiusa. Toccando l’avviso si deve aprire la partita corretta. Disattiva gli avvisi dalla campanella e verifica la preferenza.
4. Prova anche pagelle, chat tra due telefoni, fotocamera e condivisione. Prima della distribuzione pubblica ricontrolla le protezioni antiabuso e i permessi dell’app.

La consegna tramite Expo fino al dispositivo resta da verificare. L’anteprima web e Expo Go sono esclusi dalla registrazione push nel codice dell’app.

---

# Archivio dei rapporti precedenti

Le note che seguono descrivono lo stato prima del collegamento e includono i nomi originari delle migrazioni. Per lo stato attuale consultare la sezione Backend online.

## Aggiornamento del 15 dicembre 2026

La quarta migrazione, `20261214233613_bar_del_molosso.sql`, aggiunge la chat. Le RPC autenticate `chat_identity`, `chat_send` e `chat_report` gestiscono pseudonimi, invio e segnalazioni. Le due tabelle aggiunte a Realtime sono `chat_messages` e `chat_hidden`. Abilitare l’accesso anonimo, verificare la pubblicazione e consentire Presence sul canale pubblico `bar-del-molosso`. I dettagli operativi sono nel README.

Lo schema completo ha superato i test su PostgreSQL temporaneo, inclusi invii e segnalazioni simultanee. Gli advisor locali non hanno segnalato avvisi di livello warn o superiore. Restano da eseguire la distribuzione sul progetto dedicato e il collaudo con più dispositivi. Nessun APK generato.

## Aggiornamento Pagelle

**Stato al 14 dicembre 2026**. Codice integrato nel progetto esistente e verifiche locali concluse. Nessuna compilazione dell’app. Manca il collegamento al progetto Supabase dedicato. Il database remoto, le Edge Functions, i segreti, le notifiche e i cron non sono stati modificati. I test su telefono di vibrazione, acquisizione PNG e menu di condivisione restano da eseguire.

La scheda apre l’ultima gara conclusa e carica la rosa attiva della stagione. La fonte non certifica le presenze dei singoli. I giocatori non valutati rimangono senza voto. Ogni sessione anonima persistente può modificare il proprio voto per giocatore e partita. Il dispositivo usa la rosa locale di 27 giocatori per l’anteprima personale se i dati remoti non sono disponibili.

La media complessiva è la somma di tutti i voti divisa per il numero dei voti. Per il Molosso del Match conta la media individuale non arrotondata, poi il numero di voti ricevuti e infine l’ordine alfabetico. La grafica dorata 9∶16 mostra il podio, la media, il risultato e la data. Il menu nativo consente di scegliere fra le app che accettano l’immagine. Sul web è disponibile l’anteprima.

### File e dipendenze

- Aggiornati `app/(tabs)/pagelle.tsx`, `app/partita.tsx`, `components/Stadium.tsx` e `services/club.ts`. La tab e il dettaglio condividono la stessa interfaccia di voto.
- Creati `components/RatingBoard.tsx`, `components/RatingStory.tsx`, `lib/ratings.ts` e `lib/useRatings.ts`. Aggiornati `lib/matchday.ts`, `README.md` e `BACKEND.md`.
- Aggiunto `@react-native-community/slider@5.0.1` in `package.json` e `package-lock.json`. Riutilizzati expo-haptics, react-native-view-shot ed expo-sharing.
- Creata `supabase/migrations/20261214222112_pagelle.sql`. Aggiornati `supabase/schema.sql`, `supabase/tests/database.mjs` e `scripts/test-mobile.mjs`. Salvato il backup locale prima delle modifiche.

### Dati e verifica

La migrazione conserva i voti storici. Accetta per le nuove scritture valori da 4 a 10 a intervalli di mezzo punto. La RPC `submit_ratings` registra una pagella in una transazione e applica le policy RLS di `fan_ratings`. Un trigger tiene aggiornati i totali per calciatore e partita, anche in caso di rettifica o eliminazione dell’utente. Il client legge solo i propri voti e gli aggregati pubblici. La pubblicazione `supabase_realtime` deve includere `players` e `rating_totals`. La migrazione aggiunge entrambe se la pubblicazione esiste. Il client ricontrolla le medie ogni 30 secondi con la schermata attiva.

Controlli locali superati con TypeScript senza emissione, 18 test mobile con servizi simulati, 10 test Deno, controllo delle dipendenze Expo e 18 controlli Expo Doctor. PostgreSQL 17 temporaneo ha verificato le tre migrazioni, anche con un voto storico da 3, due sessioni simultanee, rettifiche, invii ripetuti, voti fuori scala, rifiuto di pagelle parzialmente invalide, conteggi, isolamento e pubblicazione Realtime. Il test delle pianificazioni usa sostituti locali di Vault, cron e net. Il servizio Realtime ospitato resta da provare con due dispositivi.

## Aggiornamento Matchday

Alla prima migrazione segue `20261214220530_matchday.sql`. Entrambe sono state provate su PostgreSQL temporaneo. Lo schema completo corrisponde alla concatenazione delle migrazioni. Non eseguire anche schema.sql quando si usa db push. Nessuna modifica remota è stata eseguita per questa schermata.

Per attivare la home sul server dedicato seguire la procedura di collegamento e distribuzione più avanti. Controllare che la pubblicazione `supabase_realtime` esista e includa matches, standings e news_videos. La nuova migrazione aggiunge i campi won, drawn e lost, il ciclo di vita delle dirette, la preferenza privata muted e la RPC goal_alerts. Il consenso del sistema operativo resta necessario. Il codice server conserva la preferenza anche al cambio di token.

Ridistribuire entrambe le funzioni dopo la migrazione. Il job dedicato alla radio controlla la diretta ogni 30 secondi nella finestra di gara. Verificare che sync_stream non compaia negli avvisi. Quando il canale conferma una diretta viene aggiornato live_checked_at. La fine della trasmissione imposta is_live a false e conserva il contenuto. Nessuna diretta viene simulata nell’app offline. Le verifiche locali non coprono l’apertura effettiva del player, i permessi su dispositivo o il collegamento al servizio Realtime ospitato.

## Rapporto precedente

Aggiornamento successivo al rapporto iniziale. La navigazione ora usa `app/(tabs)/_layout.tsx`. La schermata iniziale è `app/(tabs)/index.tsx` e la condivisione dello stemma è in Curva. Il codice in precedenza in `services/notifications.ts` si trova in `lib/notifications.ts`. Vedi [README](README.md) per i controlli aggiuntivi e le dipendenze operative.

**Stato** — Integrazione locale completata e verificata a livello di codice e dati. Nessuna distribuzione remota. L’esportazione Expo già avviata è stata interrotta su richiesta, con directory di destinazione vuota. Nessun APK, IPA o bundle consegnato. L’interfaccia e le notifiche su dispositivo restano da provare.

## Progetto e conservazione

Cartella originale `C:\Users\marco\OneDrive\Desktop\2026-12-14\new-chat\MolossoLive`. Nessuna reinizializzazione Expo, nessun repository Git rilevato. Lo ZIP precedente conteneva il frontend. Non è stato trovato un pacchetto backend nelle cartelle controllate. Conservati grafica, tema Dark Stadium, condivisione e avvio Windows. Il backup TAR prima degli interventi include tutti i sorgenti, la configurazione e gli asset, esclusa la cartella rigenerabile node_modules.

SHA-256 del backup `DC22F97D9AD90CF707CCDAA717FD56858C3E6B0177A49C531625865B412D417B`.

## Cosa è disponibile

| Area | Verifica locale | Stato remoto |
| --- | --- | --- |
| App | TypeScript senza emissione, dipendenze ed Expo Doctor superati | Nessuna build |
| Database | Migrazione `20261214183755_molossolive.sql` eseguita su PostgreSQL 17.12 temporaneo | Nessuna migrazione applicata |
| Funzioni | Entrambi i gestori eseguiti con feed reali e trasporto Supabase simulato | Nessuna funzione distribuita |
| Cron | SQL verificato con sostituti locali di Vault, cron e net | Attivi. Controllo sportivo adattivo e media ogni ora |
| Push | Registrazione SQL e coda testate, risposte HTTP Expo simulate | Nessun dispositivo registrato o messaggio inviato da questa sessione |

La CLI Supabase 3.6.0 è stata installata nell’area di lavoro. Manca il login CLI. Il connettore Supabase vede soltanto un progetto inattivo di nome diverso, che non è stato modificato. Nessun backup remoto eseguito. Docker non risulta disponibile sul PATH. Il database di prova è temporaneo e non alimenta l’app.

## File

- Modificati `app/index.tsx`, `app/_layout.tsx`, `app.json`, `tsconfig.json`, `package.json`, `README.md`. Il tema e gli asset originali sono invariati.
- Creati `package-lock.json`, `.env.example`, `lib/supabase.ts`, `services/club.ts`, `services/notifications.ts`, `components/Stadium.tsx`, `app/partita.tsx`, `constants/offline.json`.
- Creati `supabase/schema.sql`, `supabase/migrations/20261214183755_molossolive.sql`, `supabase/config.toml`, `supabase/cron.sql`, `supabase/.gitignore`, `scripts/deploy-backend.ps1` e `BACKEND.md`. Schema e migrazione hanno lo stesso contenuto. Applicare solo la migrazione.
- In `supabase/functions/` sono nuovi `sync-match-and-notify/index.ts`, `sync-media/index.ts`, `_shared/jobs.ts`, `_shared/parsers.ts`, `deno.json`, `deno.lock`, `jobs_test.ts` e `check_sources.ts`. Test SQL in `supabase/tests/database.mjs`.

### Dipendenze e verifiche

Ripristinate le dipendenze mancanti, tra cui lucide-react-native 0.562.0 e @supabase/supabase-js 2.120.0. Aggiunti @react-native-async-storage/async-storage 2.2.0 e react-native-url-polyfill 3.0.0. Aggiornati expo 54.0.38, expo-asset 12.0.14, expo-constants 18.0.14. Integrati expo-device 8.0.10 ed expo-notifications 0.32.17, già previsti. Cheerio 1.2.0 è riservato a Deno. Strumenti locali separati dall’app includono Deno 2.9.9, embedded-postgres 17.12.0-beta.19 e pg 8.23.1.

- `npm run typecheck` con `tsc --noEmit` riuscito. `npm ls --depth=0` e `expo install --check` riusciti. Expo Doctor 18/18.
- Audit npm iniziale con 44 segnalazioni, di cui 3 critiche. Dopo correzioni compatibili, lockfile rigenerato e vincoli PostCSS 8.5.23 e tar 8.0.2, restano **27 segnalazioni, 4 alte e 23 moderate**. Le alte coinvolgono image-size, decode-uri-component, query-string ed expo-router. Nessuna critica. Non è stato forzato l’aggiornamento principale del router. Rivedere le segnalazioni prima della pubblicazione e verificare Metro con una build autorizzata.
- Deno check e lint riusciti. **9 test su 9** per HTML, JSON, RSS, Atom YouTube, filtro data e URL, autenticazione, errori, fallback, concorrenza e risposte Expo. Il caso di errore del database produce deliberatamente un messaggio di errore nel log dei test.
- I due gestori hanno interrogato le fonti pubbliche senza avvisi il 14 dicembre. Importati due volte nel PostgreSQL temporaneo 35 incontri, 18 squadre, 27 giocatori e 23 contenuti, senza crescita dei conteggi. Il campione reale comprendeva partite programmate e concluse. Lo stato live e gli incrementi sono stati simulati.
- PostgreSQL reale con ruoli, utenti di prova e funzione auth.uid() locale. Verificati lettura pubblica, isolamento dei voti, token non leggibili, registrazione ripetuta e token malformato. Due connessioni hanno scritto lo stesso gol e richiesto contemporaneamente la coda. Risultato di una consegna per quel token. Verificati anche gol avversario, più gol, correzione, nuovo tentativo e stato finale. Il test cron ha eseguito due volte le pianificazioni e controllato destinazioni e intestazioni con estensioni simulate. Nessun test del gateway remoto, di un vero scheduler o della consegna FCM/APNs.

### Fonti verificate con HTTP 200

- [Calendario JSON](https://www.nocerinalive.it/wp-json/nli-native/v1/campionato) con 34 giornate e una partita di coppa. [Calendario HTML](https://www.nocerinalive.it/risultati-serie-d/) con le 34 partite di campionato, senza coppa.
- [Classifica JSON](https://www.nocerinalive.it/wp-json/nli-automation/v1/classifica) e [classifica HTML](https://www.nocerinalive.it/classifica-nocerina/) con 18 squadre. [Rosa](https://www.nocerinalive.it/rosa-nocerina/) con 27 giocatori.
- [RSS NocerinaLive](https://www.nocerinalive.it/feed/) e [RSS ForzaNocerina](https://www.forzanocerina.it/feed/) con 18 elementi selezionati. [Canale Nocerina Live](https://www.youtube.com/channel/UCnQGBCOWu-Zk9QLcgrElTlA) e relativo [feed Atom](https://www.youtube.com/feeds/videos.xml?channel_id=UCnQGBCOWu-Zk9QLcgrElTlA) con 5 video selezionati. Il filtro considera 30 giorni. L’archivio conserva gli URL per prevenire duplicati. Le fonti possono cambiare formato, disponibilità e frequenza di aggiornamento.

## Scelte operative

La home conserva lo stemma e la condivisione. Sotto sono disponibili partite, classifica, rosa, notizie e video. La copia offline datata del 14 dicembre consente la consultazione senza credenziali e non si aggiorna da sola. I voti da 4 a 10 a intervalli di mezzo punto sono disponibili a partita conclusa per i giocatori della rosa della stagione. La fonte non certifica le presenze dei singoli nella partita. L’identità è una sessione anonima persistente. Il vincolo garantisce un voto modificabile per sessione, giocatore e partita, non l’identificazione della persona su più dispositivi.

Le policy pubbliche coprono partite, classifica, rosa e media. I voti sono personali. I token si registrano tramite RPC autenticata e non sono leggibili dal client. Solo le funzioni server usano una chiave privilegiata. La coda privata usa un vincolo univoco per gara, gol e dispositivo e un blocco SKIP LOCKED. Il primo import non notifica risultati storici. Le letture di rete hanno tre tentativi. I rifiuti espliciti per limiti Expo hanno fino a quattro tentativi entro la finestra utile. Se manca la risposta dopo l’invio, la consegna resta incerta e non viene reinviata automaticamente. Questo riduce i duplicati ma può perdere notifiche. Un ticket accettato non certifica la consegna al telefono. Non è implementato il controllo differito delle ricevute Expo.

## Collegamento e distribuzione del solo backend

1. Aprire PowerShell. Autenticarsi nel browser e individuare il riferimento del progetto MolossoLive. Se il progetto dedicato non compare, fermarsi prima del collegamento e verificare l’account o l’organizzazione. Non è stato creato alcun progetto.

```powershell
Set-Location -LiteralPath 'C:\Users\marco\OneDrive\Desktop\2026-12-14\new-chat\MolossoLive'
npx.cmd --yes supabase@3.6.0 login
npx.cmd --yes supabase@3.6.0 projects list
$ref = Read-Host 'Project ref di MolossoLive'
npx.cmd --yes supabase@3.6.0 link --project-ref $ref
```

2. Nel solo progetto corretto attivare gli accessi anonimi in Authentication. Verificare che la Data API esponga public e mantenga private escluso. Configurare limiti sugli accessi anonimi prima dell’apertura al pubblico. Impostare nel Vault del database `molosso_url` uguale a `https://<ref>.supabase.co` senza slash finale. Generare con un gestore di password un valore casuale di almeno 32 byte e salvarlo sia in Vault come `molosso_cron` sia nei segreti Edge come `CRON_SECRET`. La verifica avviene nell’handler tramite l’intestazione x-cron-secret. Se Expo Push Security è abilitato, aggiungere `EXPO_ACCESS_TOKEN` solo ai segreti Edge. Non inserire segreti nella chat, nell’app o nel repository.
3. Verificare la disponibilità di Docker per i dump CLI e di un backup ripristinabile della piattaforma se il database contiene già dati. I dump logici della CLI non includono tutti gli oggetti gestiti da Supabase o i file di Storage. Dalla stessa finestra eseguire il comando seguente solo dopo avere verificato il progetto.

```powershell
.\scripts\deploy-backend.ps1 -ProjectRef $ref
```

Lo script è stato controllato sintatticamente, mai eseguito contro un remoto. Richiede un progetto attivo di nome MolossoLive. Mostra tabelle e migrazioni, salva schema, dati e ruoli in `%LOCALAPPDATA%\MolossoLive\backup`, verifica la presenza dei file e le voci Vault, mostra il dry run e richiede il normale consenso CLI. Interrompere se compare una migrazione inattesa o se esistono tabelle in conflitto. Esegue push, advisors, deploy, cron e controllo pianificazioni. Non esegue reset. Proteggere le copie del database. Verificare gli esiti delle chiamate HTTP e i log delle due funzioni dopo il primo ciclo. Controllare che molosso-match e molosso-media siano attivi. Il SQL usa [Vault, pg_cron e pg_net](https://supabase.com/docs/guides/functions/schedule-functions).
4. Nell’app copiare `.env.example` in `.env.local` se assente e compilare soltanto `EXPO_PUBLIC_SUPABASE_URL` e `EXPO_PUBLIC_SUPABASE_ANON_KEY` con URL e chiave pubblicabile o anon del progetto corretto. Per le notifiche mancano il projectId EAS, gli identificatori definitivi Android e iOS e le credenziali FCM/APNs. Nessun identificativo è stato inventato. Alla futura autorizzazione della build, seguire la [configurazione Expo](https://docs.expo.dev/push-notifications/push-notifications-setup/) e verificare consenso, primo piano, background, avvio da chiuso e apertura della partita.

## Ripetere i controlli senza generare l’app

```powershell
npm.cmd run typecheck
npx.cmd expo install --check
npx.cmd --yes expo-doctor
npm.cmd audit
Push-Location supabase\functions
npx.cmd --yes deno@2.9.9 check sync-match-and-notify/index.ts sync-media/index.ts
npx.cmd --yes deno@2.9.9 lint
npx.cmd --yes deno@2.9.9 test jobs_test.ts
npx.cmd --yes deno@2.9.9 run --allow-net=www.nocerinalive.it,www.forzanocerina.it,www.youtube.com --allow-env=NODE_DEBUG,NODE_ENV check_sources.ts
Pop-Location
$test = (Resolve-Path supabase\tests\database.mjs).Path
$dir = New-Item -ItemType Directory -Path (Join-Path $env:TEMP ([guid]::NewGuid().ToString()))
Push-Location $dir.FullName
npm.cmd install --prefix . embedded-postgres@17.12.0-beta.19 pg@8.23.1
node $test
Pop-Location
```

Il test database crea un’istanza temporanea su loopback con password casuale e la arresta al termine. Senza argomento aggiuntivo esegue i casi sintetici. Il controllo delle fonti è di sola lettura e simula le RPC.

## Cronometro e moderazione · 16 dicembre 2026

La funzione sportiva riconosce le fasi comunicate dal calendario e dalla cronaca. Conserva in `matches.commentary` la fase, i minuti annunciati (`first_added`, `second_added`) e il riferimento stimato della ripresa (`second_since`). Il tempo trascorso è calcolato sul dispositivo. I secondi del cronometro non causano scritture sul server. L'ora della ripresa si ricava dalla prima osservazione del secondo tempo e dal minuto indicato, con il ritardo proprio della fonte e dell’intervallo di controllo.

La migrazione `20261216095723_delete_bar_message.sql` aggiunge `delete_bar_message(p_id uuid)`. La funzione privata verifica l'identità tramite `bar_admin('status')` e cancella solo la riga indicata. La cancellazione rimuove le dipendenze in cascata, compresi gli avvisi ancora in coda, e azzera il riferimento nelle risposte. La sessione anonima e gli altri utenti non possono eseguire l'operazione. Le app ricevono l'evento DELETE su `chat_messages`.

## Regia Live del proprietario

Applicare `20261216125246_owner_live_desk.sql` prima di aggiornare `sync-match-and-notify` e distribuire i client. Per un nuovo database la stessa modifica è inclusa in `schema.sql`. Non eseguire entrambi sullo stesso schema.

- `public.live_desk` passa il controllo alla funzione privata che verifica la sessione e l'identità Google del singolo proprietario tramite `bar_admin`. Le sessioni anonime e gli altri tifosi non possono modificare i dati. Nessuna chiave privilegiata è inclusa nell'app.
- `matches.desk` è pubblico in lettura come la partita. Contiene revisione, controlli manuali, eventuale riferimento temporale, ID video e una copia degli eventi automatici. Non inserire dati personali o credenziali. Il trigger preserva i campi bloccati durante la sincronizzazione. La funzione rifiuta modifiche basate su risultati superati e controlla la lista eventi prima di correggerla.
- La chiamata interna `x-molosso-job: desk` usa il segreto cron già presente in Vault. Dopo il commit la funzione serve le code di notifiche senza interrogare fonti sportive. Il processo periodico riprende le richieste pendenti. Il topic opzionale `bulletin` è disattivato per impostazione predefinita. Il server accetta una riga di 3–180 caratteri, impone 30 secondi tra invii e blocca lo stesso testo per 10 minuti.
- Per le prove usare `supabase/tests/database.mjs`, `supabase/functions/jobs_test.ts` e `npm run test:mobile`. Le simulazioni usano dati locali. In produzione, la sola verifica `x-molosso-job: check` controlla fonti e canali senza scrivere risultati o inviare avvisi.

### Conferma automatica del risultato

La migrazione `20261216130556_auto_resume_score.sql` aggiorna `sync_sport`. Per una partita bloccata dalla regia, una rilevazione successiva a `observed_at` con lo stesso ID, squadre, orario e identico punteggio rimuove i vincoli su risultato e cronaca. Non servono interventi del telefono. Una revisione nuova invalida i comandi ancora aperti e `aligned_from` indica alla regia quale intervento è stato confermato. Nella stessa sincronizzazione il servizio rilegge la cronaca pubblicata prima di unire i dati della fonte, così una lista di marcatori incompleta non cancella il nome appena inserito. La conferma non aumenta il punteggio e non genera una seconda notifica gol.
