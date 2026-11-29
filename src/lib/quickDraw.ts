import { BRAND } from '../brand';
import { uid } from './ids';
import { DEFAULT_IMPORT_OPTIONS, detectColumns, distinctTeamNames, importRegistrations } from './registrations';
import { buildTournament, courtNames, defaultDivisionSettings } from './tournament';
import type { Team, Tournament } from './types';

/** Which of the two divisions a sign-up's answer belongs to. */
export function fixedDivision(name: string): (typeof BRAND.divisions)[number] {
  return /kid|teen|youth|junior|child|student/i.test(name) ? 'Kids/Teens' : 'Adults';
}

export interface QuickDraw {
  t: Tournament;
  teams: number;
  /** Players who signed up alone and had no one left to pair with. */
  needPartner: string[];
  /** Partners who were supposed to sign up on their own but haven't ("Rhea Jain (with Yash Patil)"). */
  notSignedUp: string[];
  warnings: string[];
}

/**
 * One click from sign-ups to a draft draw: read the sheet rows, keep pairs who
 * signed up together, pair up solo players, put everyone in Adults or Kids/Teens,
 * and schedule it so every team plays at least 3 games. Saved as a draft.
 */
export function quickDraw(rows: string[][]): QuickDraw {
  const res = importRegistrations(rows, detectColumns(rows[0] ?? []), { ...DEFAULT_IMPORT_OPTIONS, doubles: true });
  const teams: Record<string, Team> = { ...res.teams };
  const players = { ...res.players };

  // Anyone left without a partner still gets a spot (as a one-player team) so the
  // organizer can see them and add a partner in one tap.
  const needPartner: string[] = [];
  const leftovers = new Map<string, string[]>();
  for (const u of res.unmatched) {
    const p = players[u.playerId];
    if (!p) continue;
    const team: Team = { id: uid('t'), name: p.name, playerIds: [p.id], divisionId: '' };
    teams[team.id] = team;
    needPartner.push(p.name);
    const key = fixedDivision(u.division);
    leftovers.set(key, [...(leftovers.get(key) ?? []), team.id]);
  }

  const divisions = BRAND.divisions.map((name) => {
    const teamIds = [
      ...res.divisions.filter((d) => fixedDivision(d.name) === name).flatMap((d) => d.teamIds),
      ...(leftovers.get(name) ?? []),
    ];
    return { name, teamIds, settings: defaultDivisionSettings(teamIds.length) };
  });

  const t = buildTournament(
    {
      name: BRAND.eventName,
      date: BRAND.date,
      courts: courtNames(BRAND.courts),
      minutesPerMatch: 20,
      doubles: true,
      hoursAvailable: BRAND.hours,
    },
    players,
    distinctTeamNames(teams, players),
    divisions,
  );
  // Partners who never signed up themselves: on a team, but not one of the sign-up rows.
  const header = rows[0] ?? [];
  const nameCol = header.indexOf('Full name');
  const norm = (v: string) => v.trim().toLowerCase().replace(/\s+/g, ' ');
  const signedUp = new Set(rows.slice(1).map((r) => norm(r[nameCol] ?? '')));
  const notSignedUp: string[] = [];
  for (const team of Object.values(t.teams)) {
    const members = team.playerIds.map((id) => t.players[id]).filter(Boolean);
    for (const m of members) {
      if (signedUp.has(norm(m.name))) continue;
      const mate = members.find((x) => x !== m);
      notSignedUp.push(mate ? `${m.name} (with ${mate.name})` : m.name);
    }
  }

  return {
    notSignedUp,
    t: { ...t, published: false },
    teams: divisions.reduce((n, d) => n + d.teamIds.length, 0),
    needPartner,
    warnings: res.warnings,
  };
}
