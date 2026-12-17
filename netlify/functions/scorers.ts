import {leagueURL,readScorerPage} from '../../lib/scorerPage';

// Fixed public source. No forwarding of user URLs, headers or credentials.
export default async function scorers(request:Request){
 if(request.method!=='GET')return new Response(null,{status:405});
 const now=new Date();
 const year=now.getUTCFullYear()-(now.getUTCMonth()<6?1:0);
 try{
  const result=await fetch(leagueURL(year),{redirect:'error',signal:AbortSignal.timeout(7000)});
  if(!result.ok)throw Error();
  const data=readScorerPage(await result.text(),year);
  return Response.json(data,{headers:{'Cache-Control':'public, max-age=600','Netlify-CDN-Cache-Control':'public, s-maxage=3600'}});
 }catch{return new Response(null,{status:503})}
}
