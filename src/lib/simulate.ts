import { fillCourts, finishMatch, liveMatches, matchQueue } from './actions';
import { resolveTournament } from './resolve';
import type { GameScore, ScoringRules, Tournament } from './types';

/** A believable random game: the winner reaches the target, the loser lands somewhere short of it. */
function randomGame(rules: ScoringRules, winner: 'a' | 'b', rnd: () => number): GameScore {
  const target = rules.pointsToWin;
  let lo = Math.floor(rnd() * (target - 1));
  let hi = target;
  if (rnd() < 0.2) {
    // A close one that goes past the target (win by 2)
    lo = target - 1 + Math.floor(rnd() * 3);
    hi = lo + rules.winBy;
    if (rules.cap && hi > rules.cap) {
      hi = rules.cap;
      lo = Math.min(lo, hi - 1);
    }
  }
  return winner === 'a' ? { a: hi, b: lo } : { a: lo, b: hi };
}

/** Random but complete match result under the match's rules. Side a wins ~55% (it's usually the higher seed). */
export function randomResult(rules: ScoringRules, rnd: () => number = Math.random): GameScore[] {
  const need = Math.floor(rules.bestOf / 2) + 1;
  const favourite: 'a' | 'b' = rnd() < 0.55 ? 'a' : 'b';
  const won = { a: 0, b: 0 };
  const games: GameScore[] = [];
  while (won.a < need && won.b < need) {
    const w: 'a' | 'b' = rnd() < 0.65 ? favourite : favourite === 'a' ? 'b' : 'a';
    games.push(randomGame(rules, w, rnd));
    won[w]++;
  }
  return games;
}

/**
 * One wave on the courts: fill every free court with the next match that can be
 * played, then finish every match on court with a random score.
 * Returns the same tournament when nothing could be played.
 */
export function simulateWave(t: Tournament, rnd: () => number = Math.random): Tournament {
  let next = fillCourts({ ...t, settings: { ...t.settings, autoCall: false } });
  const live = liveMatches(resolveTournament(next));
  if (!live.length) return t;
  for (const r of live) next = finishMatch(next, r.m.id, randomResult(r.rules, rnd));
  return { ...next, settings: t.settings };
}

/** Is there anything left that can still be played? */
export function canSimulate(t: Tournament): boolean {
  const r = resolveTournament(t);
  return liveMatches(r).length > 0 || matchQueue(r).length > 0;
}

/** Play waves until nothing is left. Returns the tournament and how many waves it took. */
export function simulateAll(t: Tournament, rnd: () => number = Math.random): { t: Tournament; waves: number } {
  let next = t;
  let waves = 0;
  while (waves < 500) {
    const after = simulateWave(next, rnd);
    if (after === next) break;
    next = after;
    waves++;
  }
  return { t: next, waves };
}
