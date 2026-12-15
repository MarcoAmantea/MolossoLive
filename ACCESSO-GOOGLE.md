# Recupero facoltativo della tessera

La versione attuale continua a usare le sessioni anonime di Supabase. Il collegamento Google è disattivato finché manca la configurazione OAuth.

1. Nel progetto Google Cloud molossolive configura l’identità dell’app e il pubblico in [Google Auth Platform](https://console.cloud.google.com/auth/clients?project=molossolive). Crea un client OAuth **Applicazione web**. Inserisci l’origine `https://molossolive.netlify.app` e l’URI di reindirizzamento `https://omchlnwbwvebshcdepqa.supabase.co/auth/v1/callback`.
2. In [Supabase Auth](https://supabase.com/dashboard/project/omchlnwbwvebshcdepqa/auth/providers) abilita Google con l’ID client e il relativo segreto. Conserva il segreto esclusivamente nella configurazione del provider. Abilita il collegamento manuale delle identità e lascia attivo l’accesso anonimo.
3. In [URL Configuration](https://supabase.com/dashboard/project/omchlnwbwvebshcdepqa/auth/url-configuration) autorizza `molossolive://profilo` e `https://molossolive.netlify.app/profilo`. Se usi un dominio diverso, aggiungi l’origine corretta su Google e il percorso esatto su Supabase.
4. Imposta `EXPO_PUBLIC_GOOGLE_LOGIN=1` inizialmente solo in un ambiente di prova. Rigenera il client. Con una tessera di prova usa **Collega a Google** e verifica che numero, XP, album e pagelle rimangano invariati.
5. Su un secondo dispositivo senza progressi importanti usa **Recupera una tessera** con lo stesso account. Controlla il numero, il ritorno dal browser e gli avvisi sul telefono. Il recupero sostituisce la sessione e non unisce i progressi. Il backend supporta un solo token push per account, quindi verifica anche il passaggio fra dispositivi prima di abilitare la funzione per tutti.
6. Dopo le prove abilita la variabile negli ambienti EAS e Netlify desiderati e genera le nuove versioni. Non includere segreti OAuth in variabili pubbliche.

Consulta le guide Supabase per [Google](https://supabase.com/docs/guides/auth/social-login/auth-google) e per il [collegamento delle identità](https://supabase.com/docs/guides/auth/auth-identity-linking).
