import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useEffect, useRef, useState } from 'react';
import { Plus, X } from 'lucide-react';
import { addLateTeam, advanceOf, canAddLateTeam, setDivisionPools } from '../lib/generate';
import { uid } from '../lib/ids';
import { averageRating, distinctTeamNames, teamDisplayName } from '../lib/registrations';
import { useStore } from '../state/store';
import { Bracket } from './Bracket';
/** Groups as the board shows them: a round-robin division is one big group. */
function groupsOf(div) {
    if (div.settings.format === 'pools_playoff' && div.pools.length)
        return div.pools.map((p) => ({ id: p.id, teamIds: p.teamIds.slice(), advance: div.settings.advanceByPool?.[p.id] }));
    return [{ id: 'all', teamIds: div.teamIds.slice() }];
}
const toPools = (groups) => groups.map((g) => ({ id: g.id === 'all' ? undefined : g.id, teamIds: g.teamIds, advance: g.advance }));
const playedIn = (t, divisionId) => Object.values(t.matches).some((m) => m.divisionId === divisionId && m.status !== 'pending');
/**
 * The organizer's visual draw: every division's groups as columns of team cards,
 * with the bracket those groups feed underneath. Tap a team, then any group (in any
 * division) to move it, or drag on a computer. Each group sets how many advance;
 * each division sets its playoff format and scoring.
 */
export function DrawBoard() {
    const { t, resolved, update } = useStore();
    const [picked, setPicked] = useState(null);
    /** Empty groups the organizer added, waiting for teams (division id -> group ids). */
    if (!t || !resolved)
        return null;
    /** Once a team lands in an empty group it's a real group, so stop tracking it as empty. */
    const clean = (x) => x.emptyGroups
        ? { ...x, emptyGroups: Object.fromEntries(Object.entries(x.emptyGroups).map(([d, ids]) => [d, ids.filter((id) => !x.divisions.some((dv) => dv.pools.some((p) => p.id === id)))])) }
        : x;
    const save = (fn) => update((x) => clean(fn(x)));
    /** Real groups plus any empty ones still waiting for a team. */
    const boardGroups = (div) => {
        const real = groupsOf(div);
        const have = new Set(real.flatMap((g) => (g.teamIds.length ? [g.id] : [])));
        return [...real, ...(t.emptyGroups?.[div.id] ?? []).filter((id) => !have.has(id)).map((id) => ({ id, teamIds: [] }))];
    };
    const [fresh, setFresh] = useState(null);
    const addEmpty = (divisionId) => {
        const id = uid('p');
        update((tt) => ({ ...tt, emptyGroups: { ...tt.emptyGroups, [divisionId]: [...(tt.emptyGroups?.[divisionId] ?? []), id] }, updatedAt: Date.now() }));
        setFresh(id);
    };
    const dropEmpty = (divisionId, groupId) => update((tt) => ({ ...tt, emptyGroups: { ...tt.emptyGroups, [divisionId]: (tt.emptyGroups?.[divisionId] ?? []).filter((id) => id !== groupId) }, updatedAt: Date.now() }));
    /** Move a team to a group, possibly in another division. */
    const move = (teamId, toDivisionId, toGroupId) => {
        const from = t.divisions.find((d) => d.teamIds.includes(teamId));
        const to = t.divisions.find((d) => d.id === toDivisionId);
        setPicked(null);
        if (!from || !to)
            return;
        if (from.id === to.id && boardGroups(from).find((g) => g.teamIds.includes(teamId))?.id === toGroupId)
            return;
        const touched = [...new Set([from.id, to.id])].filter((id) => playedIn(t, id)).map((id) => t.divisions.find((d) => d.id === id).name);
        if (touched.length && !window.confirm(`Games have been played in ${touched.join(' and ')}. Moving this team clears those scores. Continue?`))
            return;
        save((tt) => {
            const src = tt.divisions.find((d) => d.id === from.id);
            let next = tt;
            if (src.id === to.id) {
                const groups = boardGroups(src).map((g) => ({ ...g, teamIds: g.id === toGroupId ? [...g.teamIds.filter((id) => id !== teamId), teamId] : g.teamIds.filter((id) => id !== teamId) }));
                return setDivisionPools(next, src.id, toPools(groups), src.settings.advancePerPool);
            }
            next = setDivisionPools(next, src.id, toPools(groupsOf(src).map((g) => ({ ...g, teamIds: g.teamIds.filter((id) => id !== teamId) }))), src.settings.advancePerPool);
            next = { ...next, teams: { ...next.teams, [teamId]: { ...next.teams[teamId], divisionId: to.id } } };
            const dst = next.divisions.find((d) => d.id === to.id);
            const groups = boardGroups(dst).map((g) => ({ ...g, teamIds: g.id === toGroupId ? [...g.teamIds, teamId] : g.teamIds }));
            return setDivisionPools(next, dst.id, toPools(groups), dst.settings.advancePerPool);
        });
    };
    return (_jsxs("div", { className: "stack", style: { gap: 14 }, children: [picked && (_jsxs("div", { className: "alert small board-picked", children: ["Moving ", _jsx("b", { children: t.teams[picked.teamId]?.name }), ": tap any group, in any division. ", _jsx("button", { className: "btn btn-sm btn-ghost", onClick: () => setPicked(null), children: "Cancel" })] })), t.divisions.map((div) => (_jsx(DivisionBoard, { t: t, div: div, groups: boardGroups(div), fresh: fresh, addEmpty: () => addEmpty(div.id), dropEmpty: (id) => dropEmpty(div.id, id), update: save, rd: resolved.divisions[div.id], picked: picked, setPicked: setPicked, move: move }, div.id)))] }));
}
function DivisionBoard({ t, div, groups, fresh, addEmpty, dropEmpty, rd, update, picked, setPicked, move, }) {
    const [adding, setAdding] = useState({});
    const freshRef = useRef(null);
    useEffect(() => {
        if (fresh && groups.some((g) => g.id === fresh))
            freshRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, [fresh, groups.length]); // eslint-disable-line react-hooks/exhaustive-deps
    const started = playedIn(t, div.id);
    const advance = div.settings.advancePerPool || 2;
    const letter = (i) => String.fromCharCode(65 + i);
    const s = div.settings;
    /** Rebuild this division's groups and bracket (asks first if games have been played). */
    const rebuild = (next, adv = advance, settingsPatch = {}) => {
        if (started && !window.confirm(`Games have already been played in ${div.name}. This clears its scores. Continue?`))
            return;
        update((tt) => {
            const withSettings = { ...tt, divisions: tt.divisions.map((d) => (d.id === div.id ? { ...d, settings: { ...d.settings, ...settingsPatch } } : d)) };
            return setDivisionPools(withSettings, div.id, toPools(next), adv);
        });
    };
    /** Scoring changes don't touch the schedule or any score. */
    const setScoring = (key, patch) => update((tt) => ({
        ...tt,
        divisions: tt.divisions.map((d) => d.id === div.id ? { ...d, settings: { ...d.settings, [key]: { ...(d.settings[key] ?? d.settings.scoring), ...patch } } } : d),
        updatedAt: Date.now(),
    }));
    const removeTeam = (teamId) => {
        if (!window.confirm(`Take ${t.teams[teamId]?.name} out of ${div.name}?`))
            return;
        rebuild(groups.map((g) => ({ ...g, teamIds: g.teamIds.filter((id) => id !== teamId) })));
    };
    /** A new empty group: tap (or drag) teams into it. */
    const addGroup = () => addEmpty();
    /** Drop the last group; its teams go to the smallest remaining groups. */
    const removeGroup = () => {
        const empty = [...groups].reverse().find((g) => !g.teamIds.length);
        if (empty)
            return dropEmpty(empty.id);
        if (groups.length < 2)
            return;
        const next = groups.slice(0, -1).map((g) => ({ ...g, teamIds: g.teamIds.slice() }));
        for (const id of groups[groups.length - 1].teamIds) {
            next.reduce((a, b) => (b.teamIds.length < a.teamIds.length ? b : a)).teamIds.push(id);
        }
        rebuild(next, advance);
    };
    const addTeam = (groupId) => {
        const entry = adding[groupId];
        const names = [entry?.p1, entry?.p2].map((x) => x?.trim()).filter((x) => !!x);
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
            const real = div.pools.some((p) => p.id === groupId);
            if (real && canAddLateTeam(next, div.id))
                return addLateTeam(next, team.id, groupId);
            const target = groups.map((g) => ({ ...g, teamIds: g.id === groupId ? [...g.teamIds, team.id] : g.teamIds }));
            return setDivisionPools(next, div.id, toPools(target), advance);
        });
        setAdding((x) => ({ ...x, [groupId]: { p1: '', p2: '' } }));
    };
    const groupAdvance = (g) => advanceOf(s, { id: g.id, name: '', teamIds: g.teamIds });
    const qualifiers = groups.reduce((n, g) => n + (g.teamIds.length ? groupAdvance(g) : 0), 0);
    const isPicked = (id) => picked?.teamId === id;
    return (_jsxs("div", { className: "card board", children: [_jsxs("div", { className: "board-head", children: [_jsxs("div", { children: [_jsx("h2", { style: { margin: 0 }, children: div.name }), _jsxs("div", { className: "small muted", children: [div.teamIds.length, " teams \u00B7 ", groups.length, " ", groups.length === 1 ? 'group' : 'groups', " \u00B7 ", qualifiers, " to the bracket"] })] }), _jsxs("div", { className: "row", children: [_jsxs("label", { className: "small bold", children: ["Every group: top", ' ', _jsx("select", { className: "input board-select", value: advance, onChange: (e) => rebuild(groups.map((g) => ({ ...g, advance: undefined })), Number(e.target.value)), children: [1, 2, 3, 4].map((n) => (_jsx("option", { value: n, children: n }, n))) })] }), groups.length > 1 && (_jsx("button", { className: "btn btn-sm", onClick: removeGroup, children: "\u2212 Group" })), _jsxs("button", { className: "btn btn-sm btn-primary", onClick: addGroup, children: [_jsx(Plus, { size: 14 }), " Add a group"] })] })] }), _jsxs("div", { className: "board-options", children: [_jsxs("label", { children: ["Playoffs", _jsxs("select", { className: "input board-select", value: s.playoffFormat, onChange: (e) => rebuild(groups, advance, { playoffFormat: e.target.value }), children: [_jsx("option", { value: "single_elim", children: "Single elimination" }), _jsx("option", { value: "double_elim", children: "Double elimination" })] })] }), _jsxs("label", { className: "check", children: [_jsx("input", { type: "checkbox", checked: s.thirdPlaceMatch, onChange: (e) => rebuild(groups, advance, { thirdPlaceMatch: e.target.checked }) }), "3rd-place match"] }), _jsxs("label", { children: ["Group games to", _jsx("select", { className: "input board-select", value: s.scoring.pointsToWin, onChange: (e) => setScoring('scoring', { pointsToWin: Number(e.target.value) }), children: [7, 9, 11, 15, 21].map((n) => (_jsx("option", { value: n, children: n }, n))) })] }), _jsxs("label", { children: ["Group games", _jsxs("select", { className: "input board-select", value: s.scoring.bestOf, onChange: (e) => setScoring('scoring', { bestOf: Number(e.target.value) }), children: [_jsx("option", { value: 1, children: "1 game" }), _jsx("option", { value: 3, children: "Best of 3" })] })] }), _jsxs("label", { children: ["Semis & final", _jsx("select", { className: "input board-select", value: `${(s.finalsScoring ?? s.scoring).bestOf}-${(s.finalsScoring ?? s.scoring).pointsToWin}`, onChange: (e) => {
                                    const [bestOf, pointsToWin] = e.target.value.split('-').map(Number);
                                    setScoring('finalsScoring', { bestOf, pointsToWin });
                                }, children: [1, 3].flatMap((b) => [11, 15, 21].map((p) => (_jsxs("option", { value: `${b}-${p}`, children: [b === 1 ? '1 game' : 'Best of 3', " to ", p] }, `${b}-${p}`)))) })] })] }), _jsxs("div", { className: "board-groups", children: [groups.map((g, gi) => (_jsxs("div", { ref: g.id === fresh ? freshRef : undefined, className: `board-group ${g.id === fresh && !g.teamIds.length ? 'fresh' : ''} ${picked && !g.teamIds.includes(picked.teamId) ? 'target' : ''}`, onClick: () => picked && move(picked.teamId, div.id, g.id), onDragOver: (e) => e.preventDefault(), onDrop: (e) => {
                            e.preventDefault();
                            const id = e.dataTransfer.getData('text/plain');
                            if (id)
                                move(id, div.id, g.id);
                        }, children: [_jsxs("div", { className: "board-group-head", children: [_jsx("b", { children: groups.length === 1 && g.id === 'all' ? 'All teams' : `Group ${letter(gi)}` }), _jsxs("span", { className: "tiny muted", children: [g.teamIds.length, " teams"] })] }), g.teamIds.length > 0 && (_jsxs("label", { className: "tiny bold board-adv", onClick: (e) => e.stopPropagation(), children: ["Top", ' ', _jsx("select", { className: "input board-select", value: groupAdvance(g), onChange: (e) => rebuild(groups.map((x) => (x.id === g.id ? { ...x, advance: Number(e.target.value) } : x)), advance), children: Array.from({ length: Math.max(1, g.teamIds.length) }, (_, i) => i + 1).map((n) => (_jsx("option", { value: n, children: n }, n))) }), ' ', "advance"] })), g.teamIds.length > 0 && g.teamIds.length < 3 && _jsx("div", { className: "tiny board-warn", children: "Needs 3+ teams for a full schedule" }), g.teamIds.length === 0 && (_jsxs("div", { className: "board-empty tiny muted", children: ["Empty group. Tap a team, then tap here (or drag it in).", ' ', _jsx("button", { className: "btn btn-ghost btn-sm", onClick: (e) => {
                                            e.stopPropagation();
                                            dropEmpty(g.id);
                                        }, children: "Remove group" })] })), g.teamIds.map((id) => {
                                const team = t.teams[id];
                                if (!team)
                                    return null;
                                return (_jsxs("div", { className: `board-team ${isPicked(id) ? 'on' : ''}`, draggable: true, onDragStart: (e) => e.dataTransfer.setData('text/plain', id), onClick: (e) => {
                                        e.stopPropagation();
                                        setPicked(isPicked(id) ? null : { teamId: id, divisionId: div.id });
                                    }, children: [_jsxs("div", { style: { minWidth: 0 }, children: [_jsx("div", { className: "bold truncate", children: team.name }), _jsx("div", { className: "tiny muted truncate", children: team.playerIds.map((p) => t.players[p]?.name).join(' + ') || '—' })] }), _jsx("button", { className: "btn btn-ghost btn-sm", "aria-label": `Remove ${team.name}`, onClick: (e) => {
                                                e.stopPropagation();
                                                removeTeam(id);
                                            }, children: _jsx(X, { size: 14 }) })] }, id));
                            }), _jsxs("div", { className: "board-add", onClick: (e) => e.stopPropagation(), children: [_jsx("input", { className: "input", placeholder: "Player 1", value: adding[g.id]?.p1 ?? '', onChange: (e) => setAdding((x) => ({ ...x, [g.id]: { p1: e.target.value, p2: x[g.id]?.p2 ?? '' } })) }), _jsx("input", { className: "input", placeholder: "Player 2", value: adding[g.id]?.p2 ?? '', onChange: (e) => setAdding((x) => ({ ...x, [g.id]: { p1: x[g.id]?.p1 ?? '', p2: e.target.value } })), onKeyDown: (e) => e.key === 'Enter' && addTeam(g.id) }), _jsxs("button", { className: "btn btn-sm", onClick: () => addTeam(g.id), children: [_jsx(Plus, { size: 14 }), " Add team"] })] })] }, g.id))), _jsxs("button", { type: "button", className: "board-group board-new", onClick: addGroup, children: [_jsx(Plus, { size: 22 }), _jsx("b", { children: "Add a group" }), _jsx("span", { className: "tiny muted", children: "Then tap teams to move them in" })] })] }), _jsx("h3", { style: { margin: '18px 0 8px' }, children: "Bracket" }), rd && rd.matches.some((m) => m.m.stage !== 'pool' && m.m.stage !== 'rr') ? (_jsx("div", { className: "board-bracket", children: _jsx(Bracket, { t: t, rd: rd, onOpen: () => { } }) })) : (_jsx("div", { className: "small muted", children: "The bracket appears once at least two teams advance." }))] }));
}
