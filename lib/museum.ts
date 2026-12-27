const club = 'https://www.nocerina.it/storia/';
const stadium = 'https://www.nocerina.it/stadio/';
const titles = 'https://www.archivionocerina.it/palmares/';
const derby = 'https://www.nocerinalive.it/derby-quando-la-nocerina-ne-fece-tre-alla-paganese/';

export const milestones = [
  {year:1910,title:'Le origini',source:club,
    text:'Il 1° febbraio Carlo Cattapani, Manlio Spera e Salvatore Buonocore sono tra i fondatori dell’Associazione Giovanile Nocerina. Per la prima partita di calcio passeranno ancora quattro anni.'},
  {year:1914,title:'Il primo pallone',source:stadium,
    text:'Il 1° novembre la Nocerina affronta il Pagani F.B.C. in amichevole. Il campo è quello di Piazza d’Armi, sul terreno che oggi ospita lo stadio San Francesco d’Assisi.'},
  {year:1919,title:'Il derby con la Salernitana',source:club,
    text:'Finisce 2–1 per la Nocerina il primo incontro con la Salernitana. Sul gol decisivo i cronisti di Nocera e di Salerno danno due versioni diverse.'},
  {year:1924,title:'Il primo girone vinto',source:club,
    text:'In Seconda Divisione i rossoneri chiudono in testa il girone B. Tra i protagonisti c’è Ugo Bartoli, portiere capace di tenere a lungo la porta inviolata.'},
  {year:1947,title:'Per la prima volta in B',source:club,
    text:'Remo Galli porta la squadra al primo posto nel girone A di Serie C. Superato il Monopoli nella fase finale, i Molossi giocano in Serie B nella stagione 1947/48.'},
  {year:1962,title:'La finale di Roma',source:club,
    text:'Dopo aver vinto il girone di Prima Categoria, la Nocerina affronta il Porto Sant’Elpidio a Roma. Quel successo vale ai rossoneri il titolo italiano dilettanti.'},
  {year:1973,title:'Apre il San Francesco',source:stadium,
    text:'Il nuovo impianto di Nocera Inferiore apre nell’anno del ritorno in Serie C. Il nome ricorda il vicino complesso religioso di San Francesco al Campo.'},
  {year:1978,title:'Lo spareggio di Catanzaro',source:club,
    text:'I Molossi di Bruno Giorgi battono il Catania 2–1 sul campo neutro di Catanzaro. A trentun anni dalla prima promozione, la Nocerina torna in Serie B.'},
  {year:1986,title:'In testa alla C2',source:titles,
    text:'Nella stagione 1985/86 la Nocerina vince il girone D della Serie C2. Nove anni dopo vincerà anche il girone C della stessa categoria.'},
  {year:1994,title:'Tre gol nel derby',source:derby,
    text:'Nel campionato 1993/94 il derby di ritorno con la Paganese si gioca al San Ciro di Portici. I rossoneri vincono 3–0 davanti alle due tifoserie.'},
  {year:1995,title:'Delneri e la C1',source:club,
    text:'La squadra di Luigi Delneri supera il Formia all’ultima giornata e conquista la promozione in Serie C1. In rosa c’è anche Sebastiano Siviglia.'},
  {year:2000,title:'Una nuova luce',source:stadium,
    text:'Arriva l’impianto di illuminazione del San Francesco. Il campo di Piazza d’Armi è pronto ad accogliere le partite in notturna.'},
  {year:2011,title:'La terza Serie B',source:club,
    text:'La Nocerina conquista la terza promozione in B con tre turni di anticipo. Chiude il girone B di Prima Divisione con 72 punti.'},
  {year:2016,title:'I tifosi in campo',source:'https://www.occhionotizie.it/associazione-giovanile-nocerina.html/amp/',
    text:'Nel 2015, con il Città di Nocera 1910, i tifosi entrano nella vita del club anche attraverso l’azionariato popolare promosso dall’Associazione Nocerini. La stagione 2015/16 si chiude con il ritorno in Serie D, la vittoria del girone B di Eccellenza e la Coppa Italia Dilettanti Campania.'},
  {year:2019,title:'Le Universiadi',source:stadium,
    text:'Al San Francesco si giocano partite dei tornei maschile e femminile di calcio della trentesima Universiade.'},
  {year:2025,title:'La vittoria nei playoff',source:club,
    text:'La Nocerina chiude a 70 punti dietro il Casarano. Vince i playoff del proprio girone, ma resta in Serie D.'},
  {year:2026,title:'Il San Francesco oggi',source:stadium,
    text:'A gennaio il Comune di Nocera Inferiore consegna al club il nuovo impianto a LED. A più di un secolo dal primo incontro, si gioca ancora sul terreno di Piazza d’Armi.'},
] as const;

type Question = {year:number;prompt:string;choices:readonly string[];answer:number;fact:string;source:string};
function q(year:number,prompt:string,choices:[string,string,string,string],answer:number,fact:string,source=club):Question {
  return {year,prompt,choices,answer,fact,source};
}
export const questions:Question[] = [
  q(1910,'Quale fondatore fu anche tra i primi allenatori della sezione calcio?',
    ['Manlio Spera','Gabriele Sellitti','Umberto Landolfi','Giuseppe Belsito'],1,'Sellitti passò dalla fondazione del sodalizio alla guida della squadra.'),
  q(1914,'Con quale risultato finì la prima amichevole a Piazza d’Armi contro il Pagani F.B.C.?',
    ['2–0','2–1','1–0','1–1'],2,'Il primo novembre 1914 bastò un gol. Il 2–0 arrivò poi contro il Nola.'),
  q(1919,'Che cosa contestarono alcune cronache salernitane sul gol decisivo del primo derby?',
    ['Un fuorigioco','Una carica sul portiere','Un intervento del pubblico','La durata del recupero'],2,'I resoconti nocerini considerarono regolare il gol del 2–1.'),
  q(1921,'Vinto lo spareggio con la Cavese, perché la Nocerina rimase fuori dalla Prima Divisione?',
    ['Campo non omologato','Mancata iscrizione nei termini','Ricorso della Cavese','Non aveva disputato la Promozione precedente'],3,'Mancava la partecipazione al torneo di Promozione della stagione prima.'),
  q(1924,'Chi difendeva la porta durante la lunga imbattibilità nel girone B del 1923/24?',
    ['Ugo Bartoli','Remo Galli','Gabriele Sellitti','Roberto Chiancone'],0,'Bartoli fu protagonista del primo girone vinto in Seconda Divisione.'),
  q(1929,'Secondo la storia del club, su quale campo nacque il soprannome “Molossi”?',
    ['Al Vomero','All’Arenaccia','Al Vestuti','A Piazza d’Armi'],1,'Un giornalista descrisse così la grinta rossonera nel derby vinto contro il Napoli.'),
  q(1930,'Quale tecnico guidò i rossoneri nel derby vinto 3–2 a Salerno alla fine degli anni Venti?',
    ['Bruno Giorgi','Gianni Di Marzio','Ernest Erbstein','Remo Galli'],2,'La squadra di Erbstein chiuse quarta nel girone D di Prima Divisione.'),
  q(1935,'Fra il 1932 e il 1943 la Nocerina completò un solo campionato. Quale?',
    ['1934/35','1932/33','1937/38','1940/41'],0,'Quel torneo di Seconda Divisione si concluse al quarto posto.'),
  q(1947,'Quale squadra superarono i Molossi nella fase finale che valse la prima Serie B?',
    ['Taranto','Lecce','Benevento','Monopoli'],3,'La squadra allenata da Remo Galli aveva già vinto il girone A di Serie C.'),
  q(1948,'In quale posizione terminò la prima stagione rossonera in Serie B?',
    ['Quattordicesima','Dodicesima','Decima','Sedicesima'],1,'Una flessione nel finale del 1947/48 costò alla Nocerina la permanenza in B.'),
  q(1962,'Quale coppia trascinò l’attacco nella stagione dello scudetto dilettanti?',
    ['Mammì e Roi','Mazzola e Mattucci','Foglia e Tortora','Tortora e Mammì'],2,'I due furono protagonisti della corsa al titolo del 1961/62.'),
  q(1962,'Chi affrontò la Nocerina a Roma nella finale nazionale dilettanti del 1962?',
    ['Porto Sant’Elpidio','Porto Recanati','Portogruaro','Porto Torres'],0,'La vittoria nella capitale accompagnò il salto in Serie D.'),
  q(1969,'A quante presenze rossonere arrivò Roberto Chiancone, secondo la storia del club?',
    ['236','253','263','283'],2,'Chiancone esordì nel 1969 e raggiunse quota 263.'),
  q(1970,'Quale squadra partecipò all’amichevole per la prima pietra del nuovo stadio?',
    ['Fiorentina','Cagliari','Sampdoria','Genoa'],1,'A Nocera arrivarono i campioni d’Italia di Gigi Riva.',stadium),
  q(1973,'In quale girone di Serie D la Nocerina conquistò il ritorno in C nel 1972/73?',
    ['H','G','E','F'],3,'Il primo posto nel girone F riportò i Molossi in terza serie.',titles),
  q(1974,'Come si classificò la Nocerina nella prima stagione in C dopo il ritorno del 1973?',
    ['Terza','Ottava','Quinta','Seconda'],0,'Il club tornava in categoria dopo oltre due decenni.'),
  q(1978,'Quale abbinamento identifica lo spareggio che riportò la Nocerina in B nel 1978?',
    ['Catania a Cosenza','Catanzaro a Catania','Catania a Catanzaro','Reggina a Catanzaro'],2,'La formazione di Bruno Giorgi vinse 2–1 sul neutro di Catanzaro.'),
  q(1982,'Con chi chiuse a pari punti la Nocerina nel 1981/82, prima del ricorso decisivo?',
    ['Casarano','Campobasso','Taranto','Bari'],0,'Il ricorso premiò il club pugliese nella corsa alla promozione.'),
  q(1986,'Quale intervento al San Francesco risale al 1986?',
    ['I tornelli','I fari a LED','La prima illuminazione','La pista in tartan'],3,'La pista di atletica precedette di quattordici anni il primo impianto di illuminazione.',stadium),
  q(1986,'Quale futuro azzurro faceva parte della squadra promossa in C1 nel 1985/86?',
    ['Moreno Torricelli','Angelo Di Livio','Antonio Conte','Gianluca Pessotto'],1,'Di Livio era ancora agli inizi quando vestì la maglia rossonera.'),
  q(1993,'Chi segnò nello spareggio del San Paolo contro il Grottaminarda?',
    ['Sebastiano Siviglia','Roberto Chiancone','Sauro Magni','Giovanni Cavallaro'],2,'Il gol di Magni riportò la Nocerina nel Campionato Nazionale Dilettanti.'),
  q(1995,'Contro quale avversaria i rossoneri di Delneri chiusero la corsa alla C1 all’ultima giornata?',
    ['Formia','Sora','Frosinone','Giulianova'],0,'Il successo sul Formia arrivò davanti a circa 15.000 spettatori.'),
  q(1996,'In quale anno la società ricevette la Stella di bronzo al merito sportivo?',
    ['1994','1996','1998','2000'],1,'Il riconoscimento è registrato nel palmarès rossonero.',titles),
  q(1997,'Quali squadre eliminò la Nocerina prima di affrontare la Juventus nella Coppa Italia 1996/97?',
    ['Genoa e Bologna','Foggia e Piacenza','Perugia e Bari','Piacenza e Perugia'],3,'L’andata degli ottavi contro la Juventus terminò senza reti al Partenio.'),
  q(1997,'Quale doppio abbinamento è corretto per la stagione 1996/97? Prima la finale di Coppa Italia C, poi i playout.',
    ['Como e Sora','Como e Melfi','Ascoli e Sora','Ancona e Melfi'],0,'Dopo la finale persa contro il Como, i Molossi si salvarono contro il Sora.'),
  q(2007,'Chi segnò 18 gol nel campionato terminato con la retrocessione ai playout contro il Melfi?',
    ['Giovanni Cavallaro','Gianvito Plasmati','Nicola Falomi','Luigi Castaldo'],2,'Le reti di Falomi non bastarono a evitare la Serie D.'),
  q(2011,'Quale combinazione descrive esattamente il campionato della terza promozione in B?',
    ['72 punti e due turni di anticipo','72 punti e tre turni di anticipo','70 punti e tre turni di anticipo','74 punti e quattro turni di anticipo'],1,'Il girone B di Prima Divisione fu deciso con tre giornate ancora da giocare.'),
  q(2011,'Quale trofeo nazionale accompagnò la promozione in B nel 2011?',
    ['Coppa Italia Lega Pro','Scudetto Serie D','Supercoppa di Seconda Divisione','Supercoppa di Prima Divisione'],3,'La Supercoppa compare tra i titoli nazionali dell’Archivio Nocerina.',titles),
  q(2016,'Oltre al girone B di Eccellenza, quale competizione vinsero i rossoneri nel 2015/16?',
    ['Coppa Italia Dilettanti Campania','Coppa Italia Serie D','Coppa Italia Dilettanti nazionale','Coppa Italia Lega Pro'],0,'La doppietta della stagione fu tutta regionale.',titles),
  q(2025,'Quale fu il bilancio del 2024/25 prima e dopo i playoff del girone?',
    ['72 punti e finale persa','70 punti e playoff vinti','70 punti e finale persa','72 punti e playoff vinti'],1,'La Nocerina chiuse dietro il Casarano. Vincere gli spareggi non garantì la Serie C.'),
];

export function grade(score:number) {
  const ratio=score/questions.length;
  return ratio===1?'Leggenda della Curva':ratio>=.8?'Cuore molosso':ratio>=.5?'Tifoso rossonero':'Promessa della Sud';
}
function shuffle<T>(values:readonly T[]){
  const result=[...values];
  for(let i=result.length-1;i>0;i--){
    const j=Math.floor(Math.random()*(i+1));
    [result[i],result[j]]=[result[j]!,result[i]!];
  }
  return result;
}
export type QuizState={index:number;choice:number|null;score:number;order:number[];options:number[][]};
export const initialQuiz:QuizState={index:0,choice:null,score:0,order:questions.map((_,i)=>i),options:questions.map(q=>q.choices.map((_,i)=>i))};
export function newQuiz():QuizState {
  return {...initialQuiz,order:shuffle(initialQuiz.order),options:initialQuiz.options.map(row=>shuffle(row))};
}
export function questionAt(state:QuizState){
  const q=questions[state.order[state.index]??-1];
  const options=state.options[state.index];
  return q&&options?{...q,choices:options.map(i=>q.choices[i]!),answer:options.indexOf(q.answer)}:undefined;
}
type Action={type:'pick';choice:number}|{type:'next'}|{type:'reset';round?:QuizState};
export function quizReducer(state:QuizState,action:Action):QuizState{
  if(action.type==='reset')return action.round??initialQuiz;
  const question=questionAt(state);
  if(!question)return state;
  if(action.type==='pick'){
    if(state.choice!==null||!Number.isInteger(action.choice)||!question.choices[action.choice])return state;
    return {...state,choice:action.choice,score:state.score+Number(action.choice===question.answer)};
  }
  return state.choice===null?state:{...state,index:state.index+1,choice:null};
}
