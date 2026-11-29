import { describe, expect, it } from 'vitest';
import { quickDraw } from '../quickDraw';
import { sampleRegistrations } from '../sample';
import { clearPlan, planGroupGames, slotTime, unplannedGroupGames } from '../plan';
import { simulateAll } from '../simulate';
const laidOut = () => {
    const { t } = quickDraw(sampleRegistrations());
    const half = Math.floor(t.courts.length / 2);
    return {
        ...t,
        courtAreas: [
            { name: 'One', courts: t.courts.slice(0, half), divisionId: t.divisions[0].id },
            { name: 'Two', courts: t.courts.slice(half), divisionId: t.divisions[1].id },
        ],
    };
};
describe('group schedule', () => {
    it('gives every group game a court and slot, nobody twice in a slot', () => {
        const p = planGroupGames(laidOut());
        const pool = Object.values(p.matches).filter((m) => m.stage === 'pool' || m.stage === 'rr');
        expect(pool.every((m) => m.plan)).toBe(true);
        const seen = new Set();
        for (const m of pool) {
            const courtKey = `${m.plan.slot}|${m.plan.court}`;
            expect(seen.has(courtKey)).toBe(false);
            seen.add(courtKey);
            for (const s of [m.a, m.b]) {
                if (s.kind !== 'team')
                    continue;
                const key = `${m.plan.slot}|${s.teamId}`;
                expect(seen.has(key)).toBe(false);
                seen.add(key);
            }
        }
        expect(unplannedGroupGames(p)).toBe(0);
        expect(slotTime(p, 2)).toBe('11:40');
    });
    it('games are played on their planned court', () => {
        const out = simulateAll(planGroupGames(laidOut())).t;
        const planned = Object.values(out.matches).filter((m) => m.plan);
        expect(planned.length).toBeGreaterThan(0);
        expect(planned.every((m) => m.status === 'final' && m.court === m.plan.court)).toBe(true);
    });
    it('clearing removes the plan', () => {
        const c = clearPlan(planGroupGames(laidOut()));
        expect(Object.values(c.matches).some((m) => m.plan)).toBe(false);
    });
});
