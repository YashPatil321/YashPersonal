import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { Play, Zap } from 'lucide-react';
import { callMatch, courtStatus, fillCourts, matchQueue, nextMatchForCourt, nextMatchToCall, unassignMatch, waitEstimates } from '../lib/actions';
import { teamName } from '../lib/tournament';
import { divisionName, MatchRow, stageLabel } from '../components/match';
import { MiniCourt } from '../components/MiniCourt';
import { minutesLabel } from '../components/ui';
import { useMatchDialog } from '../components/useMatchDialog';
import { useTournament } from '../state/store';
export function Courts() {
    const { t, resolved, canScore, isAdmin, update } = useTournament();
    const { open, dialog } = useMatchDialog();
    const courts = courtStatus(t, resolved);
    const queue = matchQueue(resolved);
    const next = nextMatchToCall(resolved);
    const laidOut = new Set((t.courtAreas ?? []).flatMap((a) => a.courts));
    const rest = t.courts.filter((c) => !laidOut.has(c));
    const areas = [
        ...(t.courtAreas ?? []).filter((a) => a.courts.some((c) => t.courts.includes(c))),
        ...(rest.length ? [{ name: t.courtAreas?.length ? 'Other courts' : 'Courts', courts: rest, divisionId: undefined }] : []),
    ];
    const waits = waitEstimates(t, resolved);
    const openCourts = courts.filter((c) => !c.match);
    const liveWithoutCourt = resolved.ordered.filter((r) => r.m.status === 'live' && !r.done && (!r.m.court || !t.courts.includes(r.m.court)));
    return (_jsxs(_Fragment, { children: [_jsxs("div", { className: "page-head", children: [_jsxs("div", { children: [_jsx("div", { className: "eyebrow", children: "Court desk" }), _jsx("h1", { children: "Courts" }), _jsxs("div", { className: "muted small", children: [courts.length - openCourts.length, " of ", courts.length, " in play \u00B7 ", queue.length, " match", queue.length === 1 ? '' : 'es', " waiting \u00B7", ' ', _jsx("a", { href: "#/matches", children: "All matches" })] })] }), canScore && (_jsxs("div", { className: "row", children: [_jsxs("label", { className: "check small", title: "When a match finishes, automatically send the next match to that court", children: [_jsx("input", { type: "checkbox", checked: t.settings.autoCall, onChange: (e) => update((tt) => ({ ...tt, settings: { ...tt.settings, autoCall: e.target.checked }, updatedAt: Date.now() })) }), "Auto-call next match"] }), isAdmin && (_jsx("a", { className: "btn", href: "#/admin", children: "Edit courts" })), _jsxs("button", { className: "btn btn-primary", disabled: !openCourts.length || !next, onClick: () => update(fillCourts), children: [_jsx(Zap, { size: 16 }), " Fill open courts"] })] }))] }), areas.map((area) => (_jsxs("div", { className: `court-area ${areas.length > 1 ? 'laid-out' : ''}`, children: [areas.length > 1 && (_jsxs("div", { className: "section-title court-area-title", children: [_jsx("h2", { children: area.name }), area.divisionId && _jsxs("span", { className: "muted small", children: [divisionName(t, area.divisionId), " first"] })] })), _jsx("div", { className: "grid grid-courts", children: courts.filter((c) => area.courts.includes(c.court)).map(({ court, match }) => {
                            const next = nextMatchForCourt(t, resolved, court);
                            return (_jsxs(MiniCourt, { t: t, court: court, match: match, meta: match ? (_jsxs(_Fragment, { children: [_jsxs("span", { className: "match-no", children: ["M", match.m.number] }), _jsxs("span", { className: "truncate", children: [t.divisions.length > 1 ? `${divisionName(t, match.m.divisionId)} · ` : '', stageLabel(t, match.m), match.m.games.length > 1 ? ` · Game ${match.m.games.length}` : ''] })] })) : next ? (_jsxs("span", { className: "truncate", children: ["Next up: ", _jsxs("b", { children: ["M", next.m.number] }), " ", teamName(t, next.a), " vs ", teamName(t, next.b)] })) : (_jsx("span", { children: "No match ready right now" })), children: [canScore && match && (_jsxs("div", { className: "row", children: [_jsxs("a", { className: "btn btn-dark btn-sm", href: `#/score/${match.m.id}`, children: [_jsx(Play, { size: 14 }), " Keep score"] }), _jsx("button", { className: "btn btn-sm", onClick: () => open(match), children: "Enter final" }), _jsx("button", { className: "btn btn-sm btn-ghost", title: "Send this match back to the queue", onClick: () => update((tt) => unassignMatch(tt, match.m.id)), children: "Unassign" })] })), canScore && !match && next && (_jsxs("button", { className: "btn btn-primary btn-block", onClick: () => update((tt) => callMatch(tt, next.m.id, court)), children: ["Call M", next.m.number, " to ", court] })), !canScore && match && (_jsx("button", { className: "btn btn-sm", onClick: () => open(match), children: "Match details" }))] }, court));
                        }) })] }, area.name))), liveWithoutCourt.length > 0 && (_jsxs(_Fragment, { children: [_jsx("div", { className: "section-title", children: _jsx("h2", { children: "In progress, no court" }) }), _jsx("div", { className: "card list-card", children: liveWithoutCourt.map((r) => (_jsx(MatchRow, { t: t, r: r, onOpen: open }, r.m.id))) })] })), _jsxs("div", { className: "section-title", children: [_jsx("h2", { children: "Up next" }), _jsx("span", { className: "muted small", children: "In play order. Teams still on court are skipped automatically." })] }), queue.length === 0 ? (_jsx("div", { className: "card empty", children: "Nothing waiting. Matches show up here once both teams are known." })) : (_jsx("div", { className: "card list-card", children: queue.map((q) => (_jsx(MatchRow, { t: t, r: q.r, onOpen: open, right: _jsxs(_Fragment, { children: [q.blocked ? (_jsx("span", { className: "tiny muted", children: "Team on court" })) : (_jsx("span", { className: "tiny bold", children: minutesLabel(waits.get(q.r.m.id)) })), canScore && openCourts.length > 0 && (_jsxs("select", { className: "input", style: { padding: '4px 8px', fontSize: '0.8rem', width: 'auto', borderRadius: 9 }, value: "", onClick: (e) => e.stopPropagation(), onChange: (e) => {
                                    const court = e.target.value;
                                    if (court)
                                        update((tt) => callMatch(tt, q.r.m.id, court));
                                }, children: [_jsx("option", { value: "", children: "Call to\u2026" }), openCourts.map((c) => (_jsx("option", { value: c.court, children: c.court }, c.court)))] }))] }) }, q.r.m.id))) })), dialog] }));
}
