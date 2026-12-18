# MolossoLive su iPhone

Il progetto Expo genera l’app per iPhone e l’estensione WidgetKit da un’unica configurazione. Il codice si trova in `app.json`, `plugins/withAppleWidgets.js` e `plugins/apple/`. I file generati in `ios/` possono essere ricreati. La configurazione è dedicata a iPhone in verticale.

## Comandi da Windows

Da PowerShell nella cartella del progetto, con EAS CLI disponibile e con l’account Expo corretto, esegui il comando della fase che ti interessa. Non serve eseguirli tutti.

| Obiettivo | Comando |
| --- | --- |
| Controllo locale di Expo, TypeScript e test | `npm.cmd run iphone:check` |
| Registra un iPhone per la prova privata | `npm.cmd run iphone:registra` |
| Compila un’IPA ad hoc per i dispositivi registrati | `npm.cmd run iphone:prova` |
| Compila solo l’IPA per App Store Connect | `npm.cmd run iphone:store` |
| Scegli e carica una build Store già pronta | `npm.cmd run iphone:invia` |
| Compila e carica insieme, dopo avere configurato Apple | `npm.cmd run iphone:testflight` |

Per la prova privata usa il link di registrazione sul telefono in Safari. Avvia la compilazione solo dopo aver registrato il dispositivo. Verifica che il profilo di distribuzione includa l’iPhone, poi apri sul telefono il link di installazione generato da EAS. Vedi la [guida sulla distribuzione interna](https://docs.expo.dev/build/internal-distribution/).

La build ad hoc è destinata al test diretto. La build Store può passare da TestFlight alla revisione pubblica senza ricompilarla, se il codice rimane invariato. EAS aggiorna localmente il numero iOS della build Store. Salva il nuovo `ios.buildNumber` in Git prima di cambiare computer. Se alterni GitHub e EAS, confrontalo con il numero più alto in App Store Connect e porta il valore locale almeno a quel numero prima del successivo incremento automatico.

## Oggi, senza iscrizione Apple

### Aprire la versione web

1. Apri [MolossoLive](https://molossolive.netlify.app/) in Safari su iPhone.
2. Tocca **Condividi → Aggiungi alla schermata Home**, attiva **Apri come app web** se presente e premi **Aggiungi**.
3. Per aggiornare icone e manifest sul sito, distribuisci la revisione su Netlify usando il comando già configurato `npm run build` e la cartella `dist`. Controlla prima che Netlify abbia le due variabili pubbliche Supabase. Se sul telefono compare ancora la vecchia icona, rimuovi il collegamento e aggiungilo di nuovo.

La versione web di MolossoLive non include i widget WidgetKit, le push native o l’accesso nativo con Apple. [Istruzioni Safari](https://support.apple.com/it-it/guide/iphone/iphea86e5236/ios).

### Verificare la compilazione nativa da Windows

1. Porta su `main` i file modificati, compreso `.github/workflows/iphone-simulator.yml`. Lascia fuori file .env e credenziali.
2. In GitHub vai su **Actions → MolossoLive iPhone Simulator → Run workflow → main → Run workflow**. In alternativa aggiungi il marcatore `[ios-simulator]` al messaggio dell’ultimo commit inviato su main per richiedere la prova. Gli altri push non avviano il job. Il simulatore usa [macOS](https://docs.github.com/en/actions/reference/runners/github-hosted-runners). Verifica prima il budget di Actions del repository.
3. Il controllo installa le dipendenze, genera il progetto Expo, compila con Xcode e verifica che la app includa il bundle JavaScript e l’estensione. Per impostazione predefinita usa i dati offline. Per i dati reali puoi impostare le variabili del repository in **Settings → Secrets and variables → Actions → Variables**. Usa soltanto `EXPO_PUBLIC_SUPABASE_URL` e `EXPO_PUBLIC_SUPABASE_ANON_KEY` con chiave pubblicabile o anon. Le variabili del client sono leggibili nel pacchetto.
4. Se l’esecuzione riesce, scarica l’artefatto **MolossoLive-iPhone-Simulator-arm64** e decomprimi sia lo ZIP sia il file tar.gz. Per aprirlo usa un Mac Apple Silicon con Xcode e trascina `MolossoLive.app` sul simulatore iPhone avviato. L’artefatto è esclusivo per il simulatore. Per il telefono fisico usa TestFlight.

In alternativa, per creare una build del simulatore su EAS dal terminale PowerShell del progetto, usa `eas.cmd build --platform ios --profile ios-simulator`. Verifica la quota iOS di EAS. [Guida di Expo al simulatore](https://docs.expo.dev/build-reference/simulators/).

## TestFlight su un iPhone fisico

1. Attiva l’[Apple Developer Program](https://developer.apple.com/programs/whats-included/) e completa gli accordi richiesti. Verifica la disponibilità degli identificativi in [Certificates, Identifiers & Profiles](https://developer.apple.com/account/resources/identifiers/list). Nessun identificativo è stato prenotato da questa configurazione.

   | Identificativo | Valore previsto | Funzionalità |
   | --- | --- | --- |
   | App principale | `it.molossolive.app` | Sign in with Apple, Push Notifications, App Groups |
   | Estensione MolossoWidgets | `it.molossolive.app.widgets` | App Groups |
   | Gruppo condiviso | `group.it.molossolive.app` | Da associare a entrambi gli App ID |

   Registra gli identificativi nello stesso team. Se devi cambiare il gruppo, allinea `app.json` e i due sorgenti Swift. Se cambi l’App ID, aggiorna anche l’estensione e Supabase. [Estensioni iOS su EAS](https://docs.expo.dev/build-reference/app-extensions/).

2. In [App Store Connect](https://appstoreconnect.apple.com/) crea l’app iOS MolossoLive, lingua italiana, selezionando l’App ID principale. Puoi usare `molossolive-ios-01` come SKU se disponibile.
3. In Supabase, in **Authentication → Providers → Apple**, abilita il provider e aggiungi l’ID dell’app principale fra i Client IDs per il flusso nativo. Verifica che il collegamento manuale delle identità sia abilitato. Mantieni il redirect Google `molossolive://profilo`. [Guida Supabase all’accesso Apple](https://supabase.com/docs/guides/auth/social-login/auth-apple).
4. Sul progetto MolossoLive sono già state applicate le due migrazioni per [recupero del dispositivo](supabase/migrations/20261218163936_apple_device_handover.sql) e [richiesta di cancellazione](supabase/migrations/20261218170456_account_deletion_requests.sql). Non rieseguire lo schema. Per il primo test usa una tessera separata. Il server conserva un solo token per tessera, quindi l’ultimo dispositivo registrato può sostituire quello precedente.
5. In EAS verifica nell’ambiente **production** le variabili pubbliche Supabase indicate sopra. Il profilo `testflight` eredita `EXPO_PUBLIC_GOOGLE_LOGIN=1`, che abilita l’area di collegamento della tessera con Google e Apple su iPhone. Non inserire mai chiavi private nei campi pubblici.
6. Da PowerShell nella cartella MolossoLive lancia la build. Accedi al team Apple corretto, configura certificato e profili di provisioning per app ed estensione. Quando richiesto, configura la chiave push APNs del team. Puoi controllarla anche tramite `eas.cmd credentials --platform ios`. Verifica che entrambi i profili includano il gruppo condiviso.

   ```powershell
   eas.cmd build --platform ios --profile testflight
   ```

7. A build riuscita, invia quella specifica build ad App Store Connect. Usa l’ID EAS indicato al termine della compilazione al posto di `ID_BUILD_IOS`.

   ```powershell
   npm.cmd run iphone:invia -- --id ID_BUILD_IOS
   ```

8. Dopo l’elaborazione, completa le informazioni richieste da Apple e aggiungi la build al gruppo di test interno in **TestFlight**. Installa TestFlight sull’iPhone del tester e apri l’invito. Conserva nel repository il numero di build aggiornato da EAS per il prossimo invio.

## Prove sul dispositivo prima di distribuire

- Apri Live e verifica partita e classifica con rete, poi in modalità aereo. Controlla la tastiera nel Bar, un vocale, la fotocamera, il salvataggio e la condivisione delle foto.
- Collega una tessera di prova con Apple, poi prova il recupero e l’annullamento. Per recuperare una tessera già collegata a Google usa **Recupera una tessera → Continua con Google**.
- Attiva gli avvisi e verifica la consegna di una notifica di prova solo al dispositivo di test, con app in background e schermo bloccato. Verifica anche la destinazione al tocco.
- Apri l’app una volta. Tieni premuta la Home, scegli **Modifica → Aggiungi widget → MolossoLive**. Prova i cinque modelli e cambia tema dall’app. Cuore Molosso usa il formato piccolo, gli altri il medio. I widget usano i dati condivisi e possono contattare Supabase anche ad app chiusa. Vicino al calcio d’inizio e in diretta richiedono un aggiornamento dopo circa cinque minuti, negli altri momenti dopo circa trenta. [WidgetKit decide quando concedere l’aggiornamento](https://developer.apple.com/documentation/widgetkit/keeping-a-widget-up-to-date). Per la cronaca immediata apri Live.
- Prima della candidatura pubblica controlla l’informativa, le dichiarazioni sui dati in App Store Connect, la cancellazione dell’account dall’app, le regole del Bar e gli screenshot da un iPhone reale o simulato. La distribuzione ai tester e la pubblicazione sull’App Store sono passaggi distinti.

## Creare il file IPA senza usare un build cloud EAS

Su Mac con Xcode 26, CocoaPods, fastlane e le credenziali EAS configurate, puoi eseguire `npm run iphone:store -- --local --output ./MolossoLive.ipa` oppure `npm run iphone:prova -- --local --output ./MolossoLive-test.ipa`. Configura le variabili pubbliche dell’ambiente corrispondente. [Build locale di Expo](https://docs.expo.dev/build-reference/local-builds/).

Da Windows puoi usare il Mac di GitHub Actions per compilare manualmente.

1. Prima configura la firma con `eas.cmd credentials --platform ios` per il profilo scelto. Occorrono credenziali EAS utilizzabili senza interazione per l’app e per l’estensione. Per la prova privata registra i telefoni e aggiorna entrambi i profili ad hoc. GitHub non può chiedere codici Apple durante il processo.
2. In GitHub, **Settings → Secrets and variables → Actions → Secrets**, verifica `EXPO_TOKEN` e configura `IPA_PASSWORD`, una password casuale di almeno 20 caratteri per cifrare l’archivio. Conserva la password nel tuo gestore di password. Non usare la password Apple. Il workflow legge le variabili pubbliche dall’ambiente EAS scelto.
3. In **Actions → MolossoLive iPhone IPA → Run workflow** scegli `main`, poi `iphone` per ad hoc oppure `testflight` per lo Store. Scegli un numero build intero crescente, ad esempio 3 se l’ultimo utilizzato era 2. Il workflow cambia solo la copia temporanea su GitHub e verifica la firma, il numero e l’estensione. Controlla prima il budget macOS di GitHub.
4. Scarica l’artefatto entro un giorno. Apri lo ZIP, quindi estrai `MolossoLive.ipa.7z` con 7-Zip e la password salvata. L’IPA ad hoc richiede un metodo di installazione adatto ai dispositivi registrati. Per una prova da Windows via link scegli il percorso EAS descritto sopra.
5. Per inviare l’IPA Store estratta da GitHub, usa `npm.cmd run iphone:invia -- --path "C:\percorso\MolossoLive.ipa"`. Non usare questo comando per l’IPA ad hoc. Il workflow GitHub da solo non invia file ad Apple.

## Gestione e pubblicazione

In Supabase apri **Table Editor → account_deletion_requests** e controlla periodicamente le richieste ordinate per `requested_at`. La conferma nell’app registra la richiesta per l’ID di sessione. La gestione è manuale e non parte alcuna email automatica. Prima del lancio, prova la procedura con una tessera dedicata, verifica la rimozione dei contenuti e dei file Storage associati e configura la revoca delle autorizzazioni Apple per gli account collegati. Completa la cancellazione nei tempi comunicati. Quando si elimina l’utente da Auth, la sua richiesta viene rimossa in cascata. Consulta le [indicazioni Apple sulla cancellazione](https://developer.apple.com/support/offering-account-deletion-in-your-app/).

Prima della pubblicazione aggiorna l’informativa pubblica e le istruzioni di assistenza per includere Apple. Su App Store Connect crea la versione iOS corrispondente a `expo.version`, completa metadati, screenshot, classificazione, privacy, diritti sui contenuti e contatto per la revisione. Scegli la build provata, imposta la pubblicazione manuale se vuoi deciderne la data e invia ad App Review. [Caricamento da Windows con EAS](https://docs.expo.dev/submit/ios/).
