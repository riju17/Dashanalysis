export type LeagueDefinition = {
  id: string;
  label: string;
  shortLabel: string;
  season: string;
  description: string;
  dashboardHref: string;
  primary: string;
  secondary: string;
  accent: string;
};

export type LeagueSettingRecord = {
  id: string;
  league_id: string;
  league_name: string;
  short_label: string;
  season: string;
  description: string;
  dashboard_href: string;
  primary_color: string;
  secondary_color: string;
  accent_color: string;
  is_active: boolean;
  created_at?: string;
};

export type LeagueSettingLike = Partial<LeagueSettingRecord> & {
  league_id?: string;
  id?: string;
};

export type LeagueCard = LeagueDefinition & {
  settingId: string | null;
  isActive: boolean;
};

export const leagues: LeagueDefinition[] = [
  {
    id: "mpt20-2026",
    label: "MPT20 2026",
    shortLabel: "MPT20",
    season: "2026",
    description: "Madhya Pradesh T20 season dashboard and analytics.",
    dashboardHref: "/dashboard?league=mpt20-2026",
    primary: "#38BDF8",
    secondary: "#2563EB",
    accent: "#A5B4FC",
  },
  {
    id: "apl-2026",
    label: "APL 2026",
    shortLabel: "APL",
    season: "2026",
    description: "Assam Premier League preview space for upcoming details.",
    dashboardHref: "/dashboard?league=apl-2026",
    primary: "#34D399",
    secondary: "#F97316",
    accent: "#86EFAC",
  },
];

export const defaultLeagueSettings = leagues.map((league) => ({
  league_id: league.id,
  league_name: league.label,
  short_label: league.shortLabel,
  season: league.season,
  description: league.description,
  dashboard_href: league.dashboardHref,
  primary_color: league.primary,
  secondary_color: league.secondary,
  accent_color: league.accent,
  is_active: true,
}));

function getSettingIdentity(setting: LeagueSettingLike) {
  return setting.league_id || setting.id || "";
}

export const mergeLeaguesWithSettings = (settings: LeagueSettingLike[] | null | undefined): LeagueCard[] => {
  const lookup = new Map<string, LeagueSettingLike>();
  for (const setting of settings || []) {
    const identity = getSettingIdentity(setting);
    if (identity) {
      lookup.set(identity, setting);
    }
  }

  return leagues.map((league) => {
    const setting = lookup.get(league.id);
    return {
      ...league,
      settingId: setting?.id ? String(setting.id) : null,
      label: setting?.league_name || league.label,
      shortLabel: setting?.short_label || league.shortLabel,
      season: setting?.season || league.season,
      description: setting?.description || league.description,
      dashboardHref: setting?.dashboard_href || league.dashboardHref,
      primary: setting?.primary_color || league.primary,
      secondary: setting?.secondary_color || league.secondary,
      accent: setting?.accent_color || league.accent,
      isActive: setting?.is_active ?? true,
    };
  });
};

export const getVisibleLeagues = (settings: LeagueSettingLike[] | null | undefined) =>
  mergeLeaguesWithSettings(settings).filter((league) => league.isActive);

export const findLeagueById = (leagueId: string, settings: LeagueSettingLike[] | null | undefined) =>
  mergeLeaguesWithSettings(settings).find((league) => league.id === leagueId) || null;
