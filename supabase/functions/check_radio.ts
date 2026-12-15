import { fetchForza } from "./_shared/forza.ts";

const broadcast=await fetchForza(fetch);
console.log("ForzaNocerina",broadcast?.title??"offline");
