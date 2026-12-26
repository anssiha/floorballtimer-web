import type {
  GoalieStats,
  GoalieSavesState,
  TeamGoalieData,
  Language,
  StageType,
} from '../types/timer';
import { t } from '../i18n/translations';

export function createDefaultGoalie(id: string, nameOrNumber: string): GoalieStats {
  return {
    id,
    nameOrNumber,
    savesPerPeriod: {},
    savesOvertime: 0,
  };
}

/**
 * Default name for a goalie added without one: the lowest "#N" not already in use.
 */
export function getNextDefaultGoalieName(goalies: GoalieStats[]): string {
  const used = new Set(goalies.map((g) => g.nameOrNumber));
  let n = 1;
  while (used.has(`#${n}`)) n++;
  return `#${n}`;
}

/**
 * Unique goalie id. Time alone can repeat within one millisecond, so a random part is added.
 */
export function createGoalieId(team: 'home' | 'away'): string {
  return `${team}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

export function createDefaultGoalieSaves(): GoalieSavesState {
  return {
    home: {
      teamName: '',
      activeGoalieId: 'home_1',
      goalies: [createDefaultGoalie('home_1', '#1')],
    },
    away: {
      teamName: '',
      activeGoalieId: 'away_1',
      goalies: [createDefaultGoalie('away_1', '#1')],
    },
  };
}

/**
 * Adds delta saves (+1 / -1) to the team's active goalie in the given stage: overtime saves in
 * overtime, otherwise the period's saves. A stage never goes below zero.
 */
export function changeActiveGoalieSaves(
  team: TeamGoalieData,
  stage: StageType,
  period: number,
  delta: number
): TeamGoalieData {
  return {
    ...team,
    goalies: team.goalies.map((goalie) => {
      if (goalie.id !== team.activeGoalieId) return goalie;
      if (stage === 'OVERTIME') {
        return { ...goalie, savesOvertime: Math.max(0, (goalie.savesOvertime || 0) + delta) };
      }
      const current = goalie.savesPerPeriod?.[period] || 0;
      return {
        ...goalie,
        savesPerPeriod: { ...goalie.savesPerPeriod, [period]: Math.max(0, current + delta) },
      };
    }),
  };
}

/**
 * Calculates the total saves for a single goalie across all periods and overtime
 */
export function getGoalieTotalSaves(goalie: GoalieStats): number {
  const periodTotal = Object.values(goalie.savesPerPeriod || {}).reduce(
    (sum, count) => sum + (count || 0),
    0
  );
  return periodTotal + (goalie.savesOvertime || 0);
}

/**
 * Calculates total saves for a team in a specific period across all goalies who played in that period
 */
export function getTeamPeriodSaves(goalies: GoalieStats[], period: number): number {
  return goalies.reduce((sum, g) => sum + (g.savesPerPeriod?.[period] || 0), 0);
}

/**
 * Calculates grand total saves for a team across all periods and all goalies
 */
export function getTeamTotalSaves(goalies: GoalieStats[]): number {
  return goalies.reduce((sum, g) => sum + getGoalieTotalSaves(g), 0);
}

/**
 * Goalies and saves reset for a new match: each team is back to a single default goalie
 * with no saves. Team names are kept, since the same teams often play on.
 */
export function resetGoalieSaves(saves: GoalieSavesState): GoalieSavesState {
  const defaults = createDefaultGoalieSaves();
  return {
    home: { ...defaults.home, teamName: saves.home.teamName },
    away: { ...defaults.away, teamName: saves.away.teamName },
  };
}

/**
 * Renames a goalie (blank names are ignored so a goalie is never left unlabeled).
 */
export function renameGoalieInTeam(
  team: TeamGoalieData,
  goalieId: string,
  nameOrNumber: string
): TeamGoalieData {
  const name = nameOrNumber.trim();
  if (!name) return team;
  return {
    ...team,
    goalies: team.goalies.map((g) => (g.id === goalieId ? { ...g, nameOrNumber: name } : g)),
  };
}

/**
 * Removes a goalie together with their saves. A team always keeps at least one goalie;
 * if the active goalie is removed, the first remaining one takes over.
 */
export function removeGoalieFromTeam(team: TeamGoalieData, goalieId: string): TeamGoalieData {
  if (team.goalies.length <= 1 || !team.goalies.some((g) => g.id === goalieId)) return team;
  const goalies = team.goalies.filter((g) => g.id !== goalieId);
  return {
    ...team,
    goalies,
    activeGoalieId: team.activeGoalieId === goalieId ? goalies[0].id : team.activeGoalieId,
  };
}

/**
 * Display name of a team: the custom name, or the translated "Home"/"Away"
 */
export function getTeamLabel(
  teamData: TeamGoalieData,
  team: 'home' | 'away',
  language: Language
): string {
  return teamData.teamName.trim() || t(language, team);
}

export interface SavesTableRow {
  id: string;
  name: string;
  /** Saves per regular period; null for a period not played yet */
  periods: (number | null)[];
  /** Overtime saves; null when overtime is not played (yet) */
  overtime: number | null;
  total: number;
}

export interface SavesTable {
  rows: SavesTableRow[];
  totals: Omit<SavesTableRow, 'id' | 'name'>;
}

export interface SavesTableOptions {
  periodCount: number;
  /** Last regular period that has been reached */
  playedPeriods: number;
  overtimePlayed: boolean;
}

/**
 * Saves per goalie and period for the summary table, with a totals row.
 * Periods and overtime not reached yet are null (shown as a dash), unless saves were
 * recorded there anyway (e.g. after stepping back a period).
 */
export function getSavesTable(team: TeamGoalieData, options: SavesTableOptions): SavesTable {
  const { periodCount, playedPeriods, overtimePlayed } = options;

  const rows: SavesTableRow[] = team.goalies.map((goalie) => ({
    id: goalie.id,
    name: goalie.nameOrNumber,
    periods: Array.from({ length: periodCount }, (_, i) => {
      const saves = goalie.savesPerPeriod?.[i + 1] || 0;
      return i + 1 > playedPeriods && saves === 0 ? null : saves;
    }),
    overtime: overtimePlayed || (goalie.savesOvertime || 0) > 0 ? goalie.savesOvertime || 0 : null,
    total: getGoalieTotalSaves(goalie),
  }));

  const sum = (values: (number | null)[]) => values.reduce<number>((a, v) => a + (v || 0), 0);
  const allNull = (values: (number | null)[]) => values.every((v) => v === null);

  return {
    rows,
    totals: {
      periods: Array.from({ length: periodCount }, (_, i) => {
        const column = rows.map((r) => r.periods[i]);
        return allNull(column) ? null : sum(column);
      }),
      overtime: allNull(rows.map((r) => r.overtime)) ? null : sum(rows.map((r) => r.overtime)),
      total: sum(rows.map((r) => r.total)),
    },
  };
}
