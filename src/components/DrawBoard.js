import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useState } from 'react';
import { Plus, X } from 'lucide-react';
import { addLateTeam, canAddLateTeam, setDivisionPools } from '../lib/generate';
import { uid } from '../lib/ids';
import { averageRating, distinctTeamNames, teamDisplayName } from '../lib/registrations';
import { useStore } from '../state/store';
import { Bracket } from './Bracket';
/** Groups as the board shows them: a round-robin division is one big group. */
function groupsOf(div) {
    if (div.settings.format === 'pools_playoff' && div.pools.length)
        return div.pools.map((p) => ({ id: p.id, teamIds: p.teamIds.slice() }));
    return [{ id: 'all', teamIds: div.teamIds.slice() }];
}
/**
 * The organizer's visual draw: every division's groups as columns of team cards,
 * with the bracket those groups feed right underneath. Tap a team, then tap a group
 * to move it (or drag on a computer); add teams, add groups, pick how many advance.
 */
export function DrawBoard() {
    const { t, resolved, update } = useStore();
    if (!t || !resolved)
        return null;
    return (_jsx("div", { className: "stack", style: { gap: 14 }, children: t.divisions.map((div) => (_jsx(DivisionBoard, { t: t, div: div, update: update, rd: resolved.divisions[div.id] }, div.id))) }));
}
function DivisionBoard({ t, div, rd, update, }) {
    const [picked, setPicked] = useState(null);
    const [adding, setAdding] = useState({});
    const groups = groupsOf(div);
    const started = Object.values(t.matches).some((m) => m.divisionId === div.id && m.status !== 'pending');
    const advance = div.settings.advancePerPool || 2;
    const letter = (i) => String.fromCharCode(65 + i);
    /** Rebuild this division's groups and bracket (asks first if games have been played). */
    const rebuild = (next, adv = advance) => {
        if (started && !window.confirm(`Games have already been played in ${div.name}. Changing the groups clears its scores. Continue?`))
            return;
        update((tt) => setDivisionPools(tt, div.id, next.map((g) => ({ id: g.id === 'all' ? undefined : g.id, teamIds: g.teamIds })), adv));
        setPicked(null);
    };
    const moveTo = (teamId, groupId) => {
        const from = groups.find((g) => g.teamIds.includes(teamId));
        if (!from || from.id === groupId)
            return setPicked(null);
        rebuild(groups.map((g) => ({ ...g, teamIds: g.id === groupId ? [...g.teamIds, teamId] : g.teamIds.filter((id) => id !== teamId) })));
    };
    const removeTeam = (teamId) => {
        if (!window.confirm(`Take ${t.teams[teamId]?.name} out of ${div.name}?`))
            return;
        rebuild(groups.map((g) => ({ ...g, teamIds: g.teamIds.filter((id) => id !== teamId) })));
    };
    const addGroup = () => rebuild([...groups, { id: uid('p'), teamIds: [] }].filter((g, i, all) => g.teamIds.length || i === all.length - 1), advance);
    const addTeam = (groupId) => {
        const entry = adding[groupId];
        const names = [entry?.p1, entry?.p2].map((s) => s?.trim()).filter((s) => !!s);
        if (!names.length)
            return;
        update((tt) => {
            const players = { ...tt.players };
            const members = names.slice(0, 2).map((name) => {
                const p = { id: uid('pl'), name };
                players[p.id] = p;
                return p;
            });
            const team = { id: uid('t'), name: teamDisplayName(members), playerIds: members.map((m) => m.id), divisionId: div.id, rating: averageRating(members) };
            const next = {
                ...tt,
                players,
                teams: distinctTeamNames({ ...tt.teams, [team.id]: team }, players),
                divisions: tt.divisions.map((d) => (d.id === div.id ? { ...d, teamIds: [...d.teamIds, team.id] } : d)),
                updatedAt: Date.now(),
            };
            // Pool play under way: slot the team in without touching any scores.
            if (groupId !== 'all' && canAddLateTeam(next, div.id))
                return addLateTeam(next, team.id, groupId);
            const target = groupsOf(div).map((g) => ({ ...g, teamIds: g.id === groupId ? [...g.teamIds, team.id] : g.teamIds }));
            return setDivisionPools(next, div.id, target.map((g) => ({ id: g.id === 'all' ? undefined : g.id, teamIds: g.teamIds })), advance);
        });
        setAdding((s) => ({ ...s, [groupId]: { p1: '', p2: '' } }));
    };
    return (_jsxs("div", { className: "card board", children: [_jsxs("div", { className: "board-head", children: [_jsxs("div", { children: [_jsx("h2", { style: { margin: 0 }, children: div.name }), _jsxs("div", { className: "small muted", children: [div.teamIds.length, " teams \u00B7 ", groups.length, " ", groups.length === 1 ? 'group' : 'groups', picked ? ' · now tap the group to move it to' : ' · tap a team, then a group, to move it'] })] }), _jsxs("div", { className: "row", children: [_jsxs("label", { className: "small bold", children: ["Advance from each group", ' ', _jsx("select", { className: "input", style: { width: 'auto', display: 'inline-block', padding: '6px 10px' }, value: advance, onChange: (e) => rebuild(groups, Number(e.target.value)), children: [1, 2, 3, 4].map((n) => (_jsxs("option", { value: n, children: ["Top ", n] }, n))) })] }), _jsxs("button", { className: "btn btn-sm", onClick: addGroup, children: [_jsx(Plus, { size: 14 }), " Group"] })] })] }), _jsx("div", { className: "board-groups", children: groups.map((g, gi) => (_jsxs("div", { className: `board-group ${picked && !g.teamIds.includes(picked) ? 'target' : ''}`, onClick: () => picked && moveTo(picked, g.id), onDragOver: (e) => e.preventDefault(), onDrop: (e) => {
                        e.preventDefault();
                        const id = e.dataTransfer.getData('text/plain');
                        if (id)
                            moveTo(id, g.id);
                    }, children: [_jsxs("div", { className: "board-group-head", children: [_jsxs("b", { children: ["Group ", letter(gi)] }), _jsxs("span", { className: "tiny muted", children: [g.teamIds.length, " teams"] })] }), g.teamIds.length > 0 && g.teamIds.length < 3 && _jsx("div", { className: "tiny board-warn", children: "Needs 3+ teams for a full schedule" }), g.teamIds.map((id) => {
                            const team = t.teams[id];
                            if (!team)
                                return null;
                            return (_jsxs("div", { className: `board-team ${picked === id ? 'on' : ''}`, draggable: true, onDragStart: (e) => e.dataTransfer.setData('text/plain', id), onClick: (e) => {
                                    e.stopPropagation();
                                    setPicked(picked === id ? null : id);
                                }, children: [_jsxs("div", { style: { minWidth: 0 }, children: [_jsx("div", { className: "bold truncate", children: team.name }), _jsx("div", { className: "tiny muted truncate", children: team.playerIds.map((p) => t.players[p]?.name).join(' + ') || '—' })] }), _jsx("button", { className: "btn btn-ghost btn-sm", "aria-label": `Remove ${team.name}`, onClick: (e) => {
                                            e.stopPropagation();
                                            removeTeam(id);
                                        }, children: _jsx(X, { size: 14 }) })] }, id));
                        }), _jsxs("div", { className: "board-add", onClick: (e) => e.stopPropagation(), children: [_jsx("input", { className: "input", placeholder: "Player 1", value: adding[g.id]?.p1 ?? '', onChange: (e) => setAdding((s) => ({ ...s, [g.id]: { p1: e.target.value, p2: s[g.id]?.p2 ?? '' } })) }), _jsx("input", { className: "input", placeholder: "Player 2", value: adding[g.id]?.p2 ?? '', onChange: (e) => setAdding((s) => ({ ...s, [g.id]: { p1: s[g.id]?.p1 ?? '', p2: e.target.value } })), onKeyDown: (e) => e.key === 'Enter' && addTeam(g.id) }), _jsxs("button", { className: "btn btn-sm", onClick: () => addTeam(g.id), children: [_jsx(Plus, { size: 14 }), " Add team"] })] })] }, g.id))) }), _jsx("h3", { style: { margin: '18px 0 8px' }, children: "Bracket" }), rd && rd.matches.some((m) => m.m.stage !== 'pool' && m.m.stage !== 'rr') ? (_jsx("div", { className: "board-bracket", children: _jsx(Bracket, { t: t, rd: rd, onOpen: () => { } }) })) : (_jsx("div", { className: "small muted", children: "The bracket appears once there are at least two groups or two teams advancing." }))] }));
}
