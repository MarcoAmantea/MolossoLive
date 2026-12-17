export const sectors = ['Curva Sud','Distinti','Tribuna','Fuori Sede'] as const;
export type Profile = {nickname:string;badge:typeof sectors[number]};
export type ChatMessage = Profile & {id:string;author_id:string;message:string;created_at:string;reply_id?:string|null;reactions?:Record<string,number>;bar_kind?:string|null;arena_badge?:string|null};
export const profileKey = 'molossolive.bar.profile.v1';
export const cooldownMs = 3000;
export const maxMessages = 100;

export function cleanText(value:string) {
  return value.normalize('NFKC').replace(/[\u200B\u200E\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/g,'').trim();
}

const forbidden = new Set(['cazzo','merda','stronzo','stronza','stronzi','stronze','vaffanculo','fanculo',
  'coglione','coglioni','bastardo','bastarda','bastardi','puttana','pezzo di merda','testa di cazzo','figlio di puttana']);
export function blocked(value:string) {
  const clean = cleanText(value).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'')
    .replace(/[0]/g,'o').replace(/3/g,'e').replace(/[@4]/g,'a').replace(/1/g,'i')
    .replace(/[\u200C\u200D]/g,'').replace(/(.)\1{2,}/g,'$1$1');
  const words = clean.split(/[^a-z]+/).filter(Boolean);
  return words.some(w=>forbidden.has(w)) || forbidden.has(words.join('')) ||
    clean.split(/\s+/).some(w=>forbidden.has(w.replace(/[^a-z]/g,'')));
}

export function nicknameError(value:string){
  const name=cleanText(value);
  if(!/^[\p{L}\p{N}][\p{L}\p{N} _.'’\-]{1,23}$/u.test(name)||!/\p{L}/u.test(name))
    return 'Usa da 2 a 24 caratteri con almeno una lettera.';
  if(blocked(name))return 'Scegli un nickname senza parole vietate.';
  const words=name.normalize('NFKD').toLowerCase().replace(/[\u0300-\u036f _.'’\-]/g,'').split(/[^a-z]+/);
  const random=words.some(w=>/([a-z])\1{4,}|^([a-z]{2})\2{2,}$/.test(w)
    || /^(qwerty|asdfgh|zxcvbn|qwertyuiop|asdfghjkl)$/.test(w)
    || (w.length>=6&&(!/[aeiouy]/.test(w)||/^([bcdfghjklmnpqrstvwxz]{2})\1/.test(w)||/([bcdfghjklmnpqrstvwxz])\1[hjkqwxz]$/.test(w))));
  return random?'Prova un soprannome più leggibile o scegli uno dei suggerimenti.':'';
}

export function nicknameFailure(reason:string){
  if(reason.includes('nickname_taken')||reason.includes('fan_nickname_unique'))return 'Nickname già in uso. Scegline un altro.';
  if(reason.includes('nickname_random'))return 'Prova un soprannome più leggibile.';
  if(reason.includes('nickname_invalid'))return 'Nickname non valido. Scegline un altro.';
  if(reason.includes('nickname_required'))return 'Scegli un nuovo nickname per scrivere nel Bar.';
  return '';
}

export function asProfile(data:unknown):Profile|null {
  if(!data || typeof data!=='object' || !('nickname' in data) || !('badge' in data)) return null;
  if(typeof data.nickname!=='string') return null;
  const nickname = cleanText(data.nickname);
  const badge=sectors.find(s=>s===data.badge);
  return badge && !nicknameError(nickname)
    ? {nickname,badge} : null;
}

export function messageError(text:string) {
  const value = cleanText(text);
  if(!value) return 'Scrivi un messaggio.';
  if(value.length>500) return 'Il limite è di 500 caratteri.';
  return blocked(value) ? 'C’è una parola vietata. Riformula il messaggio.' : '';
}

export function presenceCount(state:Record<string,{member?:unknown}[]>) {
  const people = new Set<string>();
  for (const entries of Object.values(state)) for (const {member} of entries) {
    if(typeof member==='string' && member) people.add(member);
  }
  return people.size;
}

export function visibleMessages(rows:ChatMessage[],hidden:Set<string>) {
  const seen = new Map<string,ChatMessage>();
  for(const row of rows) if(!hidden.has(row.id)) seen.set(row.id,row);
  return [...seen.values()].sort((a,b)=>Date.parse(b.created_at)-Date.parse(a.created_at)||b.id.localeCompare(a.id)).slice(0,maxMessages);
}

export function exampleMessages(now:number):ChatMessage[] {
  return [
    {id:'m3',author_id:'sample3',nickname:'Vale',badge:'Fuori Sede',message:'Io vi seguo da Milano. Fatevi sentire anche per me! ❤️🖤',created_at:new Date(now-60000).toISOString()},
    {id:'m2',author_id:'sample2',nickname:'Peppe',badge:'Distinti',message:'Ci vediamo fuori dal San Francesco un’ora prima?',created_at:new Date(now-120000).toISOString()},
    {id:'m1',author_id:'sample1',nickname:'Rossonera',badge:'Curva Sud',message:'Chi viene allo stadio domenica? 🏟️',created_at:new Date(now-180000).toISOString()},
  ];
}
