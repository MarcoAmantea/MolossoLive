import { endpoint } from "../_shared/jobs.ts";
import { collectScorers } from "../_shared/scorers.ts";

const media = endpoint("media");
Deno.serve(async req => {
  // The existing endpoint authenticates the cron secret. No public import.
  const response = await media(req);
  if (!response.ok) return response;
  const report = await response.json();
  try {
    const snapshot = await collectScorers();
    const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ||
      JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}").default;
    if (!key) throw Error("missing config");
    const result = await fetch(Deno.env.get("SUPABASE_URL") + "/rest/v1/rpc/store_scorers", {
      method:"POST", redirect:"error", signal:AbortSignal.timeout(8000),
      headers:{"Content-Type":"application/json",apikey:key,
        ...(key.startsWith("sb_secret_")?{}:{Authorization:"Bearer "+key})},
      body:JSON.stringify({p_snapshot:snapshot}),
    });
    if (!result.ok) throw Error("scorers RPC");
    report.scorers=snapshot.scorers.length;
  } catch {
    report.warnings.push("scorers");
  }
  return Response.json(report);
});
