// deno-lint-ignore no-import-prefix
import { load } from "npm:cheerio@1.2.0/slim";

export const scorersURL = (season: number) =>
  "https://www.calciotel.it/classifica-marcatori/serie-d-girone-h/00021/" + season;

const pretty = (v: string) => v.trim().replace(/\s+/g," ").toLocaleLowerCase("it")
  .replace(/(^|[ '\u2019-])(\p{L})/gu,(_,prefix,letter)=>prefix+letter.toLocaleUpperCase("it"));

// Only accept this competition, season and goal columns. Never replace a
// complete snapshot with a challenge page, truncated table or a different league.
export function parseScorers(html: string, season: number) {
  const $ = load(html);
  if (!new RegExp("Serie D girone H\\s*[—–-]\\s*Stagione "+season+"/"+(season+1),"i").test($("body").text())) throw Error("season");
  const rows: { name:string; team:string; goals:number }[] = [];
  const seen = new Set<string>();
  const aliases:Record<string,string> = {"Nardo'":"Nardò","Ischia":"Ischia Isola Verde","Real Agro Aversa":"Real Normanna"};
  $("table tr").each((_,tr)=>{
    const cells=$(tr).children("td");
    const names=cells.eq(1).find('a[href^="/rosa-squadra/"]');
    if(!names.length)return;
    const goals=Number(cells.first().text().trim());
    if(!Number.isInteger(goals)||goals<1||goals>100)throw Error("goals");
    names.each((_,a)=>{
      const name=pretty($(a).parent().prev("span").text());
      const club=pretty($(a).text());
      const team=aliases[club]??club;
      const key=team+"|"+name;
      if(name.length<2||!club||!$(a).attr("href")?.endsWith("-00021/"+season)||seen.has(key))throw Error("player "+key);
      seen.add(key);
      rows.push({name,team,goals});
    });
  });
  const clubs=new Set(rows.map(r=>r.team));
  if(!clubs.has("Nocerina")||clubs.size<9||clubs.size>18||!rows.some(r=>r.goals===1))throw Error("partial");
  return rows.sort((a,b)=>b.goals-a.goals||a.name.localeCompare(b.name,"it"));
}

export async function collectScorers(http:typeof fetch=fetch,now=new Date()) {
  const season=now.getUTCFullYear()-(now.getUTCMonth()<6?1:0);
  const source=scorersURL(season);
  const res=await http(source,{redirect:"error",signal:AbortSignal.timeout(9000)});
  if(!res.ok)throw Error("scorers "+res.status);
  const page=await res.text();
  if(page.length>2000000)throw Error("size");
  return {season,source,checked_at:now.toISOString(),scorers:parseScorers(page,season)};
}
