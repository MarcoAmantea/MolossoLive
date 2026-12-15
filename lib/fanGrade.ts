// Owner status comes from bar_admin, independently of XP, nickname and sector.
export function grade(xp: number, owner = false) {
  const level = Math.floor(xp / 100) + 1;
  const title = owner || level >= 50 ? 'Leggenda della Curva'
    : level >= 30 ? 'Veterano della Sud'
    : level >= 20 ? 'Fedelissimo'
    : level >= 10 ? 'Molosso'
    : level >= 5 ? 'Cuore Rossonero' : 'Simpatizzante';
  return {
    level: owner ? 'MAX' : level,
    title,
    progress: owner ? 100 : xp % 100,
    next: owner ? 'Livello massimo' : (100 - xp % 100) + ' al livello ' + (level + 1),
  };
}
