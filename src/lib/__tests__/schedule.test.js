import { describe, expect, it } from 'vitest';
import { finishMatch } from '../actions';
import { resolveTournament } from '../resolve';
import { matchMinutes, projectSchedule } from '../schedule';
import { addLateTeam, canAddLateTeam, setDivisionPools } from '../generate';
import { buildTournament, courtNames, defaultDivisionSettings } from '../tournament';
function make(divs, courts, minutes = 20) {
    const players = {};
    const teams = {};
    const divisions = divs.map((d, di) => {
        const ids = [];
        for (let i = 0; i < d.n; i++) {
            const id = `d${di}t${i}`;
            players[id] = { id, name: id };
            teams[id] = { id, name: id, playerIds: [id], divisionId: 'x' };
            ids.push(id);
        }
        return { name: `D${di}`, teamIds: ids, settings: { ...defaultDivisionSettings(d.n), ...d.settings } };
    });
    return buildTournament({ name: 'T', courts: courtNames(courts), minutesPerMatch: minutes, doubles: true }, players, teams, divisions);
}
describe('projectSchedule', () => {
    it('match length scales with games and points', () => {
        const base = { bestOf: 1, pointsToWin: 11, winBy: 2 };
        expect(matchMinutes(base, 20)).toBe(20);
        expect(matchMinutes({ ...base, bestOf: 3 }, 20)).toBe(48);
        expect(Math.round(matchMinutes({ ...base, pointsToWin: 15 }, 22))).toBe(30);
    });
    it('round robin is limited by teams, not courts', () => {
        expect(projectSchedule(make([{ n: 4, settings: { format: 'round_robin' } }], 2)).minutes).toBe(60);
        expect(projectSchedule(make([{ n: 4, settings: { format: 'round_robin' } }], 10)).minutes).toBe(60);
        expect(projectSchedule(make([{ n: 4, settings: { format: 'round_robin' } }], 1)).minutes).toBe(120);
    });
    it('brackets wait for earlier rounds', () => {
        expect(projectSchedule(make([{ n: 8, settings: { format: 'single_elim' } }], 4)).minutes).toBe(60);
        expect(projectSchedule(make([{ n: 8, settings: { format: 'single_elim' } }], 2)).minutes).toBe(80);
    });
    it('counts down as matches finish', () => {
        let t = make([{ n: 6, settings: { format: 'round_robin' } }], 3);
        const before = projectSchedule(t, { fromNow: true });
        for (let i = 0; i < 5; i++) {
            const r = resolveTournament(t).ordered.find((x) => x.ready);
            t = finishMatch(t, r.m.id, [{ a: 11, b: 5 }]);
        }
        const after = projectSchedule(t, { fromNow: true });
        expect(after.matches).toBe(before.matches - 5);
        expect(after.minutes).toBeLessThan(before.minutes);
        while (resolveTournament(t).ordered.some((x) => x.ready)) {
            const r = resolveTournament(t).ordered.find((x) => x.ready);
            t = finishMatch(t, r.m.id, [{ a: 11, b: 5 }]);
        }
        expect(projectSchedule(t, { fromNow: true })).toEqual({ minutes: 0, matches: 0 });
    });
    it('a 40-team, two-division event fits in 4 hours on 10 courts', () => {
        const t = make([
            { n: 20, settings: { format: 'pools_playoff', poolCount: 4, advancePerPool: 2 } },
            { n: 20, settings: { format: 'pools_playoff', poolCount: 4, advancePerPool: 2 } },
        ], 10);
        const p = projectSchedule(t);
        expect(p.matches).toBe(94);
        // 94 matches × 20 min / 10 courts ≈ 188 min is the floor; pools of 5 need 5 rounds + 3 bracket rounds.
        expect(p.minutes).toBeGreaterThanOrEqual(188);
        expect(p.minutes).toBeLessThanOrEqual(240);
    });
});
describe('default draw', () => {
    it('guarantees every team at least 3 games before playoffs', () => {
        for (let n = 2; n <= 60; n++) {
            const t = make([{ n, settings: {} }], 10);
            const games = {};
            for (const m of Object.values(t.matches)) {
                if (m.bye || (m.stage !== 'rr' && m.stage !== 'pool'))
                    continue;
                for (const s of [m.a, m.b])
                    if (s.kind === 'team')
                        games[s.teamId] = (games[s.teamId] ?? 0) + 1;
            }
            const fewest = Math.min(...Object.keys(t.teams).map((id) => games[id] ?? 0));
            expect(fewest, `${n} teams`).toBeGreaterThanOrEqual(3);
        }
    });
});
describe('addLateTeam', () => {
    const addTeam = (t, divIndex = 0) => {
        const id = `late${Object.keys(t.teams).length}`;
        const div = t.divisions[divIndex];
        return {
            id,
            t: {
                ...t,
                players: { ...t.players, [id]: { id, name: id } },
                teams: { ...t.teams, [id]: { id, name: id, playerIds: [id], divisionId: div.id } },
                divisions: t.divisions.map((d, i) => (i === divIndex ? { ...d, teamIds: [...d.teamIds, id] } : d)),
            },
        };
    };
    const gamesOf = (t, id) => Object.values(t.matches).filter((m) => [m.a, m.b].some((s) => s.kind === 'team' && s.teamId === id));
    it('adds a late team to pool play without touching existing scores', () => {
        let t = make([{ n: 12, settings: {} }], 10);
        const first = resolveTournament(t).ordered.find((r) => !r.isBye);
        t = finishMatch(t, first.m.id, [{ a: 11, b: 4 }]);
        const before = JSON.stringify(t.matches[first.m.id]);
        const { id, t: withTeam } = addTeam(t);
        expect(canAddLateTeam(withTeam, withTeam.divisions[0].id)).toBe(true);
        const after = addLateTeam(withTeam, id);
        expect(JSON.stringify(after.matches[first.m.id])).toBe(before);
        expect(gamesOf(after, id).length).toBeGreaterThanOrEqual(3);
        expect(after.divisions[0].pools.some((p) => p.teamIds.includes(id))).toBe(true);
        const numbers = Object.values(after.matches).filter((m) => !m.bye).map((m) => m.number);
        expect(new Set(numbers).size).toBe(numbers.length);
        expect(addLateTeam(after, id)).toBe(after); // no duplicates
        expect(() => resolveTournament(after)).not.toThrow();
    });
    it('round robin: the late team plays everyone', () => {
        const t = make([{ n: 5, settings: {} }], 4);
        const { id, t: withTeam } = addTeam(t);
        expect(gamesOf(addLateTeam(withTeam, id), id).length).toBe(5);
    });
    it('elimination brackets need a rebuild', () => {
        const t = make([{ n: 8, settings: { format: 'single_elim' } }], 4);
        const { id, t: withTeam } = addTeam(t);
        expect(canAddLateTeam(withTeam, withTeam.divisions[0].id)).toBe(false);
        expect(addLateTeam(withTeam, id)).toBe(withTeam);
    });
});
describe('setDivisionPools', () => {
    it('builds the groups the organizer chose, 3+ games each, with a bracket', () => {
        let t = make([{ n: 10, settings: {} }, { n: 6, settings: {} }], 6);
        const div = t.divisions[0];
        const ids = div.teamIds;
        const otherMatches = Object.values(t.matches).filter((m) => m.divisionId === t.divisions[1].id).length;
        t = setDivisionPools(t, div.id, [{ teamIds: ids.slice(0, 3) }, { teamIds: ids.slice(3, 7) }, { teamIds: ids.slice(7) }], 1);
        const d = t.divisions[0];
        expect(d.pools.map((p) => p.teamIds.length)).toEqual([3, 4, 3]);
        expect(d.settings.advancePerPool).toBe(1);
        for (const id of ids) {
            const n = Object.values(t.matches).filter((m) => m.stage === 'pool' && [m.a, m.b].some((s) => s.kind === 'team' && s.teamId === id)).length;
            expect(n).toBeGreaterThanOrEqual(3);
        }
        expect(Object.values(t.matches).some((m) => m.divisionId === d.id && m.stage !== 'pool')).toBe(true);
        expect(Object.values(t.matches).filter((m) => m.divisionId === t.divisions[1].id).length).toBe(otherMatches);
        expect(() => resolveTournament(t)).not.toThrow();
    });
    it('adds a late team to the group you pick', () => {
        const t = make([{ n: 12, settings: {} }], 6);
        const target = t.divisions[0].pools[2].id;
        const withTeam = { ...t, teams: { ...t.teams, late: { id: 'late', name: 'late', playerIds: [], divisionId: t.divisions[0].id } }, divisions: t.divisions.map((d) => ({ ...d, teamIds: [...d.teamIds, 'late'] })) };
        const after = addLateTeam(withTeam, 'late', target);
        expect(after.divisions[0].pools.find((p) => p.id === target).teamIds).toContain('late');
    });
});
describe('per-group advancing', () => {
    it('lets one group send more teams to the bracket', () => {
        let t = make([{ n: 12, settings: {} }], 6);
        const d0 = t.divisions[0];
        t = setDivisionPools(t, d0.id, d0.pools.map((p, i) => ({ id: p.id, teamIds: p.teamIds, advance: i === 0 ? 3 : 1 })), 1);
        const d = t.divisions[0];
        const expected = d.pools.reduce((n, _p, i) => n + (i === 0 ? 3 : 1), 0);
        // finish every pool match
        for (const m of Object.values(t.matches))
            if (m.stage === 'pool')
                t = finishMatch(t, m.id, [{ a: 11, b: 5 }]);
        const r = resolveTournament(t).divisions[d.id];
        expect(r.poolsComplete).toBe(true);
        expect(r.qualifiers.length).toBe(expected);
        const fromFirst = r.qualifiers.filter((id) => d.pools[0].teamIds.includes(id)).length;
        expect(fromFirst).toBe(3);
    });
});
