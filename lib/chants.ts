export function searchText(value:string) {
  return value.toLocaleLowerCase('it').normalize('NFD').replace(/[\u0300-\u036f]/g,'')
    .replace(/[’']/g,'').replace(/[^a-z0-9]+/g,' ').trim();
}

export const chants = [
  {
    title:'La Nocerina paura non ne ha',
    context:'Promozione in Serie B · 2010/11',
    words:'E la Nocerina di Gaetano Auteri,\nè più forte ancora di quella di Delneri!\nLa Nocerina paura non ne ha!',
    source:'La Gazzetta dello Sport · la promozione',
    url:'https://archiviostorico.gazzetta.it/2011/aprile/24/Festa_Nocerina_capolavoro_Auteri_ga_10_110424062.shtml',
    tags:'storico MCMX 2011 Foggia Juve Stabia Roma andremo in serie B senza alcun timore',
  },
  {
    title:'Amore mio',
    context:'Sulle note di T’amo amore t’amo · 2024',
    words:'Amore mio, dai non essere gelosa…',
    source:'Tuttinpiedi · video e testo',
    url:'https://www.youtube.com/watch?v=N_cKXfHkdYw',
    tags:'rossoneri nicolosi se amo i rossoneri più di te',
  },
  {
    title:'Ovunque ti seguirem',
    context:'Nocerina – Castrovillari · 2019',
    words:'Siamo pazzi di te,\novunque ti seguirem…',
    source:'Football a 45 giri · testo e video',
    url:'https://www.footballa45giri.it/tifosi-nocerini-musica-gam-gam/',
    tags:'gam gam non mollare perché questa curva è con te un solo grido si alzerà',
  },
  {
    title:'Giocatore che scendi in campo',
    context:'Ingresso in campo · 2014',
    words:'O giocatore che scendi in campo,\nall’avversario non dare scampo…',
    source:'Football a 45 giri · testo',
    url:'https://www.footballa45giri.it/coro-stadio-nocerina-giocatore-che-scendi-in-campo/',
    tags:'maglia cento anni molossi molosso che scendi in campo fanchants tu sei un rossonero',
  },
  {
    title:'Tu sei un Rossonero',
    context:'Variante del coro d’ingresso',
    words:'Combatterò, mollare mai,\nti sosteniamo noi…',
    source:'FanChants · audio e testo',
    url:'https://www.fanchants.com/football-songs/sg-nocerina-chants/molosso-che-scendi-in-campo/',
    tags:'giocatore campo maglia',
  },
  {title:'A due voci',context:'Originale MolossoLive',words:'Chi canta per Nocera?\nTutta la curva intera!',source:'',url:'',tags:''},
  {title:'Con il tamburo',context:'Originale MolossoLive',words:'Rosso e nero, alza la sciarpa!\nForza Molossi, la curva canta!',source:'',url:'',tags:''},
];

export function findChants(query:string) {
  const tokens = searchText(query).split(' ');
  return chants.filter(entry=>{
    const text=searchText([entry.title,entry.context,entry.words,entry.tags].join(' '));
    return tokens.every(token=>text.includes(token));
  });
}
