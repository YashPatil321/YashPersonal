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
describe('court areas', () => {
    it('each division plays on its own area first', () => {
        const { t } = quickDraw(sampleRegistrations());
        const [a, b] = t.divisions;
        const half = Math.floor(t.courts.length / 2);
        const laid = {
            ...t,
            courtAreas: [
                { name: 'One', courts: t.courts.slice(0, half), divisionId: a.id },
                { name: 'Two', courts: t.courts.slice(half), divisionId: b.id },
            ],
        };
        const next = simulateWave(laid, seeded(5));
        const played = Object.values(next.matches).filter((m) => m.status === 'final');
        expect(played.length).toBeGreaterThan(0);
        for (const m of played) {
            const home = laid.courtAreas.find((x) => x.divisionId === m.divisionId);
            const ownBusy = played.filter((x) => x.divisionId === m.divisionId).length;
            // Off its own area only once its own courts were all taken
            if (!home.courts.includes(m.court))
                expect(ownBusy).toBeGreaterThan(home.courts.length);
        }
    });
});
describe('finals courts', () => {
    it('semifinals and finals are played on the first two courts of the division area', () => {
        const { t } = quickDraw(sampleRegistrations());
        const half = Math.floor(t.courts.length / 2);
        const laid = {
            ...t,
            courtAreas: [
                { name: 'One', courts: t.courts.slice(0, half), divisionId: t.divisions[0].id },
                { name: 'Two', courts: t.courts.slice(half), divisionId: t.divisions[1].id },
            ],
        };
        const out = simulateAll(laid, seeded(9)).t;
        const finals = Object.values(out.matches).filter((m) => m.finals && m.status === 'final');
        expect(finals.length).toBeGreaterThan(0);
        for (const m of finals) {
            const area = laid.courtAreas.find((a) => a.divisionId === m.divisionId);
            expect(area.courts.slice(0, 2)).toContain(m.court);
        }
    });
});
