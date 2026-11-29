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
describe('auto-call', () => {
    it('when group play ends, every open court gets a knockout game', async () => {
        const { finishMatch } = await import('../actions');
        const { resolveTournament } = await import('../resolve');
        let t = { ...planGroupGames(laidOut()), settings: { ...laidOut().settings, autoCall: true } };
        // Finish every group game except one, with courts left empty afterwards.
        const groupIds = Object.values(t.matches).filter((m) => m.stage === 'pool' || m.stage === 'rr').map((m) => m.id);
        const last = groupIds.pop();
        t = { ...t, settings: { ...t.settings, autoCall: false } };
        for (const id of groupIds)
            t = finishMatch(t, id, [{ a: 11, b: 5 }]);
        t = { ...t, settings: { ...t.settings, autoCall: true } };
        t = finishMatch(t, last, [{ a: 11, b: 7 }]);
        const r = resolveTournament(t);
        const ready = r.ordered.filter((x) => x.ready && x.m.status !== 'final').length;
        const live = Object.values(t.matches).filter((m) => m.status === 'live').length;
        expect(live).toBeGreaterThan(1);
        expect(live).toBe(Math.min(ready, t.courts.length));
    });
});
