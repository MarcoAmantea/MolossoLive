import { endpoint } from "../_shared/jobs.ts";
import { collectScorers } from "../_shared/scorers.ts";
import { type Sheet, syncLeague } from "../_shared/league.ts";

const media = endpoint("media");
Deno.serve(async (req) => {
  const response = await media(req);
  // Only authenticated media jobs return a report, even when feeds fail.
  if (!response.ok && response.status !== 502 && response.status !== 500) {
    return response;
  }
  const report = await response.json();
  if (!Array.isArray(report.warnings)) {
    return Response.json(report, { status: response.status });
  }
  try {
    const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ||
      JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}").default;
    if (!key) throw Error("missing config");
    async function rest<T>(path: string, body?: unknown): Promise<T> {
      const result = await fetch(
        Deno.env.get("SUPABASE_URL") + "/rest/v1/" + path,
        {
          method: body ? "POST" : "GET",
          redirect: "error",
          signal: AbortSignal.timeout(8000),
          headers: {
            "Content-Type": "application/json",
            apikey: key,
            ...(path.startsWith("season_assists?")
              ? { Prefer: "resolution=ignore-duplicates,return=minimal" }
              : {}),
            ...(key.startsWith("sb_secret_")
              ? {}
              : { Authorization: "Bearer " + key }),
          },
          body: body ? JSON.stringify(body) : undefined,
        },
      );
      if (!result.ok) throw Error("stats database");
      const data = await result.text();
      return JSON.parse(data || "null");
    }
    const now = new Date(),
      season = now.getUTCFullYear() - (now.getUTCMonth() < 6 ? 1 : 0);
    const [existing] = await rest<Sheet[]>(
      "season_scorers?season=eq." + season,
    );
    if (season === 2026) {
      if (!existing?.coverage) throw Error("missing anchor");
      const stats = await syncLeague(
        existing,
        rest,
        Deno.env.get("API_FOOTBALL_KEY")?.trim() ?? "",
        now,
      );
      report.stats = stats;
      report.scorers = stats.rows;
      report.warnings.push(...stats.warnings);
    } else {
      const snapshot = await collectScorers();
      await rest("rpc/store_scorers", { p_snapshot: snapshot });
      report.scorers = snapshot.scorers.length;
    }
  } catch {
    report.warnings.push("scorers");
  }
  return Response.json(report, { status: response.status });
});
