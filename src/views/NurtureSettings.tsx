import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  Circle,
  Compass,
  Heart,
  MapPin,
  MessageSquare,
  RefreshCw,
  Save,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  TimerReset,
  Trash2,
  Users,
  Wand2,
  XCircle,
} from 'lucide-react';
import { cn } from '../lib/utils';
import {
  fetchNurturingBootstrap,
  fetchNurturingSettings,
  normalizeApiErrorMessage,
  saveNurturingSettings as saveNurturingSettingsToServer,
} from '../data/controlCenter.js';
import { toAssetUrl, toXhsImageProxyUrl } from '../data/http.js';
import {
  DAILY_ACCOUNT_COMMENT_LIMIT,
  MAX_NURTURE_CONCURRENT,
  defaultNurtureSettings,
  loadNurtureSettingsWithSource,
  normalizeNurtureSettings,
  nurtureSettingsFromApiDefaults,
  normalizePriorityBloggerProfile,
  normalizePriorityBloggerProfiles,
  priorityBloggerProfileMatchesEntry,
  priorityBloggerWhitelistToText,
  saveNurtureSettings,
  splitPriorityBloggerWhitelist,
  type NurtureCommentMode,
  type NurtureExecutionMode,
  type NurtureSettings as NurtureSettingsState,
  type PriorityBloggerProfile,
} from '../lib/nurtureSettings';

const modeOptions = [
  { id: 'targeted', label: '目标养号', description: '按目标笔记完成浏览、互动和评论' },
  { id: 'mixed', label: '混合养号', description: '目标为主，中间穿插随机浏览' },
  { id: 'homefeed', label: '只浏览', description: '普通笔记仅浏览；白名单命中仍赞藏' },
] as const;

const commentModeOptions = [
  { id: 'ai_from_note', label: 'AI 生成', description: '读取笔记内容后生成自然评论' },
  { id: 'manual_pool', label: '手动评论池', description: '从评论池轮换' },
  { id: 'off', label: '不评论', description: '只做浏览、点赞、收藏等动作' },
] as const;

const commentStyleOptions = [
  { id: 'natural', label: '自然真实' },
  { id: 'curious', label: '提问互动' },
  { id: 'professional', label: '专业认可' },
  { id: 'warm', label: '轻松共鸣' },
];

const actionStrategyPresets = [
  { id: 'light', label: '轻量', like: 35, collect: 14, comment: 6, follow: 4 },
  { id: 'balanced', label: '均衡', like: 58, collect: 28, comment: 14, follow: 10 },
  { id: 'active', label: '积极', like: 78, collect: 46, comment: 26, follow: 18 },
];

const splitList = (value: string) => (
  String(value || '')
    .split(/[\n,，;；]+/)
    .map((item) => item.trim())
    .filter(Boolean)
);

const NumberField = ({
  label,
  value,
  min,
  max,
  suffix,
  onChange,
  disabled = false,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  suffix: string;
  onChange: (value: number) => void;
  disabled?: boolean;
}) => (
  <label className={cn('min-w-0 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2', disabled && 'opacity-55')}>
    <span className="block text-[10px] font-black text-slate-400">{label}</span>
    <span className="mt-1 grid grid-cols-[28px_minmax(58px,1fr)_28px_auto] items-center gap-2">
      <button
        type="button"
        disabled={disabled}
        onClick={() => onChange(Math.max(min, Number(value || 0) - 1))}
        className={cn(
          'grid h-7 w-7 place-items-center rounded-md border border-slate-200 bg-white text-sm font-black text-slate-500 transition',
          disabled ? 'cursor-not-allowed' : 'hover:border-blue-200 hover:text-blue-700',
        )}
      >
        -
      </button>
      <input
        type="text"
        inputMode="numeric"
        pattern="[0-9]*"
        value={value}
        disabled={disabled}
        onChange={(event) => {
          const next = Number(event.target.value.replace(/[^\d]/g, ''));
          if (!Number.isFinite(next)) return;
          onChange(Math.max(min, Math.min(max, next)));
        }}
        className="h-8 min-w-[58px] rounded-md border border-slate-200 bg-white px-2 text-center text-sm font-black text-slate-900 outline-none focus:border-blue-400 disabled:cursor-not-allowed"
      />
      <button
        type="button"
        disabled={disabled}
        onClick={() => onChange(Math.min(max, Number(value || 0) + 1))}
        className={cn(
          'grid h-7 w-7 place-items-center rounded-md border border-slate-200 bg-white text-sm font-black text-slate-500 transition',
          disabled ? 'cursor-not-allowed' : 'hover:border-blue-200 hover:text-blue-700',
        )}
      >
        +
      </button>
      <span className="text-[10px] font-black text-slate-400">{suffix}</span>
    </span>
  </label>
);

const SliderRow = ({
  icon: Icon,
  label,
  value,
  onChange,
  disabled = false,
}: {
  icon: any;
  label: string;
  value: number;
  onChange: (value: number) => void;
  disabled?: boolean;
}) => (
  <label className={cn('grid grid-cols-[18px_72px_minmax(0,1fr)_42px] items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2', disabled && 'opacity-55')}>
    <Icon className="h-4 w-4 text-blue-600" />
    <span className="text-xs font-black text-slate-600">{label}</span>
    <input
      type="range"
      min={0}
      max={100}
      value={value}
      disabled={disabled}
      onChange={(event) => onChange(Number(event.target.value))}
      className="min-w-0 accent-blue-600"
    />
    <span className="text-right text-xs font-black text-slate-900">{value}%</span>
  </label>
);

const ToggleButton = ({
  active,
  label,
  icon: Icon,
  onClick,
  disabled = false,
}: {
  active: boolean;
  label: string;
  icon: any;
  onClick: () => void;
  disabled?: boolean;
}) => (
  <button
    type="button"
    disabled={disabled}
    onClick={onClick}
    className={cn(
      'flex h-9 items-center gap-2 rounded-lg border px-3 text-xs font-black transition',
      disabled
        ? 'cursor-not-allowed border-slate-100 bg-slate-100 text-slate-400'
        : active
          ? 'border-blue-300 bg-blue-50 text-blue-700'
          : 'border-slate-200 bg-white text-slate-500 hover:border-slate-300',
    )}
  >
    <Icon className="h-3.5 w-3.5" />
    {label}
  </button>
);

export default function NurtureSettings() {
  const loadedSettings = useMemo(() => loadNurtureSettingsWithSource(), []);
  const [settings, setSettings] = useState<NurtureSettingsState>(() => loadedSettings.settings);
  const [systemDefaultSettings, setSystemDefaultSettings] = useState<NurtureSettingsState>(() => defaultNurtureSettings);
  const [defaultLoading, setDefaultLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedMessage, setSavedMessage] = useState('');
  const [saveError, setSaveError] = useState(false);
  const [priorityBloggerProfiles, setPriorityBloggerProfiles] = useState<PriorityBloggerProfile[]>([]);
  const [advancedWhitelistOpen, setAdvancedWhitelistOpen] = useState(false);
  const isHomeFeedOnly = settings.mode === 'homefeed';
  const commentCount = splitList(settings.commentPool).length;
  const randomKeywordCount = splitList(settings.randomKeywords).length;
  const priorityBloggerCount = splitPriorityBloggerWhitelist(settings.priorityBloggerWhitelist).length;
  const priorityBloggerEntries = useMemo(
    () => splitPriorityBloggerWhitelist(settings.priorityBloggerWhitelist),
    [settings.priorityBloggerWhitelist],
  );
  const visiblePriorityBloggerProfiles = useMemo(() => priorityBloggerEntries.map((entry) => {
    const matched = priorityBloggerProfiles.find((profile) => priorityBloggerProfileMatchesEntry(profile, entry));
    if (matched) return matched;
    const [nickname = '', redId = ''] = entry.split('|').map((part) => part.trim());
    return normalizePriorityBloggerProfile({ nickname, red_id: redId });
  }), [priorityBloggerEntries, priorityBloggerProfiles]);
  const commentEnabled = !isHomeFeedOnly && settings.commentMode !== 'off';
  const interactionSummary = isHomeFeedOnly
    ? (priorityBloggerCount ? '普通笔记只浏览 / 白名单点赞收藏' : '只浏览')
    : [
        settings.likeEnabled ? '点赞' : '',
        settings.collectEnabled ? '收藏' : '',
        commentEnabled ? '评论' : '',
        settings.followEnabled ? '关注' : '',
      ].filter(Boolean).join(' / ') || '仅浏览';

  const updateSettings = (patch: Partial<NurtureSettingsState>) => {
    setSavedMessage('');
    setSaveError(false);
    setSettings((prev) => normalizeNurtureSettings({ ...prev, ...patch }));
  };

  const removePriorityBlogger = (profile: PriorityBloggerProfile) => {
    const nextEntries = priorityBloggerEntries.filter((entry) => !priorityBloggerProfileMatchesEntry(profile, entry));
    updateSettings({ priorityBloggerWhitelist: nextEntries.join('\n') });
    setPriorityBloggerProfiles((current) => current.filter((item) => item.identity_key !== profile.identity_key));
  };

  const applyPreset = (preset: (typeof actionStrategyPresets)[number]) => {
    updateSettings({
      randomizeInteractions: true,
      likeEnabled: true,
      collectEnabled: true,
      followEnabled: true,
      likeProbability: preset.like,
      collectProbability: preset.collect,
      commentProbability: preset.comment,
      followProbability: preset.follow,
    });
  };

  const persistSettings = async (nextSettings: NurtureSettingsState, successMessage: string) => {
    saveNurtureSettings(nextSettings);
    setSaving(true);
    setSaveError(false);
    try {
      const response = await saveNurturingSettingsToServer({
        priority_blogger_whitelist: splitPriorityBloggerWhitelist(nextSettings.priorityBloggerWhitelist),
      });
      const serverWhitelist = response?.data?.priority_blogger_whitelist;
      const serverProfiles = response?.data?.priority_blogger_profiles;
      if (serverWhitelist !== undefined) {
        const synced = normalizeNurtureSettings({
          ...nextSettings,
          priorityBloggerWhitelist: priorityBloggerWhitelistToText(serverWhitelist),
        });
        setSettings(synced);
        saveNurtureSettings(synced);
      }
      if (serverProfiles !== undefined) {
        setPriorityBloggerProfiles(normalizePriorityBloggerProfiles(serverProfiles));
      }
      setSavedMessage(successMessage);
    } catch (error) {
      setSaveError(true);
      setSavedMessage(normalizeApiErrorMessage(error, '本地已保存，但服务器白名单保存失败'));
    } finally {
      setSaving(false);
    }
  };

  const save = () => {
    void persistSettings(settings, '设置已同步，所有养号流程会直接使用');
  };

  const reset = () => {
    const next = normalizeNurtureSettings(systemDefaultSettings);
    setSettings(next);
    void persistSettings(next, '已恢复并同步系统默认设置');
  };

  useEffect(() => {
    let cancelled = false;
    const loadDefaults = async () => {
      setDefaultLoading(true);
      try {
        const [response, settingsResponse] = await Promise.all([
          fetchNurturingBootstrap({
            includeAccounts: false,
            includeRestoreSlots: false,
            includeAccountTargets: false,
            accountLimit: 1,
            timeout: 12000,
          }),
          fetchNurturingSettings().catch(() => null),
        ]);
        if (cancelled) return;
        const serverWhitelist = settingsResponse?.data?.priority_blogger_whitelist
          ?? response?.data?.priority_blogger_whitelist
          ?? response?.data?.defaults?.priority_blogger_whitelist;
        const serverProfiles = settingsResponse?.data?.priority_blogger_profiles
          ?? response?.data?.priority_blogger_profiles
          ?? response?.data?.defaults?.priority_blogger_profiles;
        if (serverProfiles !== undefined) {
          setPriorityBloggerProfiles(normalizePriorityBloggerProfiles(serverProfiles));
        }
        if (response?.source !== 'api') {
          if (serverWhitelist !== undefined) {
            setSettings((prev) => normalizeNurtureSettings({
              ...prev,
              priorityBloggerWhitelist: priorityBloggerWhitelistToText(serverWhitelist),
            }));
          } else if (!loadedSettings.hasUserSaved) {
            setSettings(defaultNurtureSettings);
          }
          return;
        }
        const baseDefaults = nurtureSettingsFromApiDefaults(
          response?.data?.defaults || {},
          defaultNurtureSettings,
        );
        const nextDefaults = normalizeNurtureSettings({
          ...baseDefaults,
          ...(serverWhitelist !== undefined
            ? { priorityBloggerWhitelist: priorityBloggerWhitelistToText(serverWhitelist) }
            : {}),
        });
        setSystemDefaultSettings(normalizeNurtureSettings({
          ...baseDefaults,
          priorityBloggerWhitelist: '',
        }));
        if (!loadedSettings.hasUserSaved || serverWhitelist !== undefined) {
          const nextSettings = loadedSettings.hasUserSaved
            ? normalizeNurtureSettings({
                ...loadedSettings.settings,
                priorityBloggerWhitelist: priorityBloggerWhitelistToText(serverWhitelist),
              })
            : nextDefaults;
          setSettings(nextSettings);
          setSavedMessage('服务器设置已载入');
        }
      } catch {
        if (!cancelled && !loadedSettings.hasUserSaved) {
          setSettings((prev) => normalizeNurtureSettings(prev));
        }
      } finally {
        if (!cancelled) setDefaultLoading(false);
      }
    };
    loadDefaults();
    return () => {
      cancelled = true;
    };
  }, [loadedSettings.hasUserSaved]);

  const modeLabel = useMemo(() => modeOptions.find((option) => option.id === settings.mode)?.label || '目标养号', [settings.mode]);
  const targetLimitSummary = isHomeFeedOnly
    ? `主页浏览 ${settings.durationMinutes} 分钟`
    : settings.mode === 'mixed'
      ? `最长 ${settings.durationMinutes} 分钟 · ${settings.maxIterations} 轮 · 搜索 ${settings.searchMaxScrolls} 次`
      : `完成全部目标任务 · 搜索 ${settings.searchMaxScrolls} 次/轮`;
  const targetStopLabel = isHomeFeedOnly
    ? '只浏览到时结束'
    : settings.mode === 'mixed'
      ? '目标完成或任一上限先到即停'
      : '全部目标任务完成即停';
  const commentModeLabel = isHomeFeedOnly || settings.commentMode === 'off'
    ? '评论已关闭'
    : settings.commentMode === 'manual_pool'
      ? `手动评论池 · ${commentCount} 条`
      : 'AI 生成评论';
  const toggleCommentMode = () => updateSettings({ commentMode: commentEnabled ? 'off' : 'ai_from_note' });

  return (
    <div className="min-h-full bg-slate-50">
      <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 py-4">
        <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0">
            <div className="mb-1 flex items-center gap-2 text-[10px] font-black uppercase tracking-[0.22em] text-blue-600">
              <SlidersHorizontal className="h-3.5 w-3.5" />
              养号设置
            </div>
            <h2 className="truncate text-lg font-black tracking-tight text-slate-950">互动与节奏设置</h2>
            <div className="mt-0.5 text-[11px] font-semibold leading-5 text-slate-500">
              {modeLabel} · {targetLimitSummary} · {interactionSummary}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {savedMessage && (
              <span className={cn(
                'flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-black',
                saveError
                  ? 'border-rose-200 bg-rose-50 text-rose-700'
                  : 'border-emerald-200 bg-emerald-50 text-emerald-700',
              )}>
                {saveError ? <XCircle className="h-3.5 w-3.5" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
                {savedMessage}
              </span>
            )}
            <button
              type="button"
              onClick={reset}
              disabled={saving}
              className="flex h-9 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-xs font-black text-slate-600 transition hover:border-slate-300 hover:bg-slate-50"
            >
              <RefreshCw className={cn('h-4 w-4', defaultLoading && 'animate-spin')} />
              恢复默认
            </button>
            <button
              type="button"
              onClick={save}
              disabled={saving}
              className="flex h-9 items-center gap-2 rounded-lg bg-blue-600 px-4 text-xs font-black text-white shadow-sm transition hover:bg-blue-700 disabled:cursor-wait disabled:opacity-70"
            >
              {saving ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              {saving ? '保存中' : '保存设置'}
            </button>
            <Link
              to="/nurture"
              className="flex h-9 items-center gap-2 rounded-lg border border-blue-200 bg-blue-50 px-3 text-xs font-black text-blue-700 transition hover:bg-blue-100"
            >
              <ChevronLeft className="h-4 w-4" />
              返回养号
            </Link>
          </div>
        </div>

        <div className="grid gap-4 xl:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)]">
          <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-black text-slate-900">
                <TimerReset className="h-4 w-4 text-blue-600" />
                执行节奏
              </div>
              <span className="rounded-md border border-blue-100 bg-blue-50 px-2 py-1 text-[10px] font-black text-blue-700">
                {targetStopLabel}
              </span>
            </div>
            <div className="mb-4 grid gap-2 sm:grid-cols-3">
              {modeOptions.map((option) => (
                <button
                  type="button"
                  key={option.id}
                  onClick={() => updateSettings({ mode: option.id as NurtureExecutionMode })}
                  className={cn(
                    'grid min-h-20 grid-cols-[16px_minmax(0,1fr)] gap-2 rounded-lg border px-3 py-2 text-left transition',
                    settings.mode === option.id
                      ? 'border-blue-300 bg-blue-50 text-blue-800'
                      : 'border-slate-200 bg-slate-50 text-slate-600 hover:border-slate-300 hover:bg-white',
                  )}
                >
                  {settings.mode === option.id ? <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 text-blue-600" /> : <Circle className="mt-0.5 h-3.5 w-3.5 text-slate-300" />}
                  <span className="min-w-0">
                    <span className="block text-xs font-black">{option.label}</span>
                    <span className="mt-1 block text-[10px] font-semibold leading-4 opacity-70">{option.description}</span>
                  </span>
                </button>
              ))}
            </div>
            <div className="mb-3 rounded-xl border border-blue-100 bg-blue-50/60 p-3">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-black text-slate-900">
                  <Search className="h-4 w-4 text-blue-600" />
                  目标约束
                </div>
                <span className="min-w-0 text-[11px] font-black leading-5 text-blue-700 sm:text-right">{targetLimitSummary}</span>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                {isHomeFeedOnly ? (
                  <>
                    <NumberField label="主页时长" value={settings.durationMinutes} min={1} max={180} suffix="分钟" onChange={(value) => updateSettings({ durationMinutes: value })} />
                    <NumberField label="主页翻页" value={settings.searchMaxScrolls} min={3} max={60} suffix="次" onChange={(value) => updateSettings({ searchMaxScrolls: value })} />
                  </>
                ) : (
                  <>
                    {settings.mode === 'mixed' && (
                      <>
                        <NumberField label="单号时长" value={settings.durationMinutes} min={1} max={180} suffix="分钟" onChange={(value) => updateSettings({ durationMinutes: value })} />
                        <NumberField label="最大轮次" value={settings.maxIterations} min={1} max={9999} suffix="轮" onChange={(value) => updateSettings({ maxIterations: value })} />
                      </>
                    )}
                    <NumberField label="目标笔记" value={settings.targetNotesPerUser} min={1} max={10} suffix="篇/号" onChange={(value) => updateSettings({ targetNotesPerUser: value })} />
                    <NumberField label="搜索翻页" value={settings.searchMaxScrolls} min={3} max={60} suffix="次/轮" onChange={(value) => updateSettings({ searchMaxScrolls: value })} />
                  </>
                )}
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              <NumberField label="同时执行" value={settings.concurrent} min={1} max={MAX_NURTURE_CONCURRENT} suffix="号" onChange={(value) => updateSettings({ concurrent: value })} />
              <NumberField label="轮次间隔" value={settings.iterationGapSeconds} min={1} max={120} suffix="秒" onChange={(value) => updateSettings({ iterationGapSeconds: value })} />
              <NumberField label="停留最短" value={settings.minDwellSeconds} min={1} max={60} suffix="秒" onChange={(value) => updateSettings({ minDwellSeconds: value })} />
              <NumberField label="停留最长" value={settings.maxDwellSeconds} min={2} max={120} suffix="秒" onChange={(value) => updateSettings({ maxDwellSeconds: value })} />
              <NumberField label="详情滑动少" value={settings.minNoteSwipes} min={0} max={10} suffix="次" onChange={(value) => updateSettings({ minNoteSwipes: value })} />
              <NumberField label="详情滑动多" value={settings.maxNoteSwipes} min={0} max={20} suffix="次" onChange={(value) => updateSettings({ maxNoteSwipes: value })} />
            </div>
            {(settings.mode === 'mixed' || isHomeFeedOnly) && (
            <div className="mt-3 grid gap-2">
              <SliderRow icon={TimerReset} label="主页占比" value={isHomeFeedOnly ? 100 : settings.homeFeedRatio} disabled={isHomeFeedOnly} onChange={(value) => updateSettings({ homeFeedRatio: value })} />
              <SliderRow icon={Compass} label="换词概率" value={settings.randomSwitchRatio} disabled={isHomeFeedOnly} onChange={(value) => updateSettings({ randomSwitchRatio: value })} />
            </div>
            )}
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="mb-3 flex items-center gap-2 text-sm font-black text-slate-900">
              <Heart className="h-4 w-4 text-blue-600" />
              互动动作
            </div>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
              <div className="min-w-0">
                <div className="text-xs font-black text-slate-900">评论开关</div>
                <div className="mt-0.5 text-[11px] font-semibold text-slate-500">{commentModeLabel}</div>
              </div>
              <button
                type="button"
                disabled={isHomeFeedOnly}
                onClick={toggleCommentMode}
                className={cn(
                  'flex h-8 shrink-0 items-center gap-1.5 rounded-lg border px-3 text-[11px] font-black transition',
                  isHomeFeedOnly
                    ? 'cursor-not-allowed border-slate-100 bg-slate-100 text-slate-400'
                    : commentEnabled
                      ? 'border-rose-200 bg-white text-rose-600 hover:bg-rose-50'
                      : 'border-blue-200 bg-white text-blue-700 hover:bg-blue-50',
                )}
              >
                <MessageSquare className="h-3.5 w-3.5" />
                {commentEnabled ? '关闭评论' : '开启评论'}
              </button>
            </div>
            <div className="mb-3 grid grid-cols-3 gap-2">
              {actionStrategyPresets.map((preset) => (
                <button
                  type="button"
                  key={preset.id}
                  onClick={() => applyPreset(preset)}
                  disabled={isHomeFeedOnly}
                  className={cn(
                    'h-9 rounded-lg border px-2 text-xs font-black transition',
                    isHomeFeedOnly
                      ? 'cursor-not-allowed border-slate-100 bg-slate-100 text-slate-400'
                      : 'border-slate-200 bg-slate-50 text-slate-600 hover:border-blue-300 hover:bg-white hover:text-blue-700',
                  )}
                >
                  {preset.label}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap gap-2">
              <ToggleButton disabled={isHomeFeedOnly} active={!isHomeFeedOnly && settings.likeEnabled} label="点赞" icon={Heart} onClick={() => updateSettings({ likeEnabled: !settings.likeEnabled })} />
              <ToggleButton disabled={isHomeFeedOnly} active={!isHomeFeedOnly && settings.collectEnabled} label="收藏" icon={CheckCircle2} onClick={() => updateSettings({ collectEnabled: !settings.collectEnabled })} />
              <ToggleButton disabled={isHomeFeedOnly} active={commentEnabled} label={commentEnabled ? '评论' : '评论关闭'} icon={MessageSquare} onClick={toggleCommentMode} />
              <ToggleButton disabled={isHomeFeedOnly} active={!isHomeFeedOnly && settings.followEnabled} label="关注" icon={Users} onClick={() => updateSettings({ followEnabled: !settings.followEnabled })} />
              <ToggleButton active={settings.randomizeInteractions} label="随机概率" icon={Wand2} onClick={() => updateSettings({ randomizeInteractions: !settings.randomizeInteractions })} />
            </div>
            <div className="mt-3 grid gap-2">
              <SliderRow icon={Heart} label="点赞概率" value={settings.randomizeInteractions ? settings.likeProbability : settings.likeEnabled ? 100 : 0} disabled={!settings.randomizeInteractions || isHomeFeedOnly} onChange={(value) => updateSettings({ likeProbability: value })} />
              <SliderRow icon={CheckCircle2} label="收藏概率" value={settings.randomizeInteractions ? settings.collectProbability : settings.collectEnabled ? 100 : 0} disabled={!settings.randomizeInteractions || isHomeFeedOnly} onChange={(value) => updateSettings({ collectProbability: value })} />
              <SliderRow icon={MessageSquare} label="评论概率" value={settings.randomizeInteractions ? settings.commentProbability : commentEnabled ? 100 : 0} disabled={!settings.randomizeInteractions || !commentEnabled} onChange={(value) => updateSettings({ commentProbability: value })} />
              <SliderRow icon={Users} label="关注概率" value={settings.randomizeInteractions ? settings.followProbability : settings.followEnabled ? 100 : 0} disabled={!settings.randomizeInteractions || isHomeFeedOnly} onChange={(value) => updateSettings({ followProbability: value })} />
            </div>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="mb-2 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-black text-slate-900">
                <Search className="h-4 w-4 text-blue-600" />
                随机浏览词
              </div>
              <span className="text-[11px] font-bold text-slate-400">{randomKeywordCount} 个随机词</span>
            </div>
            <textarea
              value={settings.randomKeywords}
              onChange={(event) => updateSettings({ randomKeywords: event.target.value })}
              disabled={isHomeFeedOnly}
              className={cn(
                'h-40 w-full resize-none rounded-lg border px-3 py-2.5 text-sm font-semibold leading-6 text-slate-800 outline-none transition placeholder:text-slate-400',
                isHomeFeedOnly
                  ? 'border-slate-100 bg-slate-100 text-slate-400'
                  : 'border-slate-200 bg-slate-50 focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-500/10',
              )}
              placeholder="每行一个随机浏览词"
            />
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="mb-2 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-black text-slate-900">
                <MessageSquare className="h-4 w-4 text-blue-600" />
                评论设置
              </div>
              <span className="text-[11px] font-bold text-slate-400">{commentModeLabel}</span>
            </div>
            <div className="mb-2 grid gap-2 sm:grid-cols-3">
              {commentModeOptions.map((option) => (
                <button
                  type="button"
                  key={option.id}
                  onClick={() => updateSettings({ commentMode: option.id as NurtureCommentMode })}
                  disabled={isHomeFeedOnly}
                  className={cn(
                    'rounded-lg border px-2.5 py-2 text-left transition',
                    isHomeFeedOnly && 'cursor-not-allowed opacity-50',
                    settings.commentMode === option.id && !isHomeFeedOnly
                      ? 'border-blue-300 bg-blue-50 text-blue-800'
                      : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300',
                  )}
                >
                  <div className="text-[11px] font-black">{option.label}</div>
                  <div className="mt-0.5 truncate text-[10px] font-semibold opacity-70">{option.description}</div>
                </button>
              ))}
            </div>
            {settings.commentMode === 'ai_from_note' && !isHomeFeedOnly && (
              <div className="mb-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
                {commentStyleOptions.map((option) => (
                  <button
                    type="button"
                    key={option.id}
                    onClick={() => updateSettings({ commentStyle: option.id })}
                    className={cn(
                      'h-8 rounded-lg border px-2 text-xs font-bold transition',
                      settings.commentStyle === option.id
                        ? 'border-blue-300 bg-blue-50 text-blue-700'
                        : 'border-slate-200 bg-white text-slate-500 hover:border-slate-300',
                    )}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            )}
            <textarea
              value={settings.commentPool}
              onChange={(event) => updateSettings({ commentPool: event.target.value })}
              disabled={settings.commentMode !== 'manual_pool' || isHomeFeedOnly}
              className={cn(
                'h-28 w-full resize-none rounded-lg border px-3 py-2.5 text-sm font-semibold leading-6 outline-none transition placeholder:text-slate-400',
                settings.commentMode === 'manual_pool' && !isHomeFeedOnly
                  ? 'border-slate-200 bg-slate-50 text-slate-800 focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-500/10'
                  : 'border-slate-100 bg-slate-100 text-slate-400',
              )}
              placeholder="手动评论池模式下，每行一条评论"
            />
            <div className="mt-3 max-w-xs">
              <NumberField label="评论上限" value={settings.maxComments} min={0} max={DAILY_ACCOUNT_COMMENT_LIMIT} suffix="条" disabled={!commentEnabled} onChange={(value) => updateSettings({ maxComments: value })} />
              <div className="mt-2 rounded-lg border border-amber-100 bg-amber-50 px-3 py-2 text-[11px] font-bold leading-5 text-amber-700">
                固定规则：同一账号每天最多评论 {DAILY_ACCOUNT_COMMENT_LIMIT} 条；到上限后当天只继续点赞、收藏、关注和浏览。
              </div>
            </div>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm xl:col-span-2">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-black text-slate-900">
                <Users className="h-4 w-4 text-blue-600" />
                博主互动白名单
              </div>
              <span className="text-[11px] font-bold text-slate-400">{priorityBloggerCount} 个博主</span>
            </div>
            <div className="mb-2 text-[11px] font-semibold leading-5 text-slate-500">
              自然刷到并核验作者后优先点赞、收藏；不主动搜索，不关注、不评论，也不计入目标完成数。
            </div>
            {visiblePriorityBloggerProfiles.length ? (
              <div className="divide-y divide-slate-100 overflow-hidden rounded-lg border border-slate-200">
                {visiblePriorityBloggerProfiles.map((profile) => {
                  const avatar = toXhsImageProxyUrl(toAssetUrl(profile.avatar_url));
                  return (
                    <div key={profile.identity_key} className="grid grid-cols-[40px_minmax(0,1fr)_36px] items-center gap-3 px-3 py-2.5">
                      <span className="relative grid h-10 w-10 place-items-center overflow-hidden rounded-full bg-blue-50 text-sm font-black text-blue-700">
                        {profile.nickname.slice(0, 1) || '博'}
                        {avatar && (
                          <img
                            src={avatar}
                            alt={profile.nickname || '博主头像'}
                            className="absolute inset-0 h-full w-full object-cover"
                            onError={(event) => { event.currentTarget.style.display = 'none'; }}
                          />
                        )}
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate text-xs font-black text-slate-900">{profile.nickname || '昵称待补全'}</span>
                        <span className={cn('mt-0.5 block truncate text-[10px] font-bold', profile.red_id ? 'text-slate-500' : 'text-amber-600')}>
                          {profile.red_id ? `小红书号：${profile.red_id}` : '小红书号待补全'}
                        </span>
                      </span>
                      <button
                        type="button"
                        onClick={() => removePriorityBlogger(profile)}
                        className="grid h-8 w-8 place-items-center rounded-md border border-slate-200 bg-white text-slate-400 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600"
                        title={`移除 ${profile.nickname || profile.red_id}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50 px-3 py-8 text-center text-xs font-bold text-slate-400">
                当前没有博主。也可以在养号页粘贴目标笔记后批量加入。
              </div>
            )}
            <button
              type="button"
              onClick={() => setAdvancedWhitelistOpen((open) => !open)}
              className="mt-3 flex h-8 items-center gap-1.5 text-[11px] font-black text-slate-500 transition hover:text-blue-700"
            >
              <ChevronDown className={cn('h-3.5 w-3.5 transition', advancedWhitelistOpen && 'rotate-180')} />
              高级批量文本编辑
            </button>
            {advancedWhitelistOpen && (
              <div className="mt-1">
                <div className="mb-1.5 text-[10px] font-bold leading-4 text-slate-400">每行一个博主昵称，或“昵称 | 小红书号”；保存后与上方名单同步。</div>
                <textarea
                  value={settings.priorityBloggerWhitelist}
                  onChange={(event) => updateSettings({ priorityBloggerWhitelist: event.target.value })}
                  className="h-36 w-full resize-y rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm font-semibold leading-6 text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-500/10"
                  placeholder={'每行一个博主\n例：清风家居\n例：小林说房 | xhs_123456'}
                />
              </div>
            )}
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm xl:col-span-2">
            <div className="mb-3 flex items-center gap-2 text-sm font-black text-slate-900">
              <ShieldCheck className="h-4 w-4 text-blue-600" />
              运行保护
            </div>
            <div className="flex flex-wrap gap-2">
              <ToggleButton active={settings.requireLocationSync} label="定位/指纹同步" icon={MapPin} onClick={() => updateSettings({ requireLocationSync: !settings.requireLocationSync })} />
              <ToggleButton active={settings.stopCloudAfterRun} label="结束后关机" icon={XCircle} onClick={() => updateSettings({ stopCloudAfterRun: !settings.stopCloudAfterRun })} />
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
