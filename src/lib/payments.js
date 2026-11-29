export const ENTRY_FEE = 20;
const norm = (v) => v.trim().toLowerCase().replace(/\s+/g, ' ');
const money = (v) => Number(String(v ?? '').replace(/[^0-9.]/g, '')) || 0;
/**
 * Who has paid and who still owes, for every player in the draw. Matches each player
 * to their own sign-up by full name. Anyone with no sign-up of their own (a partner who
 * never registered) owes the fee too.
 */
export function playerPayments(t, rows) {
    const out = new Map();
    const header = rows?.[0] ?? [];
    const col = (name) => header.indexOf(name);
    const [cName, cMethod, cConfirmed, cDonation] = ['Full name', 'Payment method', 'Payment confirmed', 'Extra donation'].map(col);
    const byName = new Map();
    for (const r of rows?.slice(1) ?? [])
        if (cName >= 0 && r[cName])
            byName.set(norm(r[cName]), r);
    const inDraw = new Set(t.divisions.flatMap((d) => d.teamIds.flatMap((id) => t.teams[id]?.playerIds ?? [])));
    for (const id of inDraw) {
        const p = t.players[id];
        if (!p)
            continue;
        const row = byName.get(norm(p.name));
        const method = row && cMethod >= 0 ? row[cMethod] : undefined;
        const confirmed = row && cConfirmed >= 0 ? row[cConfirmed] : '';
        const online = !!row && /venmo|zelle/i.test(method ?? '') && /^yes/i.test(confirmed);
        const donation = row && cDonation >= 0 && !online ? money(row[cDonation]) : 0;
        const base = { playerId: id, name: p.name, status: 'due', method, due: ENTRY_FEE + donation, donation: donation || undefined };
        if (online)
            out.set(id, { ...base, status: 'online', due: 0, donation: undefined });
        else if (p.paidAt)
            out.set(id, { ...base, status: 'collected', due: 0 });
        else
            out.set(id, {
                ...base,
                note: !row ? 'No sign-up of their own' : /not yet/i.test(confirmed) ? 'Said not paid yet' : method ? `Chose ${method}` : undefined,
            });
    }
    return out;
}
