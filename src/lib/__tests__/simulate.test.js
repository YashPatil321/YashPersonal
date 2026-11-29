import { describe, expect, it } from 'vitest';
import { quickDraw } from '../quickDraw';
import { sampleRegistrations } from '../sample';
import { resolveTournament } from '../resolve';
import { isGameComplete } from '../scoring';
import { canSimulate, randomResult, simulateAll, simulateWave } from '../simulate';
const seeded = (seed = 7) => () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
};
describe('simulate', () => {
    it('random results are complete and legal', () => {
        const rnd = seeded();
        for (const rules of [{ bestOf: 1, pointsToWin: 11, winBy: 2 }, { bestOf: 3, pointsToWin: 15, winBy: 2 }, { bestOf: 1, pointsToWin: 11, winBy: 2, cap: 13 }]) {
            for (let i = 0; i < 200; i++) {
                const games = randomResult(rules, rnd);
                expect(games.every((g) => isGameComplete(g, rules))).toBe(true);
                expect(games.length).toBeLessThanOrEqual(rules.bestOf);
            }
        }
    });
    it('one wave plays at most one match per court', () => {
        const { t } = quickDraw(sampleRegistrations());
        const next = simulateWave(t, seeded());
        const played = Object.values(next.matches).filter((m) => m.status === 'final').length;
        expect(played).toBeGreaterThan(0);
        expect(played).toBeLessThanOrEqual(t.courts.length);
    });
    it('plays the whole tournament to a champion in every division', () => {
        const { t } = quickDraw(sampleRegistrations());
        const out = simulateAll(t, seeded(3));
        expect(out.waves).toBeGreaterThan(0);
        expect(canSimulate(out.t)).toBe(false);
        const r = resolveTournament(out.t);
        for (const d of out.t.divisions) {
            if (d.teamIds.length < 2)
                continue;
            expect(r.divisions[d.id].complete).toBe(true);
            expect(r.divisions[d.id].placements[0]).toBeTruthy();
        }
        // The real draw is untouched
        expect(Object.values(t.matches).every((m) => m.status === 'pending')).toBe(true);
    });
});
