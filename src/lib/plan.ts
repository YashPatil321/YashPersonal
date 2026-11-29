import { matchQueue } from './actions';
import { resolveTournament } from './resolve';
import type { Match, Tournament } from './types';

/**
 * Give every group game that hasn't started a court and a time slot, so the whole
 * group stage can be posted in advance. Courts are filled slot by slot the same way
 * they'd be called live: each area's division first, a team never twice in one slot,
 * longest groups first.
 */
export function planGroupGames(t: Tournament): Tournament {
  const resolved = resolveTournament(t);
  const order = matchQueue(resolved)
    .map((q) => q.r.m)
    .filter((m) => m.stage === 'pool' || m.stage === 'rr');
  const remaining = order.filter((m) => m.status === 'pending');
  // Games already on court keep their court for slot 0.
  const live = Object.values(t.matches).filter((m) => m.status === 'live' && m.court);
  const plans = new Map<string, { court: string; slot: number }>();
  const homeOf = (court: string) => t.courtAreas?.find((a) => a.courts.includes(court))?.divisionId;
  const teams = (m: Match) => [m.a, m.b].map((s) => (s.kind === 'team' ? s.teamId : '')).filter(Boolean);

  for (let slot = 0; remaining.length && slot < 200; slot++) {
    const busy = new Set<string>();
    const taken = new Set<string>();
    if (slot === 0) for (const m of live) { taken.add(m.court!); teams(m).forEach((id) => busy.add(id)); }
    const free = (m: Match) => teams(m).every((id) => !busy.has(id));
    const freeHome = (divisionId: string, except: string) =>
      t.courts.some((c) => c !== except && !taken.has(c) && homeOf(c) === divisionId);
    for (const court of t.courts) {
      if (taken.has(court)) continue;
      const home = homeOf(court);
      const pick =
        (home && remaining.find((m) => m.divisionId === home && free(m))) ||
        remaining.find((m) => free(m) && !freeHome(m.divisionId, court));
      if (!pick) continue;
      plans.set(pick.id, { court, slot });
      taken.add(court);
      teams(pick).forEach((id) => busy.add(id));
      remaining.splice(remaining.indexOf(pick), 1);
    }
  }

  const matches = Object.fromEntries(
    Object.entries(t.matches).map(([id, m]) => {
      if (plans.has(id)) return [id, { ...m, plan: plans.get(id) }];
      if (m.plan && m.status === 'pending') return [id, { ...m, plan: undefined }];
      return [id, m];
    }),
  );
  return { ...t, matches, scheduleStart: t.scheduleStart ?? '11:00', updatedAt: Date.now() };
}

/** Remove the planned courts and times (back to calling games as courts free up). */
export function clearPlan(t: Tournament): Tournament {
  const matches = Object.fromEntries(Object.entries(t.matches).map(([id, m]) => [id, m.plan ? { ...m, plan: undefined } : m]));
  return { ...t, matches, updatedAt: Date.now() };
}

/** "11:40" for a slot, from the schedule start and minutes per game. */
export function slotTime(t: Tournament, slot: number): string {
  const [h, m] = (t.scheduleStart ?? '11:00').split(':').map(Number);
  const mins = h * 60 + (m || 0) + slot * (t.settings.minutesPerMatch || 20);
  const hh = Math.floor(mins / 60);
  return `${((hh + 11) % 12) + 1}:${String(mins % 60).padStart(2, '0')}`;
}

/** Group games still waiting that have no planned court (e.g. after the groups were changed). */
export function unplannedGroupGames(t: Tournament): number {
  const anyPlan = Object.values(t.matches).some((m) => m.plan);
  if (!anyPlan) return 0;
  return Object.values(t.matches).filter((m) => (m.stage === 'pool' || m.stage === 'rr') && m.status === 'pending' && !m.plan).length;
}
