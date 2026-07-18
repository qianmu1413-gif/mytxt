export type NurtureExecutionMode = 'targeted' | 'mixed' | 'homefeed';
export type NurtureCommentMode = 'ai_from_note' | 'manual_pool' | 'off';
export type NurtureSettingsSource = 'user' | 'legacy' | 'default';

export type PriorityBloggerProfile = {
  identity_key: string;
  nickname: string;
  user_id: string;
  red_id: string;
  avatar_url: string;
  source_note_count: number;
  source_note_ids: string[];
};

export type NurtureSettings = {
  mode: NurtureExecutionMode;
  commentMode: NurtureCommentMode;
  commentStyle: string;
  randomKeywords: string;
  priorityBloggerWhitelist: string;
  commentPool: string;
  concurrent: number;
  durationMinutes: number;
  targetNotesPerUser: number;
  maxIterations: number;
  searchMaxScrolls: number;
  minDwellSeconds: number;
  maxDwellSeconds: number;
  minNoteSwipes: number;
  maxNoteSwipes: number;
  iterationGapSeconds: number;
  homeFeedRatio: number;
  randomSwitchRatio: number;
  maxComments: number;
  likeEnabled: boolean;
  collectEnabled: boolean;
  followEnabled: boolean;
  randomizeInteractions: boolean;
  likeProbability: number;
  collectProbability: number;
  commentProbability: number;
  followProbability: number;
  requireLocationSync: boolean;
  stopCloudAfterRun: boolean;
};

export const NURTURE_SETTINGS_STORAGE_KEY = 'moyunteng.nurture.settings.v1';
export const NURTURE_SETTINGS_USER_MARKER_KEY = 'moyunteng.nurture.settings.userSaved.v1';
export const DAILY_ACCOUNT_COMMENT_LIMIT = 10;
export const MAX_NURTURE_CONCURRENT = 15;

export const DEFAULT_NURTURE_RANDOM_KEYWORDS = ['同城生活', '家居灵感', '装修案例', '生活方式'].join('\n');

export const defaultNurtureSettings: NurtureSettings = {
  mode: 'targeted',
  commentMode: 'ai_from_note',
  commentStyle: 'natural',
  randomKeywords: DEFAULT_NURTURE_RANDOM_KEYWORDS,
  priorityBloggerWhitelist: '',
  commentPool: '',
  concurrent: 1,
  durationMinutes: 20,
  targetNotesPerUser: 1,
  maxIterations: 5,
  searchMaxScrolls: 18,
  minDwellSeconds: 5,
  maxDwellSeconds: 12,
  minNoteSwipes: 1,
  maxNoteSwipes: 4,
  iterationGapSeconds: 8,
  homeFeedRatio: 30,
  randomSwitchRatio: 75,
  maxComments: 0,
  likeEnabled: true,
  collectEnabled: true,
  followEnabled: true,
  randomizeInteractions: true,
  likeProbability: 82,
  collectProbability: 36,
  commentProbability: 45,
  followProbability: 18,
  requireLocationSync: true,
  stopCloudAfterRun: true,
};

const previousMixedDefaultNurtureSettings: NurtureSettings = {
  ...defaultNurtureSettings,
  mode: 'mixed',
  durationMinutes: 18,
  homeFeedRatio: 30,
};

const legacyAutoSavedNurtureSettings: NurtureSettings = {
  ...previousMixedDefaultNurtureSettings,
  maxComments: 1,
  likeProbability: 58,
  collectProbability: 28,
  commentProbability: 14,
  followProbability: 10,
};

const clampNumber = (value: any, fallback: number, min: number, max: number) => {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.max(min, Math.min(max, number));
};

const normalizeBoolean = (value: any, fallback: boolean) => (typeof value === 'boolean' ? value : fallback);

const hasApiValue = (value: any) => value !== undefined && value !== null && value !== '';

const apiNumber = (value: any, fallback: number) => (hasApiValue(value) ? value : fallback);

const apiBoolean = (value: any, fallback: boolean) => (typeof value === 'boolean' ? value : fallback);

const apiListText = (value: any, fallback: string) => (
  Array.isArray(value) && value.length
    ? value.map((item) => String(item || '').trim()).filter(Boolean).join('\n')
    : fallback
);

export const splitPriorityBloggerWhitelist = (value: any): string[] => {
  const entries = Array.isArray(value) ? value : String(value || '').split(/\r?\n/);
  return Array.from(new Set(entries.map((item) => String(item || '').trim()).filter(Boolean)));
};

export const priorityBloggerWhitelistToText = (value: any, fallback = '') => {
  if (!Array.isArray(value)) return value === undefined || value === null ? fallback : String(value);
  const entries = value.map((item) => {
    if (!item || typeof item !== 'object') return String(item || '').trim();
    const nickname = String(item.nickname || item.name || '').trim();
    const xhsUserId = String(item.xhs_user_id || item.red_id || item.user_id || '').trim();
    return [nickname, xhsUserId].filter(Boolean).join(' | ');
  });
  return splitPriorityBloggerWhitelist(entries).join('\n');
};

const cleanPriorityBloggerValue = (value: any) => String(value || '').trim();

export const normalizePriorityBloggerProfile = (value: any): PriorityBloggerProfile => {
  const nickname = cleanPriorityBloggerValue(value?.nickname || value?.name || value?.author_name);
  const userId = cleanPriorityBloggerValue(value?.user_id || value?.author_id);
  const redId = cleanPriorityBloggerValue(value?.red_id || value?.xhs_user_id || value?.author_red_id);
  const sourceNoteIds: string[] = Array.isArray(value?.source_note_ids)
    ? Array.from(new Set<string>(value.source_note_ids.map((item: any) => cleanPriorityBloggerValue(item)).filter(Boolean)))
    : [];
  const identityKey = cleanPriorityBloggerValue(value?.identity_key)
    || (userId ? `user:${userId.toLowerCase()}` : redId ? `red:${redId.toLowerCase()}` : `name:${nickname.toLowerCase()}`);
  return {
    identity_key: identityKey,
    nickname,
    user_id: userId,
    red_id: redId,
    avatar_url: cleanPriorityBloggerValue(value?.avatar_url || value?.author_avatar_url),
    source_note_count: Math.max(Number(value?.source_note_count) || sourceNoteIds.length || 0, sourceNoteIds.length),
    source_note_ids: sourceNoteIds,
  };
};

export const normalizePriorityBloggerProfiles = (value: any): PriorityBloggerProfile[] => {
  if (!Array.isArray(value)) return [];
  const byKey = new Map<string, PriorityBloggerProfile>();
  value.forEach((item) => {
    const profile = normalizePriorityBloggerProfile(item);
    if (!profile.nickname && !profile.user_id && !profile.red_id) return;
    const current = byKey.get(profile.identity_key);
    byKey.set(profile.identity_key, current
      ? {
          ...current,
          nickname: profile.nickname || current.nickname,
          user_id: profile.user_id || current.user_id,
          red_id: profile.red_id || current.red_id,
          avatar_url: profile.avatar_url || current.avatar_url,
          source_note_ids: Array.from(new Set([...current.source_note_ids, ...profile.source_note_ids])),
          source_note_count: Math.max(current.source_note_count, profile.source_note_count),
        }
      : profile);
  });
  return Array.from(byKey.values());
};

export const priorityBloggerProfileToEntry = (value: any) => {
  const profile = normalizePriorityBloggerProfile(value);
  return [profile.nickname, profile.red_id].filter(Boolean).join(' | ') || profile.user_id;
};

export const priorityBloggerProfileMatchesEntry = (value: any, entry: any) => {
  const profile = normalizePriorityBloggerProfile(value);
  const raw = cleanPriorityBloggerValue(entry);
  if (!raw) return false;
  const parts = raw.split('|').map((part) => part.trim().toLowerCase()).filter(Boolean);
  const identityAliases = [profile.red_id, profile.user_id]
    .map((part) => part.toLowerCase())
    .filter(Boolean);
  if (parts.length > 1) {
    return parts.slice(1).some((part) => identityAliases.includes(part));
  }
  const aliases = [profile.nickname.toLowerCase(), ...identityAliases].filter(Boolean);
  return Boolean(parts[0] && aliases.includes(parts[0]));
};

const normalizeApiCommentMode = (value: any, fallback: NurtureCommentMode): NurtureCommentMode => {
  const normalized = String(value || '').trim();
  if (normalized === 'manual_pool' || normalized === 'off') return normalized;
  if (normalized === 'ai_from_note') return normalized;
  return fallback;
};

const inferModeFromApiDefaults = (value: any, fallback: NurtureExecutionMode): NurtureExecutionMode => {
  if (apiBoolean(value?.browse_only, false) && String(value?.browse_entry_mode || '').trim() === 'home_feed') {
    return 'homefeed';
  }
  const executionStrategy = String(value?.execution_strategy || '').trim();
  if (executionStrategy === 'mixed_first_session') {
    return 'mixed';
  }
  if (executionStrategy === 'single') {
    return 'targeted';
  }
  return fallback;
};

const isSameNurtureSettings = (left: NurtureSettings, right: NurtureSettings) => (
  (Object.keys(defaultNurtureSettings) as Array<keyof NurtureSettings>).every((key) => left[key] === right[key])
);

const isKnownWrongMixedDefault = (settings: NurtureSettings) => (
  isSameNurtureSettings(settings, previousMixedDefaultNurtureSettings)
  || isSameNurtureSettings(settings, legacyAutoSavedNurtureSettings)
  || (
    settings.mode === 'mixed'
    && Number(settings.durationMinutes) === 18
    && Number(settings.targetNotesPerUser) === 1
    && Number(settings.maxIterations) === 5
    && Number(settings.searchMaxScrolls) === 18
    && Number(settings.minDwellSeconds) === 5
    && Number(settings.maxDwellSeconds) === 12
    && Number(settings.minNoteSwipes) === 1
    && Number(settings.maxNoteSwipes) === 4
    && Number(settings.iterationGapSeconds) === 8
    && Number(settings.randomSwitchRatio) === 75
    && [30, 62].includes(Number(settings.homeFeedRatio))
    && (
      (Number(settings.maxComments) === 0 && Number(settings.likeProbability) === 82 && Number(settings.collectProbability) === 36 && Number(settings.commentProbability) === 45 && Number(settings.followProbability) === 18)
      || (Number(settings.maxComments) === 1 && Number(settings.likeProbability) === 58 && Number(settings.collectProbability) === 28 && Number(settings.commentProbability) === 14 && Number(settings.followProbability) === 10)
    )
  )
);

const apiDurationMinutes = (defaults: Record<string, any>, fallback: number) => {
  const next = apiNumber(defaults.duration_minutes, fallback);
  const executionStrategy = String(defaults.execution_strategy || '').trim();
  if (executionStrategy === 'single') {
    return fallback;
  }
  if (!executionStrategy && Number(next) === 18 && Number(fallback) === defaultNurtureSettings.durationMinutes) {
    return fallback;
  }
  return next;
};

export const normalizeNurtureSettings = (value: Partial<NurtureSettings> = {}): NurtureSettings => {
  const rawMode = String(value.mode || defaultNurtureSettings.mode);
  const rawCommentMode = String(value.commentMode || defaultNurtureSettings.commentMode);

  return {
    mode: rawMode === 'targeted' || rawMode === 'mixed' || rawMode === 'homefeed' ? rawMode : defaultNurtureSettings.mode,
    commentMode: rawCommentMode === 'manual_pool' || rawCommentMode === 'off' ? rawCommentMode : 'ai_from_note',
    commentStyle: String(value.commentStyle || defaultNurtureSettings.commentStyle),
    randomKeywords: String(value.randomKeywords ?? defaultNurtureSettings.randomKeywords),
    priorityBloggerWhitelist: priorityBloggerWhitelistToText(
      value.priorityBloggerWhitelist,
      defaultNurtureSettings.priorityBloggerWhitelist,
    ),
    commentPool: String(value.commentPool ?? defaultNurtureSettings.commentPool),
    concurrent: clampNumber(value.concurrent, defaultNurtureSettings.concurrent, 1, MAX_NURTURE_CONCURRENT),
    durationMinutes: clampNumber(value.durationMinutes, defaultNurtureSettings.durationMinutes, 1, 180),
    targetNotesPerUser: clampNumber(value.targetNotesPerUser, defaultNurtureSettings.targetNotesPerUser, 1, 10),
    maxIterations: clampNumber(value.maxIterations, defaultNurtureSettings.maxIterations, 1, 9999),
    searchMaxScrolls: clampNumber(value.searchMaxScrolls, defaultNurtureSettings.searchMaxScrolls, 3, 60),
    minDwellSeconds: clampNumber(value.minDwellSeconds, defaultNurtureSettings.minDwellSeconds, 1, 60),
    maxDwellSeconds: clampNumber(value.maxDwellSeconds, defaultNurtureSettings.maxDwellSeconds, 2, 120),
    minNoteSwipes: clampNumber(value.minNoteSwipes, defaultNurtureSettings.minNoteSwipes, 0, 10),
    maxNoteSwipes: clampNumber(value.maxNoteSwipes, defaultNurtureSettings.maxNoteSwipes, 0, 20),
    iterationGapSeconds: clampNumber(value.iterationGapSeconds, defaultNurtureSettings.iterationGapSeconds, 1, 120),
    homeFeedRatio: clampNumber(value.homeFeedRatio, defaultNurtureSettings.homeFeedRatio, 0, 100),
    randomSwitchRatio: clampNumber(value.randomSwitchRatio, defaultNurtureSettings.randomSwitchRatio, 0, 100),
    maxComments: clampNumber(value.maxComments, defaultNurtureSettings.maxComments, 0, DAILY_ACCOUNT_COMMENT_LIMIT),
    likeEnabled: normalizeBoolean(value.likeEnabled, defaultNurtureSettings.likeEnabled),
    collectEnabled: normalizeBoolean(value.collectEnabled, defaultNurtureSettings.collectEnabled),
    followEnabled: normalizeBoolean(value.followEnabled, defaultNurtureSettings.followEnabled),
    randomizeInteractions: normalizeBoolean(value.randomizeInteractions, defaultNurtureSettings.randomizeInteractions),
    likeProbability: clampNumber(value.likeProbability, defaultNurtureSettings.likeProbability, 0, 100),
    collectProbability: clampNumber(value.collectProbability, defaultNurtureSettings.collectProbability, 0, 100),
    commentProbability: clampNumber(value.commentProbability, defaultNurtureSettings.commentProbability, 0, 100),
    followProbability: clampNumber(value.followProbability, defaultNurtureSettings.followProbability, 0, 100),
    requireLocationSync: normalizeBoolean(value.requireLocationSync, defaultNurtureSettings.requireLocationSync),
    stopCloudAfterRun: normalizeBoolean(value.stopCloudAfterRun, defaultNurtureSettings.stopCloudAfterRun),
  };
};

export const nurtureSettingsFromApiDefaults = (
  defaults: Record<string, any> = {},
  base: Partial<NurtureSettings> = defaultNurtureSettings,
): NurtureSettings => {
  const normalizedBase = normalizeNurtureSettings(base);
  return normalizeNurtureSettings({
    ...normalizedBase,
    mode: inferModeFromApiDefaults(defaults, normalizedBase.mode),
    commentMode: normalizeApiCommentMode(defaults.comment_generation_mode, normalizedBase.commentMode),
    commentStyle: String(defaults.comment_style || normalizedBase.commentStyle),
    randomKeywords: apiListText(defaults.random_search_keywords, normalizedBase.randomKeywords),
    priorityBloggerWhitelist: priorityBloggerWhitelistToText(
      defaults.priority_blogger_whitelist,
      normalizedBase.priorityBloggerWhitelist,
    ),
    commentPool: apiListText(defaults.comment_pool, normalizedBase.commentPool),
    concurrent: apiNumber(defaults.concurrent, normalizedBase.concurrent),
    durationMinutes: apiDurationMinutes(defaults, normalizedBase.durationMinutes),
    targetNotesPerUser: apiNumber(defaults.target_notes_per_user, normalizedBase.targetNotesPerUser),
    maxIterations: apiNumber(defaults.max_iterations, normalizedBase.maxIterations),
    searchMaxScrolls: apiNumber(defaults.search_max_scrolls, normalizedBase.searchMaxScrolls),
    minDwellSeconds: apiNumber(defaults.min_dwell_seconds, normalizedBase.minDwellSeconds),
    maxDwellSeconds: apiNumber(defaults.max_dwell_seconds, normalizedBase.maxDwellSeconds),
    minNoteSwipes: apiNumber(defaults.min_note_swipes, normalizedBase.minNoteSwipes),
    maxNoteSwipes: apiNumber(defaults.max_note_swipes, normalizedBase.maxNoteSwipes),
    iterationGapSeconds: apiNumber(defaults.iteration_gap_seconds, normalizedBase.iterationGapSeconds),
    homeFeedRatio: apiNumber(defaults.mixed_home_feed_ratio_percent, normalizedBase.homeFeedRatio),
    randomSwitchRatio: apiNumber(defaults.random_search_switch_probability_percent, normalizedBase.randomSwitchRatio),
    maxComments: apiNumber(defaults.max_comments, normalizedBase.maxComments),
    likeEnabled: apiBoolean(defaults.like, normalizedBase.likeEnabled),
    collectEnabled: apiBoolean(defaults.collect, normalizedBase.collectEnabled),
    followEnabled: apiBoolean(defaults.follow_author, normalizedBase.followEnabled),
    randomizeInteractions: apiBoolean(defaults.interaction_randomized, normalizedBase.randomizeInteractions),
    likeProbability: apiNumber(defaults.like_probability_percent, normalizedBase.likeProbability),
    collectProbability: apiNumber(defaults.collect_probability_percent, normalizedBase.collectProbability),
    commentProbability: apiNumber(defaults.comment_probability_percent, normalizedBase.commentProbability),
    followProbability: apiNumber(defaults.follow_probability_percent, normalizedBase.followProbability),
    requireLocationSync: apiBoolean(defaults.require_location_sync, normalizedBase.requireLocationSync),
    stopCloudAfterRun: apiBoolean(defaults.stop_cloud_after_run, normalizedBase.stopCloudAfterRun),
  });
};

export const loadNurtureSettingsWithSource = (): {
  settings: NurtureSettings;
  source: NurtureSettingsSource;
  hasUserSaved: boolean;
} => {
  if (typeof window === 'undefined') {
    return { settings: defaultNurtureSettings, source: 'default', hasUserSaved: false };
  }
  try {
    const stored = window.localStorage.getItem(NURTURE_SETTINGS_STORAGE_KEY);
    if (!stored) return { settings: defaultNurtureSettings, source: 'default', hasUserSaved: false };
    const parsed = JSON.parse(stored);
    const settingsPayload = parsed?.settings && typeof parsed.settings === 'object' ? parsed.settings : parsed;
    const settings = normalizeNurtureSettings(settingsPayload);
    const markerSaved = window.localStorage.getItem(NURTURE_SETTINGS_USER_MARKER_KEY) === 'true';
    const embeddedSaved = parsed?.savedByUser === true || parsed?.meta?.savedByUser === true;
    if (isKnownWrongMixedDefault(settings)) {
      window.localStorage.removeItem(NURTURE_SETTINGS_STORAGE_KEY);
      window.localStorage.removeItem(NURTURE_SETTINGS_USER_MARKER_KEY);
      return { settings: defaultNurtureSettings, source: 'default', hasUserSaved: false };
    }
    const hasMeaningfulLegacyValue = !isSameNurtureSettings(settings, legacyAutoSavedNurtureSettings);
    const hasUserSaved = markerSaved || embeddedSaved || hasMeaningfulLegacyValue;
    return {
      settings,
      source: markerSaved || embeddedSaved ? 'user' : 'legacy',
      hasUserSaved,
    };
  } catch {
    return { settings: defaultNurtureSettings, source: 'default', hasUserSaved: false };
  }
};

export const hasSavedNurtureSettings = () => {
  return loadNurtureSettingsWithSource().hasUserSaved;
};

export const loadNurtureSettings = (): NurtureSettings => {
  const loaded = loadNurtureSettingsWithSource();
  return loaded.hasUserSaved ? loaded.settings : defaultNurtureSettings;
};

export const saveNurtureSettings = (
  settings: Partial<NurtureSettings>,
  { userConfirmed = true }: { userConfirmed?: boolean } = {},
) => {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(NURTURE_SETTINGS_STORAGE_KEY, JSON.stringify(normalizeNurtureSettings(settings)));
  if (userConfirmed) {
    window.localStorage.setItem(NURTURE_SETTINGS_USER_MARKER_KEY, 'true');
  } else {
    window.localStorage.removeItem(NURTURE_SETTINGS_USER_MARKER_KEY);
  }
};
