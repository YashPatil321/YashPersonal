import { describe, expect, it } from 'vitest';
import { quickDraw } from '../quickDraw';
import { sampleRegistrations } from '../sample';
import { playerPayments } from '../payments';
describe('payments', () => {
    const { t } = quickDraw(sampleRegistrations());
    const ids = t.divisions.flatMap((d) => d.teamIds.flatMap((id) => t.teams[id].playerIds));
    const [a, b, c, d] = ids.map((id) => t.players[id]);
    const header = ['Full name', 'Payment method', 'Payment confirmed', 'Extra donation'];
    const rows = [header, [a.name, 'Venmo', 'Yes, sent', '$50'], [b.name, 'Cash at check-in', 'Will pay cash at check-in', '$25'], [c.name, 'Zelle', 'Not yet', '']];
    it('works out who has paid and what to collect', () => {
        const p = playerPayments(t, rows);
        expect(p.get(a.id)).toMatchObject({ status: 'online', due: 0 });
        expect(p.get(b.id)).toMatchObject({ status: 'due', due: 45, donation: 25 });
        expect(p.get(c.id)).toMatchObject({ status: 'due', due: 20 });
        expect(p.get(d.id)).toMatchObject({ status: 'due', due: 20, note: 'No sign-up of their own' });
    });
    it('cash collected at the desk counts as paid', () => {
        const t2 = { ...t, players: { ...t.players, [b.id]: { ...b, paidAt: 1 } } };
        expect(playerPayments(t2, rows).get(b.id)).toMatchObject({ status: 'collected', due: 0 });
    });
});
describe('entry fees paid on the website', () => {
    it('reads payer names from the donations and marks them paid', async () => {
        const { feePayers } = await import('../payments');
        const names = feePayers(['Jane  Doe + Sam Lee (entry fee)', 'Big Donor', 'Ann Smith (entry fee)']);
        expect([...names].sort()).toEqual(['ann smith', 'jane doe', 'sam lee']);
        const { t } = quickDraw(sampleRegistrations());
        const pid = t.divisions[0].teamIds.map((id) => t.teams[id].playerIds[0])[0];
        const who = t.players[pid].name;
        const p = playerPayments(t, [['Full name']], feePayers([`${who} (entry fee)`]));
        expect(p.get(pid)).toMatchObject({ status: 'online', method: 'website', due: 0 });
    });
});
