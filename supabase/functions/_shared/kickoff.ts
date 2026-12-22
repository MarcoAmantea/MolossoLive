// Both NocerinaLive feeds may publish the first-half flag before replacing
// the pre-match time in the score cell. Keep a scheduled placeholder inert.
export function kickoffState(
  raw: {
    phase?: string;
    isLive?: boolean;
    isFinal?: boolean;
    isPending?: boolean;
    startNotified?: boolean;
    finalNotified?: boolean;
    score?: unknown;
    goals?: unknown;
  },
  kickoff: string,
  now: number,
) {
  const phase = String(raw.phase ?? "").toLowerCase().trim().replace(
    /[-_ ]/g,
    "",
  );
  const held =
    /^(postponed|delayed|suspended|cancelled|canceled|abandoned|rinviata|rinviato|ritardo|sospesa|annullata|interrotta|pst|susp|canc)$/
      .test(phase) ||
    /rinviat|sospes|annullat|posticipat|ritardo/i.test(String(raw.score));
  const final = raw.isFinal === true || phase === "final" || phase === "ft";
  const age = now - Date.parse(kickoff);
  const early = age >= -2 * 60000 && age <= 15 * 60000;
  const period = /^(ht|halftime|intervallo|break|interval)$/.test(phase)
    ? "break" as const
    : /^(firsthalf|primotempo|first|1h|1t|1tempo)$/.test(phase)
    ? "first" as const
    : /^(secondhalf|secondotempo|second|ripresa|2h|2t|2tempo)$/.test(phase)
    ? "second" as const
    : undefined;
  const started = !held && !final && (
    !!period || raw.isLive === true || phase === "live" ||
    (early && raw.startNotified === true && raw.isPending === false &&
      raw.finalNotified !== true &&
      !/^(scheduled|pending|prematch|upcoming)$/.test(phase))
  );
  const value = String(raw.score ?? "").trim();
  const placeholder = /^(?:[-–:]|[-–]\s*[-–]|(?:ore\s+)?\d{1,2}:\d\d|vs)?$/i
    .test(value);
  // Only an explicit start can supply the initial zero, never time alone.
  const initial = early && started && (!period || period === "first") &&
    placeholder && !(Array.isArray(raw.goals) && raw.goals.length);
  return {
    held,
    final,
    started,
    period,
    score: initial ? "0-0" : placeholder ? "" : value,
  };
}
