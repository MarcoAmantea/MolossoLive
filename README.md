# MolossoLive

## Statistiche stagionali e Matchday per Android

Dal menu apri **Statistiche stagionali**, oppure scegli **Marcatori del girone H** nella classifica. Per il 2026/27 la base [Calciotel](https://www.calciotel.it/classifica-marcatori/serie-d-girone-h/00021/2026) copre le prime 16 giornate. Il processo orario `sync-media` confronta il [calendario di NocerinaLive](https://www.nocerinalive.it/wp-json/nli-native/v1/campionato) con i tabellini di Tutto Calcio Campano, NocerinaLive e CalcioWebPuglia. Conta ogni gara conclusa una sola volta e scarta le autoreti dal totale dei calciatori. La copia locale conserva l'ultimo aggiornamento. Il campo `coverage.done` di `season_scorers` contiene risultato e fonte delle gare successive alla base. `coverage.pending` indica quante gare finali attendono dati completi o presentano discrepanze. Una rettifica a una partita già conteggiata richiede verifica.

Il recupero opzionale da API-Football usa la chiave server già configurata e al massimo tre coppie di richieste in 24 ore, riservando al live le sue 92 richieste. Se la fonte manca, le cronache restano attive. Il rapporto di `sync-media` include `stats` e `warnings`. Per inizializzare una nuova installazione del database importa `constants/scorers.json` tramite `store_scorers` con ruolo di servizio e carica `constants/assists.json` dopo le relative partite. La migrazione riconosce la copia di produzione della 16ª giornata. Per una nuova stagione occorre verificare girone, squadre, codice della competizione e nuova base.

Il rendimento della Nocerina esclude la Coppa. Le presenze includono i subentrati dei tabellini riconosciuti e la media delle pagelle pesa ogni voto allo stesso modo. Gli assist della Nocerina sono parziali. La funzione confronta le azioni con i nomi della rosa e i gol, riprova per sette giorni e inserisce solo le attribuzioni univoche, senza sostituire i dati già presenti in `season_assists`. Ogni riga riporta `match_id`, `credit_no` (numero progressivo del gol della Nocerina), `player` e `source`.

Il widget richiede una nuova build Android con le stesse due variabili pubbliche Supabase dell’app. Il plugin Expo genera codice e risorse al prebuild. Scegli **Impostazioni e notifiche → Aggiungi widget alla Home**, oppure tieni premuta la Home e cerca MolossoLive in Widget. Il countdown usa il cronometro del sistema. Con l’app chiusa i cambi arrivano tramite le notifiche di partita ricevute e i controlli di Android. Il controllo aggiuntivo durante la gara è indicativo ogni due minuti e non risveglia il telefono. Il sistema può ritardare gli aggiornamenti. Tocca **Aggiorna** per rileggere il calendario o la scheda per aprire la partita.

Per verificare le priorità della partita con un JDK, esegui `javac -encoding UTF-8 -d .expo/widget-test plugins/widget/MatchTime.java scripts/WidgetTimeTest.java` e poi `java -ea -cp .expo/widget-test it.molossolive.app.WidgetTimeTest`. Per le statistiche esegui `npm run test:mobile`. Sul dispositivo prova anche il primo inserimento, la riapertura dal widget, il cambio d’orario, le notifiche a schermo spento e la rimozione dell’ultima istanza.

Il backend è stato attivato il 15 dicembre 2026. Le due sincronizzazioni automatiche sono verificate sul progetto Supabase dedicato. Per le installazioni da un nuovo PC o tramite EAS servono le due variabili pubbliche del progetto. Vedi [stato e controlli](BACKEND.md).

Per risultati, classifica, rosa, notizie, pagelle e notifiche consulta [integrazione Supabase e stato dei test](BACKEND.md). Senza configurazione la home mostra dati offline datati. I controlli senza build sono riportati alla fine del documento.

App React Native con TypeScript in modalità strict, Expo Router e tema Dark Stadium. La barra flottante apre cinque sezioni.

| Scheda | Contenuti |
| --- | --- |
| Live | Match Center, calendario e classifica |
| Media | Notizie, interviste, conferenze e highlights |
| Bar | Chat live a schermo intero, raggiungibile dal pulsante centrale |
| Curva | Foto Matchday con quattro cornici, canzoniere, sette suoni e condivisione del logo |
| Arena | Rigori, pronostici, figurine, quiz di 30 domande e Museo dal 1910 |

## Versione web su Netlify

Per lo sviluppo usa `npm run web` e apri l'indirizzo locale stampato da Expo. Per pubblicare, esegui `npm run build` dalla cartella MolossoLive. Expo genera `dist` con `index.html`, le risorse e la regola di navigazione di `public/_redirects`. Carica soltanto `dist` su [Netlify Drop](https://app.netlify.com/drop). Per gli aggiornamenti ripeti la build e trascina `dist` nella pagina Deploys dello stesso sito per mantenere l'indirizzo.

La build locale legge `EXPO_PUBLIC_SUPABASE_URL` e `EXPO_PUBLIC_SUPABASE_ANON_KEY` da `.env.local`. Se colleghi un repository, `netlify.toml` imposta il comando e la cartella di pubblicazione. Configura entrambe le variabili pubbliche nell'ambiente di build Netlify. Lascia fuori dal sito il file di ambiente e le chiavi private.

## Curva

**Foto Matchday** permette di scattare con la fotocamera anteriore o posteriore e di scegliere un’immagine dalla galleria. Per usare la fotocamera si tocca il pulsante dedicato. L’app interrompe l’anteprima quando si lascia la scheda. Le quattro cornici si possono provare prima e dopo lo scatto.

- Tramonto usa un panorama illustrato. San Francesco Live privilegia la partita in corso, poi quella di oggi in ora italiana e quindi l’ultima conclusa. Prima del calcio d’inizio compare l’orario. La copia offline è segnalata nella schermata.
- Gazzetta inserisce la foto sotto la testata sportiva con il titolo e il risultato.
- Oro 1910 trasforma lo scatto in una figurina da collezione con bordi dorati.
- Curva Sud usa la foto reale del San Francesco in una cornice ispirata a un biglietto da stadio.

Su Android e iOS “Salva e Condividi nelle Storie” prepara un JPEG verticale 1080 × 1920, salva la composizione nella galleria e apre il menu di condivisione. Se il salvataggio fallisce si può comunque condividere. Le destinazioni dipendono dalle app installate. Nessuna foto viene inviata a Supabase. Sul web è disponibile l’anteprima.

**Canzoniere** mostra i quattro audio inclusi anche offline. Ogni lettore riporta titolo, contesto, durata quando disponibile e comandi di ascolto e download. La ricerca considera titolo e contesto. Con **Proponi** si sceglie un file MP3, M4A, AAC, WAV o OGG fino a 12 MB e si invia il titolo con un eventuale contesto. Le registrazioni dei tifosi richiedono internet e compaiono solo dopo l’approvazione. Vedi [Guida alla moderazione](BACKEND.md).

Fonti storiche dei cori inclusi

- [Giocatore che scendi in campo](https://www.footballa45giri.it/coro-stadio-nocerina-giocatore-che-scendi-in-campo/) e la variante [Tu sei un Rossonero](https://www.fanchants.com/football-songs/sg-nocerina-chants/molosso-che-scendi-in-campo/)
- [Ovunque ti seguirem](https://www.footballa45giri.it/tifosi-nocerini-musica-gam-gam/)
- [Amore mio](https://www.youtube.com/watch?v=N_cKXfHkdYw)

In **Curva → Foto Matchday → Condividi il logo MolossoLive** si può condividere il PNG oppure salvarlo nelle foto. L'app usa lo scudo con il molosso, distinto dallo stemma sportivo della Nocerina nelle gare.

**Soundboard Stadio** combina sette suoni stereo. “Scalda la curva” avvia insieme tamburi, battimani e pubblico. I tre accompagnamenti si possono attivare anche singolarmente. Il boato abbassa temporaneamente il volume delle basi. Trombe, sirena e triplice fischio completano il mix. Stop interrompe tutto, come l’uscita dalla scheda. Vedi [fonti audio e rigenerazione dei WAV](assets/audio/SOURCES.md).

## Apertura

All'avvio a freddo lo stemma nativo prosegue nella schermata di benvenuto con la fotografia serale dello stadio San Francesco. Si può toccare per entrare subito. L'invito alle notifiche attende la chiusura dell'introduzione.

## Tessera e profilo

Tocca lo stemma in alto a sinistra nella scheda Live. Scegli un avatar oppure una fotografia. L’app ritaglia una copia quadrata di 112 pixel e la invia come JPEG al salvataggio. Gli altri partecipanti al Bar possono vedere l’avatar. La città è facoltativa e puoi rimuoverla con la × e un nuovo salvataggio. La mappa pubblica solo i totali per città, anche quando il totale è uno. Non usa GPS. La selezione comprende centri italiani e una selezione internazionale. I dati sono un estratto di [SimpleMaps World Cities](https://simplemaps.com/data/world-cities) tramite world-cities-json su una base [Natural Earth](https://www.naturalearthdata.com/) da world-atlas.

La numerazione è un identificatore interno all’app e può avere salti. Ogni 100 XP sali di un livello. I gradi cambiano ai livelli 1, 5, 10, 20, 30 e 50. Al proprietario verificato da Supabase spettano il livello permanente MAX e il grado Leggenda della Curva. La tessera continua a indicare gli XP effettivamente guadagnati. I progressi includono le giocate e le pagelle già presenti sulla stessa identità. Il backend conta i giocatori votati per partita come un’unica pagella. Scrivere in chat non assegna punti.

Leggi [Configurazione del recupero Google](ACCESSO-GOOGLE.md) prima di attivare il pulsante. Fino a quel momento l’accesso è anonimo e la rimozione dell’app o dei dati del browser può far perdere l’accesso alla tessera.

## Arena Rossonera

Le sfide cambiano a mezzanotte italiana. Completa tre attività fra Memory, Indovina il Molosso, domanda del giorno, quiz, cinque rigori e apertura del pacchetto quotidiano. Tocca **Ritira le figurine** per aggiungere tre carte all’album. Il database rende l’operazione ripetibile senza duplicare i premi. Il completamento dei minigiochi e del quiz è dichiarato dal client, quindi i premi sono solo ludici. Il Museo mostra gli anniversari documentati il 1° febbraio, il 23 aprile, il 18 giugno e il 1° novembre.


La quinta scheda mantiene la rotta `/museo`. I giochi online usano la sessione anonima di Supabase del Bar. Senza connessione restano disponibili allenamento ai rigori, quiz e cronologia locale. I collegamenti alle fonti richiedono internet.

- Trascina il pallone verso la porta o tocca il bersaglio. La prima serie vale per la classifica settimanale e per tutti i duelli della giornata. Le sfide partono dalla classifica o dai messaggi del Bar e si accettano in **Rigori → Sfide**.
- Il pronostico sulla prossima partita in programma è modificabile prima del calcio d’inizio. Il risultato esatto vale 5 punti, il solo esito 2. La classifica stagionale segue i risultati finali, incluse le rettifiche.
- La bustina gratuita contiene due figurine base diverse e una rara o leggendaria. Le 24 figurine usano maglie e illustrazioni evocative. Si propone un solo scambio per volta. Si possono cedere soltanto doppioni in cambio di carte mancanti.

## Museo

Il Quiz del Molosso assegna un punto alla prima risposta corretta per ciascuna delle 30 domande. A ogni partita cambia l’ordine delle domande e delle quattro opzioni. Dopo ogni risposta si può leggere un approfondimento e aprire la fonte. Il grado finale va da Promessa della Sud a Leggenda della Curva con 30 su 30. Il pulsante “Gioca ancora” azzera il punteggio.

La linea del tempo comprende 17 tappe dal 1910 al 2026. Tocca una scheda per leggere il racconto e aprire la relativa fonte. La cronologia segue la [storia ufficiale della Nocerina](https://www.nocerina.it/storia/) e la [storia dello stadio](https://www.nocerina.it/stadio/). Per i titoli e il derby di Portici sono stati consultati anche il [palmarès di Archivio Nocerina](https://www.archivionocerina.it/palmares/) e la [ricostruzione di NocerinaLive](https://www.nocerinalive.it/derby-quando-la-nocerina-ne-fece-tre-alla-paganese/). Quiz e racconti funzionano offline.

## Home Live

Gli stemmi delle 17 avversarie del girone sono inclusi in `assets/opponents` con le [fonti delle immagini](assets/opponents/SOURCES.md). La scheda partita, il calendario e la classifica usano lo stesso componente `TeamBadge`. Per eventuali squadre fuori dal girone senza stemma rimane lo scudo con le iniziali.

La scheda Live legge gli incontri, la classifica e i contenuti da Supabase. Il client ascolta le modifiche a `matches`, `standings` e `news_videos` tramite [Realtime](https://supabase.com/docs/guides/realtime/postgres-changes). In primo piano ricontrolla i dati ogni minuto e consente l’aggiornamento trascinando la pagina verso il basso. Durante la partita il server punta a controllare il punteggio ogni 5 secondi, la cronaca ogni 10 e le radio ogni 30. L’app conserva sul dispositivo il calendario ricevuto. Al primo avvio mostra un indicatore mentre cerca gli incontri. Se la rete manca usa l’ultimo calendario salvato o la copia inclusa nell’app. Attivando **Calcio d’inizio e cambi di orario** si ricevono anche le variazioni di data e ora confermate in due letture della fonte principale.

La card privilegia la gara in diretta. Allo zero mantiene per un massimo di quattro ore la gara in attesa di conferma. Se non ci sono incontri in corso o in attesa mostra la prossima gara, altrimenti l’ultimo risultato disponibile. Per la Nocerina in casa mostra il [San Francesco](https://www.nocerina.it/stadio/). In trasferta evita di attribuire uno stadio non verificato. I tempi sono calcolati dagli orari assoluti e visualizzati in ora italiana. La classifica del [girone H](https://www.nocerinalive.it/classifica-nocerina/) evidenzia i posti dal 2° al 5° per i playoff e dal 13° al 16° per i playout su 18 squadre.

I marcatori confermati compaiono sotto il punteggio e nella Gazzetta. Se il risultato arriva prima del nome, la scheda mostra che la conferma è in arrivo. La notifica gol include minuto e marcatore quando sono già disponibili e attribuibili alla rete con certezza. Non viene inviata una seconda notifica per il nome.

Tocca **Cronaca** nella scheda della gara per leggere gli eventi in ordine dal più recente. Il cronometro scorre ogni secondo e il simbolo ≈ indica un tempo stimato. Quando la cronaca conferma l'intervallo, la scritta rimane fino alla ripresa o al finale. In assenza di una fase confermata, la stima prevede il recupero del primo tempo comunicato dalla fonte (tre minuti se manca) e una pausa di 15 minuti. In recupero il numero accanto al titolo appare solo se annunciato. Il tempo dopo il segno + nel cronometro indica invece quanto recupero è trascorso. Il trattino indica un evento senza minuto pubblicato. Il dettaglio della singola partita conserva la cronaca anche a gara conclusa, se disponibile.

In **Live**, la riga **Radiocronaca** mostra solo “Offline” senza collegamenti quando nessuna delle due emittenti è in diretta. Puoi scegliere tra [NocerinaLive](https://www.nocerinalive.it/diretta-nocerina/) e [ForzaNocerina](https://www.youtube.com/channel/UCYCgoqZUMXUGLTb38tpvyUA/streams) quando entrambe sono in onda. Se è disponibile una sola fonte, tocca il nome per ascoltarla. Passando all'altra emittente si chiude il lettore precedente. Se la stessa emittente cambia video durante la diretta e il nuovo collegamento è confermato, il lettore segue il nuovo video. La conferma deve essere recente, entro sei minuti, nella giornata italiana della gara, da 90 minuti prima a quattro ore dopo l'orario previsto e comunque prima dello stato finale. Il player YouTube resta visibile sopra le schede durante lo scorrimento. Si chiude con la X, al cambio scheda, quando l’app passa in background o quando scade la conferma. Se il canale impedisce l’incorporamento si può aprire YouTube. Cronaca, classifica e calendario si espandono uno alla volta.

Per il solo audio serve un flusso HTTPS separato fornito dall’emittente. Se disponibile, configura `EXPO_PUBLIC_NOCERINALIVE_AUDIO_URL` o `EXPO_PUBLIC_FORZANOCERINA_AUDIO_URL` con l’URL pubblico del flusso, senza credenziali, prima della build. L’app lo propone durante le radiocronache confermate e permette di passare a YouTube. Lascia vuota la variabile se la fonte trasmette solo su YouTube. Il lettore rispetta le [regole di riproduzione di YouTube](https://developers.google.com/youtube/terms/developer-policies) e i [requisiti per i player incorporati](https://developers.google.com/youtube/terms/required-minimum-functionality).

## Giorno della partita

Durante la diretta tocca Matchday per espandere o chiudere la cronaca. Quando è aperta, seleziona **Formazione e voto in diretta**. La formazione viene mostrata quando è disponibile un tabellino esplicitamente ufficiale e sono riconoscibili undici titolari. In attesa delle conferme il sondaggio usa la rosa della stagione. Puoi cambiare voto durante la partita. I conteggi vengono riletti ogni 20 secondi. Il sondaggio è separato dalle pagelle. Dal calendario apri una partita conclusa per salvare o condividere la grafica finale.

Da **Live → Menu → Impostazioni e notifiche → Dentro l’app** puoi disattivare l’esultanza in primo piano. Il punteggio iniziale non attiva effetti. Un gol successivo della Nocerina attiva un breve boato, la vibrazione dove disponibile e i coriandoli se il dispositivo consente le animazioni.

## Bar del Molosso

Il pulsante centrale mostra un pallino verde quando ci sono tifosi connessi e uno dorato se ci sono nuovi messaggi dopo l’ultima lettura. Testi e nickname restano dentro il Bar.

Il ruolo Proprietario · Super admin è assegnato dall’amministratore del database in `private.bar_owner` a un singolo account Supabase e alla sua identità Google verificata. Il server ricontrolla entrambi a ogni operazione. Nessun indirizzo email viene inviato ai tifosi.

Dalla Tessera del tifoso o dalla campanella del Bar scegli **Gestisci il Bar**. Verifica il conteggio, digita `SVUOTA` e premi **Svuota chat**. L’eliminazione è definitiva per tutti e comprende messaggi nascosti, reazioni, segnalazioni e relativi avvisi in coda. Restano le tessere, i progressi e i nuovi messaggi inviati dopo il conteggio. Le notifiche già consegnate restano sui dispositivi. Una nuova anteprima sostituisce la precedente. La conferma è monouso e scade dopo cinque minuti.

Scorri verso destra per rispondere. Il doppio tocco aggiunge o rimuove 🔥. Premi a lungo o usa i tre puntini per scegliere una reazione, menzionare, segnalare, bloccare o sfidare. La campanella del Bar consente di silenziare i suoi avvisi per una o otto ore o fino alla riattivazione. Da lì puoi sbloccare gli utenti. Il blocco nasconde i loro messaggi a chi lo ha impostato e ne interrompe gli avvisi. La chat resta uno spazio comune. Il punto dorato segnala nuovi messaggi dalla precedente visita.


La chat si apre dal pulsante Bar. Al primo ingresso scegli nickname e settore. La matita permette di cambiarli in seguito. AsyncStorage conserva il profilo sul dispositivo. I messaggi già pubblicati mantengono il nickname e il settore utilizzati all’invio. Il settore è una preferenza dichiarata dal tifoso.

Il pallino verde indica il numero di identità distinte con il Bar aperto in primo piano. Chi osserva il contatore da Live non viene conteggiato. Il conteggio usa [Supabase Presence](https://supabase.com/docs/guides/realtime/presence). Un’identità corrisponde a una sessione anonima persistente. La stessa persona può avere più identità se usa dispositivi diversi o elimina i dati dell’app.

La chat carica gli ultimi 100 messaggi visibili e ascolta gli inserimenti con [Postgres Changes](https://supabase.com/docs/guides/realtime/postgres-changes). Il client aggiorna anche la cronologia al ritorno in primo piano e ogni 30 secondi. I messaggi possono contenere fino a 500 caratteri. Il filtro dei termini vietati è locale e modificabile in `lib/chat.ts`. Un client modificato può aggirarlo.

Il database controlla l’intervallo di tre secondi per identità e accetta una sola segnalazione per messaggio da ciascun altro utente. Alla terza segnalazione distinta nasconde il messaggio anche all’autore. La tabella pubblica `chat_hidden` comunica solo l’ID che deve scomparire dai dispositivi. Le regole RLS escludono il testo dalle successive letture della chat. Le segnalazioni e il collegamento tra account e pseudonimo restano nello schema privato. Non è prevista la cancellazione automatica dei messaggi.

Senza configurazione Supabase il Bar mostra un’anteprima locale dichiarata. Il nickname resta sul dispositivo. I messaggi di prova e le segnalazioni non raggiungono altri utenti e si azzerano quando si chiude la chat. Il pallino grigio segnala l’assenza di un conteggio reale.

## Media

Media mostra **Tutti**, **Notizie** e **Video**. Con **Tutte le fonti**, la prima scheda di ciascuna testata presenta il suo ultimo contenuto per il filtro attivo. Gli altri elementi seguono l’ordine dal più recente, senza duplicare gli URL. Il menu in alto consente di isolare ForzaNocerina o NocerinaLive su tutto l'archivio. I filtri agiscono su `news_videos` prima della paginazione in gruppi di 24. Scorri per caricare altri risultati e trascina verso il basso per rileggere il database. Il server raccoglie i due feed RSS e i due canali YouTube ogni ora.

Su Android e iOS il player YouTube usa un modal con WebView. Le notizie si leggono nel browser integrato di expo-web-browser. Sul web si usano il player incorporato e una finestra del browser per gli articoli. La scheda può mostrare i 48 contenuti locali di entrambe le testate con data e orario italiani anche senza Supabase. Il contenuto completo degli articoli e la riproduzione dei video richiedono rete. Expo Image prova la copertina HD, poi i formati ridotti e infine la grafica locale dello stadio.

## Temperatura della Curva

Durante una partita live, **Incita** aumenta l’energia di 6 punti, fino a 100. Il server limita ogni account a un tocco ogni tre secondi. L’energia scende di un punto al secondo, con cinque fasce a 0, 1, 30, 65 e 95 punti. Supabase Realtime pubblica solo i totali della partita. L’effetto rosso e nero rispetta la preferenza di riduzione delle animazioni.

## Pagelle e Gazzetta del Molosso

Il Matchday mantiene il risultato finale fino a 12 ore dal calcio d’inizio, salvo un’altra gara live o imminente. Le pagelle si aprono anche da **Menu → Pagelle** e **Calendario → Risultati**. La prima pagina si genera al momento dell’apertura, con titolo e risultato finale, marcatori confermati e migliore media dei tifosi se disponibile. Puoi salvare o condividere il PNG. La condivisione richiede un tocco esplicito.

La scheda apre l’ultima partita conclusa. Tocca un titolare sul campo o una maglia tra i subentrati. Scegli un voto da 4 a 10 a intervalli di mezzo punto e confermalo. Puoi riaprire il voto e annullare una modifica prima dell’invio. I giocatori lasciati senza voto sono esclusi.

I tabellini delle prime 16 giornate 2026/27 e della Coppa contro la Turris sono in `constants/lineups.json`, con il collegamento alla fonte per ciascuna gara. I reparti sono indicativi quando la fonte pubblica i nomi senza uno schema tattico. Per le gare successive `lib/useLineup.ts` cerca i resoconti pubblici su NocerinaLive e CalcioWebPuglia e salva sul dispositivo i dati riconosciuti. `lib/lineups.ts` controlla avversaria, data, undici nomi distinti e cambi. Quando il resoconto non è leggibile, si può aggiornare o votare dalla rosa separata. Il filtro dei partecipanti riguarda il client. La RPC esistente accetta la rosa attiva della stagione.

“Invia pagelle” registra insieme i voti confermati. La media complessiva pesa ogni singolo voto allo stesso modo. Il Molosso del Match ha la media più alta prima dell’arrotondamento. A parità prevalgono il numero di voti ricevuti e poi l’ordine alfabetico.

L’anteprima dorata mostra il punteggio, il podio e la media al momento della creazione. Puoi riaprirla dalla corona per aggiornare i risultati. Su iOS e Android il pulsante Condividi apre il menu di sistema. Le destinazioni disponibili dipendono dalle app installate. Sul web è disponibile l’anteprima. Senza Supabase puoi provare la rosa locale e condividere solo le tue valutazioni personali. Questi voti non vengono sincronizzati.

## Configurazione e controlli senza build

- In `.env.local` impostare solo `EXPO_PUBLIC_SUPABASE_URL` con l’origine HTTPS del progetto e `EXPO_PUBLIC_SUPABASE_ANON_KEY` con la chiave pubblicabile o il JWT anon. Senza questi dati sono disponibili i contenuti offline datati. L’invio dei voti e la registrazione push restano disattivati.
- Su Android sono già configurati Firebase, il progetto EAS e la credenziale FCM v1. Il profilo `preview` è predisposto per l’APK interno. La prova degli avvisi richiede un telefono Android fisico con l’app installata. All’apertura, se mancano il permesso o le categorie attive, la schermata Live propone un promemoria. “Non ora” lo chiude fino al prossimo avvio o alla successiva riapertura dal background. Su Android 13 e successivi “Attiva notifiche” apre la richiesta di sistema quando consentito. Se il sistema blocca la richiesta, “Apri impostazioni” consente di ripristinare il permesso. Se tutte le categorie sono spente, si possono attivare i gol senza riaprire la richiesta Android. Con il permesso e almeno una categoria già attiva la registrazione è silenziosa. L’app salva silenziosamente il token tramite la funzione protetta, senza accesso diretto alla tabella. In caso di errore ritenta al ritorno in primo piano. Il tocco su una notifica apre la partita.
- `npm run typecheck` controlla i tipi senza emissione di file. `npm run test:mobile` esegue su Node 24 i test della home, delle notifiche e delle schede con servizi nativi e Supabase simulati. I test usano le API sperimentali VM di Node.

## Primo avvio

Usa Node.js 24 LTS con npm e una connessione al registro npm. Su Windows estrai tutto lo ZIP e apri **Avvia-MolossoLive.cmd**. Premi **w** nel terminale per aprire il web.

Da terminale, nella cartella del progetto, esegui

```sh
npm run setup
npm start
```

Il primo comando installa le dipendenze, crea il lockfile, rigenera i PNG e verifica TypeScript e le versioni Expo. Per gli avvii successivi basta `npm start`.

## Compatibilità

Il progetto usa Expo SDK 54, React Native 0.81.5, React 19.1 ed Expo Router 6 per includere `expo-av`. Per i test nativi usa una build di sviluppo o una versione di Expo Go compatibile con SDK 54. Per migrare a SDK successivi, sostituisci prima `expo-av` con `expo-audio` e `expo-video`. Consulta le [note di Expo SDK 54](https://expo.dev/changelog/sdk-54).

In **Live → Menu → Modifica profilo** puoi personalizzare la tessera. **Impostazioni e notifiche** permette di raggiungere il profilo e gestire le categorie di avvisi. Quando il Bar è silenziato puoi rimuovere il silenzioso dalla sezione Chat live.

Quando recuperi una tessera Google verificata, l’app registra di nuovo il telefono. Se lo stesso token Expo apparteneva a un profilo anonimo sulla stessa piattaforma, il server ritira la registrazione anonima e le sue consegne in coda, conservando i progressi. Ogni account può avere un telefono attivo. Valgono le scelte dell’account recuperato. In assenza di preferenze già salvate, il server rispetta la disattivazione dei gol e richiede di scegliere nuovamente le altre categorie. Non è possibile sostituire la registrazione di un altro account collegato.

Dal Bar o da Live puoi scegliere sei avvisi indipendenti. Gol di entrambe le squadre, inizio, fine, ammonizioni, espulsioni e chat. Gli avvisi aggiuntivi richiedono una scelta esplicita. Per la chat, il server esclude il mittente e l’app silenzia le notifiche mentre il Bar è aperto in primo piano. Toccando un avviso si apre la chat o la partita corrispondente. La funzione sul server invia il risultato con priorità alta sul canale Android `gol`. Gli avvisi possono arrivare a schermo spento o dopo la chiusura normale. Un arresto forzato dalle impostazioni Android richiede la riapertura dell’app. L’utente controlla la visibilità sulla schermata di blocco tramite le impostazioni del telefono.

Le notifiche remote richiedono un telefono fisico, una build nativa con credenziali push e il consenso dell’utente. Il progetto non contiene chiavi Supabase e non richiede un account per mostrare la home.

## Struttura

- `app/_layout.tsx` configura lo stack e la barra di stato.
- `app/(tabs)/_layout.tsx` configura la barra e `app/(tabs)/index.tsx` è la home Live. Il dettaglio `app/partita.tsx` è nello stack principale.
- `components/Stadium.tsx` condivide i dati tra le schede. `components/CrestCard.tsx` conserva la condivisione dello stemma.
- `lib/supabase.ts` configura il client e `lib/notifications.ts` gestisce le notifiche all’avvio.
- `constants/theme.ts` esporta colori, gradienti, tipografia, spaziature, raggi, stili di card e pulsanti.
- `scripts/generate-assets.js` contiene il disegno SVG e genera i PNG con Sharp senza scaricare file esterni.
- `app.json` collega le icone, lo splash screen e i plugin nativi.

## Grafica

In `assets/brand/` ci sono il logo completo `molosso.png`, il muso del molosso `mascot.png` e la variante a un colore `monochrome.png`. Lo stemma della Nocerina rimane separato in `nocerina.png`. Esegui `npm run assets` per rigenerare i file in `assets/images/` e verificare che entrambe le versioni Android rispettino l’area di sicurezza circolare.

| File | Formato | Uso |
| --- | --- | --- |
| icon.png | 1024 × 1024 RGB | Icona principale a strisce rossonere per iOS, Android e web |
| adaptive-icon.png | 1024 × 1024 RGBA | Livello frontale Android con margine per le maschere |
| adaptive-background.png | 1024 × 1024 RGB | Sfondo rossonero dell’icona adattiva |
| adaptive-monochrome.png | 1024 × 1024 RGBA | Icone a tema Android |
| notification.png | 96 × 96 RGBA | Simbolo monocromatico per le notifiche Android |
| crest.png | 1024 × 1024 RGBA | Marchio completo per la condivisione e l’avvio |
| mascot.png | 512 × 512 RGBA | Muso del molosso per intestazioni, avatar predefinito e widget |
| favicon.png | 64 × 64 RGB | Browser |

Per aggiornare le icone native occorre ricompilare l'app. Il riavvio di Metro aggiorna le immagini mostrate dentro la home.

### Moderazione di un singolo messaggio

Il proprietario verificato può tenere premuto un messaggio del Bar o toccare i tre puntini, scegliere **Elimina messaggio** e confermare **Elimina per tutti**. Restano le risposte degli altri utenti. La pulizia dell'intera chat rimane separata in **Gestisci il Bar**. Gli avvisi già consegnati al telefono non possono essere ritirati.

### Regia Live del proprietario

Accedi con l'account Google del proprietario, apri **Menu → Regia Live** oppure il profilo e verifica la partita in alto. Il pulsante di aggiornamento rilegge i dati del server e scarta le bozze. Ogni pubblicazione richiede conferma e può produrre avvisi reali in base alle preferenze dei tifosi.

- **Tempo** permette di dare il via da 15 minuti prima della gara fino a 4 ore dopo l'orario previsto. Se la fonte è in ritardo, puoi inserire minuto e secondo. Per aggiungere solo il recupero lascia scorrere i campi del cronometro. Dopo **Intervallo**, seleziona **2° tempo** alla ripresa o torna in automatico. **Finale** chiude la diretta e le radio. Puoi poi correggere risultato e cronaca, ma non riaprire la gara dalla regia.
- **Risultato** permette di correggere i gol con + e −. Riducendo il punteggio elimini i marcatori in eccesso più recenti di quella squadra.
- **Cronaca** offre **Gol e +1** per una rete nuova e **Solo marcatore** per completare un gol già conteggiato. Puoi anche inserire cartellini e cambi. Tocca un evento per correggerlo o il cestino per rimuoverlo. Eliminare l'evento lascia invariato il risultato.
- **Radio** permette di verificare su YouTube e impostare o disattivare le due dirette separatamente. Un link manuale resta visibile anche se il video si interrompe. Disattivalo in quel caso. Le radio appaiono solo nel giorno della gara, da 90 minuti prima a 4 ore dopo il calcio d'inizio previsto, fino al finale.
- **Avvisi** mostra l'anteprima e il numero di dispositivi iscritti. L'invio è riservato a chi abilita **Avvisi straordinari della regia** in **Impostazioni e notifiche**. Il conteggio indica i dispositivi in coda, non le consegne confermate.

La riga **Manuale** indica cosa stai gestendo. Dopo **Gol e +1** o una correzione del punteggio, la regia protegge il risultato finché la fonte conferma esattamente i gol di entrambe le squadre nella stessa partita. Al primo controllo valido tornano automatici risultato e cronaca, anche con l'app chiusa. Durante il gioco il controllo è previsto ogni cinque secondi, salvo ritardi delle fonti o richieste ancora in corso. Il cronometro e le radio impostati a mano restano indipendenti.

Se la fonte salta il punteggio inserito, per esempio passa da 0–0 a 2–0 mentre hai segnato 1–0, verifica la gara e usa **Torna in automatico** oppure **Ripristina tutto in automatico**. Se intervieni solo sulla cronaca senza modificare il risultato, il ripristino resta manuale. Un ripristino esplicito degli eventi sostituisce la cronaca manuale con quella della fonte. Gli avvisi già consegnati non si possono ritirare.
