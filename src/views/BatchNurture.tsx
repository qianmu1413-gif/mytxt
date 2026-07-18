import { useEffect, useMemo, useRef, useState } from 'react';
import type { ClipboardEvent, Dispatch, KeyboardEvent, MouseEvent, ReactNode, SetStateAction, SyntheticEvent } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertCircle,
  Ban,
  Bookmark,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  ChevronsRight,
  ClipboardPaste,
  Clock,
  DatabaseBackup,
  Eye,
  ExternalLink,
  Heart,
  LoaderCircle,
  MapPin,
  MessageSquare,
  Package,
  PauseCircle,
  Play,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Sparkles,
  Smartphone,
  Square,
  Shuffle,
  TextCursorInput,
  X,
  UserPlus,
  Users,
} from 'lucide-react';
import { cn } from '../lib/utils';
import {
  cancelNurturingBatch,
  createManualPublishTrackingRecord,
  createNurturingBatch,
  fetchNurturingBatchDetails,
  fetchNurturingBatchSteps,
  fetchNurturingBatchStatus,
  fetchNurturingBootstrap,
  fetchNurturingSettings,
  fetchNurturingBatches,
  formatDateTime,
  mergeNurturingPriorityBloggers,
  previewManualPublishTrackingRecord,
  previewNurturingComments,
  resolveNurturingPriorityBloggers,
  resolveReadableAccountName,
} from '../data/controlCenter.js';
import { createRegisterBatch, fetchRegisterBatch, fetchRegisterBatchDetails } from '../data/extraApis.js';
import { normalizeApiErrorMessage, toAssetUrl, toXhsImageProxyUrl } from '../data/http.js';
import { buildBrandAvatar } from '../lib/brand';
import {
  buildCustomTagGroups,
  buildRegistrationTimeGroups,
  getRegistrationTimeGroupId,
  normalizeAccountTags,
  type AccountClassificationMode,
} from '../lib/accountClassification';
import {
  DAILY_ACCOUNT_COMMENT_LIMIT,
  DEFAULT_NURTURE_RANDOM_KEYWORDS,
  MAX_NURTURE_CONCURRENT,
  loadNurtureSettingsWithSource,
  nurtureSettingsFromApiDefaults,
  normalizePriorityBloggerProfile,
  normalizePriorityBloggerProfiles,
  priorityBloggerProfileMatchesEntry,
  priorityBloggerWhitelistToText,
  splitPriorityBloggerWhitelist,
  type NurtureCommentMode,
  type NurtureExecutionMode,
  type NurtureSettings,
  type PriorityBloggerProfile,
} from '../lib/nurtureSettings';

type AccountRow = {
  id: string;
  numericId: number;
  name: string;
  avatar: string;
  phone: string;
  xhsUserId: string;
  identityLabel: string;
  device: string;
  slot: string;
  region: string;
  city: string;
  referenceProxyRegion: string;
  referenceProxyCity: string;
  ip: string;
  ipHistory: string[];
  ipOptions: AccountIpOption[];
  registeredAt: string;
  registeredLabel: string;
  notesCount: number;
  publishedCount: number;
  hasPublishedNote: boolean;
  restoreRequired: boolean;
  restoreReady: boolean;
  restoreBackupName: string;
  restoreBackupAt: string;
  restoreBackupLabel: string;
  restoreMatchReason: string;
  fullMachineBackupCount: number;
  fullMachineBackupName: string;
  fullMachineBackupAt: string;
  fullMachineBackupLabel: string;
  fullMachineBackupMatchReason: string;
  runnable: boolean;
  targetPending: boolean;
  blockedReason: string;
  warnings: string[];
  warningCount: number;
  tags: string[];
};

type AccountIpOption = {
  value: string;
  label: string;
  source: 'current' | 'history';
};

type AccountGroup = {
  id: string;
  title: string;
  subtitle: string;
  accounts: AccountRow[];
};

type ParsedTargetNote = {
  url: string;
  noteId: string;
  host: string;
};

type TargetGroupMode = 'inherit' | 'targeted' | 'mixed' | 'homefeed';
type AccountSourceMode = 'existing' | 'new';
type TrackingMode = 'nurture' | 'register';
type AccountFilterMode = 'all' | 'ready' | 'selectable' | 'pending' | 'fullMachine' | 'attention' | 'selected';
type LaunchCheckKey = 'source' | 'target' | 'comment' | 'runtime';
type WorkflowStep = 'dashboard' | 'accounts' | 'targets' | 'strategy' | 'review';

type TargetGroup = {
  id: string;
  name: string;
  noteText: string;
  keywordText: string;
  mode: TargetGroupMode;
};

type TargetReferenceDraft = {
  url: string;
  snapshot: Record<string, any>;
  title: string;
  category: string;
  operatorNote: string;
  commentsText: string;
  cover: string;
  authorName: string;
  authorId: string;
  authorAvatarUrl: string;
  authorRedId: string;
  bodyText: string;
  fetchStatus: string;
  fetchError: string;
  commentStatus: string;
  commentSource: string;
  saved: boolean;
  saving: boolean;
};

type TargetReferenceProgress = {
  current: number;
  total: number;
  label: string;
};

type AutoTrackReferenceGroup = {
  urls: string[];
  category: string;
};

type BootstrapLoadOptions = {
  silent?: boolean;
  includeAccounts?: boolean;
  includeRestoreSlots?: boolean;
  includeAccountTargets?: boolean;
  accountLimit?: number;
  timeout?: number;
  blockAccountPanel?: boolean;
};

type RestoreSlotOption = {
  key: string;
  slot: number | null;
  localIndex: number | null;
  cloudName: string;
  hostIp: string;
  orderId: number | null;
  status: string;
  isRunning: boolean;
  source: string;
};

type CommentPreviewItem = {
  draft_url?: string;
  display_label?: string;
  title?: string;
  note_url?: string;
  note_id?: string;
  author_name?: string;
  fetch_status?: string;
  fetch_error?: string;
  provider_status?: string;
  source?: string;
  comments?: string[];
};

type NurtureLiveAction = {
  key: string;
  timingId: string;
  action: string;
  label: string;
  status: string;
  message: string;
  timestamp: string;
  startedAt: string;
  finishedAt: string;
  durationSeconds: number | null;
  noteTitle: string;
  noteUrl: string;
  noteAuthor: string;
  keyword: string;
};

type NurtureTimingStat = {
  key: string;
  label: string;
  count: number;
  totalDurationSeconds: number;
  avgDurationSeconds: number;
  minDurationSeconds: number;
  maxDurationSeconds: number;
  latest: {
    status: string;
    startedAt: string;
    finishedAt: string;
    durationSeconds: number | null;
  };
};

type NurtureTimingSummary = {
  recordCount: number;
  stages: NurtureTimingStat[];
  actions: NurtureTimingStat[];
};

const safeArray = (value: any) => (Array.isArray(value) ? value : []);
const ACCOUNT_POOL_LIMIT = 10000;
const MAX_TARGET_GROUPS = 8;
const HYDRATE_DEGRADED_MESSAGE = '账号运行信息同步偏慢，基础账号可继续使用，提交时后台会重新确认';
const NOTE_PLACEHOLDER =
  'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="420" height="560" viewBox="0 0 420 560"><rect width="420" height="560" fill="%23f1f5f9"/><text x="50%25" y="50%25" dominant-baseline="middle" text-anchor="middle" fill="%2394a3b8" font-family="Arial" font-size="22">暂无封面</text></svg>';

const normalizeDurationSeconds = (value: any): number | null => {
  if (value === null || value === undefined || value === '') return null;
  const seconds = Number(value);
  return Number.isFinite(seconds) ? Math.max(0, seconds) : null;
};

const formatDuration = (value: any) => {
  const seconds = normalizeDurationSeconds(value);
  if (seconds === null) return '--';
  if (seconds > 0 && seconds < 1) return `${Math.round(seconds * 1000)} 毫秒`;
  if (seconds < 60) {
    const fractionDigits = seconds < 10 && !Number.isInteger(seconds) ? 2 : 1;
    return `${seconds.toFixed(fractionDigits).replace(/\.0+$|(?<=\.\d)0+$/, '')} 秒`;
  }
  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = seconds % 60;
  if (minutes < 60) {
    return `${minutes} 分 ${remainingSeconds.toFixed(remainingSeconds < 10 ? 1 : 0).replace(/\.0$/, '')} 秒`;
  }
  const hours = Math.floor(minutes / 60);
  return `${hours} 小时 ${minutes % 60} 分`;
};

const normalizeTimingStat = (raw: any, index: number): NurtureTimingStat | null => {
  if (!raw || typeof raw !== 'object') return null;
  const key = String(raw.key || `timing-${index}`).trim();
  const latest = raw.latest && typeof raw.latest === 'object' ? raw.latest : {};
  const rawCount = Number(raw.count || 0);
  return {
    key,
    label: String(raw.label || key || '未命名阶段').trim(),
    count: Number.isFinite(rawCount) ? Math.max(0, rawCount) : 0,
    totalDurationSeconds: normalizeDurationSeconds(raw.total_duration_seconds) || 0,
    avgDurationSeconds: normalizeDurationSeconds(raw.avg_duration_seconds) || 0,
    minDurationSeconds: normalizeDurationSeconds(raw.min_duration_seconds) || 0,
    maxDurationSeconds: normalizeDurationSeconds(raw.max_duration_seconds) || 0,
    latest: {
      status: String(latest.status || '').trim(),
      startedAt: String(latest.started_at || '').trim(),
      finishedAt: String(latest.finished_at || '').trim(),
      durationSeconds: normalizeDurationSeconds(latest.duration_seconds),
    },
  };
};

const normalizeTimingSummary = (raw: any): NurtureTimingSummary => {
  const stages = safeArray(raw?.stages)
    .map((item, index) => normalizeTimingStat(item, index))
    .filter((item): item is NurtureTimingStat => Boolean(item));
  const actions = safeArray(raw?.actions)
    .map((item, index) => normalizeTimingStat(item, index))
    .filter((item): item is NurtureTimingStat => Boolean(item));
  const rawRecordCount = Number(raw?.record_count || 0);
  const summarizedRecordCount = [...stages, ...actions].reduce((total, item) => total + item.count, 0);
  return {
    recordCount: Math.max(Number.isFinite(rawRecordCount) ? rawRecordCount : 0, summarizedRecordCount),
    stages,
    actions,
  };
};

const liveActionLabels: Record<string, string> = {
  click: '点击进入',
  open: '点击进入',
  open_note: '点击进入',
  enter_note: '点击进入',
  browse: '浏览',
  view: '浏览',
  dwell: '浏览',
  like: '点赞',
  like_note: '点赞',
  collect: '收藏',
  favorite: '收藏',
  collect_note: '收藏',
  comment: '评论',
  comment_note: '评论',
  follow: '关注',
  follow_author: '关注',
  search: '搜索',
  search_note: '搜索',
  return: '返回列表',
  return_to_search_results: '返回列表',
};

const normalizeLiveActionName = (value: any) => String(value || '')
  .trim()
  .toLowerCase()
  .replace(/^target_note_/, '')
  .replace(/^priority_blogger_/, '')
  .replace(/_(?:started|success|succeeded|completed|failed|warning|skipped|outcome)$/, '');

const getLiveActionLabel = (value: any) => {
  const action = normalizeLiveActionName(value);
  if (liveActionLabels[action]) return liveActionLabels[action];
  if (action.includes('like')) return '点赞';
  if (action.includes('collect') || action.includes('favorite')) return '收藏';
  if (action.includes('comment')) return '评论';
  if (action.includes('follow')) return '关注';
  if (action.includes('browse') || action.includes('view') || action.includes('dwell')) return '浏览';
  if (action.includes('open') || action.includes('click') || action.includes('enter')) return '点击进入';
  if (action.includes('search')) return '搜索';
  if (action.includes('return')) return '返回列表';
  return String(value || '执行动作').trim() || '执行动作';
};

const normalizeLiveAction = (rawEvent: any, fallback: any = {}, index = 0): NurtureLiveAction | null => {
  if (!rawEvent || typeof rawEvent !== 'object') return null;
  const data = rawEvent.data && typeof rawEvent.data === 'object' ? rawEvent.data : {};
  const note = rawEvent.target && typeof rawEvent.target === 'object'
    ? rawEvent.target
    : rawEvent.note && typeof rawEvent.note === 'object'
      ? rawEvent.note
      : data.target && typeof data.target === 'object'
        ? data.target
        : data.note && typeof data.note === 'object'
          ? data.note
          : {};
  const action = String(
    rawEvent.action
    || data.action
    || rawEvent.action_name
    || data.action_name
    || rawEvent.action_type
    || data.action_type
    || rawEvent.step
    || data.step
    || '',
  ).trim();
  if (!action) return null;
  const noteTitle = String(
    note.title
    || rawEvent.note_title
    || rawEvent.target_title
    || rawEvent.target_note_title
    || data.note_title
    || data.target_title
    || data.target_note_title
    || fallback.noteTitle
    || '',
  ).trim();
  const noteUrl = String(
    note.url
    || note.note_url
    || note.source_url
    || rawEvent.note_url
    || rawEvent.target_url
    || rawEvent.target_note_url
    || rawEvent.source_url
    || data.note_url
    || data.target_url
    || data.target_note_url
    || data.source_url
    || fallback.noteUrl
    || '',
  ).trim();
  const startedAt = String(
    rawEvent.started_at
    || data.started_at
    || fallback.startedAt
    || '',
  ).trim();
  const finishedAt = String(
    rawEvent.finished_at
    || data.finished_at
    || fallback.finishedAt
    || '',
  ).trim();
  const durationSeconds = normalizeDurationSeconds(
    rawEvent.duration_seconds
    ?? data.duration_seconds
    ?? data.duration
    ?? data.pause_seconds
    ?? fallback.durationSeconds,
  );
  const timestamp = String(
    rawEvent.timestamp
    || rawEvent.updated_at
    || finishedAt
    || rawEvent.created_at
    || rawEvent.occurred_at
    || startedAt
    || data.timestamp
    || data.occurred_at
    || fallback.timestamp
    || '',
  ).trim();
  const status = String(
    rawEvent.status
    || rawEvent.action_state
    || rawEvent.result
    || rawEvent.outcome
    || data.status
    || data.action_state
    || data.result
    || data.outcome
    || fallback.status
    || '',
  ).trim();
  return {
    key: String(rawEvent.id || `${timestamp}-${action}-${index}`),
    timingId: String(rawEvent.timing_id || data.timing_id || '').trim(),
    action: normalizeLiveActionName(action),
    label: String(rawEvent.action_label || data.action_label || '').trim() || getLiveActionLabel(action),
    status,
    message: String(rawEvent.message || rawEvent.detail || data.message || data.detail || rawEvent.error || data.error || '').trim(),
    timestamp,
    startedAt,
    finishedAt,
    durationSeconds,
    noteTitle,
    noteUrl,
    noteAuthor: String(
      note.author
      || note.author_name
      || rawEvent.author
      || rawEvent.author_name
      || rawEvent.target_author
      || data.author
      || data.author_name
      || data.target_author
      || fallback.noteAuthor
      || '',
    ).trim(),
    keyword: String(
      rawEvent.keyword
      || rawEvent.search_keyword
      || data.keyword
      || data.search_keyword
      || fallback.keyword
      || '',
    ).trim(),
  };
};

const collectStepLiveActions = (stepsPayload: any): NurtureLiveAction[] => {
  const actions: NurtureLiveAction[] = [];
  const currentTarget = stepsPayload?.current_target && typeof stepsPayload.current_target === 'object'
    ? stepsPayload.current_target
    : {};
  const topLevelFallback = {
    noteTitle: currentTarget.title,
    noteUrl: currentTarget.url || currentTarget.note_url,
    noteAuthor: currentTarget.author || currentTarget.author_name,
    keyword: currentTarget.keyword,
  };
  [
    ...safeArray(stepsPayload?.action_events),
    stepsPayload?.latest_action,
    stepsPayload?.live_event,
  ].filter(Boolean).forEach((candidate, index) => {
    const action = normalizeLiveAction(candidate, topLevelFallback, index);
    if (action) actions.push(action);
  });
  safeArray(stepsPayload?.steps).forEach((step: any, stepIndex: number) => {
    const payload = step?.payload && typeof step.payload === 'object' ? step.payload : {};
    const liveMonitor = payload.live_monitor && typeof payload.live_monitor === 'object' ? payload.live_monitor : {};
    const fallback = {
      timestamp: step?.updated_at || step?.created_at,
      status: step?.status,
      noteTitle: payload?.current_target?.title || payload?.target_note?.title || payload?.note_title || payload?.target_title,
      noteUrl: payload?.current_target?.url || payload?.target_note?.url || payload?.note_url || payload?.target_url,
      noteAuthor: payload?.current_target?.author || payload?.target_note?.author || payload?.author_name,
      keyword: payload?.current_target?.keyword || payload?.target_note?.keyword || payload?.search_keyword || payload?.keyword,
    };
    const candidates = [
      ...safeArray(payload.action_events),
      ...safeArray(payload.live_events),
      ...safeArray(payload.interaction_events),
      ...safeArray(payload.events),
      ...safeArray(liveMonitor.action_events),
      ...safeArray(liveMonitor.events),
      payload.current_action,
      payload.latest_action,
      payload.live_event,
      payload.event,
      liveMonitor.current_action,
      liveMonitor.latest_action,
    ].filter(Boolean);
    candidates.forEach((candidate, actionIndex) => {
      const action = normalizeLiveAction(candidate, fallback, stepIndex * 1000 + actionIndex);
      if (action) actions.push(action);
    });
    if (!candidates.length && ['nurture_action', 'nurture_live', 'nurture_interaction'].includes(String(step?.stage || '').toLowerCase())) {
      const action = normalizeLiveAction(payload, fallback, stepIndex * 1000);
      if (action) actions.push(action);
    }
  });
  const unique = new Map<string, NurtureLiveAction>();
  actions.forEach((action) => {
    const key = action.timingId || [action.timestamp, action.action, action.noteUrl, action.noteTitle, action.status, action.message].join('|');
    const existing = unique.get(key);
    const actionIsTerminal = Boolean(action.finishedAt || action.durationSeconds !== null)
      || !['running', 'started', 'pending', 'processing'].includes(action.status.toLowerCase());
    const existingIsTerminal = Boolean(existing && (
      existing.finishedAt
      || existing.durationSeconds !== null
      || !['running', 'started', 'pending', 'processing'].includes(existing.status.toLowerCase())
    ));
    if (!existing || actionIsTerminal || !existingIsTerminal) unique.set(key, { ...action, key });
  });
  return Array.from(unique.values()).sort((a, b) => String(b.timestamp).localeCompare(String(a.timestamp)));
};

const getStepCurrentTarget = (stepsPayload: any, actions: NurtureLiveAction[]) => {
  const latestAction = actions.find((action) => action.noteTitle || action.noteUrl || action.noteAuthor)
    || actions.find((action) => action.keyword);
  if (latestAction) {
    return {
      title: latestAction.noteTitle,
      url: latestAction.noteUrl,
      author: latestAction.noteAuthor,
      keyword: latestAction.keyword,
    };
  }
  const currentTarget = stepsPayload?.current_target && typeof stepsPayload.current_target === 'object'
    ? stepsPayload.current_target
    : {};
  if (currentTarget.title || currentTarget.url || currentTarget.note_url || currentTarget.author || currentTarget.author_name || currentTarget.keyword) {
    return {
      title: String(currentTarget.title || '').trim(),
      url: String(currentTarget.url || currentTarget.note_url || '').trim(),
      author: String(currentTarget.author || currentTarget.author_name || '').trim(),
      keyword: String(currentTarget.keyword || '').trim(),
    };
  }
  const steps = safeArray(stepsPayload?.steps);
  for (let index = steps.length - 1; index >= 0; index -= 1) {
    const payload = steps[index]?.payload && typeof steps[index].payload === 'object' ? steps[index].payload : {};
    const target = payload.current_target || payload.target_note || payload.note || {};
    const searchTasks = safeArray(payload.search_tasks);
    const firstSpec = searchTasks.flatMap((task: any) => safeArray(task?.target_note_specs))[0] || {};
    const title = String(target.title || payload.note_title || payload.target_title || firstSpec.title || firstSpec.display_label || '').trim();
    const url = String(target.url || target.note_url || payload.note_url || payload.target_url || firstSpec.note_url || firstSpec.source_url || '').trim();
    const author = String(target.author || target.author_name || payload.author_name || firstSpec.author_name || '').trim();
    const keyword = String(target.keyword || payload.search_keyword || payload.keyword || firstSpec.keyword || searchTasks[0]?.keyword || '').trim();
    if (title || url || author || keyword) return { title, url, author, keyword };
  }
  return { title: '', url: '', author: '', keyword: '' };
};

const getLiveActionTone = (status: string) => {
  const value = String(status || '').trim().toLowerCase();
  if (['failed', 'error', 'warning', 'partial_action_failed'].some((item) => value.includes(item))) {
    return 'border-rose-200 bg-rose-50 text-rose-700';
  }
  if (['running', 'started', 'pending', 'processing'].some((item) => value.includes(item))) {
    return 'border-blue-200 bg-blue-50 text-blue-700';
  }
  if (['success', 'completed', 'activated', 'already_active', 'satisfied', 'sent'].some((item) => value.includes(item))) {
    return 'border-emerald-200 bg-emerald-50 text-emerald-700';
  }
  if (value.includes('skip') || value === 'disabled') return 'border-slate-200 bg-slate-50 text-slate-500';
  return 'border-slate-200 bg-white text-slate-600';
};

const getLiveActionStatusLabel = (status: string) => {
  const value = String(status || '').trim().toLowerCase();
  if (!value) return '已记录';
  if (value.includes('already_active')) return '已完成过';
  if (value.includes('success') || value.includes('completed') || value.includes('activated') || value.includes('satisfied') || value.includes('sent')) return '成功';
  if (value.includes('running') || value.includes('started') || value.includes('pending') || value.includes('processing')) return '进行中';
  if (value.includes('warning')) return '有提醒';
  if (value.includes('fail') || value.includes('error')) return '失败';
  if (value.includes('skip') || value === 'disabled') return '跳过';
  return status;
};

const TimingSummaryTable = ({ title, items }: { title: string; items: NurtureTimingStat[] }) => {
  if (!items.length) return null;
  return (
    <div className="overflow-hidden rounded-md border border-slate-200 bg-white">
      <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-2.5 py-1.5">
        <span className="text-[10px] font-black text-slate-700">{title}</span>
        <span className="text-[9px] font-bold text-slate-400">{items.reduce((total, item) => total + item.count, 0)} 次</span>
      </div>
      <div className="overflow-x-auto custom-scrollbar">
        <div className="min-w-[720px]">
          <div className="grid grid-cols-[minmax(150px,1.4fr)_52px_repeat(4,minmax(78px,.7fr))_minmax(116px,.9fr)] border-b border-slate-100 px-2 py-1.5 text-[9px] font-black text-slate-400">
            <span>阶段 / 动作</span><span>次数</span><span>总耗时</span><span>平均</span><span>最小</span><span>最大</span><span>最近一次</span>
          </div>
          <div className="divide-y divide-slate-100">
            {items.map((item) => {
              const latestTimestamp = item.latest.finishedAt || item.latest.startedAt;
              const latestTitle = [
                item.latest.startedAt ? `开始 ${formatDateTime(item.latest.startedAt)}` : '',
                item.latest.finishedAt ? `结束 ${formatDateTime(item.latest.finishedAt)}` : '',
              ].filter(Boolean).join(' · ');
              return (
                <div key={item.key} className="grid grid-cols-[minmax(150px,1.4fr)_52px_repeat(4,minmax(78px,.7fr))_minmax(116px,.9fr)] items-center px-2 py-2 text-[10px] font-bold text-slate-500">
                  <span className="min-w-0 truncate font-black text-slate-700" title={item.label}>{item.label}</span>
                  <span>{item.count}</span>
                  <span>{formatDuration(item.totalDurationSeconds)}</span>
                  <span>{formatDuration(item.avgDurationSeconds)}</span>
                  <span>{formatDuration(item.minDurationSeconds)}</span>
                  <span>{formatDuration(item.maxDurationSeconds)}</span>
                  <span className="min-w-0" title={latestTitle}>
                    <span className="block truncate font-black text-slate-700">{formatDuration(item.latest.durationSeconds)}</span>
                    <span className="mt-0.5 block truncate text-[9px] text-slate-400">
                      {getLiveActionStatusLabel(item.latest.status)}{latestTimestamp ? ` · ${formatDateTime(latestTimestamp)}` : ''}
                    </span>
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};

const splitList = (value: string) => (
  String(value || '')
    .split(/[\n,，;；]+/)
    .map((item) => item.trim())
    .filter(Boolean)
);

const splitCommentLines = (value: string) => (
  String(value || '')
    .split(/\r?\n/)
    .map((item) => item.trim())
    .filter(Boolean)
);

const getDraftCommentPreview = (draft?: TargetReferenceDraft) => {
  const snapshot = draft?.snapshot || {};
  const direct = safeArray(snapshot.comment_preview);
  return direct.length ? direct : safeArray(snapshot.source_meta?.comment_preview);
};

const normalizeIpText = (value: any) => String(value || '').trim();

const collectAccountIpOptions = (account: any): AccountIpOption[] => {
  const options: AccountIpOption[] = [];
  const seen = new Set<string>();
  const addOption = (value: any, label: string, source: AccountIpOption['source']) => {
    const ip = normalizeIpText(value);
    if (!ip) return;
    const key = ip.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    options.push({ value: ip, label: `${label} ${ip}`, source });
  };
  addOption(account.current_ip || account.current_proxy_ip || account.proxy_ip, '当前参考 IP', 'current');
  safeArray(account.runtime_history_preview).forEach((runtime) => {
    const isCurrent = Boolean(runtime?.is_current);
    addOption(runtime?.proxy_ip, isCurrent ? '当前参考 IP' : '注册/历史参考 IP', isCurrent ? 'current' : 'history');
  });
  safeArray(account.ip_history).forEach((ip) => addOption(ip, '注册/历史参考 IP', 'history'));
  return options;
};

const clampNumber = (value: any, fallback: number, min: number, max: number) => {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.max(min, Math.min(max, number));
};

const uniqueCount = (values: any[]) => new Set(values.map((item) => String(item || '').trim()).filter(Boolean)).size;

const summarizeAccountBlockReasons = (accounts: Pick<AccountRow, 'blockedReason'>[]) => {
  const reasons = accounts
    .map((account) => String(account.blockedReason || '').trim())
    .filter(Boolean);
  const uniqueReasons = Array.from(new Set(reasons));
  if (!uniqueReasons.length) return '账号运行信息未就绪';
  return uniqueReasons.slice(0, 2).join(' / ');
};

const summarizePendingAccounts = (accounts: Pick<AccountRow, 'targetPending'>[]) => (
  accounts.some((account) => account.targetPending)
    ? '正在读取完整运行信息'
    : '等待账号状态确认'
);

const getAccountBlockReason = (account: Pick<AccountRow, 'blockedReason'>) => (
  account.blockedReason || '账号运行信息未就绪'
);

const hasFullMachineBackup = (account: Pick<AccountRow, 'fullMachineBackupCount'>) => account.fullMachineBackupCount > 0;

const isFullMachineOnlyAccount = (
  account: Pick<AccountRow, 'fullMachineBackupCount' | 'restoreRequired' | 'targetPending'>,
) => (
  hasFullMachineBackup(account) && !account.restoreRequired && !account.targetPending
);

const isSelectableAccount = (
  account: Pick<AccountRow, 'fullMachineBackupCount' | 'restoreRequired' | 'runnable' | 'targetPending'>,
) => (
  !isFullMachineOnlyAccount(account) && (account.runnable || account.targetPending)
);

const normalizeTargetNoteUrl = (value: string) => {
  let normalized = String(value || '').trim().replace(/(?:搜索词|关键词).*$/g, '').replace(/[。,.，；;!?！？)）\]】]+$/g, '');
  if (!normalized) return '';
  if (!/^https?:\/\//i.test(normalized)) normalized = `https://${normalized}`;
  try {
    normalized = encodeURI(normalized);
  } catch {
    // Keep the pasted value when the browser cannot normalize it.
  }
  return normalized;
};

const extractTargetNoteUrls = (value: string) => {
  const matches = String(value || '').match(
    /(?:https?:\/\/)?(?:www\.)?(?:xiaohongshu\.com|rednote\.com|xhslink\.com|xiaohongshu\.cn|xhslink\.cn)\/[^\s，,；;]+/gi,
  ) || [];
  const urls: string[] = [];
  matches.forEach((raw) => {
    const normalized = normalizeTargetNoteUrl(raw);
    if (normalized && !urls.includes(normalized)) urls.push(normalized);
  });
  return urls;
};

const stripTargetNoteUrls = (value: string) => String(value || '').replace(
  /(?:https?:\/\/)?(?:www\.)?(?:xiaohongshu\.com|rednote\.com|xhslink\.com|xiaohongshu\.cn|xhslink\.cn)\/[^\s，,；;]+/gi,
  ' ',
);

const genericTitleLeadWords = new Set([
  '果然',
  '真的',
  '真是',
  '太强',
  '太香',
  '绝了',
  '震惊',
  '速看',
  '必看',
  '救命',
]);

const cleanupShareTitleKeyword = (value: string) => String(value || '')
  .replace(/\s*\|\s*小红书.*$/i, '')
  .replace(/\s+-\s+.*$/g, '')
  .replace(/[#＃]/g, ' ')
  .replace(/[【】"'“”‘’<>《》「」\[\]()（）]/g, ' ')
  .replace(/[^\u4e00-\u9fa5A-Za-z0-9\s]/g, ' ')
  .replace(/\s+/g, ' ')
  .trim();

const deriveSearchKeywordFromShareTitle = (value: string) => {
  const cleanedTitle = cleanupShareTitleKeyword(value);
  if (!cleanedTitle) return '';
  const segments = cleanedTitle
    .split(/[，,。.!！?？；;:：、|｜\s]+/)
    .map((segment) => segment.trim())
    .filter(Boolean);
  const meaningful = segments
    .filter((segment) => segment.length >= 4 && !genericTitleLeadWords.has(segment));
  const selected = (meaningful.sort((a, b) => b.length - a.length)[0] || cleanedTitle).slice(0, 32);
  return selected.length >= 2 ? selected : '';
};

const extractLikelySearchKeywords = (value: string) => {
  const keywords: string[] = [];
  const seen = new Set<string>();
  const addKeyword = (keyword: string) => {
    const normalized = String(keyword || '').trim().slice(0, 32);
    if (!normalized || normalized.length < 2) return;
    const key = normalized.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    keywords.push(normalized);
  };

  Array.from(String(value || '').matchAll(/【([^【】]{2,240})】/g)).forEach((match) => {
    addKeyword(deriveSearchKeywordFromShareTitle(match[1] || ''));
  });
  const hasShareTitleKeyword = keywords.length > 0;

  String(value || '')
    .split(/[\r\n]+/)
    .flatMap((line) => line.split(/[，,；;]+/))
    .forEach((line) => {
      const cleaned = stripTargetNoteUrls(line)
        .replace(/[#＃]/g, ' ')
        .replace(/[【】"'“”‘’<>《》「」]+/g, ' ')
        .replace(/^[\d\s.。:：、-]+/, '')
        .replace(/\s+/g, ' ')
        .trim();
      if (!cleaned || cleaned.length < 2) return;
      if (/(复制|打开|分享给你|快来看|小红书|rednote|http|链接|验证码|口令)/i.test(cleaned)) return;
      if (hasShareTitleKeyword && cleaned.length < 4) return;
      if (hasShareTitleKeyword && genericTitleLeadWords.has(cleaned)) return;
      addKeyword(cleaned);
    });
  return keywords.slice(0, 12);
};

type ParsedPastedSearchSection = {
  keyword: string;
  urls: string[];
};

type PastedNotePreview = {
  url: string;
  title: string;
  authorName: string;
};

const cleanPastedSearchKeyword = (value: string) => stripTargetNoteUrls(value)
  .replace(/\s+(?:https?:\/\/.*|www\..*)$/i, '')
  .replace(/\s+\d{1,3}\s*$/, '')
  .replace(/\s+[A-Za-z]\s*$/, '')
  .replace(/^[是为:：\s]+/, '')
  .replace(/[【】"'“”‘’<>《》「」]+/g, ' ')
  .replace(/\s+/g, ' ')
  .trim()
  .slice(0, 32);

const splitXhsShareTitle = (value: string) => {
  const cleaned = String(value || '')
    .replace(/\s*\|\s*小红书.*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
  const parts = cleaned.split(/\s+-\s+/);
  return {
    title: (parts[0] || cleaned).trim(),
    authorName: parts.slice(1).join(' - ').trim(),
  };
};

const parsePastedNotePreviews = (value: string): PastedNotePreview[] => {
  const text = String(value || '');
  const seen = new Set<string>();
  const previews: PastedNotePreview[] = [];
  const urlPattern = /(?:https?:\/\/)?(?:www\.)?(?:xiaohongshu\.com|rednote\.com|xhslink\.com|xiaohongshu\.cn|xhslink\.cn)\/[^\s，,；;]+/gi;

  Array.from(text.matchAll(urlPattern)).forEach((match) => {
    const url = normalizeTargetNoteUrl(match[0] || '');
    if (!url || seen.has(url.toLowerCase())) return;
    seen.add(url.toLowerCase());
    const beforeUrl = text.slice(Math.max(0, (match.index || 0) - 700), match.index || 0);
    const titleMatches = Array.from(beforeUrl.matchAll(/【([^【】]{2,240})】/g));
    const parsed = splitXhsShareTitle(titleMatches[titleMatches.length - 1]?.[1] || '');
    previews.push({
      url,
      title: parsed.title,
      authorName: parsed.authorName,
    });
  });

  extractTargetNoteUrls(text).forEach((url) => {
    if (seen.has(url.toLowerCase())) return;
    seen.add(url.toLowerCase());
    previews.push({ url, title: '', authorName: '' });
  });

  return previews;
};

const buildPastedReferenceDraft = (preview: PastedNotePreview, fallbackCategory: string): TargetReferenceDraft => ({
  url: preview.url,
  snapshot: {},
  title: preview.title || extractNoteId(preview.url) || '目标笔记',
  category: fallbackCategory || '常规追踪',
  operatorNote: '',
  commentsText: '',
  cover: NOTE_PLACEHOLDER,
  authorName: preview.authorName,
  authorId: '',
  authorAvatarUrl: '',
  authorRedId: '',
  bodyText: '',
  fetchStatus: '',
  fetchError: '',
  commentStatus: '',
  commentSource: '',
  saved: false,
  saving: false,
});

type TargetGroupSummary = {
  group: TargetGroup;
  notes: ParsedTargetNote[];
  referenceDrafts: TargetReferenceDraft[];
  keywords: string[];
  effectiveMode: TargetGroupMode;
  isHomeFeedGroup: boolean;
  assignedAccounts: AccountRow[];
  targetNoteCount: number;
  searchKeywordCount: number;
  keywordReady: boolean;
  planReady: boolean;
  ready: boolean;
  keywordLabel: string;
  mappings: Array<{
    note: ParsedTargetNote;
    referenceDraft?: TargetReferenceDraft;
    index: number;
    keyword: string;
    reused: boolean;
  }>;
};

const parsePastedSearchSections = (value: string): ParsedPastedSearchSection[] => {
  const text = String(value || '');
  const markers = Array.from(text.matchAll(/搜索词\s*(?:是|为|[:：])?\s*([^\r\n，,；;。.!！?？【】]{2,32})/g))
    .map((match) => ({
      index: match.index || 0,
      end: (match.index || 0) + match[0].length,
      keyword: cleanPastedSearchKeyword(match[1] || ''),
    }))
    .filter((marker) => marker.keyword);

  const buildSections = (mode: 'before' | 'after') => markers
    .map((marker, index) => {
      const start = mode === 'before' ? (index ? markers[index - 1].end : 0) : marker.end;
      const end = mode === 'before' ? marker.index : (markers[index + 1]?.index ?? text.length);
      return { keyword: marker.keyword, urls: extractTargetNoteUrls(text.slice(start, end)) };
    })
    .filter((section) => section.urls.length);

  const before = buildSections('before');
  const after = buildSections('after');
  const beforeCount = before.reduce((total, section) => total + section.urls.length, 0);
  const afterCount = after.reduce((total, section) => total + section.urls.length, 0);
  return beforeCount >= afterCount ? before : after;
};

const mergeTargetNotesAndKeywords = (
  currentNotes: string,
  currentKeywords: string,
  sections: ParsedPastedSearchSection[],
) => {
  const noteLines = extractTargetNoteUrls(currentNotes);
  const keywordLines = splitList(currentKeywords);
  const seen = new Set(noteLines.map((url) => url.toLowerCase()));

  sections.forEach((section) => {
    section.urls.forEach((url) => {
      const key = url.toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      noteLines.push(url);
      keywordLines.push(section.keyword);
    });
  });

  return {
    noteText: noteLines.join('\n'),
    keywordText: keywordLines.join('\n'),
  };
};

const mergeUniqueLines = (current: string, additions: string[]) => {
  const lines = splitList(current);
  const seen = new Set(lines.map((line) => line.toLowerCase()));
  additions.forEach((item) => {
    const line = String(item || '').trim();
    if (!line) return;
    const key = line.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    lines.push(line);
  });
  return lines.join('\n');
};

const accountMatchesFilter = (
  account: AccountRow,
  mode: AccountFilterMode,
  selectedIds: Set<string>,
) => {
  if (mode === 'ready') {
    return !isFullMachineOnlyAccount(account) && !account.targetPending && account.runnable && account.warningCount === 0;
  }
  if (mode === 'selectable') return isSelectableAccount(account);
  if (mode === 'pending') return !isFullMachineOnlyAccount(account) && account.targetPending;
  if (mode === 'fullMachine') return isFullMachineOnlyAccount(account);
  if (mode === 'attention') return !isFullMachineOnlyAccount(account) && ((!account.targetPending && account.warningCount > 0) || !isSelectableAccount(account));
  if (mode === 'selected') return selectedIds.has(account.id);
  return true;
};

const extractNoteId = (url: string) => {
  const match = String(url || '').match(/\/(?:explore|discovery\/item)\/([A-Za-z0-9]+)/i);
  if (match?.[1]) return match[1];
  try {
    const parsed = new URL(url);
    return parsed.pathname.split('/').filter(Boolean).pop()?.slice(0, 18) || '';
  } catch {
    return '';
  }
};

const parseTargetNotes = (value: string): ParsedTargetNote[] => extractTargetNoteUrls(value).map((url) => {
  let host = '';
  try {
    host = new URL(url).host.replace(/^www\./, '');
  } catch {
    host = '';
  }
  return {
    url,
    noteId: extractNoteId(url),
    host,
  };
});

const normalizeTargetReferenceDraft = (
  url: string,
  preview: any,
  fallbackCategory = '常规追踪',
  options: { includeComments?: boolean } = {},
): TargetReferenceDraft => {
  const snapshot = preview?.snapshot || {};
  const imageUrls = safeArray(snapshot.image_urls);
  const rawCover = snapshot.cover_image_url || imageUrls[0] || '';
  const includeComments = options.includeComments !== false;
  return {
    url: preview?.target || snapshot.source_url || url,
    snapshot,
    title: String(preview?.title || snapshot.title || '').trim(),
    category: String(preview?.category || fallbackCategory || '常规追踪').trim(),
    operatorNote: String(preview?.operator_note || '').trim(),
    commentsText: includeComments ? safeArray(preview?.ai_comments).map((comment) => String(comment || '').trim()).filter(Boolean).join('\n') : '',
    cover: toXhsImageProxyUrl(toAssetUrl(rawCover)) || NOTE_PLACEHOLDER,
    authorName: String(snapshot.author_name || preview?.account_name || '').trim(),
    authorId: String(snapshot.author_id || preview?.author_id || '').trim(),
    authorAvatarUrl: String(snapshot.author_avatar_url || snapshot.source_meta?.author_avatar_url || preview?.author_avatar_url || '').trim(),
    authorRedId: String(snapshot.author_red_id || snapshot.xhs_user_id || snapshot.red_id || snapshot.source_meta?.author_red_id || snapshot.source_meta?.xhs_user_id || snapshot.source_meta?.red_id || preview?.author_red_id || preview?.red_id || '').trim(),
    bodyText: String(snapshot.body_text || '').trim(),
    fetchStatus: String(snapshot.fetch_status || '').trim(),
    fetchError: String(snapshot.fetch_error || preview?.fetch_error || '').trim(),
    commentStatus: String(preview?.comment_source?.provider_status || preview?.provider_status || '').trim(),
    commentSource: String(preview?.comment_source?.source || preview?.source || '').trim(),
    saved: false,
    saving: false,
  };
};

const mergeTargetReferenceDraft = (current: TargetReferenceDraft | undefined, incoming: TargetReferenceDraft): TargetReferenceDraft => (
  current
    ? {
        ...incoming,
        commentsText: incoming.commentsText || current.commentsText,
        commentStatus: incoming.commentStatus || current.commentStatus,
        commentSource: incoming.commentSource || current.commentSource,
        authorName: incoming.authorName || current.authorName,
        authorId: incoming.authorId || current.authorId,
        authorAvatarUrl: incoming.authorAvatarUrl || current.authorAvatarUrl,
        authorRedId: incoming.authorRedId || current.authorRedId,
        saved: incoming.saved || current.saved,
        saving: incoming.saving || current.saving,
      }
    : incoming
);

const findTargetReferenceDraftKey = (drafts: Record<string, TargetReferenceDraft>, url: string) => {
  if (!url) return '';
  if (drafts[url]) return url;
  const normalizedUrl = normalizeTargetNoteUrl(url).toLowerCase();
  const noteId = extractNoteId(url);
  return Object.keys(drafts).find((key) => {
    const draft = drafts[key];
    const candidates = [
      key,
      draft?.url,
      draft?.snapshot?.source_url,
      draft?.snapshot?.note_url,
      draft?.snapshot?.note_link,
      draft?.snapshot?.share_url,
    ].map((item) => String(item || '').trim()).filter(Boolean);
    return candidates.some((candidate) => normalizeTargetNoteUrl(candidate).toLowerCase() === normalizedUrl)
      || Boolean(noteId && candidates.some((candidate) => extractNoteId(candidate) === noteId));
  }) || '';
};

const getTargetReferenceDraft = (drafts: Record<string, TargetReferenceDraft>, url: string) => {
  const key = findTargetReferenceDraftKey(drafts, url);
  return key ? drafts[key] : undefined;
};

const upsertTargetReferenceDraft = (
  drafts: Record<string, TargetReferenceDraft>,
  url: string,
  draft: TargetReferenceDraft,
) => {
  const key = findTargetReferenceDraftKey(drafts, url) || url || draft.url;
  return { ...drafts, [key]: draft };
};

const referenceDraftNeedsAutoHydration = (draft?: TargetReferenceDraft) => {
  if (!draft) return true;
  const cover = String(draft.cover || '').trim();
  if (cover && cover !== NOTE_PLACEHOLDER && !cover.startsWith('data:image/svg+xml')) return false;
  return true;
};

const referenceDraftHasPendingSnapshot = (draft?: TargetReferenceDraft) => (
  ['timeout', 'pending', 'placeholder'].includes(String(draft?.fetchStatus || '').trim().toLowerCase())
);

const normalizeCommentFetchError = (value: any) => String(value || '')
  .replace('笔记提取耗时较长，已先返回可编辑标题和评论语，保存后后台继续补全', '笔记提取耗时较长，暂未生成 AI 评论，保存后后台继续补全快照')
  .trim();

const describeCommentIssue = (draft?: TargetReferenceDraft) => {
  const status = String(draft?.commentStatus || '').trim();
  if (status.startsWith('gpt_timeout:')) return `AI 网关超时：${status}`;
  if (status.startsWith('gpt_error:')) return `AI 网关错误：${status}`;
  if (status === 'gpt_unconfigured') return 'AI 网关未配置';
  if (status === 'gpt_missing_note_content' || status === 'snapshot_unavailable') return '笔记内容未提取到，AI 暂未生成评论';
  if (status === 'gpt_empty_or_duplicate') return 'AI 返回为空或重复';
  if (status && status !== 'gpt_live' && status !== 'provided_comment_pool') return status;
  if (draft?.fetchError) return `笔记提取问题：${normalizeCommentFetchError(draft.fetchError)}`;
  return '';
};

const effectiveTargetGroupMode = (
  groupMode: TargetGroupMode,
  fallbackMode: 'targeted' | 'mixed' | 'homefeed',
) => (groupMode === 'inherit' ? fallbackMode : groupMode);

const positiveNumberOrNull = (value: any) => {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : null;
};

const normalizeRestoreSlotKey = (slot: any) => {
  const explicitKey = String(slot?.key || slot?.slot_key || '').trim();
  if (explicitKey) return explicitKey;
  const hostIp = String(slot?.host_ip || slot?.host || '').trim();
  const slotIndex = positiveNumberOrNull(slot?.slot ?? slot?.slot_index ?? slot?.index_num ?? slot?.local_index);
  const cloudName = String(slot?.cloud_name || slot?.device_name || '').trim();
  return hostIp && slotIndex ? `${hostIp}:${slotIndex}:${cloudName}` : '';
};

const normalizeRestoreSlotOption = (slot: any): RestoreSlotOption | null => {
  const key = normalizeRestoreSlotKey(slot);
  if (!key) return null;
  return {
    key,
    slot: positiveNumberOrNull(slot?.slot ?? slot?.slot_index ?? slot?.index_num),
    localIndex: positiveNumberOrNull(slot?.local_index),
    cloudName: String(slot?.cloud_name || slot?.device_name || '').trim(),
    hostIp: String(slot?.host_ip || slot?.host || '').trim(),
    orderId: positiveNumberOrNull(slot?.order_id),
    status: String(slot?.status || '').trim(),
    isRunning: Boolean(slot?.is_running) || String(slot?.status || '').toLowerCase() === 'running',
    source: String(slot?.source || '').trim(),
  };
};

const formatRestoreSlotTitle = (slot: RestoreSlotOption) => `运行位置 ${slot.slot || slot.localIndex || '--'}`;

const formatRestoreSlotMeta = (slot: RestoreSlotOption) => {
  const parts = [
    slot.hostIp,
    slot.orderId ? `order ${slot.orderId}` : '',
    slot.isRunning ? '运行中' : '',
  ].filter(Boolean);
  return parts.length ? parts.join(' · ') : '空闲可恢复';
};

const statusLabelMap: Record<string, string> = {
  preparing: '准备中',
  pending: '等待',
  queued: '排队',
  running: '执行中',
  success: '成功',
  completed: '完成',
  completed_with_failures: '部分完成',
  failed: '失败',
  cancelled: '已停止',
};

const statusToneMap: Record<string, string> = {
  preparing: 'border-sky-200 bg-sky-50 text-sky-700',
  pending: 'border-slate-200 bg-slate-100 text-slate-600',
  queued: 'border-slate-200 bg-slate-100 text-slate-600',
  running: 'border-blue-200 bg-blue-50 text-blue-700',
  success: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  completed: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  completed_with_failures: 'border-amber-200 bg-amber-50 text-amber-700',
  failed: 'border-rose-200 bg-rose-50 text-rose-700',
  cancelled: 'border-slate-200 bg-slate-100 text-slate-500',
};

const getStatusLabel = (value?: string) => {
  const key = String(value || '').toLowerCase();
  return statusLabelMap[key] || value || '--';
};

const getStatusTone = (value?: string) => {
  const key = String(value || '').toLowerCase();
  return statusToneMap[key] || 'border-slate-200 bg-slate-100 text-slate-600';
};

const activeStatusSet = new Set(['preparing', 'pending', 'queued', 'running']);
const clampProgress = (value: any) => Math.max(0, Math.min(100, Number(value || 0)));
const isActiveStatus = (status?: string) => activeStatusSet.has(String(status || '').toLowerCase());

const getStageLabel = (value?: string) => {
  const key = String(value || '').trim();
  const stageMap: Record<string, string> = {
    prepare_batch: '准备批次',
    prepare_target: '账号与云机准备',
    skip_completed_targets: '跳过已操作笔记',
    switch_proxy: 'IP/代理检查',
    sync_fingerprint: '同步定位指纹',
    launch_nurture: '启动养号脚本',
    nurture_iterations: '执行养号浏览',
    profile_audit: '校验资料',
    finalize: '完成收尾',
    post_register_profile: '注册后改资料',
    post_register_nurture: '注册后养号',
    post_register_publish: '注册后发笔记',
    completed: '流程完成',
  };
  return stageMap[key] || key || '';
};

const defaultRandomKeywords = DEFAULT_NURTURE_RANDOM_KEYWORDS;

const createTargetGroup = (index: number): TargetGroup => ({
  id: `group_${Date.now()}_${index}_${Math.random().toString(16).slice(2, 8)}`,
  name: `任务包 ${index}`,
  noteText: '',
  keywordText: '',
  mode: 'inherit',
});

const isTargetGroupBlank = (group?: TargetGroup) => (
  !String(group?.noteText || '').trim()
  && !String(group?.keywordText || '').trim()
  && (!String(group?.name || '').trim() || /^任务包\s*\d+$/i.test(String(group?.name || '').trim()))
);

const buildTargetGroupFromPastedSection = (
  section: ParsedPastedSearchSection,
  index: number,
  baseGroup?: TargetGroup,
): TargetGroup => {
  const base = baseGroup || createTargetGroup(index);
  return {
    ...base,
    name: section.keyword || base.name || `任务包 ${index}`,
    noteText: section.urls.join('\n'),
    keywordText: section.urls.map(() => section.keyword).join('\n'),
  };
};

const modeOptions = [
  { id: 'targeted', label: '目标养号', description: '完成全部目标笔记任务后停止' },
  { id: 'mixed', label: '混合养号', description: '以完成目标为主，中间穿插随机浏览' },
  { id: 'homefeed', label: '只浏览', description: '普通笔记仅浏览；白名单命中仍赞藏' },
];

const groupModeOptions = [
  { id: 'inherit', label: '跟随全局' },
  { id: 'targeted', label: '目标' },
  { id: 'mixed', label: '混合' },
  { id: 'homefeed', label: '热身' },
] as const;

type NurtureQuickPreset = {
  id: string;
  title: string;
  description: string;
  mode: NurtureExecutionMode;
  commentMode: NurtureCommentMode;
  likeEnabled: boolean;
  collectEnabled: boolean;
  followEnabled: boolean;
  randomizeInteractions: boolean;
  likeProbability: number;
  collectProbability: number;
  commentProbability: number;
  followProbability: number;
  maxComments: number;
  durationMinutes: number;
  targetNotesPerUser: number;
  maxIterations: number;
  searchMaxScrolls: number;
  minDwellSeconds: number;
  maxDwellSeconds: number;
  minNoteSwipes: number;
  maxNoteSwipes: number;
  homeFeedRatio: number;
  randomSwitchRatio: number;
};

const nurtureQuickPresets: NurtureQuickPreset[] = [
  {
    id: 'standard',
    title: '标准互动',
    description: '默认稳态，点赞收藏为主，少量评论和关注',
    mode: 'targeted',
    commentMode: 'ai_from_note',
    likeEnabled: true,
    collectEnabled: true,
    followEnabled: true,
    randomizeInteractions: false,
    likeProbability: 82,
    collectProbability: 36,
    commentProbability: 45,
    followProbability: 18,
    maxComments: 1,
    durationMinutes: 20,
    targetNotesPerUser: 1,
    maxIterations: 5,
    searchMaxScrolls: 18,
    minDwellSeconds: 5,
    maxDwellSeconds: 12,
    minNoteSwipes: 1,
    maxNoteSwipes: 4,
    homeFeedRatio: 30,
    randomSwitchRatio: 75,
  },
  {
    id: 'cautious',
    title: '稳妥慢养',
    description: '浏览时间更长，互动更轻，适合刚恢复的旧号',
    mode: 'mixed',
    commentMode: 'off',
    likeEnabled: true,
    collectEnabled: true,
    followEnabled: false,
    randomizeInteractions: true,
    likeProbability: 55,
    collectProbability: 18,
    commentProbability: 0,
    followProbability: 0,
    maxComments: 0,
    durationMinutes: 28,
    targetNotesPerUser: 1,
    maxIterations: 4,
    searchMaxScrolls: 24,
    minDwellSeconds: 8,
    maxDwellSeconds: 18,
    minNoteSwipes: 2,
    maxNoteSwipes: 5,
    homeFeedRatio: 45,
    randomSwitchRatio: 55,
  },
  {
    id: 'strong',
    title: '强互动',
    description: '目标动作更积极，适合明确要推互动的批次',
    mode: 'targeted',
    commentMode: 'ai_from_note',
    likeEnabled: true,
    collectEnabled: true,
    followEnabled: true,
    randomizeInteractions: false,
    likeProbability: 92,
    collectProbability: 55,
    commentProbability: 60,
    followProbability: 22,
    maxComments: 2,
    durationMinutes: 24,
    targetNotesPerUser: 2,
    maxIterations: 6,
    searchMaxScrolls: 22,
    minDwellSeconds: 6,
    maxDwellSeconds: 16,
    minNoteSwipes: 2,
    maxNoteSwipes: 6,
    homeFeedRatio: 25,
    randomSwitchRatio: 80,
  },
  {
    id: 'browse',
    title: '只浏览热身',
    description: '不搜索；普通笔记只浏览，白名单命中仍赞藏',
    mode: 'homefeed',
    commentMode: 'off',
    likeEnabled: false,
    collectEnabled: false,
    followEnabled: false,
    randomizeInteractions: false,
    likeProbability: 0,
    collectProbability: 0,
    commentProbability: 0,
    followProbability: 0,
    maxComments: 0,
    durationMinutes: 18,
    targetNotesPerUser: 1,
    maxIterations: 3,
    searchMaxScrolls: 12,
    minDwellSeconds: 6,
    maxDwellSeconds: 14,
    minNoteSwipes: 2,
    maxNoteSwipes: 5,
    homeFeedRatio: 100,
    randomSwitchRatio: 0,
  },
];

const getGroupModeLabel = (mode: TargetGroupMode) => {
  if (mode === 'targeted') return '目标';
  if (mode === 'mixed') return '混合';
  if (mode === 'homefeed') return '热身';
  return '跟随';
};

const textareaBaseClass = 'w-full resize-none rounded-lg border px-2.5 py-1.5 text-xs font-semibold leading-5 outline-none transition placeholder:text-slate-400';

const NumberField = ({
  label,
  value,
  min,
  max,
  suffix,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  suffix?: string;
  onChange: (value: number) => void;
}) => (
  <label className="min-w-0">
    <span className="mb-1.5 block text-[11px] font-bold text-slate-500">{label}</span>
    <div className="flex h-8 items-center rounded-lg border border-slate-200 bg-white px-2.5 transition focus-within:border-blue-500 focus-within:ring-2 focus-within:ring-blue-500/10">
      <input
        type="text"
        inputMode="numeric"
        pattern="[0-9]*"
        value={value}
        onChange={(event) => onChange(clampNumber(event.target.value.replace(/[^\d]/g, ''), value, min, max))}
        className="min-w-0 flex-1 bg-transparent text-sm font-bold text-slate-800 outline-none"
      />
      {suffix && <span className="ml-1 text-[11px] font-bold text-slate-400">{suffix}</span>}
    </div>
  </label>
);

const StatusBadge = ({ status }: { status?: string }) => (
  <span className={cn('inline-flex h-6 items-center rounded-md border px-2 text-[11px] font-bold', getStatusTone(status))}>
    {getStatusLabel(status)}
  </span>
);

const StrategyPresetButton = ({
  preset,
  active,
  onClick,
}: {
  preset: NurtureQuickPreset;
  active: boolean;
  onClick: () => void;
}) => (
  <button
    type="button"
    onClick={onClick}
    title={preset.description}
    className={cn(
      'flex h-8 min-w-0 items-center justify-center gap-1 rounded-lg border px-2 text-center transition',
      active
        ? 'border-blue-300 bg-blue-50 text-blue-800 shadow-sm'
        : 'border-slate-200 bg-white text-slate-600 hover:border-blue-200 hover:bg-blue-50',
    )}
  >
    <span className="min-w-0 truncate text-[11px] font-black leading-4">{preset.title}</span>
    {active && <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-blue-600" />}
  </button>
);

const ActionToggleButton = ({
  icon,
  label,
  detail,
  checked,
  disabled,
  onChange,
}: {
  icon: ReactNode;
  label: string;
  detail: string;
  checked: boolean;
  disabled?: boolean;
  onChange: () => void;
}) => (
  <button
    type="button"
    aria-pressed={checked}
    disabled={disabled}
    onClick={onChange}
    className={cn(
      'grid min-h-9 grid-cols-[22px_minmax(0,1fr)_32px] items-center gap-1.5 rounded-lg border px-2 py-1 text-left transition',
      disabled
        ? 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400'
        : checked
          ? 'border-blue-300 bg-blue-50 text-blue-800 shadow-sm'
          : 'border-slate-200 bg-white text-slate-500 hover:border-blue-200 hover:bg-blue-50',
    )}
  >
    <span
      className={cn(
        'grid h-5 w-5 place-items-center rounded-md',
        checked && !disabled ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-400',
      )}
    >
      {icon}
    </span>
    <span className="min-w-0">
      <span className="block text-xs font-black leading-4">{label}</span>
      <span className="mt-0.5 block truncate text-[10px] font-bold opacity-70" title={detail}>{detail}</span>
    </span>
    <span
      className={cn(
        'relative h-5 w-8 rounded-full transition',
        checked && !disabled ? 'bg-blue-600' : 'bg-slate-200',
      )}
    >
      <span
        className={cn(
          'absolute top-0.5 h-4 w-4 rounded-full bg-white shadow-sm transition',
          checked && !disabled ? 'left-3.5' : 'left-0.5',
        )}
      />
    </span>
  </button>
);

const handleAvatarFallback = (event: SyntheticEvent<HTMLImageElement>, label: string) => {
  const fallback = buildBrandAvatar(String(label || '账号').slice(0, 2) || '账号');
  if (event.currentTarget.src !== fallback) event.currentTarget.src = fallback;
};

const accountRuntimeLabel = (account: AccountRow) => {
  if (isFullMachineOnlyAccount(account)) return account.fullMachineBackupLabel ? `整机 ${account.fullMachineBackupLabel}` : '整机备份';
  if (account.restoreRequired) return account.restoreBackupLabel ? `号档 ${account.restoreBackupLabel}` : '待恢复号档';
  return account.slot === '--' ? '运行位置自动确认' : `当前位置 ${account.slot}`;
};

const AccountSelectRow = ({
  account,
  selected,
  accountEnabled,
  accountGroupId,
  accountGroupName,
  selectedIp,
  targetGroups,
  onToggle,
  onGroupChange,
  onIpChange,
}: {
  account: AccountRow;
  selected: boolean;
  accountEnabled: boolean;
  accountGroupId: string;
  accountGroupName: string;
  selectedIp: string;
  targetGroups: TargetGroup[];
  onToggle: (event: MouseEvent | KeyboardEvent, account: AccountRow) => void;
  onGroupChange: (accountId: string, groupId: string) => void;
  onIpChange: (accountId: string, ip: string) => void;
}) => {
  const selectedIpValue = normalizeIpText(selectedIp || account.ipOptions[0]?.value);
  const rowIpOptions = selectedIpValue && !account.ipOptions.some((option) => option.value === selectedIpValue)
    ? [{ value: selectedIpValue, label: `参考 IP ${selectedIpValue}`, source: 'history' as const }, ...account.ipOptions]
    : account.ipOptions;
  const fullMachineOnly = isFullMachineOnlyAccount(account);
  const statusLabel = fullMachineOnly
    ? '整机备份'
    : account.targetPending
      ? '读取中'
      : !accountEnabled
        ? getAccountBlockReason(account)
        : account.warningCount > 0
          ? `${account.warningCount} 个提醒`
          : account.restoreRequired
            ? '恢复后执行'
            : '可执行';
  const metaItems = [
    account.identityLabel,
    accountRuntimeLabel(account),
    fullMachineOnly ? account.fullMachineBackupName : '',
    account.region !== '未标记' ? account.region : '',
    ...account.tags.slice(0, 2).map((tag) => `分类 ${tag}`),
    account.hasPublishedNote ? '已发笔记' : `${account.notesCount || account.publishedCount || 0} 笔记`,
  ].filter(Boolean);

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={(event) => onToggle(event, account)}
      onKeyDown={(event) => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        onToggle(event, account);
      }}
      title={fullMachineOnly ? `${account.fullMachineBackupName}；${account.fullMachineBackupMatchReason}` : (!accountEnabled ? getAccountBlockReason(account) : account.warnings.join('；') || undefined)}
      className={cn(
        'grid w-full grid-cols-[36px_minmax(0,1fr)] items-center gap-2 border-b border-l-4 px-2.5 py-2 text-left transition last:border-b-0',
        selected
          ? 'border-b-slate-100 border-l-blue-500 bg-blue-50/70'
          : fullMachineOnly
            ? 'cursor-not-allowed border-b-slate-100 border-l-indigo-400 bg-indigo-50/40'
            : account.targetPending
              ? 'border-b-slate-100 border-l-blue-300 bg-white/80'
              : accountEnabled
                ? 'border-b-slate-100 border-l-transparent bg-white hover:border-l-slate-300 hover:bg-slate-50'
                : 'cursor-not-allowed border-b-slate-100 border-l-transparent bg-white/60 opacity-60',
      )}
    >
      <div className="relative h-8 w-8 shrink-0">
        <img
          src={account.avatar}
          alt={account.name}
          className="h-8 w-8 rounded-full border border-white bg-slate-100 object-cover shadow-sm"
          onError={(event) => handleAvatarFallback(event, account.name)}
        />
        <span
          className={cn(
            'absolute -bottom-0.5 -right-0.5 grid h-4 w-4 place-items-center rounded-full border border-white',
            selected
              ? 'bg-blue-600 text-white'
              : fullMachineOnly
                ? 'bg-indigo-600 text-white'
                : account.targetPending
                  ? 'bg-amber-100 text-amber-700'
                  : accountEnabled
                    ? 'bg-slate-200 text-slate-500'
                    : 'bg-rose-500 text-white',
          )}
        >
          {selected
            ? <CheckSquare className="h-2.5 w-2.5" />
            : fullMachineOnly
              ? <DatabaseBackup className="h-2.5 w-2.5" />
              : account.targetPending
                ? <Clock className="h-2.5 w-2.5" />
                : accountEnabled
                  ? <Square className="h-2.5 w-2.5" />
                  : <Ban className="h-2.5 w-2.5" />}
        </span>
      </div>

      <div className="min-w-0">
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="truncate text-xs font-black text-slate-900">{account.name}</span>
          <span
            className={cn(
              'shrink-0 rounded px-1.5 py-0.5 text-[10px] font-black',
              fullMachineOnly
                ? 'bg-indigo-50 text-indigo-700'
                : account.targetPending
                  ? 'bg-amber-50 text-amber-700'
                  : !accountEnabled
                    ? 'bg-rose-50 text-rose-600'
                    : account.warningCount > 0
                      ? 'bg-amber-50 text-amber-700'
                      : 'bg-emerald-50 text-emerald-700',
            )}
          >
            {statusLabel}
          </span>
        </div>
        <div className="mt-1 line-clamp-2 break-words text-[10px] font-semibold leading-4 text-slate-500">
          {metaItems.join(' · ')}
        </div>
      </div>

      <div className="col-span-2 grid min-w-0 grid-cols-2 gap-1 text-left">
        {selected && targetGroups.length > 1 ? (
          <select
            value={accountGroupId}
            onClick={(event) => event.stopPropagation()}
            onChange={(event) => onGroupChange(account.id, event.target.value)}
            className="h-7 w-full rounded-md border border-blue-100 bg-blue-50 px-1.5 text-[10px] font-black text-blue-700 outline-none"
            title="选择任务包"
          >
            {targetGroups.map((targetGroup) => (
              <option key={targetGroup.id} value={targetGroup.id}>{targetGroup.name}</option>
            ))}
          </select>
        ) : (
          <span
            className={cn(
              'inline-flex min-h-7 max-w-full items-center rounded-md px-1.5 py-1 text-[10px] font-black',
              selected ? 'bg-blue-50 text-blue-700' : 'bg-slate-100 text-slate-500',
            )}
          >
            <span className="min-w-0 break-words leading-4">{selected ? accountGroupName : accountRuntimeLabel(account)}</span>
          </span>
        )}
        {selected ? (
          rowIpOptions.length > 1 ? (
            <select
              value={selectedIpValue}
              onClick={(event) => event.stopPropagation()}
              onChange={(event) => onIpChange(account.id, event.target.value)}
              className="h-7 w-full rounded-md border border-slate-200 bg-white px-1.5 text-[10px] font-black text-slate-700 outline-none"
              title="只作为原订单和省份参考，后台会换同省新 IP，城市只作参考"
            >
              {rowIpOptions.map((option) => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </select>
          ) : (
            <span className="inline-flex min-h-7 max-w-full items-center gap-1 rounded-md bg-slate-100 px-1.5 py-1 text-[10px] font-black text-slate-500">
              <MapPin className="h-3 w-3 shrink-0" />
              <span className="min-w-0 break-words leading-4">{rowIpOptions[0]?.label || 'IP待补'}</span>
            </span>
          )
        ) : (
          <div className="min-h-7 break-words rounded-md bg-slate-50 px-1.5 py-1 text-[10px] font-semibold leading-4 text-slate-400">
            {account.ip || accountGroupName}
          </div>
        )}
      </div>
    </div>
  );
};

const RestoreSlotPicker = ({
  restoreSlotsOpen,
  setRestoreSlotsOpen,
  restoreSlotModeLabel,
  selectedRestoreSlotKeys,
  setSelectedRestoreSlotKeys,
  restoreSlotQueueHint,
  restoreSlotOptions,
  toggleRestoreSlot,
}: {
  restoreSlotsOpen: boolean;
  setRestoreSlotsOpen: Dispatch<SetStateAction<boolean>>;
  restoreSlotModeLabel: string;
  selectedRestoreSlotKeys: string[];
  setSelectedRestoreSlotKeys: Dispatch<SetStateAction<string[]>>;
  restoreSlotQueueHint: string;
  restoreSlotOptions: RestoreSlotOption[];
  toggleRestoreSlot: (slot: RestoreSlotOption) => void;
}) => (
  <div className="rounded-xl border border-slate-200 bg-slate-50">
    <button
      type="button"
      onClick={() => setRestoreSlotsOpen((prev) => !prev)}
      className="flex h-10 w-full items-center justify-between gap-3 px-3 text-left"
    >
      <span className="flex min-w-0 items-center gap-2">
        <Smartphone className="h-4 w-4 shrink-0 text-blue-600" />
        <span className="text-sm font-black text-slate-900">运行位置</span>
        <span className="truncate text-xs font-semibold text-slate-500">{restoreSlotModeLabel}</span>
      </span>
      <ChevronDown className={cn('h-4 w-4 shrink-0 text-slate-400 transition', restoreSlotsOpen && 'rotate-180')} />
    </button>

    <AnimatePresence initial={false}>
      {restoreSlotsOpen && (
        <motion.div
          initial={{ height: 0, opacity: 0 }}
          animate={{ height: 'auto', opacity: 1 }}
          exit={{ height: 0, opacity: 0 }}
          className="overflow-hidden"
        >
          <div className="space-y-3 border-t border-slate-200 px-3 pb-3 pt-3">
            <div className="flex flex-col gap-2 md:flex-row md:items-start md:justify-between">
              <div>
                <div className="text-xs font-black text-slate-800">指定运行位置</div>
                <div className="mt-0.5 text-[11px] font-semibold leading-5 text-slate-500">
                  默认找没有任务的位置；需要固定恢复位置时再手动勾选。
                </div>
              </div>
              {selectedRestoreSlotKeys.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedRestoreSlotKeys([])}
                  className="self-start rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-black text-slate-500 transition hover:border-slate-300 hover:text-slate-800"
                >
                  恢复自动
                </button>
              )}
            </div>

            {restoreSlotQueueHint && (
              <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] font-bold leading-5 text-amber-700">
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{restoreSlotQueueHint}</span>
              </div>
            )}

            {restoreSlotOptions.length ? (
              <div className="grid gap-2 md:grid-cols-2">
                {restoreSlotOptions.map((slot) => {
                  const selected = selectedRestoreSlotKeys.includes(slot.key);
                  return (
                    <button
                      type="button"
                      key={slot.key}
                      onClick={() => toggleRestoreSlot(slot)}
                      className={cn(
                        'grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-lg border px-3 py-2 text-left transition',
                        selected
                          ? 'border-blue-300 bg-white text-blue-800 shadow-sm'
                          : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300',
                      )}
                    >
                      <span className="min-w-0">
                        <span className="block truncate text-xs font-black">{formatRestoreSlotTitle(slot)}</span>
                        <span className="mt-0.5 block truncate text-[10px] font-semibold text-slate-400">
                          {slot.cloudName || '未命名云机'}
                        </span>
                      </span>
                      <span className="max-w-[130px] truncate text-right text-[10px] font-bold text-slate-400">
                        {formatRestoreSlotMeta(slot)}
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="rounded-lg border border-dashed border-slate-200 bg-white px-3 py-5 text-center text-xs font-bold text-slate-400">
                当前没有可用空闲运行位置
              </div>
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  </div>
);

export default function BatchNurture() {
  const [accountSourceMode, setAccountSourceMode] = useState<AccountSourceMode>('existing');
  const [expandedGroups, setExpandedGroups] = useState<string[]>(['ready', 'attention', 'pending']);
  const [accountGroupMode, setAccountGroupMode] = useState<AccountClassificationMode>('status');
  const [selectedAccounts, setSelectedAccounts] = useState<string[]>([]);
  const [bootstrap, setBootstrap] = useState<any>({ accounts: [], recent_batches: [], defaults: {} });
  const [accountsRequested, setAccountsRequested] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadingSlow, setLoadingSlow] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [stoppingBatch, setStoppingBatch] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [statusError, setStatusError] = useState('');
  const [bootstrapError, setBootstrapError] = useState('');
  const [createdBatch, setCreatedBatch] = useState<any | null>(null);
  const [accountQuery, setAccountQuery] = useState('');
  const [accountFilterMode, setAccountFilterMode] = useState<AccountFilterMode>('all');
  const [workflowStep, setWorkflowStep] = useState<WorkflowStep>('dashboard');
  const [commentPreviewItems, setCommentPreviewItems] = useState<CommentPreviewItem[]>([]);
  const [commentPreviewError, setCommentPreviewError] = useState('');
  const [commentPreviewLoading, setCommentPreviewLoading] = useState(false);
  const [commentPreviewGeneratedAt, setCommentPreviewGeneratedAt] = useState('');
  const [commentPreviewConfirmed, setCommentPreviewConfirmed] = useState(false);
  const [newAccountCount, setNewAccountCount] = useState(1);
  const [quickSelectCount, setQuickSelectCount] = useState(5);
  const [selectedRestoreSlotKeys, setSelectedRestoreSlotKeys] = useState<string[]>([]);
  const [restoreSlotsOpen, setRestoreSlotsOpen] = useState(false);
  const [activeBatchId, setActiveBatchId] = useState('');
  const [trackingMode, setTrackingMode] = useState<TrackingMode>('nurture');
  const [batchDetails, setBatchDetails] = useState<any[]>([]);
  const [batchDetailsLoading, setBatchDetailsLoading] = useState(false);
  const [batchAccountSteps, setBatchAccountSteps] = useState<Record<string, any>>({});
  const [expandedBatchAccounts, setExpandedBatchAccounts] = useState<string[]>([]);
  const [batchStepsLoadingAccounts, setBatchStepsLoadingAccounts] = useState<string[]>([]);
  const [activeRegisterBatchId, setActiveRegisterBatchId] = useState('');
  const [registerBatch, setRegisterBatch] = useState<any | null>(null);
  const [registerBatchDetails, setRegisterBatchDetails] = useState<any[]>([]);
  const [registerBatchLoading, setRegisterBatchLoading] = useState(false);
  const loadedNurtureSettings = useMemo(() => loadNurtureSettingsWithSource(), []);
  const savedNurtureSettings = loadedNurtureSettings.hasUserSaved ? loadedNurtureSettings.settings : nurtureSettingsFromApiDefaults({});
  const [mode, setMode] = useState<NurtureExecutionMode>(() => savedNurtureSettings.mode);
  const [targetGroups, setTargetGroups] = useState<TargetGroup[]>(() => [createTargetGroup(1)]);
  const [activeTargetGroupId, setActiveTargetGroupId] = useState('');
  const [targetReferenceDrafts, setTargetReferenceDrafts] = useState<Record<string, TargetReferenceDraft>>({});
  const targetReferenceDraftsRef = useRef<Record<string, TargetReferenceDraft>>({});
  const [targetReferenceLoading, setTargetReferenceLoading] = useState(false);
  const [targetReferenceError, setTargetReferenceError] = useState('');
  const [targetReferenceProgress, setTargetReferenceProgress] = useState<TargetReferenceProgress | null>(null);
  const autoTrackedReferenceKeys = useRef<Set<string>>(new Set());
  const autoHydrateReferenceKeys = useRef<Set<string>>(new Set());
  const autoReferenceAttemptCounts = useRef<Map<string, number>>(new Map());
  const targetTextAutomationKey = useRef('');
  const targetTextAutomationTimer = useRef<number | null>(null);

  useEffect(() => {
    targetReferenceDraftsRef.current = targetReferenceDrafts;
  }, [targetReferenceDrafts]);

  const [accountTargetGroupMap, setAccountTargetGroupMap] = useState<Record<string, string>>({});
  const [accountIpMap, setAccountIpMap] = useState<Record<string, string>>({});
  const [commentMode, setCommentMode] = useState<NurtureCommentMode>(() => savedNurtureSettings.commentMode);
  const [commentStyle, setCommentStyle] = useState(() => savedNurtureSettings.commentStyle);
  const [randomKeywords, setRandomKeywords] = useState(() => savedNurtureSettings.randomKeywords || defaultRandomKeywords);
  const [commentPool, setCommentPool] = useState(() => savedNurtureSettings.commentPool);
  const [concurrent, setConcurrent] = useState(() => savedNurtureSettings.concurrent);
  const [durationMinutes, setDurationMinutes] = useState(() => savedNurtureSettings.durationMinutes);
  const [targetNotesPerUser, setTargetNotesPerUser] = useState(() => savedNurtureSettings.targetNotesPerUser);
  const [maxIterations, setMaxIterations] = useState(() => savedNurtureSettings.maxIterations);
  const [searchMaxScrolls, setSearchMaxScrolls] = useState(() => savedNurtureSettings.searchMaxScrolls);
  const [minDwellSeconds, setMinDwellSeconds] = useState(() => savedNurtureSettings.minDwellSeconds);
  const [maxDwellSeconds, setMaxDwellSeconds] = useState(() => savedNurtureSettings.maxDwellSeconds);
  const [minNoteSwipes, setMinNoteSwipes] = useState(() => savedNurtureSettings.minNoteSwipes);
  const [maxNoteSwipes, setMaxNoteSwipes] = useState(() => savedNurtureSettings.maxNoteSwipes);
  const [iterationGapSeconds, setIterationGapSeconds] = useState(() => savedNurtureSettings.iterationGapSeconds);
  const [homeFeedRatio, setHomeFeedRatio] = useState(() => savedNurtureSettings.homeFeedRatio);
  const [randomSwitchRatio, setRandomSwitchRatio] = useState(() => savedNurtureSettings.randomSwitchRatio);
  const [maxComments, setMaxComments] = useState(() => savedNurtureSettings.maxComments);
  const [likeEnabled, setLikeEnabled] = useState(() => savedNurtureSettings.likeEnabled);
  const [collectEnabled, setCollectEnabled] = useState(() => savedNurtureSettings.collectEnabled);
  const [followEnabled, setFollowEnabled] = useState(() => savedNurtureSettings.followEnabled);
  const [randomizeInteractions, setRandomizeInteractions] = useState(() => savedNurtureSettings.randomizeInteractions);
  const [likeProbability, setLikeProbability] = useState(() => savedNurtureSettings.likeProbability);
  const [collectProbability, setCollectProbability] = useState(() => savedNurtureSettings.collectProbability);
  const [commentProbability, setCommentProbability] = useState(() => savedNurtureSettings.commentProbability);
  const [followProbability, setFollowProbability] = useState(() => savedNurtureSettings.followProbability);
  const [requireLocationSync, setRequireLocationSync] = useState(() => savedNurtureSettings.requireLocationSync);
  const [stopCloudAfterRun, setStopCloudAfterRun] = useState(() => savedNurtureSettings.stopCloudAfterRun);
  const [enablePriorityBloggerWhitelist, setEnablePriorityBloggerWhitelist] = useState(true);
  const [autoRepairDefaultProfileAfterNurture, setAutoRepairDefaultProfileAfterNurture] = useState(true);
  const [priorityBloggerWhitelist, setPriorityBloggerWhitelist] = useState(() => savedNurtureSettings.priorityBloggerWhitelist);
  const [priorityBloggerProfiles, setPriorityBloggerProfiles] = useState<PriorityBloggerProfile[]>([]);
  const [selectedPriorityBloggerKeys, setSelectedPriorityBloggerKeys] = useState<string[]>([]);
  const [priorityBloggerMergeLoading, setPriorityBloggerMergeLoading] = useState(false);
  const [priorityBloggerMergeError, setPriorityBloggerMergeError] = useState('');
  const [dismissedPriorityBloggerSignature, setDismissedPriorityBloggerSignature] = useState('');
  const [mobilePriorityBloggerOpen, setMobilePriorityBloggerOpen] = useState(false);
  const [resolvedTargetBloggerProfiles, setResolvedTargetBloggerProfiles] = useState<PriorityBloggerProfile[]>([]);
  const resolvedTargetBloggerIds = useRef(new Set<string>());
  const resolvingTargetBloggerIds = useRef(new Set<string>());
  const priorityBloggerResolveRequestId = useRef(0);
  const targetMaterialSignatureRef = useRef('');
  const [priorityBloggerResolveLoading, setPriorityBloggerResolveLoading] = useState(false);
  const [priorityBloggerResolveError, setPriorityBloggerResolveError] = useState('');
  const [priorityBloggerResolveRetryToken, setPriorityBloggerResolveRetryToken] = useState(0);

  useEffect(() => {
    setCommentPreviewConfirmed(false);
  }, [commentMode, commentStyle, commentPool]);

  const defaults = bootstrap.defaults || {};

  const applySettingsToState = (nextSettings: NurtureSettings) => {
    setMode(nextSettings.mode);
    setCommentMode(nextSettings.commentMode);
    setCommentStyle(nextSettings.commentStyle);
    setRandomKeywords(nextSettings.randomKeywords || defaultRandomKeywords);
    setCommentPool(nextSettings.commentPool);
    setConcurrent(nextSettings.concurrent);
    setDurationMinutes(nextSettings.durationMinutes);
    setTargetNotesPerUser(nextSettings.targetNotesPerUser);
    setMaxIterations(nextSettings.maxIterations);
    setSearchMaxScrolls(nextSettings.searchMaxScrolls);
    setMinDwellSeconds(nextSettings.minDwellSeconds);
    setMaxDwellSeconds(nextSettings.maxDwellSeconds);
    setMinNoteSwipes(nextSettings.minNoteSwipes);
    setMaxNoteSwipes(nextSettings.maxNoteSwipes);
    setIterationGapSeconds(nextSettings.iterationGapSeconds);
    setHomeFeedRatio(nextSettings.homeFeedRatio);
    setRandomSwitchRatio(nextSettings.randomSwitchRatio);
    setMaxComments(nextSettings.maxComments);
    setLikeEnabled(nextSettings.likeEnabled);
    setCollectEnabled(nextSettings.collectEnabled);
    setFollowEnabled(nextSettings.followEnabled);
    setRandomizeInteractions(nextSettings.randomizeInteractions);
    setLikeProbability(nextSettings.likeProbability);
    setCollectProbability(nextSettings.collectProbability);
    setCommentProbability(nextSettings.commentProbability);
    setFollowProbability(nextSettings.followProbability);
    setRequireLocationSync(nextSettings.requireLocationSync);
    setStopCloudAfterRun(nextSettings.stopCloudAfterRun);
    setPriorityBloggerWhitelist(nextSettings.priorityBloggerWhitelist);
  };

  const applyDefaults = (nextDefaults: any) => {
    if (nextDefaults?.priority_blogger_whitelist !== undefined) {
      setPriorityBloggerWhitelist(priorityBloggerWhitelistToText(nextDefaults.priority_blogger_whitelist));
    }
    if (nextDefaults?.enable_priority_blogger_whitelist !== undefined) {
      setEnablePriorityBloggerWhitelist(nextDefaults.enable_priority_blogger_whitelist !== false);
    }
    if (nextDefaults?.auto_repair_default_profile_after_nurture !== undefined) {
      setAutoRepairDefaultProfileAfterNurture(nextDefaults.auto_repair_default_profile_after_nurture !== false);
    }
    if (loadedNurtureSettings.hasUserSaved) return;
    applySettingsToState(nurtureSettingsFromApiDefaults(nextDefaults));
  };

  const applyNurturePreset = (preset: NurtureQuickPreset) => {
    setStatusError('');
    setMode(preset.mode);
    setCommentMode(preset.commentMode);
    setDurationMinutes(preset.durationMinutes);
    setTargetNotesPerUser(preset.targetNotesPerUser);
    setMaxIterations(preset.maxIterations);
    setSearchMaxScrolls(preset.searchMaxScrolls);
    setMinDwellSeconds(preset.minDwellSeconds);
    setMaxDwellSeconds(preset.maxDwellSeconds);
    setMinNoteSwipes(preset.minNoteSwipes);
    setMaxNoteSwipes(preset.maxNoteSwipes);
    setHomeFeedRatio(preset.homeFeedRatio);
    setRandomSwitchRatio(preset.randomSwitchRatio);
    setMaxComments(preset.maxComments);
    setLikeEnabled(preset.likeEnabled);
    setCollectEnabled(preset.collectEnabled);
    setFollowEnabled(preset.followEnabled);
    setRandomizeInteractions(preset.randomizeInteractions);
    setLikeProbability(preset.likeProbability);
    setCollectProbability(preset.collectProbability);
    setCommentProbability(preset.commentProbability);
    setFollowProbability(preset.followProbability);
    setStatusMessage(`已套用「${preset.title}」，可以继续微调或直接提交`);
  };

  const loadBootstrap = async ({
    silent = false,
    includeAccounts = accountSourceMode === 'existing',
    includeRestoreSlots = accountSourceMode === 'existing',
    includeAccountTargets = true,
    accountLimit = ACCOUNT_POOL_LIMIT,
    timeout = 45000,
    blockAccountPanel,
  }: BootstrapLoadOptions = {}) => {
    const accountPoolRequest = includeAccounts || includeRestoreSlots;
    const shouldBlockAccountPanel = blockAccountPanel ?? (!silent && accountPoolRequest && !safeArray(bootstrap.accounts).length);
    if (silent) setRefreshing(true);
    else if (accountPoolRequest && shouldBlockAccountPanel) {
      setLoading(true);
      setLoadingSlow(false);
    } else if (accountPoolRequest) {
      setRefreshing(true);
    }
    setBootstrapError('');
    const slowTimer = !silent && accountPoolRequest && shouldBlockAccountPanel
      ? window.setTimeout(() => setLoadingSlow(true), 4000)
      : null;

    try {
      const [response, settingsResponse] = await Promise.all([
        fetchNurturingBootstrap({ includeAccounts, includeRestoreSlots, includeAccountTargets, accountLimit, timeout }),
        fetchNurturingSettings().catch(() => null),
      ]);
      const rawData = response.data || { accounts: [], recent_batches: [], defaults: {} };
      const serverWhitelist = settingsResponse?.data?.priority_blogger_whitelist
        ?? rawData?.priority_blogger_whitelist
        ?? rawData?.defaults?.priority_blogger_whitelist;
      const serverProfiles = settingsResponse?.data?.priority_blogger_profiles
        ?? rawData?.priority_blogger_profiles
        ?? rawData?.defaults?.priority_blogger_profiles;
      if (serverWhitelist !== undefined) {
        setPriorityBloggerWhitelist(priorityBloggerWhitelistToText(serverWhitelist));
      }
      if (serverProfiles !== undefined) {
        setPriorityBloggerProfiles(normalizePriorityBloggerProfiles(serverProfiles));
      }
      const nextData = {
        ...rawData,
        defaults: {
          ...(rawData.defaults || {}),
          ...(serverWhitelist !== undefined ? { priority_blogger_whitelist: serverWhitelist } : {}),
        },
      };
      setBootstrap((prev: any) => {
        const previousAccounts = safeArray(prev.accounts);
        const nextAccounts = safeArray(nextData.accounts);
        const keepPreviousAccounts = includeAccounts && (response.source === 'error' || (silent && !nextAccounts.length && previousAccounts.length));
        const previousSlots = safeArray(prev.slot_bindings);
        const nextSlots = safeArray(nextData.slot_bindings);
        const keepPreviousSlots = includeRestoreSlots && (response.source === 'error' || (silent && !nextSlots.length && previousSlots.length));
        return {
          ...prev,
          ...nextData,
          accounts: includeAccounts && !keepPreviousAccounts ? nextAccounts : previousAccounts,
          slot_bindings: includeRestoreSlots && !keepPreviousSlots ? nextSlots : previousSlots,
        };
      });
      const infoMessages = safeArray(nextData.status_messages)
        .map((item: any) => String(item || '').trim())
        .filter((item: string) => !item.startsWith('整机备份去重'))
        .filter(Boolean);
      if (!statusError && infoMessages.length) {
        setStatusMessage(infoMessages[0]);
      } else if (!statusError && accountPoolRequest) {
        setStatusMessage('');
      }
      const availableRestoreKeys = new Set(
        safeArray(nextData.slot_bindings)
          .map((slot) => normalizeRestoreSlotKey(slot))
          .filter(Boolean),
      );
      if (includeRestoreSlots) {
        setSelectedRestoreSlotKeys((prev) => prev.filter((key) => availableRestoreKeys.has(key)));
      }
      if (response.source === 'error') {
        const message = response.message || '养号账号池加载失败';
        const hasUsableAccounts = safeArray(bootstrap.accounts).length > 0 || safeArray(nextData.accounts).length > 0;
        if (silent && hasUsableAccounts) {
          setBootstrapError('');
          setStatusError('');
          setStatusMessage(HYDRATE_DEGRADED_MESSAGE);
        } else {
          setBootstrapError(message);
          setStatusError(message);
        }
      } else {
        setBootstrapError('');
        setStatusError('');
        if (!silent) applyDefaults(nextData.defaults || {});
      }
      if (!activeBatchId && safeArray(nextData.recent_batches).length) {
        setActiveBatchId(String(nextData.recent_batches[0].batch_id || ''));
      }
      return nextData;
    } catch (error) {
      const message = normalizeApiErrorMessage(error, '养号账号池加载失败');
      if (silent && safeArray(bootstrap.accounts).length > 0) {
        setBootstrapError('');
        setStatusError('');
        setStatusMessage(HYDRATE_DEGRADED_MESSAGE);
      } else {
        setBootstrapError(message);
        setStatusError(message);
      }
      return null;
    } finally {
      if (slowTimer) window.clearTimeout(slowTimer);
      if (accountPoolRequest) {
        setLoading(false);
        setLoadingSlow(false);
      }
      setRefreshing(false);
    }
  };

  const loadRecentBatches = async () => {
    try {
      const response = await fetchNurturingBatches({ limit: 12, offset: 0 });
      setBootstrap((prev: any) => ({
        ...prev,
        recent_batches: response?.data || prev.recent_batches || [],
        recent_total: response?.pagination?.total ?? prev.recent_total,
      }));
    } catch {
      // Bootstrap already provides a stable recent list; keep it if refresh fails.
    }
  };

  const mergeNurtureBatchIntoRecent = (batch: any) => {
    if (!batch?.batch_id) return;
    setBootstrap((prev: any) => {
      const previous = safeArray(prev.recent_batches);
      const existing = previous.find((item: any) => item.batch_id === batch.batch_id);
      const merged = existing ? { ...existing, ...batch } : batch;
      return {
        ...prev,
        recent_batches: [merged, ...previous.filter((item: any) => item.batch_id !== batch.batch_id)].slice(0, 12),
      };
    });
  };

  const loadAccountsAndRestoreSlots = (silent = false) => {
    setAccountsRequested(true);
    return loadBootstrap({
      silent,
      includeAccounts: true,
      includeRestoreSlots: true,
      includeAccountTargets: true,
      accountLimit: ACCOUNT_POOL_LIMIT,
      timeout: 60000,
      blockAccountPanel: !silent && !accounts.length,
    });
  };

  const loadAccountsFastThenHydrate = async () => {
    setAccountsRequested(true);
    await loadBootstrap({
      silent: false,
      includeAccounts: true,
      includeRestoreSlots: false,
      includeAccountTargets: false,
      accountLimit: ACCOUNT_POOL_LIMIT,
      timeout: 15000,
      blockAccountPanel: !accounts.length,
    });
    if (accountSourceMode !== 'existing') return;
    void loadBootstrap({
      silent: true,
      includeAccounts: false,
      includeRestoreSlots: true,
      includeAccountTargets: false,
      accountLimit: ACCOUNT_POOL_LIMIT,
      timeout: 12000,
    });
  };

  const loadNurtureBatchSnapshot = async (batchId: string) => {
    if (!batchId) return null;
    try {
      const response = await fetchNurturingBatchStatus(batchId);
      const batch = response?.data || null;
      if (batch?.batch_id) {
        setCreatedBatch((prev) => (prev?.batch_id === batch.batch_id ? { ...prev, ...batch } : prev));
        mergeNurtureBatchIntoRecent(batch);
      }
      return batch;
    } catch (error) {
      setStatusError(normalizeApiErrorMessage(error, '养号批次状态加载失败'));
      return null;
    }
  };

  const loadBatchAccountSteps = async (batchId: string, accountId: string | number, { silent = false } = {}) => {
    const accountKey = String(accountId || '');
    if (!batchId || !accountKey) return null;
    if (!silent) {
      setBatchStepsLoadingAccounts((prev) => (prev.includes(accountKey) ? prev : [...prev, accountKey]));
    }
    try {
      const response = await fetchNurturingBatchSteps(batchId, accountKey);
      const steps = response?.data || null;
      setBatchAccountSteps((prev) => ({ ...prev, [accountKey]: steps }));
      return steps;
    } catch (error) {
      if (!silent) setStatusError(normalizeApiErrorMessage(error, '账号养号动作加载失败'));
      return null;
    } finally {
      if (!silent) {
        setBatchStepsLoadingAccounts((prev) => prev.filter((item) => item !== accountKey));
      }
    }
  };

  const loadBatchDetails = async (batchId: string, { silent = false } = {}) => {
    if (!batchId) {
      setBatchDetails([]);
      return;
    }
    if (!silent) setBatchDetailsLoading(true);
    try {
      const response = await fetchNurturingBatchDetails(batchId);
      const details = safeArray(response?.data);
      setBatchDetails(details);
      const stepAccountIds = Array.from(new Set(
        details
          .filter((item: any) => isActiveStatus(item?.status) || expandedBatchAccounts.includes(String(item?.account_id || '')))
          .map((item: any) => String(item?.account_id || ''))
          .filter(Boolean),
      ));
      if (stepAccountIds.length) {
        await Promise.all(stepAccountIds.map((accountId) => loadBatchAccountSteps(batchId, accountId, { silent: true })));
      }
    } catch (error) {
      setStatusError(normalizeApiErrorMessage(error, '养号批次详情加载失败'));
      setBatchDetails([]);
    } finally {
      setBatchDetailsLoading(false);
    }
  };

  const loadRegisterBatchProgress = async (batchId: string, { silent = false } = {}) => {
    if (!batchId) {
      setRegisterBatch(null);
      setRegisterBatchDetails([]);
      return;
    }
    if (!silent) setRegisterBatchLoading(true);
    try {
      const [taskResponse, detailsResponse] = await Promise.all([
        fetchRegisterBatch(batchId),
        fetchRegisterBatchDetails(batchId),
      ]);
      setRegisterBatch(taskResponse?.data || null);
      setRegisterBatchDetails(safeArray(detailsResponse?.data));
    } catch (error) {
      setStatusError(normalizeApiErrorMessage(error, '新号注册后养号进度加载失败'));
    } finally {
      setRegisterBatchLoading(false);
    }
  };

  useEffect(() => {
    void loadBootstrap({ includeAccounts: false, includeRestoreSlots: false });
  }, []);

  useEffect(() => () => {
    if (targetTextAutomationTimer.current) {
      window.clearTimeout(targetTextAutomationTimer.current);
    }
  }, []);

  useEffect(() => {
    if (accountSourceMode !== 'existing') {
      setSelectedAccounts([]);
      setAccountTargetGroupMap({});
      setAccountIpMap({});
      setSelectedRestoreSlotKeys([]);
      setBootstrapError('');
      setLoading(false);
      return;
    }
    if (!accountsRequested && !safeArray(bootstrap.accounts).length && !loading) {
      void loadAccountsFastThenHydrate();
    }
  }, [accountSourceMode, accountsRequested, bootstrap.accounts, loading]);

  useEffect(() => {
    if (!activeBatchId) {
      setBatchDetails([]);
      setBatchAccountSteps({});
      setExpandedBatchAccounts([]);
      return;
    }
    setBatchAccountSteps({});
    setExpandedBatchAccounts([]);
    void loadNurtureBatchSnapshot(activeBatchId);
    void loadBatchDetails(activeBatchId);
  }, [activeBatchId]);

  useEffect(() => {
    const activeBatch = safeArray(bootstrap.recent_batches).find((item: any) => item.batch_id === activeBatchId);
    const fallbackBatch = createdBatch?.batch_id === activeBatchId ? createdBatch : null;
    const trackedBatch = activeBatch || fallbackBatch;
    if (!trackedBatch || !isActiveStatus(trackedBatch.status)) {
      return undefined;
    }
    const timer = window.setInterval(() => {
      void loadNurtureBatchSnapshot(activeBatchId);
      void loadBatchDetails(activeBatchId, { silent: true });
    }, 4000);
    return () => window.clearInterval(timer);
  }, [activeBatchId, bootstrap.recent_batches, createdBatch]);

  useEffect(() => {
    void loadRegisterBatchProgress(activeRegisterBatchId);
  }, [activeRegisterBatchId]);

  useEffect(() => {
    if (!activeRegisterBatchId || !isActiveStatus(registerBatch?.status)) {
      return undefined;
    }
    const timer = window.setInterval(() => {
      void loadRegisterBatchProgress(activeRegisterBatchId, { silent: true });
    }, 8000);
    return () => window.clearInterval(timer);
  }, [activeRegisterBatchId, registerBatch?.status]);

	  const accounts = useMemo<AccountRow[]>(() => safeArray(bootstrap.accounts).map((account: any) => {
	    const slot = account.current_slot_index ?? account.slot_index ?? '';
	    const region = String(account.proxy_region || '').trim();
	    const city = String(account.proxy_city || '').trim();
	    const registeredAt = account.register_date || account.created_at || '';
	    const restoreBackupAt = account.restore_backup_at || '';
	    const fullMachineBackupAt = account.full_machine_backup_at || '';
	    const phone = String(account.phone || account.sms_phone || '').trim();
    const xhsUserId = String(account.xhs_user_id || '').trim();
    const notesCount = Number(account.notes_count || 0);
    const publishedCount = Number(account.published_note_count || 0);
    const displayName = resolveReadableAccountName(account);
    const identityLabel = xhsUserId || phone || `ID ${account.id}`;
    const avatar = toXhsImageProxyUrl(toAssetUrl(account.avatar_url || account.avatar_local_path)) || buildBrandAvatar(displayName.slice(0, 2) || '账号');
    const ipOptions = collectAccountIpOptions(account);
    const ip = normalizeIpText(account.current_ip || account.current_runtime_ip || ipOptions[0]?.value);
    const ipHistory = ipOptions.filter((option) => option.source === 'history').map((option) => option.value);
    return {
      id: String(account.id),
      numericId: Number(account.id),
      name: displayName,
      avatar,
      phone,
      xhsUserId,
      identityLabel,
      device: account.current_device_name || account.current_cloud_name || `账号 ${account.id}`,
      slot: slot === '' || slot === null || slot === undefined ? '--' : String(slot),
      region: region || '未标记',
      city,
      referenceProxyRegion: String(account.reference_proxy_region || account.proxy_region || '').trim(),
      referenceProxyCity: String(account.reference_proxy_city || account.proxy_city || '').trim(),
      ip,
      ipHistory,
      ipOptions,
      registeredAt,
      registeredLabel: registeredAt ? formatDateTime(registeredAt, 'YYYY-MM-DD') : '未记录',
      notesCount,
      publishedCount,
      hasPublishedNote: Boolean(account.has_published_note) || notesCount > 0 || publishedCount > 0,
	      restoreRequired: Boolean(account.nurture_restore_required),
	      restoreReady: Boolean(account.nurture_restore_ready),
	      restoreBackupName: String(account.restore_backup_name || '').trim(),
	      restoreBackupAt,
	      restoreBackupLabel: restoreBackupAt ? formatDateTime(restoreBackupAt, 'MM-DD HH:mm') : '',
	      restoreMatchReason: String(account.restore_backup_match_reason || '').trim(),
	      fullMachineBackupCount: Number(account.full_machine_backup_count || 0),
	      fullMachineBackupName: String(account.full_machine_backup_name || '').trim(),
	      fullMachineBackupAt,
	      fullMachineBackupLabel: fullMachineBackupAt ? formatDateTime(fullMachineBackupAt, 'MM-DD HH:mm') : '',
	      fullMachineBackupMatchReason: String(account.full_machine_backup_match_reason || '').trim(),
	      runnable: Boolean(account.nurture_runnable),
      targetPending: Boolean(account.nurture_target_pending),
      blockedReason: account.nurture_blocked_reason || '',
      warnings: safeArray(account.nurture_warning_reasons).map((item: any) => String(item || '').trim()).filter(Boolean),
      warningCount: Number(account.nurture_warning_count || 0),
      tags: normalizeAccountTags(account.tags),
    };
  }), [bootstrap.accounts]);

  const accountGroups = useMemo<AccountGroup[]>(() => {
    const normalizedQuery = accountQuery.trim().toLowerCase();
    const selectedIdSet = new Set<string>(selectedAccounts);
    const filtered = accounts.filter((account) => {
      if (!accountMatchesFilter(account, accountFilterMode, selectedIdSet)) return false;
      if (!normalizedQuery) return true;
      return [
        account.name,
        account.identityLabel,
        account.phone,
        account.xhsUserId,
        account.device,
        account.slot,
        account.region,
        account.city,
        account.ip,
        account.ipHistory.join(' '),
	        account.registeredLabel,
	        account.blockedReason,
	        account.fullMachineBackupName,
	        account.fullMachineBackupMatchReason,
	        account.tags.join(' '),
      ]
        .join(' ')
        .toLowerCase()
        .includes(normalizedQuery);
    });
    if (accountGroupMode === 'registered') {
      return buildRegistrationTimeGroups(filtered).map((group) => ({
        id: `registered:${group.id}`,
        title: group.name,
        subtitle: `${group.count} 个账号 · ${group.description || '按注册日期分组'}`,
        accounts: filtered.filter((account) => getRegistrationTimeGroupId(account) === group.id),
      })).filter((group) => group.accounts.length);
    }
    if (accountGroupMode === 'custom') {
      const customGroups = buildCustomTagGroups(filtered).map((group) => ({
        id: `custom:${group.id}`,
        title: group.name,
        subtitle: `${group.count} 个账号 · 全局自定义分类`,
        accounts: filtered.filter((account) => account.tags.includes(group.name)),
      }));
      const untagged = filtered.filter((account) => !account.tags.length);
      return [
        ...customGroups,
        ...(untagged.length ? [{ id: 'custom:untagged', title: '未分类账号', subtitle: `${untagged.length} 个账号 · 可到账号资产页加入分类`, accounts: untagged }] : []),
      ];
    }
    const fullMachine = filtered.filter(isFullMachineOnlyAccount);
    const normalFiltered = filtered.filter((account) => !isFullMachineOnlyAccount(account));
    const pending = normalFiltered.filter((account) => account.targetPending);
    const ready = normalFiltered.filter((account) => !account.targetPending && account.runnable && account.warningCount === 0);
    const attention = normalFiltered.filter((account) => !account.targetPending && account.runnable && account.warningCount > 0);
    const blocked = normalFiltered.filter((account) => !account.targetPending && !account.runnable);
    return [
      { id: 'ready', title: `推荐使用`, subtitle: `${ready.length} 个账号 · 运行信息可用`, accounts: ready },
      { id: 'attention', title: `可用但有提醒`, subtitle: `${attention.length} 个账号 · 需确认提醒`, accounts: attention },
      { id: 'pending', title: '待提交复核', subtitle: `${pending.length} 个账号 · ${summarizePendingAccounts(pending)}`, accounts: pending },
      {
        id: 'full-machine',
        title: '整机备份',
        subtitle: `${fullMachine.length} 个账号 · 需要走整机恢复，不和应用号档混跑`,
        accounts: fullMachine,
      },
      {
        id: 'blocked',
        title: `不可用于养号`,
        subtitle: blocked.length ? `${blocked.length} 个账号 · ${summarizeAccountBlockReasons(blocked)}` : `${blocked.length} 个账号`,
        accounts: blocked,
      },
    ].filter((group) => group.accounts.length);
  }, [accounts, accountQuery, accountGroupMode, accountFilterMode, selectedAccounts]);

  const selectedAccountRows = useMemo(
    () => accounts.filter((account) => selectedAccounts.includes(account.id) && isSelectableAccount(account)),
    [accounts, selectedAccounts],
  );

  useEffect(() => {
    if (!targetGroups.length) return;
    const hasActiveGroup = targetGroups.some((group) => group.id === activeTargetGroupId);
    if (!activeTargetGroupId || !hasActiveGroup) {
      setActiveTargetGroupId(targetGroups[0].id);
    }
  }, [activeTargetGroupId, targetGroups]);

  useEffect(() => {
    if (!selectedAccounts.length) {
      setAccountTargetGroupMap({});
      setAccountIpMap({});
      return;
    }
    const validGroupIds = new Set(targetGroups.map((group) => group.id));
    const selectedIdSet = new Set(selectedAccounts);
    setAccountTargetGroupMap((prev) => {
      const next: Record<string, string> = {};
      Object.keys(prev).forEach((accountId) => {
        const groupId = prev[accountId];
        if (selectedIdSet.has(accountId) && validGroupIds.has(groupId)) {
          next[accountId] = groupId;
        }
      });
      return next;
    });
  }, [selectedAccounts, targetGroups]);

  useEffect(() => {
    if (!selectedAccounts.length) return;
    const selectedIdSet = new Set(selectedAccounts);
    const accountById = new Map<string, AccountRow>(accounts.map((account) => [account.id, account]));
    setAccountIpMap((prev) => {
      const next: Record<string, string> = {};
      Object.keys(prev).forEach((accountId) => {
        if (!selectedIdSet.has(accountId)) return;
        const account = accountById.get(accountId);
        if (!account) return;
        const selectedIp = normalizeIpText(prev[accountId]);
        if (!selectedIp) return;
        const validIps = new Set(account.ipOptions.map((option) => normalizeIpText(option.value)).filter(Boolean));
        if (validIps.has(selectedIp)) next[accountId] = selectedIp;
      });
      return next;
    });
  }, [accounts, selectedAccounts]);

  useEffect(() => {
    if (!selectedAccounts.length || loading) return;
    const validAccountIds = new Set(accounts.filter(isSelectableAccount).map((account) => account.id));
    setSelectedAccounts((prev) => prev.filter((id) => validAccountIds.has(id)));
  }, [accounts, loading, selectedAccounts.length]);

  const primaryTargetGroupId = targetGroups[0]?.id || '';
  const activeTargetGroup = targetGroups.find((group) => group.id === activeTargetGroupId) || targetGroups[0] || createTargetGroup(1);
  const resolveAccountTargetGroupId = (accountId: string) => (
    targetGroups.some((group) => group.id === accountTargetGroupMap[accountId])
      ? accountTargetGroupMap[accountId]
      : primaryTargetGroupId
  );

  const updateTargetGroup = (groupId: string, patch: Partial<TargetGroup>) => {
    setCommentPreviewConfirmed(false);
    setTargetGroups((prev) => prev.map((group) => (group.id === groupId ? { ...group, ...patch } : group)));
  };

  const seedReferenceDraftsFromPaste = (text: string) => {
    const previews = parsePastedNotePreviews(text);
    if (!previews.length) return;
    const next = { ...targetReferenceDraftsRef.current };
    previews.forEach((preview) => {
      const current = getTargetReferenceDraft(next, preview.url);
      const parsedDraft = buildPastedReferenceDraft(preview, activeTargetGroup.name || '常规追踪');
      Object.assign(next, upsertTargetReferenceDraft(next, preview.url, current
        ? {
            ...parsedDraft,
            ...current,
            title: current.title || parsedDraft.title,
            authorName: current.authorName || parsedDraft.authorName,
          }
        : parsedDraft));
    });
    targetReferenceDraftsRef.current = next;
    setTargetReferenceDrafts(next);
  };

  const autoTrackTargetReferences = (groups: AutoTrackReferenceGroup[]) => {
    const pending = groups.flatMap((group) => safeArray(group.urls).map((url: string) => ({
      url,
      category: group.category || activeTargetGroup.name || '常规追踪',
    }))).filter((item) => item.url);
    const uniquePending = pending.filter((item, index) => (
      pending.findIndex((candidate) => normalizeTargetNoteUrl(candidate.url).toLowerCase() === normalizeTargetNoteUrl(item.url).toLowerCase()) === index
    ));
    const queue = uniquePending.filter((item) => {
      const key = normalizeTargetNoteUrl(item.url).toLowerCase();
      if (!key || autoTrackedReferenceKeys.current.has(key)) return false;
      autoTrackedReferenceKeys.current.add(key);
      autoReferenceAttemptCounts.current.set(key, (autoReferenceAttemptCounts.current.get(key) || 0) + 1);
      return true;
    });
    if (!queue.length) return;

    setCommentPreviewConfirmed(false);
    setTargetReferenceError('');
    setTargetReferenceLoading(true);
    void (async () => {
      let savedCount = 0;
      let failedCount = 0;
      try {
        for (const [index, item] of queue.entries()) {
          const itemKey = normalizeTargetNoteUrl(item.url).toLowerCase();
          try {
          const existingDraft = getTargetReferenceDraft(targetReferenceDraftsRef.current, item.url);
          setTargetReferenceProgress({
            current: index + 1,
            total: queue.length,
            label: '正在入库发布追踪',
          });
          const response = await previewManualPublishTrackingRecord({
            target_type: 'note',
            target: item.url,
            category: item.category,
            note: existingDraft?.bodyText || '',
            title: existingDraft?.title || '',
            comment_style: commentStyle,
            max_comments: Math.max(1, Math.min(effectiveMaxComments || 3, 8)),
            generate_comments: commentMode === 'ai_from_note',
            refresh_comments: commentMode === 'ai_from_note',
          });
          let draft = mergeTargetReferenceDraft(
            getTargetReferenceDraft(targetReferenceDraftsRef.current, item.url),
            normalizeTargetReferenceDraft(item.url, response?.data, item.category),
          );
          if (commentMode === 'ai_from_note' && !splitCommentLines(draft.commentsText).length && (draft.title || draft.bodyText)) {
            try {
              const commentResponse = await previewNurturingComments({
                target_note_urls: [draft.url || item.url],
                target_notes_text: activeTargetGroup.noteText || '',
                target_note_specs: [
                  {
                    source_url: draft.url || item.url,
                    note_url: draft.url || item.url,
                    note_id: extractNoteId(draft.url || item.url),
                    title: draft.title || '',
                    author_name: draft.authorName || '',
                    author_id: draft.authorId || '',
                    author_avatar_url: draft.authorAvatarUrl || '',
                    author_red_id: draft.authorRedId || '',
                    body_text: draft.bodyText || '',
                    fetch_status: draft.fetchStatus || '',
                    fetch_error: draft.fetchError || '',
                    cover_image_url: draft.snapshot?.cover_image_url || '',
                    image_urls: safeArray(draft.snapshot?.image_urls),
                    published_at: draft.snapshot?.published_at || draft.snapshot?.source_meta?.published_at || '',
                    comment_preview: getDraftCommentPreview(draft),
                    source_meta: {
                      ...(draft.snapshot?.source_meta || {}),
                      comment_preview: getDraftCommentPreview(draft),
                      title_source: 'pasted_share_text',
                    },
                  },
                ],
                comment_generation_mode: 'ai_from_note',
                comment_style: commentStyle,
                comment_pool: [],
                max_comments: Math.max(1, Math.min(effectiveMaxComments || 3, 3)),
              });
              const commentItem = safeArray(commentResponse?.data?.items)[0] || {};
              const generatedComments = safeArray(commentItem?.comments).map((comment) => String(comment || '').trim()).filter(Boolean);
              draft = {
                ...draft,
                commentsText: generatedComments.join('\n'),
                commentStatus: String(commentItem?.provider_status || '').trim(),
                commentSource: String(commentItem?.source || '').trim(),
              };
            } catch (error) {
              draft = {
                ...draft,
                commentStatus: normalizeApiErrorMessage(error, '评论预览生成失败'),
                commentSource: 'comment_preview_error',
              };
            }
          }
          const previewComments = splitCommentLines(draft.commentsText);
          setCommentPreviewItems((prev) => {
            const nextItem: CommentPreviewItem = {
              draft_url: item.url,
              note_url: draft.url || item.url,
              display_label: draft.title,
              title: draft.title,
              author_name: draft.authorName,
              fetch_status: draft.fetchStatus,
              fetch_error: draft.fetchError,
              provider_status: response?.data?.comment_source?.provider_status,
              source: response?.data?.comment_source?.source,
              comments: previewComments,
            };
            const key = normalizeTargetNoteUrl(item.url).toLowerCase();
            const withoutCurrent = prev.filter((preview) => normalizeTargetNoteUrl(preview.draft_url || preview.note_url || '').toLowerCase() !== key);
            return [...withoutCurrent, nextItem];
          });
          if (previewComments.length) {
            setCommentPreviewGeneratedAt(formatDateTime(new Date().toISOString(), 'HH:mm:ss'));
          }
          setTargetReferenceDrafts((prev) => {
            const mergedDraft = mergeTargetReferenceDraft(getTargetReferenceDraft(prev, item.url), draft);
            const next = {
              ...upsertTargetReferenceDraft(prev, item.url, { ...mergedDraft, saving: true }),
            };
            targetReferenceDraftsRef.current = next;
            return next;
          });
          const latestDraft = getTargetReferenceDraft(targetReferenceDraftsRef.current, item.url);
          await createManualPublishTrackingRecord({
            target_type: 'note',
            target: draft.url || item.url,
            category: draft.category || item.category,
            note: draft.operatorNote,
            title: draft.title,
            ai_comments: splitCommentLines(latestDraft?.commentsText || draft.commentsText),
            note_snapshot: draft.snapshot,
            generate_comments: false,
          });
          const draftExtractionFailed = ['failed', 'timeout', 'placeholder'].includes(String(draft.fetchStatus || '').toLowerCase())
            || Boolean(draft.fetchError && !draft.authorName && !draft.authorId);
          if (draftExtractionFailed) failedCount += 1;
          else savedCount += 1;
          if (referenceDraftNeedsAutoHydration(draft) || referenceDraftHasPendingSnapshot(draft)) {
            autoTrackedReferenceKeys.current.delete(normalizeTargetNoteUrl(item.url).toLowerCase());
            autoHydrateReferenceKeys.current.delete(normalizeTargetNoteUrl(item.url).toLowerCase());
          }
          setTargetReferenceDrafts((prev) => {
            const mergedDraft = mergeTargetReferenceDraft(getTargetReferenceDraft(prev, item.url), draft);
            const next = {
              ...upsertTargetReferenceDraft(prev, item.url, { ...mergedDraft, saved: true, saving: false }),
            };
            targetReferenceDraftsRef.current = next;
            return next;
          });
          } catch (error) {
            failedCount += 1;
            const message = normalizeApiErrorMessage(error, '该笔记自动提取失败');
            setTargetReferenceDrafts((prev) => {
              const current = getTargetReferenceDraft(prev, item.url) || buildPastedReferenceDraft({
                url: item.url,
                title: extractNoteId(item.url) || '目标笔记',
                authorName: '',
              }, item.category);
              const next = upsertTargetReferenceDraft(prev, item.url, {
                ...current,
                fetchStatus: 'failed',
                fetchError: message,
                saving: false,
              });
              targetReferenceDraftsRef.current = next;
              return next;
            });
            autoTrackedReferenceKeys.current.delete(itemKey);
            autoHydrateReferenceKeys.current.delete(itemKey);
          }
        }
        setStatusError('');
        setTargetReferenceError(failedCount ? `${failedCount} 条笔记提取失败，其余笔记已继续处理` : '');
        setStatusMessage(`笔记提取完成：成功 ${savedCount} 条，失败 ${failedCount} 条`);
      } catch (error) {
        queue.forEach((item) => autoTrackedReferenceKeys.current.delete(normalizeTargetNoteUrl(item.url).toLowerCase()));
        queue.forEach((item) => autoHydrateReferenceKeys.current.delete(normalizeTargetNoteUrl(item.url).toLowerCase()));
        setTargetReferenceError(normalizeApiErrorMessage(error, '自动保存到发布追踪失败'));
      } finally {
        setTargetReferenceLoading(false);
        setTargetReferenceProgress(null);
      }
    })();
  };

  const addTargetGroup = () => {
    if (targetGroups.length >= MAX_TARGET_GROUPS) {
      setStatusMessage('');
      setStatusError(`最多保留 ${MAX_TARGET_GROUPS} 个任务包，方便查看和分配`);
      return;
    }
    const nextGroup = createTargetGroup(targetGroups.length + 1);
    setStatusError('');
    setTargetGroups((prev) => [...prev, nextGroup]);
    setActiveTargetGroupId(nextGroup.id);
  };

  const removeTargetGroup = (groupId: string) => {
    if (targetGroups.length <= 1) {
      setStatusError('至少保留一个任务包');
      return;
    }
    const nextGroups = targetGroups.filter((group) => group.id !== groupId);
    setTargetGroups(nextGroups);
    setAccountTargetGroupMap((prev) => {
      const next: Record<string, string> = {};
      Object.keys(prev).forEach((accountId) => {
        const assignedGroupId = prev[accountId];
        if (assignedGroupId !== groupId) next[accountId] = assignedGroupId;
      });
      return next;
    });
    if (activeTargetGroupId === groupId) {
      setActiveTargetGroupId(nextGroups[0]?.id || '');
    }
  };

  const assignSelectedAccountsToGroup = (groupId: string) => {
    if (!selectedAccountRows.length) {
      setStatusMessage('');
      setStatusError('请先选择需要分配的账号');
      return;
    }
    setStatusError('');
    setAccountTargetGroupMap((prev) => {
      const next = { ...prev };
      selectedAccountRows.forEach((account) => {
        next[account.id] = groupId;
      });
      return next;
    });
    setActiveTargetGroupId(groupId);
  };

  const selectedSummary = useMemo(() => {
    const warningCount = selectedAccountRows.filter((account) => account.warningCount > 0).length;
    return {
      total: selectedAccountRows.length,
      warnings: warningCount,
      pendingCount: selectedAccountRows.filter((account) => account.targetPending).length,
      slots: uniqueCount(selectedAccountRows.map((account) => account.restoreRequired ? '' : (account.slot === '--' ? '' : account.slot))),
      restoreCount: selectedAccountRows.filter((account) => account.restoreRequired).length,
      regions: uniqueCount(selectedAccountRows.map((account) => account.region === '未标记' ? '' : account.region)),
    };
  }, [selectedAccountRows]);

  const targetGroupSummaries = useMemo<TargetGroupSummary[]>(() => targetGroups.map((group) => {
    const notes = parseTargetNotes(group.noteText);
    const referenceDrafts = notes
      .map((note) => getTargetReferenceDraft(targetReferenceDrafts, note.url))
      .filter(Boolean);
    const keywords = splitList(group.keywordText);
    const keywordCount = uniqueCount(keywords);
    const effectiveMode = effectiveTargetGroupMode(group.mode, mode);
    const isHomeFeedGroup = effectiveMode === 'homefeed';
    const assignedAccounts = accountSourceMode === 'new' ? [] : selectedAccountRows;
    const keywordLabel = isHomeFeedGroup
      ? '不搜索'
      : keywordCount
        ? keywords.length >= notes.length
          ? `${keywordCount} 个搜索词`
          : `${keywordCount} 个词，复用末尾`
        : notes.length
          ? '可自动补关键词'
          : '可选关键词';
    return {
      group,
      notes,
      referenceDrafts,
      keywords,
      effectiveMode,
      isHomeFeedGroup,
      assignedAccounts,
      targetNoteCount: notes.length,
      searchKeywordCount: keywordCount,
      keywordReady: isHomeFeedGroup || notes.length > 0 || Boolean(keywords[0]),
      planReady: isHomeFeedGroup || notes.length > 0,
      ready: isHomeFeedGroup || notes.length > 0,
      keywordLabel,
      mappings: notes.map((note, index) => ({
        note,
        referenceDraft: getTargetReferenceDraft(targetReferenceDrafts, note.url),
        index,
        keyword: keywords[index] || keywords[keywords.length - 1] || '',
        reused: Boolean(keywords.length && index >= keywords.length),
      })),
    };
  }), [mode, selectedAccountRows, targetGroups, accountTargetGroupMap, accountSourceMode, targetReferenceDrafts]);

  const detectedTargetBloggers = useMemo<PriorityBloggerProfile[]>(() => {
    const candidates: PriorityBloggerProfile[] = [];
    const byKey = new Map<string, PriorityBloggerProfile>();
    targetGroupSummaries.forEach((summary) => {
      summary.mappings.forEach((item) => {
        const draft = item.referenceDraft;
        if (!draft) return;
        const profile = normalizePriorityBloggerProfile({
          nickname: draft.authorName,
          user_id: draft.authorId,
          red_id: draft.authorRedId,
          avatar_url: draft.authorAvatarUrl,
          source_note_ids: [draft.snapshot?.source_note_id || item.note.noteId || extractNoteId(item.note.url)].filter(Boolean),
          source_note_count: 1,
        });
        if (!profile.nickname && !profile.user_id && !profile.red_id) return;
        candidates.push(profile);
      });
    });
    const mergeProfile = (key: string, profile: PriorityBloggerProfile) => {
      const current = byKey.get(key);
      if (!current) {
        byKey.set(key, profile);
        return;
      }
      const sourceNoteIds = Array.from(new Set([...current.source_note_ids, ...profile.source_note_ids]));
      byKey.set(key, {
        ...current,
        nickname: profile.nickname || current.nickname,
        user_id: profile.user_id || current.user_id,
        red_id: profile.red_id || current.red_id,
        avatar_url: profile.avatar_url || current.avatar_url,
        source_note_ids: sourceNoteIds,
        source_note_count: sourceNoteIds.length || current.source_note_count + 1,
      });
    };
    candidates.filter((profile) => profile.user_id || profile.red_id).forEach((profile) => {
      mergeProfile(profile.identity_key, profile);
    });
    candidates.filter((profile) => !profile.user_id && !profile.red_id).forEach((profile) => {
      const nickname = profile.nickname.toLowerCase();
      const identifiedMatches = Array.from(byKey.entries()).filter(([, item]) => (
        (item.user_id || item.red_id) && item.nickname.toLowerCase() === nickname
      ));
      mergeProfile(identifiedMatches.length === 1 ? identifiedMatches[0][0] : profile.identity_key, profile);
    });
    return Array.from(byKey.values());
  }, [targetGroupSummaries]);

  const currentTargetBloggers = useMemo<PriorityBloggerProfile[]>(() => {
    const enriched = detectedTargetBloggers.map((profile) => {
      const resolved = resolvedTargetBloggerProfiles.find((item) => (
        profile.user_id && item.user_id && profile.user_id.toLowerCase() === item.user_id.toLowerCase()
      ));
      const stored = priorityBloggerProfiles.find((item) => (
        item.identity_key === profile.identity_key
        || Boolean(profile.user_id && item.user_id && profile.user_id.toLowerCase() === item.user_id.toLowerCase())
        || Boolean(profile.red_id && item.red_id && profile.red_id.toLowerCase() === item.red_id.toLowerCase())
      ));
      return normalizePriorityBloggerProfile({
        ...profile,
        nickname: resolved?.nickname || stored?.nickname || profile.nickname,
        red_id: resolved?.red_id || stored?.red_id || profile.red_id,
        avatar_url: resolved?.avatar_url || stored?.avatar_url || profile.avatar_url,
        source_note_ids: profile.source_note_ids,
        source_note_count: profile.source_note_count,
      });
    });
    const aggregated: PriorityBloggerProfile[] = [];
    enriched.forEach((profile) => {
      let matchIndex = profile.user_id
        ? aggregated.findIndex((item) => item.user_id && item.user_id.toLowerCase() === profile.user_id.toLowerCase())
        : -1;
      if (matchIndex < 0 && profile.red_id) {
        matchIndex = aggregated.findIndex((item) => item.red_id && item.red_id.toLowerCase() === profile.red_id.toLowerCase());
      }
      if (matchIndex < 0 && !profile.user_id && !profile.red_id && profile.nickname) {
        const nameMatches = aggregated
          .map((item, index) => ({ item, index }))
          .filter(({ item }) => item.nickname.toLowerCase() === profile.nickname.toLowerCase());
        if (nameMatches.length === 1) matchIndex = nameMatches[0].index;
      }
      if (matchIndex < 0) {
        aggregated.push(profile);
        return;
      }
      const current = aggregated[matchIndex];
      const sourceNoteIds = Array.from(new Set([...current.source_note_ids, ...profile.source_note_ids]));
      aggregated[matchIndex] = normalizePriorityBloggerProfile({
        ...current,
        nickname: profile.nickname || current.nickname,
        user_id: current.user_id || profile.user_id,
        red_id: current.red_id || profile.red_id,
        avatar_url: profile.avatar_url || current.avatar_url,
        identity_key: '',
        source_note_ids: sourceNoteIds,
        source_note_count: Math.max(current.source_note_count, profile.source_note_count, sourceNoteIds.length),
      });
    });
    return aggregated;
  }, [detectedTargetBloggers, priorityBloggerProfiles, resolvedTargetBloggerProfiles]);

  const priorityBloggerEntries = useMemo(
    () => splitPriorityBloggerWhitelist(priorityBloggerWhitelist),
    [priorityBloggerWhitelist],
  );
  const isPriorityBloggerWhitelisted = (profile: PriorityBloggerProfile) => (
    priorityBloggerEntries.some((entry) => priorityBloggerProfileMatchesEntry(profile, entry))
    || priorityBloggerProfiles.some((item) => (
      item.identity_key === profile.identity_key
      || Boolean(item.user_id && profile.user_id && item.user_id.toLowerCase() === profile.user_id.toLowerCase())
      || Boolean(item.red_id && profile.red_id && item.red_id.toLowerCase() === profile.red_id.toLowerCase())
    ))
  );
  const newTargetBloggers = currentTargetBloggers.filter((profile) => !isPriorityBloggerWhitelisted(profile));
  const unresolvedTargetBloggerCount = currentTargetBloggers.filter((profile) => profile.user_id && !profile.red_id).length;
  const targetMaterialSignature = targetGroupSummaries.map((summary) => (
    `${summary.group.id}:${summary.notes.map((note) => normalizeTargetNoteUrl(note.url).toLowerCase()).sort().join(',')}`
  )).sort().join('|');
  targetMaterialSignatureRef.current = targetMaterialSignature;
  const targetBloggerSignature = `${targetMaterialSignature}::${currentTargetBloggers.map((profile) => profile.identity_key).sort().join('|')}`;
  const targetReferenceProcessedCount = targetGroupSummaries.reduce((total, summary) => total + summary.mappings.filter((item) => {
    const draft = item.referenceDraft;
    return Boolean(draft && (draft.fetchStatus || draft.fetchError || Object.keys(draft.snapshot || {}).length));
  }).length, 0);
  const targetReferenceTotalCount = targetGroupSummaries.reduce((total, summary) => total + summary.targetNoteCount, 0);
  const targetReferenceFailedCount = targetGroupSummaries.reduce((total, summary) => total + summary.mappings.filter((item) => (
    ['failed', 'timeout', 'placeholder'].includes(String(item.referenceDraft?.fetchStatus || '').toLowerCase())
    || Boolean(item.referenceDraft?.fetchError && !item.referenceDraft?.authorName && !item.referenceDraft?.authorId)
  )).length, 0);
  const targetReferenceSucceededCount = Math.max(0, targetReferenceProcessedCount - targetReferenceFailedCount);
  const priorityBloggerReviewReady = !targetReferenceLoading
    && targetReferenceTotalCount > 0
    && targetReferenceProcessedCount >= targetReferenceTotalCount;
  const priorityBloggerConfirmationReady = priorityBloggerReviewReady
    && !priorityBloggerResolveLoading
    && (unresolvedTargetBloggerCount === 0 || Boolean(priorityBloggerResolveError));
  const visiblePriorityBloggerProfiles = useMemo(() => priorityBloggerEntries.map((entry) => {
    const matched = priorityBloggerProfiles.find((profile) => priorityBloggerProfileMatchesEntry(profile, entry));
    if (matched) return matched;
    const [nickname = '', redId = ''] = entry.split('|').map((part) => part.trim());
    return normalizePriorityBloggerProfile({ nickname, red_id: redId });
  }), [priorityBloggerEntries, priorityBloggerProfiles]);

  useEffect(() => {
    if (targetReferenceTotalCount > 0) return;
    setDismissedPriorityBloggerSignature('');
    setSelectedPriorityBloggerKeys([]);
    setPriorityBloggerResolveError('');
  }, [targetReferenceTotalCount]);

  useEffect(() => {
    priorityBloggerResolveRequestId.current += 1;
    resolvingTargetBloggerIds.current.clear();
    setPriorityBloggerResolveLoading(false);
    setPriorityBloggerResolveError('');
  }, [targetMaterialSignature]);

  useEffect(() => {
    if (!priorityBloggerReviewReady) return;
    const timer = window.setTimeout(() => {
      const pending = currentTargetBloggers.filter((profile) => (
        profile.user_id
        && !profile.red_id
        && !resolvedTargetBloggerIds.current.has(profile.user_id.toLowerCase())
        && !resolvingTargetBloggerIds.current.has(profile.user_id.toLowerCase())
      ));
      if (!pending.length) return;
      const requestSignature = targetMaterialSignature;
      const requestId = priorityBloggerResolveRequestId.current + 1;
      priorityBloggerResolveRequestId.current = requestId;
      pending.forEach((profile) => resolvingTargetBloggerIds.current.add(profile.user_id.toLowerCase()));
      setPriorityBloggerResolveLoading(true);
      setPriorityBloggerResolveError('');
      void resolveNurturingPriorityBloggers(pending.map((profile) => ({
        user_id: profile.user_id,
        nickname: profile.nickname,
        avatar_url: profile.avatar_url,
      }))).then((response) => {
        if (priorityBloggerResolveRequestId.current !== requestId || targetMaterialSignatureRef.current !== requestSignature) return;
        const rawProfiles = safeArray(response?.data?.priority_blogger_profiles ?? response?.data?.bloggers ?? response?.data?.profiles);
        const successfulProfiles = rawProfiles.filter((item: any) => (
          Boolean(item?.red_id || item?.xhs_user_id || item?.author_red_id)
        ));
        successfulProfiles.forEach((item: any) => {
          const userId = String(item?.user_id || item?.author_id || '').trim().toLowerCase();
          if (userId) resolvedTargetBloggerIds.current.add(userId);
        });
        const resolved = normalizePriorityBloggerProfiles(successfulProfiles);
        if (resolved.length) {
          setResolvedTargetBloggerProfiles((current) => normalizePriorityBloggerProfiles([...current, ...resolved]));
        }
        const failedCount = Math.max(0, pending.length - successfulProfiles.length);
        if (failedCount) setPriorityBloggerResolveError(`${failedCount} 位博主的小红书号暂未补全`);
      }).catch((error) => {
        if (priorityBloggerResolveRequestId.current !== requestId || targetMaterialSignatureRef.current !== requestSignature) return;
        setPriorityBloggerResolveError(normalizeApiErrorMessage(error, '博主资料补全失败'));
      }).finally(() => {
        if (priorityBloggerResolveRequestId.current !== requestId || targetMaterialSignatureRef.current !== requestSignature) return;
        pending.forEach((profile) => resolvingTargetBloggerIds.current.delete(profile.user_id.toLowerCase()));
        setPriorityBloggerResolveLoading(false);
      });
    }, 600);
    return () => window.clearTimeout(timer);
  }, [currentTargetBloggers, priorityBloggerResolveRetryToken, priorityBloggerReviewReady, targetMaterialSignature]);

  useEffect(() => {
    setSelectedPriorityBloggerKeys((current) => {
      const validKeys = new Set(newTargetBloggers.map((profile) => profile.identity_key));
      const next = current.filter((key) => validKeys.has(key));
      newTargetBloggers.forEach((profile) => {
        if (!next.includes(profile.identity_key)) next.push(profile.identity_key);
      });
      return next;
    });
  }, [targetBloggerSignature, priorityBloggerWhitelist]);

  useEffect(() => {
    if (priorityBloggerConfirmationReady && newTargetBloggers.length && dismissedPriorityBloggerSignature !== targetBloggerSignature) {
      setMobilePriorityBloggerOpen(true);
    }
  }, [dismissedPriorityBloggerSignature, newTargetBloggers.length, priorityBloggerConfirmationReady, targetBloggerSignature]);

  const mergeSelectedPriorityBloggers = async () => {
    const selected = newTargetBloggers.filter((profile) => selectedPriorityBloggerKeys.includes(profile.identity_key));
    if (!selected.length || priorityBloggerMergeLoading) return;
    setPriorityBloggerMergeLoading(true);
    setPriorityBloggerMergeError('');
    try {
      const response = await mergeNurturingPriorityBloggers(selected.map((profile) => ({
        identity_key: profile.identity_key,
        nickname: profile.nickname,
        user_id: profile.user_id,
        red_id: profile.red_id,
        avatar_url: profile.avatar_url,
        source_note_ids: profile.source_note_ids,
        source_note_count: profile.source_note_count,
      })));
      const data = response?.data || {};
      if (data.priority_blogger_whitelist !== undefined) {
        setPriorityBloggerWhitelist(priorityBloggerWhitelistToText(data.priority_blogger_whitelist));
      }
      if (data.priority_blogger_profiles !== undefined || data.profiles !== undefined) {
        setPriorityBloggerProfiles(normalizePriorityBloggerProfiles(data.priority_blogger_profiles ?? data.profiles));
      }
      setSelectedPriorityBloggerKeys([]);
      setDismissedPriorityBloggerSignature(targetBloggerSignature);
      setStatusError('');
      setStatusMessage(`已将 ${Number(data.added) || selected.length} 位博主加入默认养号白名单`);
    } catch (error) {
      setPriorityBloggerMergeError(normalizeApiErrorMessage(error, '白名单保存失败，请重试'));
    } finally {
      setPriorityBloggerMergeLoading(false);
    }
  };

  const activeTargetSummary = targetGroupSummaries.find((summary) => summary.group.id === activeTargetGroup.id) || targetGroupSummaries[0];
  const rootTargetSummary = targetGroupSummaries[0];
  const combinedReadyTargetSummary = useMemo<TargetGroupSummary | undefined>(() => {
    const readySummaries = targetGroupSummaries.filter((summary) => summary.ready);
    if (readySummaries.length <= 1) return readySummaries[0] || rootTargetSummary;
    const firstSummary = readySummaries[0];
    const allHomeFeed = readySummaries.every((summary) => summary.isHomeFeedGroup);
    const effectiveMode: TargetGroupMode = allHomeFeed
      ? 'homefeed'
      : readySummaries.some((summary) => summary.effectiveMode === 'mixed')
        ? 'mixed'
        : 'targeted';
    const notes = readySummaries.flatMap((summary) => summary.notes);
    const referenceDrafts = readySummaries.flatMap((summary) => summary.referenceDrafts);
    const keywords = readySummaries.flatMap((summary) => (
      summary.mappings.length
        ? summary.mappings.map((item) => item.keyword).filter(Boolean)
        : summary.keywords
    ));
    const mappings = readySummaries.flatMap((summary) => summary.mappings).map((item, index) => ({
      ...item,
      index,
    }));
    return {
      ...firstSummary,
      group: {
        id: 'combined_ready_target_groups',
        name: '全部任务包',
        noteText: readySummaries.map((summary) => summary.group.noteText).filter(Boolean).join('\n'),
        keywordText: readySummaries.map((summary) => summary.group.keywordText).filter(Boolean).join('\n'),
        mode: effectiveMode,
      },
      notes,
      referenceDrafts,
      keywords,
      effectiveMode,
      isHomeFeedGroup: allHomeFeed,
      assignedAccounts: selectedAccountRows,
      targetNoteCount: notes.length,
      searchKeywordCount: uniqueCount(keywords),
      keywordReady: allHomeFeed || notes.length > 0 || Boolean(keywords[0]),
      planReady: allHomeFeed || notes.length > 0,
      ready: allHomeFeed || notes.length > 0,
      keywordLabel: allHomeFeed
        ? '不搜索'
        : `${uniqueCount(keywords) || 0} 个搜索词`,
      mappings,
    };
  }, [rootTargetSummary, selectedAccountRows, targetGroupSummaries]);
  const selectedTargetGroupSummaries = accountSourceMode === 'new'
    ? targetGroupSummaries.filter((summary) => summary.ready)
    : selectedSummary.total > 0
      ? (combinedReadyTargetSummary ? [combinedReadyTargetSummary] : [])
      : targetGroupSummaries.filter((summary) => summary.assignedAccounts.length > 0);
  const activeAssignedCount = activeTargetSummary?.assignedAccounts.length || 0;
  const activeReferenceDrafts = safeArray(activeTargetSummary?.referenceDrafts) as TargetReferenceDraft[];
  const activeDetailedReferenceDrafts = activeReferenceDrafts.filter((draft) => (
    draft?.commentsText
    || draft?.bodyText
    || draft?.fetchStatus
    || draft?.fetchError
    || draft?.commentStatus
    || Object.keys(draft?.snapshot || {}).length > 0
  ));
  const unsavedReferenceDrafts = activeReferenceDrafts.filter((draft) => draft?.url && !draft.saved);
  const savingReferenceCount = activeReferenceDrafts.filter((draft) => draft?.saving).length;

  useEffect(() => {
    if (targetReferenceLoading) return;
    const groupsToHydrate: AutoTrackReferenceGroup[] = [];
    targetGroupSummaries.forEach((summary) => {
      if (summary.isHomeFeedGroup) return;
      const urls: string[] = [];
      safeArray(summary.notes).forEach((note: ParsedTargetNote) => {
        const key = normalizeTargetNoteUrl(note.url).toLowerCase();
        if (!key || autoHydrateReferenceKeys.current.has(key)) return;
        if (!referenceDraftNeedsAutoHydration(getTargetReferenceDraft(targetReferenceDrafts, note.url))) return;
        if ((autoReferenceAttemptCounts.current.get(key) || 0) >= 2) return;
        autoHydrateReferenceKeys.current.add(key);
        urls.push(note.url);
      });
      if (urls.length) {
        groupsToHydrate.push({
          urls,
          category: summary.group.name || '常规追踪',
        });
      }
    });
    if (groupsToHydrate.length) {
      autoTrackTargetReferences(groupsToHydrate);
    }
  }, [targetGroupSummaries, targetReferenceDrafts, targetReferenceLoading]);

  const targetNoteCount = targetGroupSummaries.reduce((total, summary) => total + summary.targetNoteCount, 0);
  const searchKeywordCount = targetGroupSummaries.reduce((total, summary) => total + summary.searchKeywordCount, 0);
  const configuredTargetGroupCount = targetGroupSummaries.filter((summary) => summary.ready).length;
  const targetGroupReady = accountSourceMode === 'new'
    ? targetGroupSummaries.some((summary) => summary.ready)
    : selectedSummary.total === 0
      ? Boolean(rootTargetSummary?.ready)
      : selectedTargetGroupSummaries.every((summary) => summary.ready) && selectedTargetGroupSummaries.length > 0;
  const planReady = targetGroupReady;
  const searchKeywordReady = accountSourceMode === 'new'
    ? targetGroupSummaries.some((summary) => summary.ready)
    : selectedSummary.total === 0
      ? Boolean(rootTargetSummary?.keywordReady)
      : selectedTargetGroupSummaries.every((summary) => summary.keywordReady) && selectedTargetGroupSummaries.length > 0;
  const searchKeywordReadinessLabel = selectedTargetGroupSummaries.length > 1
    ? `${selectedTargetGroupSummaries.length} 个任务包`
    : (selectedTargetGroupSummaries[0]?.keywordLabel || rootTargetSummary?.keywordLabel || '可选关键词');

  const recentBatches = safeArray(bootstrap.recent_batches);
  const visibleRegisterBatchDetails = registerBatchDetails.slice(0, 1);
  const hiddenRegisterDetailCount = Math.max(0, registerBatchDetails.length - visibleRegisterBatchDetails.length);
  const visibleBatchDetails = batchDetails.slice(0, 1);
  const hiddenBatchDetailCount = Math.max(0, batchDetails.length - visibleBatchDetails.length);
  const activeBatch = recentBatches.find((item: any) => item.batch_id === activeBatchId) || createdBatch;
  const trackingBatch = trackingMode === 'register' ? registerBatch : activeBatch;
  const trackingBatchId = trackingMode === 'register' ? activeRegisterBatchId : activeBatchId;
  const progressModeLabel = trackingBatchId
    ? (trackingMode === 'register' ? '新号注册后养号' : '已有号养号')
    : (accountSourceMode === 'new' ? '新号注册后养号' : '已有号养号');
  const trackingProgress = clampProgress(trackingBatch?.progress_percentage ?? trackingBatch?.progress);
  const trackingRunning = Boolean(trackingBatchId && isActiveStatus(trackingBatch?.status));
  const trackingTotal = trackingMode === 'register'
    ? Number(trackingBatch?.total_count || trackingBatch?.target_count || registerBatchDetails.length || 0)
    : Number(trackingBatch?.total_count || trackingBatch?.target_count || batchDetails.length || 0);
  const trackingSuccess = Number(trackingBatch?.success_count || 0);
  const trackingFailed = Number(trackingBatch?.failed_count || 0);
  const trackingMessage = trackingMode === 'register'
    ? (
        safeArray(registerBatchDetails).find((item: any) => isActiveStatus(item?.status))?.message
        || safeArray(registerBatchDetails)[0]?.message
        || trackingBatch?.summary
        || '等待注册和后置养号进度'
      )
    : (
        trackingBatch?.latest_message
        || trackingBatch?.summary
        || safeArray(batchDetails).find((item: any) => isActiveStatus(item?.status))?.message
        || safeArray(batchDetails)[0]?.message
        || '等待养号进度更新'
      );
  const nurtureLiveRows = trackingMode === 'nurture'
    ? batchDetails.map((detail: any) => {
        const accountKey = String(detail?.account_id || '');
        const loadedSteps = batchAccountSteps[accountKey] || {};
        const stepsPayload = {
          ...loadedSteps,
          action_events: safeArray(loadedSteps?.action_events).length ? loadedSteps.action_events : safeArray(detail?.action_events),
          latest_action: loadedSteps?.latest_action || detail?.latest_action,
          live_event: loadedSteps?.live_event || detail?.live_event,
          current_target: loadedSteps?.current_target || detail?.current_target,
        };
        const actions = collectStepLiveActions(stepsPayload);
        const target = getStepCurrentTarget(stepsPayload, actions);
        const loadedTimingSummary = normalizeTimingSummary(loadedSteps?.timing_summary);
        const timingSummary = loadedTimingSummary.recordCount > 0
          ? loadedTimingSummary
          : normalizeTimingSummary(detail?.timing_summary);
        return { detail, accountKey, stepsPayload, actions, target, timingSummary };
      })
    : [];
  const nurtureRunningCount = nurtureLiveRows.filter(({ detail }) => String(detail?.status || '').toLowerCase() === 'running').length;
  const nurtureWaitingCount = nurtureLiveRows.filter(({ detail }) => ['pending', 'queued', 'preparing'].includes(String(detail?.status || '').toLowerCase())).length;
  const nurtureCompletedCount = nurtureLiveRows.filter(({ detail }) => ['success', 'completed', 'completed_with_unfound'].includes(String(detail?.status || '').toLowerCase())).length;
  const nurtureActionCount = nurtureLiveRows.reduce((total, row) => total + row.actions.length, 0);

  const toggleBatchAccountMonitor = (accountId: string) => {
    const opening = !expandedBatchAccounts.includes(accountId);
    setExpandedBatchAccounts((prev) => (
      prev.includes(accountId) ? prev.filter((item) => item !== accountId) : [...prev, accountId]
    ));
    if (opening && activeBatchId) {
      void loadBatchAccountSteps(activeBatchId, accountId);
    }
  };
  const normalAccounts = accounts.filter((account) => !isFullMachineOnlyAccount(account));
  const fullMachineBackupAccountCount = accounts.length - normalAccounts.length;
  const selectableAccountCount = normalAccounts.filter(isSelectableAccount).length;
  const blockedCount = accounts.length - selectableAccountCount;
  const accountWarningCount = normalAccounts.filter((account) => !account.targetPending && account.runnable && account.warningCount > 0).length;
  const pendingAccountCount = normalAccounts.filter((account) => account.targetPending).length;
  const readyAccountCount = normalAccounts.filter((account) => !account.targetPending && account.runnable && account.warningCount === 0).length;
  const selectedAccountCount = selectedAccountRows.length;
  const attentionAccountCount = normalAccounts.filter((account) => (!account.targetPending && account.warningCount > 0) || !isSelectableAccount(account)).length;
  const accountFilterOptions = [
    { id: 'all', label: '全部', count: accounts.length },
    { id: 'ready', label: '推荐', count: readyAccountCount },
    { id: 'selectable', label: '可选', count: selectableAccountCount },
    { id: 'pending', label: '读取中', count: pendingAccountCount },
    { id: 'fullMachine', label: '整机', count: fullMachineBackupAccountCount },
    { id: 'attention', label: '提醒', count: attentionAccountCount },
    { id: 'selected', label: '已选', count: selectedAccountCount },
  ] as const;
  const recommendedAccounts = useMemo(
    () => accounts.filter((account) => !isFullMachineOnlyAccount(account) && !account.targetPending && account.runnable && account.warningCount === 0),
    [accounts],
  );
  const quickPickAccounts = useMemo(
    () => {
      const primary = recommendedAccounts.length ? recommendedAccounts : accounts.filter((account) => !isFullMachineOnlyAccount(account) && isSelectableAccount(account));
      return primary;
    },
    [accounts, recommendedAccounts],
  );
  const restoreSlotOptions = useMemo<RestoreSlotOption[]>(() => {
    const seen = new Set<string>();
    return safeArray(bootstrap.slot_bindings)
      .map((slot) => normalizeRestoreSlotOption(slot))
      .filter((slot): slot is RestoreSlotOption => {
        if (!slot || seen.has(slot.key)) return false;
        seen.add(slot.key);
        return true;
      })
      .sort((left, right) => {
        const leftSlot = left.slot || left.localIndex || 999999;
        const rightSlot = right.slot || right.localIndex || 999999;
        if (leftSlot !== rightSlot) return leftSlot - rightSlot;
        return left.cloudName.localeCompare(right.cloudName, 'zh-CN');
      });
  }, [bootstrap.slot_bindings]);
  const selectedRestoreSlots = useMemo(
    () => restoreSlotOptions.filter((slot) => selectedRestoreSlotKeys.includes(slot.key)),
    [restoreSlotOptions, selectedRestoreSlotKeys],
  );
  const restoreSlotModeLabel = selectedRestoreSlots.length ? `手动指定 ${selectedRestoreSlots.length} 个位置` : '自动分配空闲位置';
  const restoreSlotQueueHint = selectedRestoreSlots.length && selectedSummary.total > selectedRestoreSlots.length
    ? `已选 ${selectedSummary.total} 个账号，会按 ${selectedRestoreSlots.length} 个位置排队恢复`
    : '';
  const randomKeywordCount = splitList(randomKeywords).length;
  const priorityBloggerCount = splitPriorityBloggerWhitelist(priorityBloggerWhitelist).length;
  const effectivePriorityBloggerCount = enablePriorityBloggerWhitelist ? priorityBloggerCount : 0;
  const commentCount = splitCommentLines(commentPool).length;
  const isHomeFeedOnly = mode === 'homefeed';
  const activeHomeFeedOnly = activeTargetSummary?.isHomeFeedGroup ?? isHomeFeedOnly;
  const allSelectedGroupsHomeFeedOnly = selectedTargetGroupSummaries.length
    ? selectedTargetGroupSummaries.every((summary) => summary.isHomeFeedGroup)
    : targetGroupSummaries.every((summary) => summary.isHomeFeedGroup);
  const commentEnabled = !activeHomeFeedOnly && commentMode !== 'off';
  const aiCommentEnabled = commentEnabled && commentMode === 'ai_from_note';
  const manualCommentEnabled = commentEnabled && commentMode === 'manual_pool';
  const planCommentEnabled = !allSelectedGroupsHomeFeedOnly && commentMode !== 'off';
  const effectiveMaxComments = planCommentEnabled ? Math.max(1, maxComments || 1) : 0;
  const planCommentLabel = planCommentEnabled
    ? commentMode === 'manual_pool'
      ? `手动池${commentCount ? ` · ${commentCount} 条` : ''}`
      : 'AI 生成'
    : '关闭';
  const planCommentSummary = planCommentEnabled ? `${planCommentLabel} · 上限 ${effectiveMaxComments} 条 · 每号每天最多 ${DAILY_ACCOUNT_COMMENT_LIMIT} 条` : '关闭，不生成不发送';
  const aiCommentTargetRows = planCommentEnabled && commentMode === 'ai_from_note'
    ? (selectedTargetGroupSummaries.length ? selectedTargetGroupSummaries : targetGroupSummaries.filter((summary) => summary.ready))
      .filter((summary) => !summary.isHomeFeedGroup)
      .flatMap((summary) => safeArray(summary.mappings))
    : [];
  const aiCommentMissingCount = aiCommentTargetRows.filter((item: any) => !splitCommentLines(item.referenceDraft?.commentsText || '').length).length;
  const aiCommentsComplete = aiCommentTargetRows.length > 0 && aiCommentMissingCount === 0;
  const aiCommentReviewSignature = JSON.stringify(aiCommentTargetRows.map((item: any) => ({
    note: item.note?.noteId || item.note?.url || '',
    comments: splitCommentLines(item.referenceDraft?.commentsText || ''),
    providerStatus: item.referenceDraft?.commentStatus || '',
    source: item.referenceDraft?.commentSource || '',
  })));
  useEffect(() => {
    setCommentPreviewConfirmed(false);
  }, [aiCommentReviewSignature]);
  const accountSelectionReady = accountSourceMode === 'new'
    ? newAccountCount > 0
    : selectedSummary.total > 0;
  const commentReady = !planCommentEnabled
    || (commentMode === 'manual_pool' ? commentCount > 0 : aiCommentsComplete && commentPreviewConfirmed);
  const canSubmit = accountSelectionReady && planReady && searchKeywordReady && commentReady && !submitting;
  const submitHint = canSubmit
    ? (selectedSummary.pendingCount ? '可提交，后台会在执行前重新确认账号运行信息' : '可提交')
    : !accountSelectionReady
      ? (accountSourceMode === 'new' ? '先填写新号数量' : '先选择可养号账号')
      : !planReady
        ? '先粘贴目标笔记链接'
        : !commentReady
            ? (commentMode === 'manual_pool'
              ? '手动评论池为空'
              : aiCommentMissingCount > 0
                ? `还有 ${aiCommentMissingCount} 条目标笔记未生成评论`
                : '评论已生成，请先确认全部评论')
            : '正在提交';
  const commentPreviewComments = useMemo(
    () => commentPreviewItems.flatMap((item) => safeArray(item.comments).map((comment) => String(comment || '').trim()).filter(Boolean)),
    [commentPreviewItems],
  );
  const displayAccountCount = accountSourceMode === 'new' ? newAccountCount : selectedSummary.total;
  const readyTargetGroupSummaries = targetGroupSummaries.filter((summary) => summary.ready);
  const reviewTargetGroupSummaries = (
    selectedTargetGroupSummaries.length === 1 && selectedTargetGroupSummaries[0]?.group.id === 'combined_ready_target_groups'
      ? readyTargetGroupSummaries
      : selectedTargetGroupSummaries.length
        ? selectedTargetGroupSummaries
        : readyTargetGroupSummaries
  );
  const taskPackageCount = reviewTargetGroupSummaries.length || targetGroups.length;
  const visibleReviewTargetGroups = reviewTargetGroupSummaries.slice(0, MAX_TARGET_GROUPS);
  const hiddenReviewTargetGroupCount = Math.max(0, reviewTargetGroupSummaries.length - visibleReviewTargetGroups.length);
  const commentPreviewUnavailableReason = activeHomeFeedOnly
    ? '当前任务包是主页热身，不发送评论'
    : commentMode === 'off'
      ? '评论已关闭，当前不会生成或发送评论'
      : manualCommentEnabled && !commentCount
        ? '手动评论池为空，请先到养号设置填写'
        : aiCommentEnabled && !(activeTargetSummary?.targetNoteCount || 0)
          ? '请先在当前任务包粘贴目标笔记链接'
          : '';
  const canGenerateCommentPreview = !commentPreviewLoading && !commentPreviewUnavailableReason;
  const commentPreviewStatusText = commentPreviewError
    || commentPreviewUnavailableReason
    || (commentPreviewComments.length
      ? `已生成 ${commentPreviewComments.length} 条${commentPreviewGeneratedAt ? ` · ${commentPreviewGeneratedAt}` : ''}`
      : aiCommentEnabled
        ? '会按当前任务包的目标笔记生成自然评论'
        : manualCommentEnabled
          ? `会从手动池读取 ${commentCount} 条评论`
          : '评论关闭');
  const runtimeSummary = `账号 ${displayAccountCount} · 任务包 ${taskPackageCount} · 并发 ${accountSourceMode === 'new' ? Math.max(1, Math.min(newAccountCount, MAX_NURTURE_CONCURRENT)) : concurrent}`;
  const priorityBloggerSummary = !enablePriorityBloggerWhitelist
    ? '本批关闭'
    : effectivePriorityBloggerCount
      ? `${effectivePriorityBloggerCount} 个博主`
      : '未设置';
  const priorityBloggerRule = !enablePriorityBloggerWhitelist
    ? '本批忽略全局和批次白名单，不触发机会性互动'
    : effectivePriorityBloggerCount
      ? '流程内命中后强制点赞 + 收藏，不关注/评论/主动搜索'
      : '未配置额外的博主命中规则';
  const enabledActionCount = allSelectedGroupsHomeFeedOnly
    ? (effectivePriorityBloggerCount ? 2 : 0)
    : [likeEnabled, collectEnabled, followEnabled, planCommentEnabled].filter(Boolean).length;
  const interactionSummary = allSelectedGroupsHomeFeedOnly
    ? (effectivePriorityBloggerCount ? '普通笔记只浏览 / 白名单点赞收藏' : '只浏览')
    : [
        likeEnabled ? '点赞' : '',
        collectEnabled ? '收藏' : '',
        planCommentEnabled ? '评论' : '',
        followEnabled ? '关注' : '',
      ].filter(Boolean).join(' / ') || '仅浏览';
  const selectedGroupsUseMixed = selectedTargetGroupSummaries.length
    ? selectedTargetGroupSummaries.some((summary) => summary.effectiveMode === 'mixed')
    : targetGroupSummaries.some((summary) => summary.effectiveMode === 'mixed');
  const selectedGroupsAllTargeted = selectedTargetGroupSummaries.length
    ? selectedTargetGroupSummaries.every((summary) => summary.effectiveMode === 'targeted')
    : targetGroupSummaries.every((summary) => summary.effectiveMode === 'targeted');
  const canRandomizeInteractions = !allSelectedGroupsHomeFeedOnly && selectedGroupsUseMixed && !selectedGroupsAllTargeted;
  const effectiveInteractionRandomized = canRandomizeInteractions && randomizeInteractions;
  const interactionModeLabel = allSelectedGroupsHomeFeedOnly
    ? '主页热身'
    : effectiveInteractionRandomized
      ? '随机概率'
      : '固定动作';
  const modeHint = mode === 'targeted'
    ? '操作完全部目标任务后停止'
    : mode === 'mixed'
      ? `目标为主，约 ${homeFeedRatio}% 时间穿插随机浏览`
      : (effectivePriorityBloggerCount ? '普通笔记只浏览，白名单命中后点赞 + 收藏' : '只刷主页信息流，不做互动');
  const stopRuleShortLabel = allSelectedGroupsHomeFeedOnly
    ? '到时结束'
    : selectedGroupsUseMixed
      ? '完成或到上限'
      : '目标完成即停';
  const targetLimitShortLabel = allSelectedGroupsHomeFeedOnly
    ? `${durationMinutes} 分钟`
    : selectedGroupsUseMixed
      ? `${durationMinutes} 分钟 · ${maxIterations} 轮`
      : `${searchMaxScrolls} 次/轮`;
  const commentShortLabel = planCommentEnabled
    ? (commentMode === 'manual_pool' ? `手动池 ${commentCount || 0}` : `AI ${effectiveMaxComments}/${DAILY_ACCOUNT_COMMENT_LIMIT}`)
    : '关闭';
  const targetLimitSummary = allSelectedGroupsHomeFeedOnly
    ? `主页浏览 ${durationMinutes} 分钟`
    : selectedGroupsUseMixed
      ? `最长 ${durationMinutes} 分钟 · ${maxIterations} 轮 · 搜索 ${searchMaxScrolls} 次`
      : `完成全部目标任务 · 搜索 ${searchMaxScrolls} 次/轮`;
  const targetStopLabel = allSelectedGroupsHomeFeedOnly
    ? '只浏览到时结束'
    : selectedGroupsUseMixed
      ? '目标完成或任一上限先到即停'
      : '全部目标任务完成即停';
  const targetDetailSummary = allSelectedGroupsHomeFeedOnly
    ? `${durationMinutes} 分钟主页浏览${effectivePriorityBloggerCount ? ' · 白名单命中赞藏' : ''}`
    : selectedGroupsUseMixed
      ? `${targetNotesPerUser} 篇/号 · ${randomKeywordCount} 个随机词`
      : `${targetNoteCount || 0} 条目标任务 · 全部完成`;
  const dwellSummary = `${Math.min(minDwellSeconds, maxDwellSeconds)}-${Math.max(minDwellSeconds, maxDwellSeconds)} 秒停留 · ${Math.min(minNoteSwipes, maxNoteSwipes)}-${Math.max(minNoteSwipes, maxNoteSwipes)} 次滑动`;
  const strategyModeSummary = allSelectedGroupsHomeFeedOnly
    ? (effectivePriorityBloggerCount
      ? '只刷主页信息流；普通笔记只浏览，白名单命中后点赞 + 收藏'
      : '只刷主页信息流，不搜索不互动')
    : selectedGroupsAllTargeted
      ? '按搜索词直接找目标笔记，命中后执行已开启动作'
      : selectedGroupsUseMixed
        ? `先做目标笔记，中间穿插约 ${homeFeedRatio}% 主页浏览`
        : modeHint;

  const buildGroupNurtureConfig = (summary: TargetGroupSummary) => {
    const groupMode = summary.effectiveMode;
    const groupHomeFeedOnly = groupMode === 'homefeed';
    const groupMixed = groupMode === 'mixed';
    const groupTargetedOnly = groupMode === 'targeted';
    const groupDurationMinutes = groupTargetedOnly ? 180 : durationMinutes;
    const groupMaxIterations = groupTargetedOnly ? 9999 : maxIterations;
    const groupTargetNotesPerUser = groupTargetedOnly ? 1 : targetNotesPerUser;
    const groupCommentEnabled = !groupHomeFeedOnly && commentMode !== 'off';
    const groupManualCommentEnabled = groupCommentEnabled && commentMode === 'manual_pool';
    const groupInteractionRandomized = groupMixed && randomizeInteractions;
    const groupSearchKeywords = summary.keywords;
    const groupTargetNoteUrls = groupHomeFeedOnly ? [] : summary.notes.map((note) => note.url);
    const groupTargetNoteSpecs = groupHomeFeedOnly ? [] : summary.notes.map((note, index) => {
      // `referenceDraft.url` can be the canonical URL returned by the resolver
      // (for example `/explore/...`) while `note.url` is the pasted
      // `/discovery/item/...` URL. The summary mapping already resolves those
      // equivalent URLs by note id, so reuse it instead of comparing raw URLs.
      const referenceDraft = summary.mappings[index]?.referenceDraft;
      const draftTitle = String(referenceDraft?.title || '').trim();
      const draftCommentPreview = getDraftCommentPreview(referenceDraft);
      return {
        source_url: note.url,
        note_url: note.url,
        note_id: note.noteId,
        keyword: groupSearchKeywords[index] || groupSearchKeywords[groupSearchKeywords.length - 1] || '',
        target_users: [],
        note_title_keywords: draftTitle ? [draftTitle] : [],
        display_label: draftTitle || `${summary.group.name || '任务包'} · 笔记 ${index + 1}`,
        title: draftTitle,
        body_text: referenceDraft?.bodyText || '',
        author_name: referenceDraft?.authorName || '',
        author_id: referenceDraft?.authorId || '',
        author_avatar_url: referenceDraft?.authorAvatarUrl || '',
        author_red_id: referenceDraft?.authorRedId || '',
        cover_image_url: referenceDraft?.snapshot?.cover_image_url || '',
        image_urls: safeArray(referenceDraft?.snapshot?.image_urls),
        published_at: referenceDraft?.snapshot?.published_at || referenceDraft?.snapshot?.source_meta?.published_at || '',
        fetch_status: referenceDraft?.fetchStatus || '',
        fetch_error: referenceDraft?.fetchError || '',
        comment_preview: draftCommentPreview,
        source_meta: {
          ...(referenceDraft?.snapshot?.source_meta || {}),
          comment_preview: draftCommentPreview,
        },
        comment_pool: groupCommentEnabled ? splitCommentLines(referenceDraft?.commentsText || '') : [],
        comment_source: groupCommentEnabled && commentMode === 'ai_from_note'
          ? {
              provider_status: referenceDraft?.commentStatus || '',
              source: referenceDraft?.commentSource || '',
            }
          : undefined,
      };
    });
    const groupSearchTasks = groupHomeFeedOnly
      ? []
      : Array.from(groupTargetNoteSpecs.reduce((bucket, spec) => {
        const keyword = String(spec.keyword || '').trim();
        if (!keyword) return bucket;
        const task = bucket.get(keyword) || {
          keyword,
          target_users: [],
          note_title_keywords: [],
          target_note_specs: [],
        };
        task.target_note_specs.push(spec);
        bucket.set(keyword, task);
        return bucket;
      }, new Map<string, {
        keyword: string;
        target_users: string[];
        note_title_keywords: string[];
        target_note_specs: typeof groupTargetNoteSpecs;
      }>()).values());
    const groupRandomSearchKeywords = groupHomeFeedOnly
      ? []
      : groupTargetedOnly
        ? groupSearchKeywords
        : Array.from(new Set([...groupSearchKeywords, ...splitList(randomKeywords)].filter(Boolean)));

    return {
      enabled: true,
      target_note_urls: groupTargetNoteUrls,
      target_notes_text: groupHomeFeedOnly ? '' : summary.group.noteText,
      target_note_specs: groupTargetNoteSpecs,
      target_note_source: 'note_link',
      priority_blogger_whitelist: splitPriorityBloggerWhitelist(priorityBloggerWhitelist),
      enable_priority_blogger_whitelist: enablePriorityBloggerWhitelist,
      auto_repair_default_profile_after_nurture: autoRepairDefaultProfileAfterNurture,
      search_task_text: '',
      search_tasks: groupSearchTasks,
      random_search_keywords: groupRandomSearchKeywords,
      duration_minutes: groupDurationMinutes,
      execution_strategy: groupMixed ? 'mixed_first_session' : 'single',
      mixed_targeted_ratio_percent: groupMixed ? 100 - homeFeedRatio : groupHomeFeedOnly ? 0 : 100,
      mixed_home_feed_ratio_percent: groupMixed ? homeFeedRatio : groupHomeFeedOnly ? 100 : 0,
      random_search_switch_probability_percent: groupHomeFeedOnly || groupTargetedOnly ? 0 : randomSwitchRatio,
      target_notes_per_user: groupTargetNotesPerUser,
      search_max_scrolls: searchMaxScrolls,
      min_dwell_seconds: Math.min(minDwellSeconds, maxDwellSeconds),
      max_dwell_seconds: Math.max(minDwellSeconds, maxDwellSeconds),
      min_note_swipes: Math.min(minNoteSwipes, maxNoteSwipes),
      max_note_swipes: Math.max(minNoteSwipes, maxNoteSwipes),
      max_iterations: groupMaxIterations,
      iteration_gap_seconds: iterationGapSeconds,
      max_consecutive_failures: Number(defaults.max_consecutive_failures ?? 0),
      like: !groupHomeFeedOnly && likeEnabled,
      collect: !groupHomeFeedOnly && collectEnabled,
      follow_author: !groupHomeFeedOnly && followEnabled,
      fast_action_confirm: Boolean(defaults.fast_action_confirm ?? true),
      browse_only: groupHomeFeedOnly,
      browse_entry_mode: groupHomeFeedOnly ? 'home_feed' : 'search',
      comment_pool: groupHomeFeedOnly ? [] : (groupManualCommentEnabled ? splitCommentLines(commentPool) : []),
      comment_preview_confirmed: groupCommentEnabled && commentMode === 'ai_from_note' ? commentPreviewConfirmed : false,
      max_comments: groupCommentEnabled ? effectiveMaxComments : 0,
      comment_generation_mode: groupHomeFeedOnly || commentMode === 'off' ? 'off' : commentMode,
      comment_style: commentStyle,
      interaction_randomized: groupInteractionRandomized,
      like_probability_percent: groupHomeFeedOnly ? 0 : groupInteractionRandomized ? likeProbability : (likeEnabled ? 100 : 0),
      collect_probability_percent: groupHomeFeedOnly ? 0 : groupInteractionRandomized ? collectProbability : (collectEnabled ? 100 : 0),
      comment_probability_percent: groupInteractionRandomized && groupCommentEnabled ? commentProbability : (groupCommentEnabled ? 100 : 0),
      follow_probability_percent: groupHomeFeedOnly ? 0 : groupInteractionRandomized ? followProbability : (followEnabled ? 100 : 0),
    };
  };

  const toggleGroupExpand = (event: MouseEvent, id: string) => {
    event.stopPropagation();
    setExpandedGroups((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  };

  const toggleGroupSelect = (group: AccountGroup) => {
    const runnableIds = group.accounts.filter(isSelectableAccount).map((account) => account.id);
	    if (!runnableIds.length) {
	      setExpandedGroups((prev) => (prev.includes(group.id) ? prev : [...prev, group.id]));
	      setStatusMessage('');
	      setStatusError(group.id === 'full-machine' ? '整机备份账号需要走整机恢复流程，当前不会加入普通应用号档养号执行' : `这组账号暂不能选择：${summarizeAccountBlockReasons(group.accounts)}`);
	      return;
	    }
    const allSelected = runnableIds.length > 0 && runnableIds.every((id) => selectedAccounts.includes(id));
    if (allSelected) {
      setSelectedAccounts((prev) => prev.filter((id) => !runnableIds.includes(id)));
    } else {
      setSelectedAccounts((prev) => Array.from(new Set([...prev, ...runnableIds])));
    }
  };

  const setAccountSelectedIp = (accountId: string, ip: string) => {
    setAccountIpMap((prev) => ({
      ...prev,
      [accountId]: normalizeIpText(ip),
    }));
  };

  const toggleAccount = (event: MouseEvent | KeyboardEvent, account: AccountRow) => {
    event.stopPropagation();
    if (!isSelectableAccount(account)) {
      setStatusMessage('');
      setStatusError(`${account.name} 暂不能选择：${getAccountBlockReason(account)}`);
      return;
    }
    setStatusError('');
    setSelectedAccounts((prev) => (
      prev.includes(account.id)
        ? prev.filter((id) => id !== account.id)
        : [...prev, account.id]
    ));
  };

  const toggleRestoreSlot = (slot: RestoreSlotOption) => {
    setSelectedRestoreSlotKeys((prev) => (
      prev.includes(slot.key)
        ? prev.filter((key) => key !== slot.key)
        : [...prev, slot.key]
    ));
  };

  const quickSelectRecommendedAccounts = (count: number) => {
    const ids = quickPickAccounts.slice(0, count).map((account) => account.id);
    if (!ids.length) {
      setStatusMessage('');
      setStatusError('当前没有可选账号，请检查账号状态或可恢复号档');
      return;
    }
    setStatusError('');
    setSelectedAccounts(ids);
  };

  const visibleSelectableAccounts = () => {
    const seen = new Set<string>();
    return accountGroups.flatMap((group) => group.accounts).filter((account) => {
      if (!isSelectableAccount(account) || seen.has(account.id)) return false;
      seen.add(account.id);
      return true;
    });
  };

  const quickSelectVisibleAccounts = (count?: number) => {
    const pool = visibleSelectableAccounts();
    const ids = pool.slice(0, count ? Math.max(1, count) : pool.length).map((account) => account.id);
    if (!ids.length) {
      setStatusMessage('');
      setStatusError('当前筛选下没有可执行账号');
      return;
    }
    setStatusError('');
    setSelectedAccounts(ids);
  };

  const applyAccountFilterMode = (mode: AccountFilterMode) => {
    setAccountFilterMode(mode);
    if (mode === 'ready' || mode === 'selectable' || mode === 'selected') {
      setExpandedGroups((prev) => Array.from(new Set([...prev, 'ready', 'attention', 'pending'])));
    }
	    if (mode === 'pending') {
	      setExpandedGroups((prev) => Array.from(new Set([...prev, 'pending'])));
	    }
	    if (mode === 'fullMachine') {
	      setExpandedGroups((prev) => Array.from(new Set([...prev, 'full-machine'])));
	    }
	    if (mode === 'attention') {
	      setExpandedGroups((prev) => Array.from(new Set([...prev, 'attention', 'blocked'])));
	    }
  };

  const applyPastedTargetText = (text: string, sourceLabel = '分享文案') => {
    if (activeTargetSummary?.isHomeFeedGroup) {
      setStatusMessage('');
      setStatusError('当前任务包是主页热身，不需要填写目标链接');
      return false;
    }
    const sections = parsePastedSearchSections(text);
    if (sections.length) {
      if (sections.length > 1) {
        const activeIndex = Math.max(0, targetGroups.findIndex((group) => group.id === activeTargetGroup.id));
        const activeGroup = targetGroups[activeIndex] || activeTargetGroup;
        const canReplaceActive = isTargetGroupBlank(activeGroup);
        const availableSlots = Math.max(0, MAX_TARGET_GROUPS - targetGroups.length + (canReplaceActive ? 1 : 0));
        const usableSections = sections.slice(0, availableSlots);
        const usableNoteCount = usableSections.reduce((total, section) => total + section.urls.length, 0);
        const nextGroups = [...targetGroups];
        let nextActiveGroupId = '';
        if (!usableSections.length) {
          setStatusMessage('');
          setStatusError(`最多保留 ${MAX_TARGET_GROUPS} 个任务包，请先删除不用的任务包`);
          return false;
        }
        if (canReplaceActive) {
          nextGroups[activeIndex] = buildTargetGroupFromPastedSection(usableSections[0], activeIndex + 1, activeGroup);
          nextActiveGroupId = nextGroups[activeIndex]?.id || '';
          usableSections.slice(1).forEach((section, offset) => {
            nextGroups.push(buildTargetGroupFromPastedSection(section, targetGroups.length + offset + 1));
          });
        } else {
          usableSections.forEach((section, offset) => {
            const nextGroup = buildTargetGroupFromPastedSection(section, targetGroups.length + offset + 1);
            if (!nextActiveGroupId) nextActiveGroupId = nextGroup.id;
            nextGroups.push(nextGroup);
          });
        }
        setTargetGroups(nextGroups);
        setActiveTargetGroupId(nextActiveGroupId || nextGroups[0]?.id || '');
        seedReferenceDraftsFromPaste(text);
        setStatusError('');
        setStatusMessage(
          usableSections.length < sections.length
            ? `已拆成 ${usableSections.length}/${sections.length} 个任务包、${usableNoteCount} 条链接；任务包已达上限`
            : `已拆成 ${usableSections.length} 个任务包、${usableNoteCount} 条链接，每包保留原搜索词`,
        );
        autoTrackTargetReferences(usableSections.map((section) => ({
          urls: section.urls,
          category: section.keyword || '常规追踪',
        })));
        autoGenerateCommentPreviewFromPaste(text);
        return true;
      }
      const next = mergeTargetNotesAndKeywords(activeTargetGroup.noteText, activeTargetGroup.keywordText, sections);
      const noteCount = sections.reduce((total, section) => total + section.urls.length, 0);
      updateTargetGroup(activeTargetGroup.id, {
        ...next,
        name: isTargetGroupBlank(activeTargetGroup) ? sections[0].keyword || activeTargetGroup.name : activeTargetGroup.name,
      });
      seedReferenceDraftsFromPaste(text);
      setStatusError('');
      setStatusMessage(`已从${sourceLabel}提取 ${noteCount} 条链接、${sections.length} 个搜索词分组`);
      autoTrackTargetReferences(sections.map((section) => ({
        urls: section.urls,
        category: section.keyword || activeTargetGroup.name || '常规追踪',
      })));
      autoGenerateCommentPreviewFromPaste(text);
      return true;
    }
    const noteUrls = extractTargetNoteUrls(text);
    const keywords = extractLikelySearchKeywords(text);
    if (!noteUrls.length && !keywords.length) {
      setStatusMessage('');
      setStatusError('没有识别到小红书链接或可用搜索词，请检查复制内容');
      return false;
    }
    updateTargetGroup(activeTargetGroup.id, {
      noteText: noteUrls.length ? mergeUniqueLines(activeTargetGroup.noteText, noteUrls) : activeTargetGroup.noteText,
      keywordText: keywords.length ? mergeUniqueLines(activeTargetGroup.keywordText, keywords) : activeTargetGroup.keywordText,
    });
    seedReferenceDraftsFromPaste(text);
    setStatusError('');
    setStatusMessage(`已从${sourceLabel}提取 ${noteUrls.length} 条链接${keywords.length ? `、${keywords.length} 个搜索词` : ''}`);
    autoTrackTargetReferences([{ urls: noteUrls, category: activeTargetGroup.name || keywords[0] || '常规追踪' }]);
    autoGenerateCommentPreviewFromPaste(text);
    return true;
  };

  const pasteTargetFromClipboard = async () => {
    setStatusError('');
    setStatusMessage('');
    if (!navigator.clipboard?.readText) {
      setStatusError('浏览器没有开放剪贴板读取，请直接把分享文案粘贴到笔记链接框');
      return;
    }
    try {
      const text = await navigator.clipboard.readText();
      applyPastedTargetText(text, '剪贴板');
    } catch {
      setStatusError('浏览器没有放行剪贴板，请直接把分享文案粘贴到笔记链接框');
    }
  };

  const handleTargetPaste = (event: ClipboardEvent<HTMLTextAreaElement>) => {
    const text = event.clipboardData.getData('text');
    if (!extractTargetNoteUrls(text).length) return;
    event.preventDefault();
    applyPastedTargetText(text);
  };

  const scheduleTargetTextAutomation = (text: string) => {
    const urls = extractTargetNoteUrls(text);
    if (!urls.length || activeTargetSummary?.isHomeFeedGroup) return;
    const key = urls.map((url) => normalizeTargetNoteUrl(url).toLowerCase()).filter(Boolean).sort().join('|');
    if (!key || targetTextAutomationKey.current === key) return;
    targetTextAutomationKey.current = key;
    if (targetTextAutomationTimer.current) {
      window.clearTimeout(targetTextAutomationTimer.current);
    }
    targetTextAutomationTimer.current = window.setTimeout(() => {
      seedReferenceDraftsFromPaste(text);
      const sections = parsePastedSearchSections(text);
      if (sections.length) {
        autoTrackTargetReferences(sections.map((section) => ({
          urls: section.urls,
          category: section.keyword || activeTargetGroup.name || '常规追踪',
        })));
      } else {
        autoTrackTargetReferences([{ urls, category: activeTargetGroup.name || '常规追踪' }]);
      }
      autoGenerateCommentPreviewFromPaste(text);
      targetTextAutomationTimer.current = null;
    }, 400);
  };

  const handleTargetLinksChange = (value: string) => {
    setCommentPreviewConfirmed(false);
    updateTargetGroup(activeTargetGroup.id, { noteText: value });
    scheduleTargetTextAutomation(value);
  };

  const buildCommentPreviewPayload = () => ({
    target_note_urls: activeTargetSummary?.isHomeFeedGroup ? [] : safeArray(activeTargetSummary?.notes).map((note: ParsedTargetNote) => note.url),
    target_notes_text: activeTargetSummary?.isHomeFeedGroup ? '' : activeTargetSummary?.group.noteText,
    target_note_specs: activeTargetSummary?.isHomeFeedGroup ? [] : safeArray(activeTargetSummary?.mappings).map((item: any) => {
      const commentPreview = getDraftCommentPreview(item.referenceDraft);
      return {
        source_url: item.note?.url,
        note_url: item.note?.url,
        note_id: item.note?.noteId,
        title: item.referenceDraft?.title || '',
        author_name: item.referenceDraft?.authorName || '',
        author_id: item.referenceDraft?.authorId || '',
        author_avatar_url: item.referenceDraft?.authorAvatarUrl || '',
        author_red_id: item.referenceDraft?.authorRedId || '',
        body_text: item.referenceDraft?.bodyText || '',
        cover_image_url: item.referenceDraft?.snapshot?.cover_image_url || '',
        image_urls: safeArray(item.referenceDraft?.snapshot?.image_urls),
        published_at: item.referenceDraft?.snapshot?.published_at || item.referenceDraft?.snapshot?.source_meta?.published_at || '',
        fetch_status: item.referenceDraft?.fetchStatus || '',
        fetch_error: item.referenceDraft?.fetchError || '',
        comment_preview: commentPreview,
        source_meta: {
          ...(item.referenceDraft?.snapshot?.source_meta || {}),
          comment_preview: commentPreview,
        },
      };
    }),
    comment_generation_mode: activeTargetSummary?.isHomeFeedGroup || commentMode === 'off' ? 'off' : commentMode,
    comment_style: commentStyle,
    comment_pool: manualCommentEnabled ? splitCommentLines(commentPool) : [],
    max_comments: aiCommentEnabled ? 1 : commentEnabled ? effectiveMaxComments : 1,
  });

  const syncCommentPreviewItemsToDrafts = (
    items: CommentPreviewItem[],
    urls: string[],
    fallbackCategory = activeTargetGroup.name || '常规追踪',
  ) => {
    const keyedItems = new Map<string, CommentPreviewItem>();
    items.forEach((item, index) => {
      [
        item.draft_url,
        item.note_url,
        urls[index],
      ].forEach((url) => {
        const key = normalizeTargetNoteUrl(url || '').toLowerCase();
        if (key && !keyedItems.has(key)) keyedItems.set(key, item);
      });
    });
    setTargetReferenceDrafts((prev) => {
      const next = { ...prev };
      urls.forEach((url) => {
        const item = keyedItems.get(normalizeTargetNoteUrl(url).toLowerCase());
        if (!item) return;
        const current = getTargetReferenceDraft(next, url) || buildPastedReferenceDraft({
          url,
          title: item?.title || item?.display_label || '',
          authorName: item?.author_name || '',
        }, fallbackCategory);
        Object.assign(next, upsertTargetReferenceDraft(next, url, {
          ...current,
          title: current.title || item?.title || item?.display_label || '目标笔记',
          authorName: current.authorName || item?.author_name || '',
          commentsText: safeArray(item?.comments).length ? safeArray(item.comments).join('\n') : current.commentsText,
          fetchStatus: item?.fetch_status || current.fetchStatus,
          fetchError: item?.fetch_error || current.fetchError,
          commentStatus: item?.provider_status || current.commentStatus,
          commentSource: item?.source || current.commentSource,
          saved: current.saved,
        }));
      });
      targetReferenceDraftsRef.current = next;
      return next;
    });
  };

  const runCommentPreview = async (
    payload: ReturnType<typeof buildCommentPreviewPayload>,
    urls: string[],
    fallbackCategory?: string,
    baseItems: CommentPreviewItem[] = [],
  ) => {
    setCommentPreviewError('');
    setCommentPreviewLoading(true);
    try {
      const response = await previewNurturingComments(payload);
      const generatedItems = safeArray(response?.data?.items).map((item: any, index: number) => ({
        ...item,
        draft_url: urls[index] || item?.note_url || '',
        comments: safeArray(item?.comments).map((comment: any) => String(comment || '').trim()).filter(Boolean),
      }));
      const previousItemsByKey = new Map<string, CommentPreviewItem>(commentPreviewItems.map((item): [string, CommentPreviewItem] => [
        normalizeTargetNoteUrl(item.draft_url || item.note_url || '').toLowerCase(),
        item,
      ]));
      const failedGeneratedItems = generatedItems.filter((item) => !item.comments.length);
      const items = generatedItems.map((item) => {
        if (item.comments.length) return item;
        const key = normalizeTargetNoteUrl(item.draft_url || item.note_url || '').toLowerCase();
        const previous = previousItemsByKey.get(key);
        const draft = getTargetReferenceDraft(targetReferenceDraftsRef.current, item.draft_url || item.note_url || '');
        const preservedComments = safeArray(previous?.comments).length
          ? safeArray(previous?.comments)
          : splitCommentLines(draft?.commentsText || '');
        return preservedComments.length ? { ...item, comments: preservedComments } : item;
      });
      const responseKeys = new Set(items.map((item) => normalizeTargetNoteUrl(item.draft_url || item.note_url || '').toLowerCase()).filter(Boolean));
      const mergedItems = [
        ...baseItems.filter((item) => !responseKeys.has(normalizeTargetNoteUrl(item.draft_url || item.note_url || '').toLowerCase())),
        ...items,
      ];
      setCommentPreviewItems(mergedItems);
      setCommentPreviewGeneratedAt(formatDateTime(new Date().toISOString(), 'HH:mm:ss'));
      if (payload.comment_generation_mode === 'ai_from_note') {
        syncCommentPreviewItemsToDrafts(generatedItems.filter((item) => item.comments.length), urls, fallbackCategory);
      }
      if (failedGeneratedItems.length) {
        const hasPreservedComments = items.some((item) => item.comments.length);
        setCommentPreviewError(
          hasPreservedComments
            ? `${response?.data?.message || '本次重新生成没有返回新评论'}，已保留原评论`
            : response?.data?.message || '暂时没有可预览的评论',
        );
      } else if (!mergedItems.length || !mergedItems.some((item) => item.comments.length)) {
        setCommentPreviewError(response?.data?.message || '暂时没有可预览的评论');
      }
    } catch (error) {
      setCommentPreviewError(`${normalizeApiErrorMessage(error, '评论预览生成失败')}，已保留原评论`);
    } finally {
      setCommentPreviewLoading(false);
    }
  };

  const autoGenerateCommentPreviewFromPaste = (text: string) => {
    const urls = extractTargetNoteUrls(text);
    if (commentMode !== 'ai_from_note' || !urls.length) return;
    const previewByUrl = new Map(parsePastedNotePreviews(text).map((preview) => [preview.url.toLowerCase(), preview]));
    setCommentPreviewError('');
    void runCommentPreview({
      target_note_urls: urls,
      target_notes_text: text,
      target_note_specs: urls.map((url) => {
        const preview = previewByUrl.get(url.toLowerCase());
        const draft = getTargetReferenceDraft(targetReferenceDrafts, url);
        const commentPreview = getDraftCommentPreview(draft);
        return {
          source_url: url,
          note_url: url,
          note_id: extractNoteId(url),
          title: draft?.title || preview?.title || '',
          author_name: draft?.authorName || preview?.authorName || '',
          author_id: draft?.authorId || '',
          author_avatar_url: draft?.authorAvatarUrl || '',
          author_red_id: draft?.authorRedId || '',
          body_text: draft?.bodyText || '',
          cover_image_url: draft?.snapshot?.cover_image_url || '',
          image_urls: safeArray(draft?.snapshot?.image_urls),
          published_at: draft?.snapshot?.published_at || draft?.snapshot?.source_meta?.published_at || '',
          fetch_status: draft?.fetchStatus || '',
          fetch_error: draft?.fetchError || '',
          comment_preview: commentPreview,
          source_meta: {
            ...(draft?.snapshot?.source_meta || {}),
            comment_preview: commentPreview,
          },
        };
      }),
      comment_generation_mode: 'ai_from_note',
      comment_style: commentStyle,
      comment_pool: [],
      max_comments: Math.max(1, Math.min(effectiveMaxComments || 3, 3)),
    }, urls, activeTargetGroup.name || '常规追踪');
  };

  const generateCommentPreview = async () => {
    setCommentPreviewError('');
    if (!commentEnabled) {
      setCommentPreviewItems([]);
      setCommentPreviewError('评论已关闭，当前不会发送评论');
      return;
    }
    if (manualCommentEnabled && !splitCommentLines(commentPool).length) {
      setCommentPreviewItems([]);
      setCommentPreviewError('请先在养号设置里填写手动评论池');
      return;
    }
    if (aiCommentEnabled && !(activeTargetSummary?.targetNoteCount || 0)) {
      setCommentPreviewItems([]);
      setCommentPreviewError('请先粘贴目标笔记链接');
      return;
    }
    const mappings = activeTargetSummary?.isHomeFeedGroup ? [] : safeArray(activeTargetSummary?.mappings);
    const pendingMappings = mappings;
    const urls = pendingMappings.map((item: any) => item.note.url);
    if (aiCommentEnabled && !urls.length) {
      setCommentPreviewItems([]);
      return;
    }
    await runCommentPreview({
      ...buildCommentPreviewPayload(),
      target_note_urls: urls,
      target_note_specs: pendingMappings.map((item: any) => {
        const commentPreview = getDraftCommentPreview(item.referenceDraft);
        return {
          source_url: item.note?.url,
          note_url: item.note?.url,
          note_id: item.note?.noteId,
          title: item.referenceDraft?.title || '',
          author_name: item.referenceDraft?.authorName || '',
          author_id: item.referenceDraft?.authorId || '',
          author_avatar_url: item.referenceDraft?.authorAvatarUrl || '',
          author_red_id: item.referenceDraft?.authorRedId || '',
          body_text: item.referenceDraft?.bodyText || '',
          cover_image_url: item.referenceDraft?.snapshot?.cover_image_url || '',
          image_urls: safeArray(item.referenceDraft?.snapshot?.image_urls),
          published_at: item.referenceDraft?.snapshot?.published_at || item.referenceDraft?.snapshot?.source_meta?.published_at || '',
          fetch_status: item.referenceDraft?.fetchStatus || '',
          fetch_error: item.referenceDraft?.fetchError || '',
          comment_preview: commentPreview,
          source_meta: {
            ...(item.referenceDraft?.snapshot?.source_meta || {}),
            comment_preview: commentPreview,
          },
        };
      }),
    }, urls, activeTargetGroup.name || '常规追踪');
  };

  const updatePreviewItemComments = (itemIndex: number, value: string) => {
    setCommentPreviewConfirmed(false);
    const comments = splitCommentLines(value);
    const item = commentPreviewItems[itemIndex];
    const draftUrl = item?.draft_url || item?.note_url || '';
    setCommentPreviewItems((prev) => prev.map((preview, index) => (
      index === itemIndex ? { ...preview, comments } : preview
    )));
    if (draftUrl) updateTargetReferenceDraft(draftUrl, { commentsText: value, saved: false });
  };

  const updateTargetReferenceDraft = (url: string, patch: Partial<TargetReferenceDraft>) => {
    if ('commentsText' in patch || 'title' in patch || 'bodyText' in patch) {
      setCommentPreviewConfirmed(false);
    }
    setTargetReferenceDrafts((prev) => {
      const key = findTargetReferenceDraftKey(prev, url);
      const current = key ? prev[key] : undefined;
      if (!current) return prev;
      const next = {
        ...prev,
        [key]: { ...current, ...patch },
      };
      targetReferenceDraftsRef.current = next;
      return next;
    });
  };

  const extractActiveTargetReferences = async () => {
    setTargetReferenceError('');
    setTargetReferenceProgress(null);
    if (activeTargetSummary?.isHomeFeedGroup) {
      setTargetReferenceError('主页热身不需要提取对标笔记');
      return;
    }
    const notes = safeArray(activeTargetSummary?.notes);
    if (!notes.length) {
      setTargetReferenceError('请先粘贴目标笔记链接');
      return;
    }
    setTargetReferenceLoading(true);
    try {
      const nextDrafts: Record<string, TargetReferenceDraft> = {};
      for (const [index, note] of notes.entries()) {
        const existingDraft = getTargetReferenceDraft(targetReferenceDraftsRef.current, note.url);
        setTargetReferenceProgress({
          current: index + 1,
          total: notes.length,
          label: note.noteId ? `正在提取 ${note.noteId}` : '正在提取对标笔记',
        });
        const response = await previewManualPublishTrackingRecord({
          target_type: 'note',
          target: note.url,
          category: activeTargetGroup.name || '常规追踪',
          note: existingDraft?.bodyText || '',
          title: existingDraft?.title || '',
          comment_style: commentStyle,
          max_comments: Math.max(1, Math.min(effectiveMaxComments || 3, 8)),
          refresh_comments: commentMode === 'ai_from_note',
        });
        const draft = mergeTargetReferenceDraft(
          getTargetReferenceDraft(targetReferenceDraftsRef.current, note.url),
          normalizeTargetReferenceDraft(note.url, response?.data, activeTargetGroup.name || '常规追踪'),
        );
        nextDrafts[note.url] = draft;
        setTargetReferenceDrafts((prev) => {
          const next = upsertTargetReferenceDraft(prev, note.url, mergeTargetReferenceDraft(getTargetReferenceDraft(prev, note.url), draft));
          targetReferenceDraftsRef.current = next;
          return next;
        });
      }
      const extractedComments = Object.values(nextDrafts).flatMap((draft) => splitCommentLines(draft.commentsText));
      if (extractedComments.length) {
        setCommentMode('manual_pool');
        setCommentPool((prev) => mergeUniqueLines(prev, extractedComments));
      }
      setStatusError('');
      setStatusMessage(`已提取 ${Object.keys(nextDrafts).length} 条对标笔记，可直接修改评论语`);
    } catch (error) {
      setTargetReferenceError(normalizeApiErrorMessage(error, '对标笔记提取失败'));
    } finally {
      setTargetReferenceLoading(false);
      setTargetReferenceProgress(null);
    }
  };

  const saveTargetReferenceToTracking = async (draft: TargetReferenceDraft, options: { silent?: boolean } = {}) => {
    if (!draft?.url) return;
    updateTargetReferenceDraft(draft.url, { saving: true });
    setTargetReferenceError('');
    try {
      await createManualPublishTrackingRecord({
        target_type: 'note',
        target: draft.url,
        category: draft.category || activeTargetGroup.name || '常规追踪',
        note: draft.operatorNote,
        title: draft.title,
        ai_comments: splitCommentLines(draft.commentsText),
        note_snapshot: draft.snapshot,
      });
      updateTargetReferenceDraft(draft.url, { saved: true, saving: false });
      setStatusError('');
      if (!options.silent) {
        setStatusMessage('已保存到发布跟踪，后续可以在发布跟踪里继续查看和修改');
      }
    } catch (error) {
      updateTargetReferenceDraft(draft.url, { saving: false });
      setTargetReferenceError(normalizeApiErrorMessage(error, '保存到发布跟踪失败'));
      throw error;
    }
  };

  const saveAllTargetReferencesToTracking = async () => {
    const drafts = safeArray(activeTargetSummary?.referenceDrafts)
      .filter((draft: TargetReferenceDraft) => draft?.url && !draft.saved);
    if (!drafts.length) {
      setStatusMessage('当前对标笔记都已保存到发布跟踪');
      return;
    }
    setTargetReferenceError('');
    setStatusError('');
    try {
      for (const draft of drafts) {
        await saveTargetReferenceToTracking(draft, { silent: true });
      }
      setStatusMessage(`已保存 ${drafts.length} 条到发布跟踪，后续可以继续查看和修改`);
    } catch {
      setStatusError('部分对标笔记保存失败，请查看卡片状态后重试');
    }
  };

  const submitNewAccountBatch = async () => {
    setStatusMessage('');
    setStatusError('');
    if (newAccountCount <= 0) {
      setStatusError('请填写需要注册的新号数量');
      return;
    }
    const usableGroupSummaries = targetGroupSummaries.filter((summary) => summary.ready);
    if (!usableGroupSummaries.length) {
      setStatusError('请先至少配置一个可用任务包');
      return;
    }
    if (!rootTargetSummary) {
      setStatusError('请先配置任务包');
      return;
    }

    const rootNurtureConfig = {
      ...buildGroupNurtureConfig(usableGroupSummaries[0] || rootTargetSummary),
      enabled: true,
      fail_pipeline_on_error: false,
    };
    const clearFields = [
      'search_tasks',
      'search_task_text',
      'random_search_keywords',
      'target_note_specs',
      'target_note_urls',
      'target_notes_text',
      'comment_pool',
      'max_comments',
      'browse_only',
      'browse_entry_mode',
      'mixed_targeted_ratio_percent',
      'mixed_home_feed_ratio_percent',
      'random_search_switch_probability_percent',
    ];
    const accounts = Array.from({ length: newAccountCount }, (_, index) => {
      const summary = usableGroupSummaries[index % usableGroupSummaries.length] || rootTargetSummary;
      const accountPlan: Record<string, any> = {
        plan_key: `nurture-new-${index + 1}`,
        account_index: index + 1,
        wave_index: 1,
      };
      if (summary.group.id !== usableGroupSummaries[0].group.id) {
        accountPlan.nurture = {
          ...buildGroupNurtureConfig(summary),
          enabled: true,
          fail_pipeline_on_error: false,
          clear_inherited_fields: clearFields,
        };
      }
      return accountPlan;
    });
    const payload = {
      workflow_mode: 'fresh_cloud',
      device_ids: [],
      non_interactive: true,
      concurrent: Math.max(1, Math.min(newAccountCount, MAX_NURTURE_CONCURRENT)),
      fresh_cloud: {
        fresh_cloud_mode: 'existing_backup_slot',
        target_indexes: [],
      },
      defaults: {
        post_register_nurture: rootNurtureConfig,
      },
      accounts,
    };

    setSubmitting(true);
    try {
      const response = await createRegisterBatch(payload);
      const batch = response?.data || null;
      const batchId = batch?.batch_id ? `（${batch.batch_id}）` : '';
      if (batch?.batch_id) {
        setWorkflowStep('review');
        setTrackingMode('register');
        setActiveRegisterBatchId(String(batch.batch_id));
        setRegisterBatch(batch);
        setRegisterBatchDetails([]);
      }
      setStatusMessage(`新号注册后养号任务已创建${batchId}，右侧会持续刷新进度`);
      await loadRecentBatches();
    } catch (error) {
      setStatusError(normalizeApiErrorMessage(error, '新号注册后养号任务创建失败，请先确认设备页有可用运行位置'));
    } finally {
      setSubmitting(false);
    }
  };

  const submitBatch = async () => {
    setStatusMessage('');
    setStatusError('');
    if (accountSourceMode === 'new') {
      await submitNewAccountBatch();
      return;
    }
    if (!selectedSummary.total) {
      setStatusError('请先选择至少一个可恢复账号');
      return;
    }
    if (!planReady) {
      setStatusError('请先粘贴至少一条目标笔记链接');
      return;
    }
    const submitTargetSummary = combinedReadyTargetSummary || rootTargetSummary;
    if (!submitTargetSummary) {
      setStatusError('请先配置任务包');
      return;
    }
    const rootNurtureConfig = buildGroupNurtureConfig(submitTargetSummary);
    const overrides = selectedAccountRows
      .map((account) => {
        const summary = submitTargetSummary;
        const selectedProxyIp = normalizeIpText(accountIpMap[account.id] || account.ipOptions[0]?.value);
        const usesRootTaskPackage = true;
        if (usesRootTaskPackage && !selectedProxyIp) return null;
        const override: Record<string, any> = {
          account_id: account.numericId,
        };
        if (selectedProxyIp) {
          override.reference_proxy_ip = selectedProxyIp;
          if (account.referenceProxyRegion) {
            override.reference_proxy_region = account.referenceProxyRegion;
          }
          if (account.referenceProxyCity) {
            override.reference_proxy_city = account.referenceProxyCity;
          }
        }
        if (!usesRootTaskPackage) {
          override.nurture = {
            ...(selectedProxyIp ? {
              reference_proxy_ip: selectedProxyIp,
              ...(account.referenceProxyRegion ? { reference_proxy_region: account.referenceProxyRegion } : {}),
              ...(account.referenceProxyCity ? { reference_proxy_city: account.referenceProxyCity } : {}),
            } : {}),
            ...buildGroupNurtureConfig(summary),
            clear_inherited_fields: [
              'search_tasks',
              'search_task_text',
              'random_search_keywords',
              'target_note_specs',
              'target_note_urls',
              'comment_pool',
              'max_comments',
              'browse_only',
              'browse_entry_mode',
              'mixed_targeted_ratio_percent',
              'mixed_home_feed_ratio_percent',
              'random_search_switch_probability_percent',
            ],
          };
        }
        return override;
      })
      .filter(Boolean);
    const payload = {
      account_ids: selectedAccountRows.map((account) => account.numericId).filter(Boolean),
      concurrent,
      ...rootNurtureConfig,
      restore_slot_keys: selectedRestoreSlotKeys,
      restore_slot_indexes: selectedRestoreSlots
        .map((slot) => slot.slot || slot.localIndex)
        .filter((slotIndex): slotIndex is number => Boolean(slotIndex)),
      overrides,
      allow_reuse_current_proxy: true,
      prefer_online_runtime: true,
      online_only: selectedAccountRows.every((account) => !account.restoreRequired),
      require_online_runtime: selectedAccountRows.every((account) => !account.restoreRequired),
      preserve_online_proxy: true,
      prefer_reference_proxy_city_for_restore: true,
      enable_priority_blogger_whitelist: enablePriorityBloggerWhitelist,
      auto_repair_default_profile_after_nurture: autoRepairDefaultProfileAfterNurture,
      stop_cloud_after_run: stopCloudAfterRun,
      require_location_sync: requireLocationSync,
      proxy_provider: defaults.proxy_provider || 'benfuip',
      proxy_protocol: defaults.proxy_protocol || 'socks5',
      proxy_type: Number(defaults.proxy_type ?? 2),
      proxy_warmup_seconds: Number(defaults.proxy_warmup_seconds ?? 3),
      canghaiip_exchange_attempts: Number(defaults.canghaiip_exchange_attempts ?? 1),
      proxy_selection_attempts: Number(defaults.proxy_selection_attempts ?? 1),
      proxy_speedtest_retry_limit: Number(defaults.proxy_speedtest_retry_limit ?? 1),
      proxy_retry_only_on_speedtest: Boolean(defaults.proxy_retry_only_on_speedtest ?? true),
      proxy_selection_retry_delay_seconds: Number(defaults.proxy_selection_retry_delay_seconds ?? 6),
      proxy_speedtest_settle_seconds: Number(defaults.proxy_speedtest_settle_seconds ?? 8),
      proxy_same_ip_retest_attempts: Number(defaults.proxy_same_ip_retest_attempts ?? 2),
      proxy_same_ip_retest_delay_seconds: Number(defaults.proxy_same_ip_retest_delay_seconds ?? 5),
      device_ready_timeout_seconds: Number(defaults.device_ready_timeout_seconds ?? 240),
      device_ready_check_interval_seconds: Number(defaults.device_ready_check_interval_seconds ?? 5),
      device_ready_stable_checks: Number(defaults.device_ready_stable_checks ?? 1),
      fingerprint_sync_attempts: Number(defaults.fingerprint_sync_attempts ?? 2),
      fingerprint_sync_retry_delay_seconds: Number(defaults.fingerprint_sync_retry_delay_seconds ?? 2.5),
      continue_on_fingerprint_sync_error: Boolean(defaults.continue_on_fingerprint_sync_error ?? true),
      proxy_bandwidth_priority: safeArray(defaults.proxy_bandwidth_priority).length ? defaults.proxy_bandwidth_priority : [300, 200, 100],
      fallback_target_region: safeArray(defaults.fallback_target_region),
    };

    setSubmitting(true);
    try {
      const response = await createNurturingBatch(payload);
      const batch = response?.data || null;
      setCreatedBatch(batch);
      const skippedRepeatedAccounts = safeArray(batch?.repeated_target_material_skipped_accounts);
      const skippedText = skippedRepeatedAccounts.length
        ? `，已跳过 ${skippedRepeatedAccounts.length} 个跑过同素材的账号`
        : '';
      setStatusMessage(`${response?.message || '批量养号任务已创建'}${skippedText}`);
      if (batch?.batch_id) {
        const nextBatchId = String(batch.batch_id);
        setWorkflowStep('review');
        setTrackingMode('nurture');
        setActiveBatchId(nextBatchId);
        setBatchDetails([]);
        mergeNurtureBatchIntoRecent(batch);
        void loadNurtureBatchSnapshot(nextBatchId);
        void loadBatchDetails(nextBatchId, { silent: true });
      }
      await loadRecentBatches();
      await loadBootstrap({ silent: true });
    } catch (error) {
      setStatusError(normalizeApiErrorMessage(error, '批量养号任务创建失败'));
    } finally {
      setSubmitting(false);
    }
  };

  const stopActiveBatch = async () => {
    if (!activeBatchId) return;
    setStoppingBatch(true);
    setStatusError('');
    setStatusMessage('');
    try {
      const response = await cancelNurturingBatch(activeBatchId);
      setStatusMessage(response?.message || '养号批次已停止');
      await loadRecentBatches();
      await loadBatchDetails(activeBatchId, { silent: true });
    } catch (error) {
      setStatusError(normalizeApiErrorMessage(error, '停止养号批次失败'));
    } finally {
      setStoppingBatch(false);
    }
  };

  useEffect(() => {
    setCommentPreviewItems([]);
    setCommentPreviewError('');
    setCommentPreviewGeneratedAt('');
  }, [targetGroups, activeTargetGroupId, commentMode, commentStyle, commentPool, maxComments, mode]);

  const modeLabel = modeOptions.find((option) => option.id === mode)?.label || '目标养号';
  const activePresetId = nurtureQuickPresets.find((preset) => (
    mode === preset.mode
    && commentMode === preset.commentMode
    && likeEnabled === preset.likeEnabled
    && collectEnabled === preset.collectEnabled
    && followEnabled === preset.followEnabled
    && randomizeInteractions === preset.randomizeInteractions
    && maxComments === preset.maxComments
    && durationMinutes === preset.durationMinutes
    && targetNotesPerUser === preset.targetNotesPerUser
    && searchMaxScrolls === preset.searchMaxScrolls
  ))?.id || '';
  const sourceSummaryValue = accountSourceMode === 'new'
    ? `注册 ${newAccountCount} 个新号`
    : selectedSummary.total
      ? `已选 ${selectedSummary.total} 个已有号`
      : '未选账号';
  const sourceSummaryDetail = accountSourceMode === 'new'
    ? '注册成功后直接进入本页养号方案'
    : selectedSummary.total
      ? `${selectedSummary.restoreCount} 个需恢复号档 · ${selectedSummary.warnings} 个提醒`
      : `账号池 ${accounts.length || '读取中'} · 可选 ${selectableAccountCount} · 推荐 ${readyAccountCount}`;
  const targetSummaryValue = allSelectedGroupsHomeFeedOnly
    ? '主页热身'
    : `${targetNoteCount || 0} 条目标笔记`;
  const targetSummaryDetail = allSelectedGroupsHomeFeedOnly
    ? `${durationMinutes} 分钟浏览，不搜索${effectivePriorityBloggerCount ? '；白名单命中赞藏' : '不互动'}`
    : `${configuredTargetGroupCount}/${Math.max(targetGroups.length, 1)} 包就绪 · ${searchKeywordCount || 0} 个可选关键词`;
  const stopRuleValue = targetStopLabel;
  const stopRuleDetail = allSelectedGroupsHomeFeedOnly
    ? '时长是实际结束条件'
    : selectedGroupsUseMixed
      ? '目标完成优先，时长/轮次防卡死'
      : '时长只作后台安全上限';
  const runPositionValue = accountSourceMode === 'new'
    ? '后台随机可用位置'
    : restoreSlotModeLabel;
  const runPositionDetail = accountSourceMode === 'new'
    ? '使用设备页已启用的注册位置'
    : selectedSummary.restoreCount
      ? '旧号恢复前按原订单换同省新 IP'
      : '已有运行信息会在提交时复核';
  const sourceReady = accountSelectionReady;
  const targetReady = planReady && searchKeywordReady;
  const launchChecks = [
    { key: 'source', step: '01', title: sourceSummaryValue, detail: sourceSummaryDetail, ready: sourceReady, actionLabel: sourceReady ? '查看账号' : '去选账号' },
    { key: 'target', step: '02', title: targetSummaryValue, detail: targetSummaryDetail, ready: targetReady, actionLabel: targetReady ? '查看任务' : '去填链接' },
    { key: 'comment', step: '03', title: planCommentEnabled ? (commentReady ? (commentMode === 'ai_from_note' ? '评论已确认' : '评论已配置') : commentMode === 'manual_pool' ? '评论待配置' : aiCommentMissingCount > 0 ? '评论待生成' : '评论待确认') : '评论关闭', detail: commentReady ? planCommentSummary : submitHint, ready: commentReady, actionLabel: commentReady ? '查看策略' : '补评论' },
    { key: 'runtime', step: '04', title: runPositionValue, detail: runPositionDetail, ready: true, actionLabel: '查看位置' },
  ];
  const visibleSelectedAccounts = selectedAccountRows.slice(0, 8);
  const existingQuickHint = readyAccountCount > 0
    ? `优先从 ${readyAccountCount} 个推荐账号选择；状态完整后再跑更稳`
    : pendingAccountCount > 0
      ? `${pendingAccountCount} 个账号运行信息正在读取，请稍等或刷新`
      : '快速选择会使用当前可执行账号';
  const launchButtonLabel = accountSourceMode === 'new' ? '提交新号注册后养号' : '提交已有号养号';
  const dashboardTargetRows = safeArray(activeTargetSummary?.mappings);
  const dashboardSavedCount = dashboardTargetRows.filter((item: any) => item.referenceDraft?.saved).length;
  const dashboardCommentReadyCount = dashboardTargetRows.filter((item: any) => splitCommentLines(item.referenceDraft?.commentsText || '').length).length;
  const dashboardCoverReadyCount = dashboardTargetRows.filter((item: any) => {
    const cover = String(item.referenceDraft?.cover || '').trim();
    return cover && cover !== NOTE_PLACEHOLDER && !cover.startsWith('data:image/svg+xml');
  }).length;
  const dashboardTargetReadyText = activeTargetSummary?.isHomeFeedGroup
    ? '主页热身'
    : dashboardTargetRows.length
      ? `${dashboardTargetRows.length} 条目标 · ${dashboardSavedCount} 已追踪 · ${dashboardCommentReadyCount} 有评论`
      : '粘贴后自动提取';
  const setWorkflowFromCheck = (section: LaunchCheckKey) => {
    if (section === 'source') setWorkflowStep('accounts');
    if (section === 'target') setWorkflowStep('targets');
    if (section === 'comment' || section === 'runtime') setWorkflowStep('strategy');
    if (section === 'source' && accountSourceMode === 'existing') {
      applyAccountFilterMode(selectedSummary.total ? 'selected' : readyAccountCount ? 'ready' : 'selectable');
    }
    if (section === 'runtime') setRestoreSlotsOpen(true);
    if (section === 'target') {
      window.setTimeout(() => {
        const input = document.getElementById('nurture-workflow-target-links') as HTMLTextAreaElement | null;
        input?.focus();
      }, 80);
    }
  };
  const scrollToSection = (section: LaunchCheckKey) => {
    setWorkflowFromCheck(section);
  };
  const primaryActionLabel = canSubmit ? launchButtonLabel : submitHint;
  const primaryActionDisabled = submitting;
  const runPrimaryAction = () => {
    if (canSubmit) {
      void submitBatch();
      return;
    }
    const missingCheck = launchChecks.find((item) => !item.ready);
    if (missingCheck) setWorkflowFromCheck(missingCheck.key as LaunchCheckKey);
  };
  const workflowSteps = [
    {
      id: 'dashboard',
      step: '00',
      title: '总控',
      detail: canSubmit ? '可以启动' : submitHint,
      ready: canSubmit,
      action: '一屏配置',
    },
    {
      id: 'accounts',
      step: '01',
      title: '账号',
      detail: accountSourceMode === 'new' ? `${newAccountCount} 个新号` : selectedSummary.total ? `已选 ${selectedSummary.total}` : `${selectableAccountCount} 可选`,
      ready: sourceReady,
      action: '选择执行账号',
    },
    {
      id: 'targets',
      step: '02',
      title: '任务',
      detail: allSelectedGroupsHomeFeedOnly ? '主页热身' : `${targetNoteCount} 链接 / ${searchKeywordCount || 0} 可选词`,
      ready: targetReady,
      action: '粘贴目标链接',
    },
    {
      id: 'strategy',
      step: '03',
      title: '策略',
      detail: `${interactionSummary || '仅浏览'} · ${stopRuleShortLabel}`,
      ready: commentReady,
      action: '确认互动动作',
    },
    {
      id: 'review',
      step: '04',
      title: '提交',
      detail: canSubmit ? '已就绪' : submitHint,
      ready: canSubmit,
      action: '检查并启动',
    },
  ] as const;
  const activeWorkflowStep = workflowSteps.find((step) => step.id === workflowStep) || workflowSteps[0];
  const nextWorkflowStep = () => {
    if (workflowStep === 'dashboard') setWorkflowStep('accounts');
    else if (workflowStep === 'accounts') setWorkflowStep('targets');
    else if (workflowStep === 'targets') setWorkflowStep('strategy');
    else if (workflowStep === 'strategy') setWorkflowStep('review');
  };
  const workflowStepTitle = workflowStep === 'dashboard'
    ? '一屏配置养号'
    : workflowStep === 'accounts'
      ? '选择这批要养的账号'
      : workflowStep === 'targets'
        ? '粘贴目标笔记'
        : workflowStep === 'strategy'
          ? '确认互动策略和运行位置'
          : '提交前最后检查';
  const workflowStepHint = workflowStep === 'dashboard'
    ? '常用配置都在这一屏；需要精细筛账号或调策略时再进入详细面板。'
    : workflowStep === 'accounts'
      ? accountSourceMode === 'new' ? '新号会先注册，注册成功后自动进入养号方案。' : existingQuickHint
      : workflowStep === 'targets'
        ? '直接粘贴整段小红书分享文案；只贴链接也可以，后台会按笔记内容补评论和匹配线索。'
        : workflowStep === 'strategy'
          ? `${modeHint}；旧号恢复前仍按原订单换同省新 IP。`
          : canSubmit ? '已经满足启动条件，提交后右侧会持续显示批次进度。' : submitHint;
  const mobileShowsTracking = Boolean(trackingBatchId && (trackingRunning || !canSubmit));
  const mobilePrimaryLabel = mobileShowsTracking
    ? (trackingRunning ? '刷新进度' : '看结果')
    : canSubmit ? primaryActionLabel : workflowStep !== 'review' && activeWorkflowStep.ready ? '下一步' : primaryActionLabel;
  const mobileStatusTitle = mobileShowsTracking
    ? `${progressModeLabel} · ${Math.round(trackingProgress)}%`
    : `${activeWorkflowStep.title} · ${canSubmit ? '可以启动' : submitHint}`;
  const mobileStatusDetail = mobileShowsTracking ? trackingMessage : activeWorkflowStep.detail;
  const runMobilePrimaryAction = () => {
    if (mobileShowsTracking) {
      setWorkflowStep('review');
      if (trackingMode === 'register') {
        void loadRegisterBatchProgress(activeRegisterBatchId, { silent: true });
      } else {
        void loadNurtureBatchSnapshot(activeBatchId);
        void loadBatchDetails(activeBatchId, { silent: true });
      }
      return;
    }
    if (canSubmit) {
      runPrimaryAction();
      return;
    }
    if (workflowStep !== 'review' && activeWorkflowStep.ready) {
      nextWorkflowStep();
      return;
    }
    runPrimaryAction();
  };

  return (
    <div className="relative flex h-full min-h-0 flex-col overflow-hidden rounded-lg border border-slate-200 bg-[#f4f6f8] text-slate-950 shadow-sm">
      <header className="shrink-0 border-b border-slate-200 bg-white">
        <div className="flex flex-col gap-3 px-4 py-3 2xl:flex-row 2xl:items-center 2xl:justify-between">
          <div className="min-w-0">
            <div className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-400">Nurture Operations</div>
            <div className="mt-1 flex flex-wrap items-end gap-x-3 gap-y-1">
              <h2 className="text-xl font-black leading-6 text-slate-950">养号工作台</h2>
              <span className="text-xs font-bold text-slate-500">{modeLabel} · {stopRuleShortLabel} · {interactionSummary || '仅浏览'}</span>
            </div>
          </div>

          <div className="flex min-w-0 flex-wrap items-center gap-2 2xl:justify-end">
            <div className="grid h-9 w-[220px] max-w-full grid-cols-2 rounded-md border border-slate-200 bg-slate-100 p-0.5">
              <button
                type="button"
                onClick={() => setAccountSourceMode('existing')}
                className={cn(
                  'flex min-w-0 items-center justify-center gap-1.5 rounded px-3 text-xs font-black transition',
                  accountSourceMode === 'existing' ? 'bg-white text-slate-950 shadow-sm' : 'text-slate-500 hover:text-slate-900',
                )}
              >
                <Users className="h-3.5 w-3.5" />
                已有号
              </button>
              <button
                type="button"
                onClick={() => setAccountSourceMode('new')}
                className={cn(
                  'flex min-w-0 items-center justify-center gap-1.5 rounded px-3 text-xs font-black transition',
                  accountSourceMode === 'new' ? 'bg-white text-slate-950 shadow-sm' : 'text-slate-500 hover:text-slate-900',
                )}
              >
                <UserPlus className="h-3.5 w-3.5" />
                新号
              </button>
            </div>
            <button
              type="button"
              onClick={() => {
                if (accountSourceMode === 'existing') {
                  void loadAccountsFastThenHydrate();
                } else {
                  void loadBootstrap({ silent: true, includeAccounts: false, includeRestoreSlots: false });
                }
              }}
              className="flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 text-xs font-black text-slate-600 transition hover:border-blue-200 hover:text-blue-700"
            >
              <RefreshCw className={cn('h-3.5 w-3.5', refreshing && 'animate-spin')} />
              刷新
            </button>
            <Link
              to="/nurture-settings"
              className="flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 text-xs font-black text-slate-600 transition hover:border-blue-200 hover:text-blue-700"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              设置
            </Link>
            <button
              type="button"
              onClick={runPrimaryAction}
              disabled={primaryActionDisabled}
              className={cn(
                'flex h-9 shrink-0 items-center justify-center gap-2 rounded-md px-4 text-xs font-black text-white transition',
                canSubmit ? 'bg-slate-950 hover:bg-slate-800' : 'bg-blue-600 hover:bg-blue-700',
              )}
              title={submitHint}
            >
              {submitting ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" fill="currentColor" />}
              {primaryActionLabel}
            </button>
          </div>
        </div>

        <div className={cn('hidden border-t border-slate-100 px-4 py-2 xl:block', workflowStep === 'dashboard' && 'xl:hidden')}>
            <div className="grid grid-cols-4 gap-2">
              {workflowSteps.map((step) => {
                const selected = step.id === activeWorkflowStep.id;
                return (
                  <button
                    type="button"
                    key={step.id}
                    onClick={() => setWorkflowStep(step.id)}
                    className={cn(
                      'grid min-h-12 grid-cols-[26px_minmax(0,1fr)_18px] items-center gap-2 rounded-md border px-2.5 py-2 text-left transition',
                      selected
                        ? 'border-slate-950 bg-slate-950 text-white'
                        : step.ready
                          ? 'border-emerald-100 bg-emerald-50 text-slate-800 hover:border-emerald-200'
                          : 'border-slate-200 bg-white text-slate-700 hover:border-blue-200 hover:bg-blue-50',
                    )}
                  >
                    <span
                      className={cn(
                        'grid h-6 w-6 place-items-center rounded text-[10px] font-black',
                        selected ? 'bg-white text-slate-950' : step.ready ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-500',
                      )}
                    >
                      {step.step}
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-[11px] font-black">{step.title}</span>
                      <span className={cn('mt-0.5 block truncate text-[10px] font-bold', selected ? 'text-white/65' : 'text-slate-500')} title={step.detail}>
                        {step.detail}
                      </span>
                    </span>
                    <span className={cn('grid h-4 w-4 place-items-center rounded-full', selected ? 'bg-white/15 text-white' : step.ready ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700')}>
                      {step.ready ? <CheckCircle2 className="h-3 w-3" /> : <AlertCircle className="h-3 w-3" />}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

      </header>

      <AnimatePresence>
        {(statusMessage || statusError) && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            className={cn(
              'mx-3 mt-3 flex shrink-0 items-start gap-2 rounded-lg border px-3 py-2 text-xs font-bold',
              statusError ? 'border-rose-200 bg-rose-50 text-rose-700' : 'border-emerald-200 bg-emerald-50 text-emerald-700',
            )}
          >
            {statusError ? <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" /> : <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />}
            <span className="min-w-0 break-words leading-4" title={statusError || statusMessage}>{statusError || statusMessage}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {trackingMode === 'nurture' && trackingBatchId && (
        <section className="mx-3 mt-3 shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-col gap-3 border-b border-slate-200 px-3 py-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <div className="text-sm font-black text-slate-950">实时养号监控</div>
                <StatusBadge status={trackingBatch?.status} />
                <span className="text-[10px] font-bold text-slate-400">约 4 秒刷新</span>
              </div>
              <div className="mt-1 truncate text-[11px] font-bold text-slate-500" title={trackingMessage}>{trackingMessage}</div>
            </div>
            <div className="grid shrink-0 grid-cols-4 divide-x divide-slate-200 overflow-hidden rounded-md border border-slate-200 bg-slate-50 text-center">
              {[
                ['正在养号', nurtureRunningCount, 'text-blue-700'],
                ['排队等待', nurtureWaitingCount, 'text-amber-700'],
                ['已经完成', nurtureCompletedCount, 'text-emerald-700'],
                ['动作记录', nurtureActionCount, 'text-slate-900'],
              ].map(([label, value, tone]) => (
                <div key={String(label)} className="min-w-[76px] px-2 py-1.5">
                  <div className={cn('text-sm font-black', String(tone))}>{String(value)}</div>
                  <div className="text-[9px] font-bold text-slate-400">{String(label)}</div>
                </div>
              ))}
            </div>
          </div>

          <div className="max-h-[42vh] overflow-y-auto custom-scrollbar">
            {nurtureLiveRows.length ? (
              <div className="divide-y divide-slate-100">
                {nurtureLiveRows.map(({ detail, accountKey, actions, target, timingSummary }) => {
                  const expanded = expandedBatchAccounts.includes(accountKey);
                  const latestAction = actions[0];
                  const currentTargetTitle = target.title || (target.url ? `目标笔记 ${extractNoteId(target.url)}` : '等待进入目标笔记');
                  return (
                    <div key={accountKey || detail?.account_name} className="bg-white">
                      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 px-3 py-2.5">
                        <button
                          type="button"
                          onClick={() => toggleBatchAccountMonitor(accountKey)}
                          className="grid min-w-0 grid-cols-[28px_minmax(0,1fr)] items-center gap-2 text-left"
                        >
                          <span className={cn(
                            'grid h-7 w-7 place-items-center rounded-full',
                            isActiveStatus(detail?.status) ? 'bg-blue-100 text-blue-700' : 'bg-slate-100 text-slate-500',
                          )}>
                            {isActiveStatus(detail?.status) ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
                          </span>
                          <span className="min-w-0">
                            <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
                              <span className="truncate text-xs font-black text-slate-900">{detail?.account_name || `账号 ${accountKey}`}</span>
                              <span className="text-[10px] font-bold text-slate-400">{detail?.device_name || '运行位置待确认'}</span>
                              <StatusBadge status={detail?.status} />
                            </span>
                            <span className="mt-0.5 flex min-w-0 flex-wrap items-center gap-x-2 text-[10px] font-bold text-slate-500">
                              <span className="max-w-[420px] truncate" title={currentTargetTitle}>{currentTargetTitle}</span>
                              {target.author && <span className="truncate">作者 {target.author}</span>}
                              {target.keyword && <span className="truncate text-blue-700">搜索词 {target.keyword}</span>}
                              {latestAction && (
                                <span className="truncate text-slate-700">
                                  最新：{latestAction.label} · {getLiveActionStatusLabel(latestAction.status)}
                                  {latestAction.durationSeconds !== null ? ` · ${formatDuration(latestAction.durationSeconds)}` : ''}
                                </span>
                              )}
                            </span>
                          </span>
                        </button>
                        <div className="flex items-center gap-1">
                          {target.url && (
                            <a
                              href={target.url}
                              target="_blank"
                              rel="noreferrer"
                              className="grid h-7 w-7 place-items-center rounded-md border border-slate-200 text-slate-500 transition hover:border-blue-200 hover:text-blue-700"
                              title="打开当前目标笔记"
                            >
                              <ExternalLink className="h-3.5 w-3.5" />
                            </a>
                          )}
                          <button
                            type="button"
                            onClick={() => toggleBatchAccountMonitor(accountKey)}
                            className="grid h-7 w-7 place-items-center rounded-md border border-slate-200 text-slate-500 transition hover:border-blue-200 hover:text-blue-700"
                            title={expanded ? '收起动作' : '展开动作'}
                          >
                            <ChevronDown className={cn('h-3.5 w-3.5 transition', expanded && 'rotate-180')} />
                          </button>
                        </div>
                      </div>

                      <AnimatePresence initial={false}>
                        {expanded && (
                          <motion.div
                            initial={{ height: 0, opacity: 0 }}
                            animate={{ height: 'auto', opacity: 1 }}
                            exit={{ height: 0, opacity: 0 }}
                            className="overflow-hidden"
                          >
                            <div className="border-t border-slate-100 bg-slate-50 px-3 py-3">
                              <div className="grid gap-2 text-[10px] font-bold text-slate-500 md:grid-cols-4">
                                <div><span className="text-slate-400">目标</span><div className="mt-0.5 break-words text-[11px] font-black text-slate-800">{currentTargetTitle}</div></div>
                                <div><span className="text-slate-400">作者</span><div className="mt-0.5 break-words text-[11px] font-black text-slate-800">{target.author || '--'}</div></div>
                                <div><span className="text-slate-400">搜索词</span><div className="mt-0.5 break-words text-[11px] font-black text-slate-800">{target.keyword || '--'}</div></div>
                                <div><span className="text-slate-400">当前阶段</span><div className="mt-0.5 break-words text-[11px] font-black text-slate-800">{detail?.message || detail?.current_stage || '--'}</div></div>
                              </div>

                              {timingSummary.recordCount > 0 && (
                                <div className="mt-3 space-y-2">
                                  <div className="flex items-center justify-between">
                                    <span className="flex items-center gap-1 text-[10px] font-black text-slate-700"><Clock className="h-3 w-3" />耗时统计</span>
                                    <span className="text-[9px] font-bold text-slate-400">共 {timingSummary.recordCount} 条可计时记录</span>
                                  </div>
                                  <TimingSummaryTable title="账号级外围阶段" items={timingSummary.stages} />
                                  <TimingSummaryTable title="搜索、点击与互动动作" items={timingSummary.actions} />
                                </div>
                              )}

                              <div className="mt-3 overflow-hidden rounded-md border border-slate-200 bg-white">
                                {batchStepsLoadingAccounts.includes(accountKey) && !actions.length ? (
                                  <div className="flex items-center gap-2 px-3 py-4 text-[11px] font-bold text-slate-400"><LoaderCircle className="h-3.5 w-3.5 animate-spin" />正在读取动作</div>
                                ) : actions.length ? (
                                  <div className="overflow-x-auto custom-scrollbar">
                                    <div className="min-w-[720px]">
                                      <div className="grid grid-cols-[90px_78px_minmax(0,1fr)_90px_110px] border-b border-slate-200 bg-slate-50 px-2 py-1.5 text-[9px] font-black text-slate-400">
                                        <span>时间</span><span>动作</span><span>目标 / 结果</span><span>耗时</span><span>状态</span>
                                      </div>
                                      <div className="max-h-56 divide-y divide-slate-100 overflow-y-auto custom-scrollbar">
                                        {actions.slice(0, 30).map((action) => {
                                          const ActionIcon = action.label === '点赞'
                                            ? Heart
                                            : action.label === '收藏'
                                              ? Bookmark
                                              : action.label === '评论'
                                                ? MessageSquare
                                                : action.label === '关注'
                                                  ? UserPlus
                                                  : action.label === '搜索'
                                                    ? Search
                                                    : action.label === '浏览'
                                                      ? Eye
                                                      : ExternalLink;
                                          const isActionRunning = ['running', 'started', 'pending', 'processing'].includes(action.status.toLowerCase());
                                          const actionTimingTitle = [
                                            action.startedAt ? `开始 ${formatDateTime(action.startedAt)}` : '',
                                            action.finishedAt ? `结束 ${formatDateTime(action.finishedAt)}` : '',
                                          ].filter(Boolean).join(' · ');
                                          return (
                                            <div key={action.key} className="grid grid-cols-[90px_78px_minmax(0,1fr)_90px_110px] items-center gap-0 px-2 py-2 text-[10px] font-bold text-slate-500">
                                              <span className="truncate" title={action.timestamp}>{action.timestamp ? formatDateTime(action.timestamp) : '--'}</span>
                                              <span className="flex items-center gap-1 font-black text-slate-700"><ActionIcon className="h-3 w-3" />{action.label}</span>
                                              <span className="min-w-0">
                                                <span className="block truncate text-slate-700" title={action.noteTitle || action.noteUrl || action.message}>{action.noteTitle || action.noteUrl || action.message || currentTargetTitle}</span>
                                                {(action.message || action.keyword) && <span className="mt-0.5 block truncate text-[9px] text-slate-400">{action.message || `搜索词 ${action.keyword}`}</span>}
                                              </span>
                                              <span className="truncate font-black text-slate-700" title={actionTimingTitle}>
                                                {action.durationSeconds !== null ? formatDuration(action.durationSeconds) : isActionRunning ? '计时中' : '--'}
                                              </span>
                                              <span className={cn('inline-flex w-fit rounded border px-1.5 py-0.5 text-[9px] font-black', getLiveActionTone(action.status))}>{getLiveActionStatusLabel(action.status)}</span>
                                            </div>
                                          );
                                        })}
                                      </div>
                                    </div>
                                  </div>
                                ) : (
                                  <div className="px-3 py-4 text-[11px] font-bold text-slate-400">当前阶段尚未产生点击、浏览或互动动作；启动后会自动刷新。</div>
                                )}
                              </div>
                            </div>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="flex items-center gap-2 px-3 py-4 text-[11px] font-bold text-slate-400">
                <LoaderCircle className={cn('h-3.5 w-3.5', batchDetailsLoading && 'animate-spin')} />
                正在读取批次账号和实时动作
              </div>
            )}
          </div>
        </section>
      )}

      <div className={cn(
        'grid min-h-0 flex-1 gap-3 overflow-hidden p-3 pb-20 xl:pb-3',
        workflowStep === 'dashboard'
          ? 'xl:grid-cols-1'
          : 'xl:grid-cols-[minmax(0,1fr)_330px] 2xl:grid-cols-[minmax(0,1fr)_360px]',
      )}>
        <aside className="hidden min-h-0 flex-col overflow-hidden rounded-lg border border-slate-200 bg-white">
          <div className="shrink-0 border-b border-slate-200 px-3 py-3">
            <div className="text-[10px] font-black uppercase tracking-[0.16em] text-slate-400">Batch Flow</div>
            <div className="mt-1 text-sm font-black text-slate-950">按步骤完成</div>
            <div className="mt-1 text-[11px] font-bold leading-5 text-slate-500">只看当前这一步，右侧随时检查能否开跑。</div>
          </div>

          <div className="flex gap-2 overflow-x-auto border-b border-slate-200 p-2 custom-scrollbar xl:min-h-0 xl:flex-1 xl:flex-col xl:overflow-y-auto xl:border-b-0">
            {workflowSteps.map((step) => {
              const selected = step.id === activeWorkflowStep.id;
              return (
                <button
                  type="button"
                  key={step.id}
                  onClick={() => setWorkflowStep(step.id)}
                  className={cn(
                    'grid min-w-[170px] grid-cols-[34px_minmax(0,1fr)_18px] items-center gap-2 rounded-lg border px-2.5 py-2.5 text-left transition xl:min-w-0',
                    selected
                      ? 'border-slate-950 bg-slate-950 text-white shadow-sm'
                      : step.ready
                        ? 'border-emerald-100 bg-emerald-50/80 text-slate-800 hover:border-emerald-200'
                        : 'border-slate-200 bg-white text-slate-700 hover:border-blue-200 hover:bg-blue-50',
                  )}
                >
                  <span
                    className={cn(
                      'grid h-8 w-8 place-items-center rounded-md text-[11px] font-black',
                      selected
                        ? 'bg-white text-slate-950'
                        : step.ready
                          ? 'bg-emerald-100 text-emerald-700'
                          : 'bg-slate-100 text-slate-500',
                    )}
                  >
                    {step.step}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-xs font-black">{step.title}</span>
                    <span className={cn('mt-0.5 block truncate text-[10px] font-bold', selected ? 'text-white/65' : 'text-slate-500')} title={step.detail}>
                      {step.detail}
                    </span>
                  </span>
                  <span className={cn('grid h-4 w-4 place-items-center rounded-full', selected ? 'bg-white/15 text-white' : step.ready ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700')}>
                    {step.ready ? <CheckCircle2 className="h-3 w-3" /> : <AlertCircle className="h-3 w-3" />}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="hidden shrink-0 border-t border-slate-200 p-3 xl:block">
            <div className="grid grid-cols-2 gap-2 text-center">
              <div className="rounded-md bg-slate-50 px-2 py-2">
                <div className="text-[10px] font-bold text-slate-400">账号</div>
                <div className="mt-0.5 text-lg font-black text-slate-950">{displayAccountCount}</div>
              </div>
              <div className="rounded-md bg-slate-50 px-2 py-2">
                <div className="text-[10px] font-bold text-slate-400">任务包</div>
                <div className="mt-0.5 text-lg font-black text-slate-950">{taskPackageCount}</div>
              </div>
            </div>
            <button
              type="button"
              onClick={nextWorkflowStep}
              disabled={workflowStep === 'review'}
              className={cn(
                'mt-3 flex h-9 w-full items-center justify-center gap-1.5 rounded-md text-xs font-black transition',
                workflowStep === 'review'
                  ? 'cursor-not-allowed bg-slate-100 text-slate-400'
                  : 'bg-blue-600 text-white hover:bg-blue-700',
              )}
            >
              下一步
              <ChevronsRight className="h-4 w-4" />
            </button>
          </div>
        </aside>

        <main className="flex min-h-0 flex-col overflow-hidden rounded-lg border border-slate-200 bg-white">
          <div className="shrink-0 border-b border-slate-200 bg-white px-4 py-3">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
              <div className="min-w-0">
                <div className="text-[10px] font-black uppercase tracking-[0.16em] text-slate-400">{activeWorkflowStep.step} / {activeWorkflowStep.action}</div>
                <div className="mt-1 flex flex-wrap items-center gap-2">
                  <h3 className="text-lg font-black leading-6 text-slate-950">{workflowStepTitle}</h3>
                  <span
                    className={cn(
                      'rounded-md px-2 py-1 text-[11px] font-black',
                      activeWorkflowStep.ready ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700',
                    )}
                  >
                    {activeWorkflowStep.ready ? '已就绪' : '待完成'}
                  </span>
                </div>
                <div className="mt-1 max-w-3xl text-xs font-bold leading-5 text-slate-500">{workflowStepHint}</div>
              </div>
              {workflowStep !== 'dashboard' && (
                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      if (workflowStep === 'targets') setWorkflowStep('accounts');
                      else if (workflowStep === 'strategy') setWorkflowStep('targets');
                      else if (workflowStep === 'review') setWorkflowStep('strategy');
                    }}
                    disabled={workflowStep === 'accounts'}
                    className={cn(
                      'h-9 rounded-md border px-3 text-xs font-black transition',
                      workflowStep === 'accounts'
                        ? 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400'
                        : 'border-slate-200 bg-white text-slate-600 hover:border-blue-200 hover:text-blue-700',
                    )}
                  >
                    上一步
                  </button>
                  {workflowStep === 'review' ? (
                    <button
                      type="button"
                      onClick={runPrimaryAction}
                      disabled={primaryActionDisabled}
                      className={cn(
                        'flex h-9 items-center justify-center gap-2 rounded-md px-4 text-xs font-black text-white transition',
                        canSubmit ? 'bg-slate-950 hover:bg-slate-800' : 'bg-blue-600 hover:bg-blue-700',
                      )}
                      title={submitHint}
                    >
                      {submitting ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" fill="currentColor" />}
                      {primaryActionLabel}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={nextWorkflowStep}
                      className="flex h-9 items-center justify-center gap-1.5 rounded-md bg-slate-950 px-4 text-xs font-black text-white transition hover:bg-slate-800"
                    >
                      下一步
                      <ChevronsRight className="h-4 w-4" />
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto bg-slate-50/70 p-3 custom-scrollbar">
            <AnimatePresence mode="wait">
              <motion.div
                key={workflowStep}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.16 }}
                className="min-h-full"
              >
                {workflowStep === 'dashboard' && (
                  <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_380px]">
                    <section className="overflow-hidden rounded-lg border border-slate-200 bg-white">
                      <div className="border-b border-slate-200 px-4 py-3">
                        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <div className="text-sm font-black text-slate-950">目标工作台</div>
                              <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-black text-slate-600">{dashboardTargetReadyText}</span>
                            </div>
                            <div className="mt-0.5 truncate text-[11px] font-bold text-slate-500" title={targetSummaryDetail}>
                              粘贴分享文案后，封面、评论语、追踪状态都在每条笔记旁边处理
                            </div>
                          </div>
                          <div className="flex shrink-0 flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={pasteTargetFromClipboard}
                              disabled={activeTargetSummary?.isHomeFeedGroup}
                              className={cn(
                                'flex h-9 items-center justify-center gap-1.5 rounded-md border px-3 text-xs font-black transition',
                                activeTargetSummary?.isHomeFeedGroup
                                  ? 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400'
                                  : 'border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100',
                              )}
                            >
                              <ClipboardPaste className="h-4 w-4" />
                              智能粘贴
                            </button>
                            <button
                              type="button"
                              onClick={extractActiveTargetReferences}
                              disabled={targetReferenceLoading || activeTargetSummary?.isHomeFeedGroup || !(activeTargetSummary?.targetNoteCount || 0)}
                              className={cn(
                                'flex h-9 items-center justify-center gap-1.5 rounded-md border px-3 text-xs font-black transition',
                                targetReferenceLoading || activeTargetSummary?.isHomeFeedGroup || !(activeTargetSummary?.targetNoteCount || 0)
                                  ? 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400'
                                  : 'border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100',
                              )}
                            >
                              {targetReferenceLoading ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                              {targetReferenceLoading && targetReferenceProgress ? `${targetReferenceProgress.current}/${targetReferenceProgress.total}` : '重新提取'}
                            </button>
                            {commentMode === 'ai_from_note' && aiCommentTargetRows.length > 0 && (
                              <button
                                type="button"
                                onClick={() => setCommentPreviewConfirmed(true)}
                                disabled={!aiCommentsComplete}
                                className={cn(
                                  'flex h-9 items-center justify-center gap-1.5 rounded-md border px-3 text-xs font-black transition',
                                  aiCommentsComplete
                                    ? commentPreviewConfirmed
                                      ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                                      : 'border-amber-200 bg-amber-50 text-amber-700 hover:bg-amber-100'
                                    : 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400',
                                )}
                              >
                                <CheckCircle2 className="h-4 w-4" />
                                {commentPreviewConfirmed ? '评论已确认' : '确认全部评论'}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setWorkflowStep('targets')}
                              className="flex h-9 items-center justify-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 text-xs font-black text-slate-700 transition hover:border-blue-200 hover:text-blue-700"
                            >
                              <TextCursorInput className="h-4 w-4" />
                              任务包
                            </button>
                          </div>
                        </div>
                        <div className="mt-3 grid grid-cols-4 gap-1.5 text-[10px] font-black text-slate-500">
                          {[
                            ['目标', activeTargetSummary?.targetNoteCount || 0],
                            ['封面', `${dashboardCoverReadyCount}/${dashboardTargetRows.length || 0}`],
                            ['评论', `${dashboardCommentReadyCount}/${dashboardTargetRows.length || 0}`],
                            ['追踪', `${dashboardSavedCount}/${dashboardTargetRows.length || 0}`],
                          ].map(([label, value]) => (
                            <div key={label} className="rounded-md bg-slate-50 px-1.5 py-1.5">
                              <span className="block text-slate-400">{label}</span>
                              <span className="mt-0.5 block text-xs font-black text-slate-950">{value}</span>
                            </div>
                          ))}
                        </div>
                      </div>

                      <div className="grid lg:grid-cols-[340px_minmax(0,1fr)]">
                        <div className="border-b border-slate-200 bg-slate-50/70 p-3 lg:border-b-0 lg:border-r lg:p-4">
                          <label className="block">
                            <span className="mb-1 flex items-center justify-between text-[11px] font-black text-slate-500">
                              <span className="flex items-center gap-1.5">
                                <Package className="h-3.5 w-3.5 text-blue-600" />
                                分享文案 / 笔记链接
                              </span>
                              <span>{activeTargetSummary?.targetNoteCount || 0} 条</span>
                            </span>
                            <textarea
                              id="nurture-workflow-target-links"
                              value={activeTargetGroup.noteText}
                              onChange={(event) => handleTargetLinksChange(event.target.value)}
                              onPaste={handleTargetPaste}
                              disabled={activeTargetSummary?.isHomeFeedGroup}
                              className={cn(
                                textareaBaseClass,
                                'h-28 text-slate-800 lg:h-32',
                                activeTargetSummary?.isHomeFeedGroup
                                  ? 'border-slate-100 bg-slate-100 text-slate-400'
                                  : 'border-blue-200 bg-blue-50/50 focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-500/10',
                              )}
                              placeholder="直接粘贴整段小红书分享文案；会自动拆链接、提取快照、生成评论语"
                            />
                          </label>
                          <label className="mt-3 block">
                            <span className="mb-1 flex items-center justify-between text-[11px] font-black text-slate-500">
                              <span className="flex items-center gap-1.5">
                                <Search className="h-3.5 w-3.5 text-blue-600" />
                                搜索词入口
                              </span>
                              <span>{activeTargetSummary?.searchKeywordCount || 0} 个</span>
                            </span>
                            <textarea
                              value={activeTargetGroup.keywordText}
                              onChange={(event) => updateTargetGroup(activeTargetGroup.id, { keywordText: event.target.value })}
                              disabled={activeTargetSummary?.isHomeFeedGroup}
                              placeholder="可以不填；要固定搜索入口时每行一个"
                              className={cn(
                                textareaBaseClass,
                                'h-16 text-slate-900',
                                activeTargetSummary?.isHomeFeedGroup
                                  ? 'border-slate-100 bg-slate-100 text-slate-400'
                                  : 'border-slate-200 bg-white focus:border-blue-500 focus:ring-2 focus:ring-blue-500/10',
                              )}
                            />
                          </label>
                          {targetReferenceError && (
                            <div className="mt-3 rounded-md border border-rose-100 bg-rose-50 px-3 py-2 text-[11px] font-bold text-rose-700">{targetReferenceError}</div>
                          )}
                        </div>

                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-2.5">
                            <div className="min-w-0">
                              <div className="text-xs font-black text-slate-900">目标队列</div>
                              <div className="mt-0.5 truncate text-[10px] font-bold text-slate-500">{dashboardTargetReadyText}</div>
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                              {targetReferenceLoading && targetReferenceProgress && (
                                <span className="rounded bg-indigo-50 px-2 py-1 text-[10px] font-black text-indigo-700">
                                  {targetReferenceProgress.label} · {targetReferenceProgress.current}/{targetReferenceProgress.total}
                                </span>
                              )}
                              {activeDetailedReferenceDrafts.length > 1 && (
                                <button
                                  type="button"
                                  onClick={saveAllTargetReferencesToTracking}
                                  disabled={!unsavedReferenceDrafts.length || savingReferenceCount > 0}
                                  className="h-7 rounded-md border border-slate-200 bg-white px-2.5 text-[11px] font-black text-slate-700 transition hover:border-blue-200 hover:text-blue-700 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400"
                                >
                                  {savingReferenceCount > 0 ? '保存中' : unsavedReferenceDrafts.length ? `保存 ${unsavedReferenceDrafts.length}` : '已保存'}
                                </button>
                              )}
                              <Link to="/tracking" className="text-[11px] font-black text-blue-700 hover:text-blue-800">
                                发布追踪
                              </Link>
                            </div>
                          </div>
                          <div className="max-h-[650px] overflow-y-auto custom-scrollbar">
                            {activeTargetSummary?.isHomeFeedGroup ? (
                              <div className="px-4 py-14 text-center text-xs font-bold text-slate-400">主页热身模式不需要目标笔记队列</div>
                            ) : dashboardTargetRows.length ? (
                              <div className="divide-y divide-slate-100">
                                {dashboardTargetRows.map((item: any) => {
                                  const draft = item.referenceDraft as TargetReferenceDraft | undefined;
                                  const draftUrl = draft?.url || item.note.url;
                                  const comments = splitCommentLines(draft?.commentsText || '');
                                  const commentIssue = describeCommentIssue(draft);
                                  const title = draft?.title || item.note.noteId || '目标笔记';
                                  const cover = draft?.cover || NOTE_PLACEHOLDER;
                                  const coverReady = cover && cover !== NOTE_PLACEHOLDER && !cover.startsWith('data:image/svg+xml');
                                  const statusLabel = draft?.saving ? '保存中' : draft?.saved ? '已进发布追踪' : draft ? '待保存' : '等待提取';
                                  const rawFetchStatus = String(draft?.fetchStatus || '').trim().toLowerCase();
                                  const fetchStatusLabel = rawFetchStatus === 'fetched'
                                    ? '快照完整'
                                    : (rawFetchStatus && !['provided', 'manual', 'tracked'].includes(rawFetchStatus) ? draft?.fetchStatus : '');
                                  return (
                                    <div key={`${item.note.url}-${item.index}`} className="grid gap-3 p-3 md:grid-cols-[82px_minmax(0,1fr)] 2xl:grid-cols-[82px_minmax(0,1fr)_minmax(260px,0.85fr)]">
                                      <a href={draftUrl} target="_blank" rel="noreferrer" className="block w-[82px]">
                                        <img
                                          src={cover}
                                          alt={title}
                                          className="h-[112px] w-[82px] rounded-md bg-slate-100 object-cover"
                                          onError={(event) => {
                                            event.currentTarget.src = NOTE_PLACEHOLDER;
                                          }}
                                        />
                                      </a>
                                      <div className="min-w-0">
                                        <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-black">
                                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-700">#{item.index + 1}</span>
                                          <span className={cn('rounded px-1.5 py-0.5', item.keyword ? 'bg-blue-50 text-blue-700' : 'bg-amber-50 text-amber-700')}>{item.keyword || '后台自动补搜索词'}</span>
                                          <span className={cn(draft?.saved ? 'text-emerald-600' : draft?.saving ? 'text-indigo-600' : 'text-slate-500')}>{statusLabel}</span>
                                          <span className={coverReady ? 'text-emerald-600' : 'text-slate-400'}>{coverReady ? '封面已取' : '待封面'}</span>
                                        </div>
                                        <input
                                          value={title}
                                          onChange={(event) => updateTargetReferenceDraft(draftUrl, { title: event.target.value, saved: false })}
                                          disabled={!draft}
                                          className="mt-2 h-9 w-full rounded-md border border-slate-200 bg-slate-50 px-2.5 text-xs font-black text-slate-900 outline-none transition disabled:text-slate-400 focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-500/10"
                                          placeholder="标题"
                                        />
                                        <div className="mt-2 flex flex-wrap items-center gap-2 text-[10px] font-bold text-slate-500">
                                          <span className="truncate">{draft?.authorName || '作者待识别'}</span>
                                          <span>{comments.length ? `${comments.length} 条评论语` : '评论待生成'}</span>
                                          {fetchStatusLabel && <span>{fetchStatusLabel}</span>}
                                          {draft?.fetchError && !comments.length && <span className="text-rose-600">{normalizeCommentFetchError(draft.fetchError)}</span>}
                                        </div>
                                        <div className="mt-2 flex flex-wrap items-center gap-2">
                                          <button
                                            type="button"
                                            onClick={() => draft && saveTargetReferenceToTracking(draft)}
                                            disabled={!draft || draft.saving}
                                            className="h-7 rounded-md bg-slate-900 px-2.5 text-[10px] font-black text-white transition hover:bg-slate-800 disabled:bg-slate-300"
                                          >
                                            {draft?.saving ? '保存中' : draft?.saved ? '重新保存' : '保存追踪'}
                                          </button>
                                          <a href={draftUrl} target="_blank" rel="noreferrer" className="truncate text-[11px] font-bold text-blue-700 hover:text-blue-800">
                                            原链接
                                          </a>
                                        </div>
                                      </div>
                                      <div className="min-w-0 md:col-start-2 2xl:col-start-auto">
                                        <div className="mb-1 flex items-center justify-between gap-2 text-[10px] font-black">
                                          <span className="text-slate-500">评论语</span>
                                          {comments.length ? <span className="text-emerald-600">{comments.length} 条</span> : null}
                                        </div>
                                        <textarea
                                          value={draft?.commentsText || ''}
                                          onChange={(event) => {
                                            updateTargetReferenceDraft(draftUrl, { commentsText: event.target.value, saved: false });
                                            setCommentPool((prev) => mergeUniqueLines(prev, splitCommentLines(event.target.value)));
                                          }}
                                          disabled={!draft}
                                          className="h-[92px] w-full resize-none rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold leading-5 text-slate-700 outline-none placeholder:text-slate-400 transition disabled:text-slate-400 focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-500/10"
                                          placeholder={comments.length ? '每行一条评论语' : (commentIssue || '每行一条评论语，AI 生成失败会直接显示原因')}
                                        />
                                        {!comments.length && commentIssue && (
                                          <div className="mt-1.5 flex items-start gap-1.5 rounded-md border border-amber-100 bg-amber-50 px-2 py-1.5 text-[10px] font-bold leading-4 text-amber-700">
                                            <AlertCircle className="mt-0.5 h-3 w-3 shrink-0" />
                                            <span className="min-w-0 break-words">{commentIssue}</span>
                                          </div>
                                        )}
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            ) : (
                              <div className="px-4 py-14 text-center">
                                <div className="mx-auto grid h-10 w-10 place-items-center rounded-md bg-blue-50 text-blue-700">
                                  <Package className="h-5 w-5" />
                                </div>
                                <div className="mt-3 text-xs font-black text-slate-800">粘贴小红书分享文案后自动生成目标队列</div>
                                <div className="mt-1 text-[11px] font-bold text-slate-400">每条笔记会自动提取封面、正文快照和评论语，并写入发布追踪</div>
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                      {!dashboardTargetRows.length && commentPreviewItems.length > 0 && (
                        <div className="border-t border-slate-200 bg-slate-50 px-4 py-3">
                          <div className="text-xs font-black text-slate-900">评论预览</div>
                          <div className="mt-2 grid gap-2 sm:grid-cols-2">
                            {commentPreviewItems.map((item, index) => (
                              <label key={`${item.draft_url || item.note_url || item.display_label || index}`} className="block rounded-md border border-slate-200 bg-white p-2">
                                <span className="mb-1 block truncate text-[11px] font-black text-slate-700">{item.display_label || item.title || `目标笔记 ${index + 1}`}</span>
                                <textarea
                                  value={safeArray(item.comments).join('\n')}
                                  onChange={(event) => updatePreviewItemComments(index, event.target.value)}
                                  className="h-20 w-full resize-none rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-xs font-semibold leading-5 text-slate-700 outline-none focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-500/10"
                                  placeholder={item.provider_status || normalizeCommentFetchError(item.fetch_error) || 'AI 未返回评论'}
                                />
                              </label>
                            ))}
                          </div>
                        </div>
                      )}
                    </section>

                    <section className="hidden">
                      <div className="flex flex-col gap-3 border-b border-slate-200 px-4 py-3 lg:flex-row lg:items-center lg:justify-between">
                        <div className="min-w-0">
                          <div className="text-sm font-black text-slate-950">目标笔记</div>
                          <div className="mt-0.5 truncate text-[11px] font-bold text-slate-500" title={targetSummaryDetail}>{targetSummaryDetail}</div>
                        </div>
                        <div className="flex shrink-0 flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={pasteTargetFromClipboard}
                            disabled={activeTargetSummary?.isHomeFeedGroup}
                            className={cn(
                              'flex h-9 items-center justify-center gap-1.5 rounded-md border px-3 text-xs font-black transition',
                              activeTargetSummary?.isHomeFeedGroup
                                ? 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400'
                                : 'border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100',
                            )}
                          >
                            <ClipboardPaste className="h-4 w-4" />
                            智能粘贴
                          </button>
                          <button
                            type="button"
                            onClick={extractActiveTargetReferences}
                            disabled={targetReferenceLoading || activeTargetSummary?.isHomeFeedGroup || !(activeTargetSummary?.targetNoteCount || 0)}
                            className={cn(
                              'flex h-9 items-center justify-center gap-1.5 rounded-md border px-3 text-xs font-black transition',
                              targetReferenceLoading || activeTargetSummary?.isHomeFeedGroup || !(activeTargetSummary?.targetNoteCount || 0)
                                ? 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400'
                                : 'border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100',
                            )}
                          >
                            {targetReferenceLoading ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                            {targetReferenceLoading && targetReferenceProgress ? `${targetReferenceProgress.current}/${targetReferenceProgress.total}` : '重新提取'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setWorkflowStep('targets')}
                            className="flex h-9 items-center justify-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 text-xs font-black text-slate-700 transition hover:border-blue-200 hover:text-blue-700"
                          >
                            <TextCursorInput className="h-4 w-4" />
                            任务包
                          </button>
                        </div>
                      </div>

                      <div className="grid gap-3 p-4 lg:grid-cols-[minmax(0,1fr)_280px]">
                        <div className="min-w-0">
                          <label className="block min-w-0">
                            <span className="mb-1 flex items-center justify-between text-[11px] font-black text-slate-500">
                              <span className="flex items-center gap-1.5">
                                <Package className="h-3.5 w-3.5 text-blue-600" />
                                小红书分享文案 / 笔记链接
                              </span>
                              <span>{activeTargetSummary?.targetNoteCount || 0} 条</span>
                            </span>
                            <textarea
                              id="nurture-workflow-target-links-legacy"
                              value={activeTargetGroup.noteText}
                              onChange={(event) => handleTargetLinksChange(event.target.value)}
                              onPaste={handleTargetPaste}
                              disabled={activeTargetSummary?.isHomeFeedGroup}
                              className={cn(
                                textareaBaseClass,
                                'h-32 text-slate-800 md:h-48',
                                activeTargetSummary?.isHomeFeedGroup
                                  ? 'border-slate-100 bg-slate-100 text-slate-400'
                                  : 'border-blue-200 bg-blue-50/50 focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-500/10',
                              )}
                              placeholder="直接粘贴整段小红书分享文案；会自动拆链接、提取快照、生成评论语"
                            />
                          </label>

                          <label className="mt-3 block min-w-0">
                            <span className="mb-1 flex items-center justify-between text-[11px] font-black text-slate-500">
                              <span className="flex items-center gap-1.5">
                                <Search className="h-3.5 w-3.5 text-blue-600" />
                                搜索词
                              </span>
                              <span>{activeTargetSummary?.searchKeywordCount || 0} 个</span>
                            </span>
                            <textarea
                              value={activeTargetGroup.keywordText}
                              onChange={(event) => updateTargetGroup(activeTargetGroup.id, { keywordText: event.target.value })}
                              disabled={activeTargetSummary?.isHomeFeedGroup}
                              placeholder="可以不填；要固定搜索入口时每行一个"
                              className={cn(
                                textareaBaseClass,
                                'h-14 text-slate-900 md:h-20',
                                activeTargetSummary?.isHomeFeedGroup
                                  ? 'border-slate-100 bg-slate-100 text-slate-400'
                                  : 'border-slate-200 bg-white focus:border-blue-500 focus:ring-2 focus:ring-blue-500/10',
                              )}
                            />
                          </label>
                        </div>

                        <div className="min-w-0 rounded-lg border border-slate-200 bg-slate-50">
                          <div className="border-b border-slate-200 px-3 py-2 text-[11px] font-black text-slate-600">搜索对应</div>
                          <div className="max-h-[332px] overflow-y-auto p-2 custom-scrollbar">
                            {activeTargetSummary?.isHomeFeedGroup ? (
                              <div className="rounded-md border border-dashed border-slate-200 bg-white px-3 py-8 text-center text-xs font-bold text-slate-400">主页热身不进搜索</div>
                            ) : activeTargetSummary?.mappings.length ? (
                              <div className="space-y-1.5">
                                {activeTargetSummary.mappings.map((item) => (
                                  <div key={`${item.note.url}-${item.index}`} className="grid grid-cols-[22px_36px_minmax(0,1fr)] items-center gap-2 rounded-md bg-white px-2 py-1.5">
                                    <span className="grid h-5 w-5 place-items-center rounded bg-blue-50 text-[10px] font-black text-blue-700">{item.index + 1}</span>
                                    <img
                                      src={item.referenceDraft?.cover || NOTE_PLACEHOLDER}
                                      alt={item.referenceDraft?.title || item.note.noteId || '目标笔记'}
                                      className="h-11 w-8 rounded bg-slate-100 object-cover"
                                      onError={(event) => {
                                        event.currentTarget.src = NOTE_PLACEHOLDER;
                                      }}
                                    />
                                    <div className="min-w-0">
                                      <div className={cn('truncate text-[10px] font-black leading-4', item.keyword ? 'text-slate-800' : 'text-amber-600')}>
                                        {item.keyword || '后台自动补关键词'}
                                      </div>
                                      <div className="truncate text-[9px] font-semibold leading-4 text-slate-400">
                                        {item.referenceDraft?.title || item.note.noteId || item.note.url}
                                      </div>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            ) : (
                              <div className="rounded-md border border-dashed border-slate-200 bg-white px-3 py-8 text-center text-xs font-bold text-slate-400">粘贴链接后自动显示</div>
                            )}
                          </div>
                        </div>
                      </div>

                      {(activeReferenceDrafts.length > 0 || commentPreviewItems.length > 0 || targetReferenceError) && (
                        <div className="border-t border-slate-200 bg-slate-50 p-4">
                          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <div className="text-sm font-black text-slate-950">笔记快照与评论语</div>
                              <div className="mt-0.5 text-[11px] font-bold text-slate-500">封面、标题和评论语在这里直接改，保存后进发布追踪。</div>
                            </div>
                            {activeDetailedReferenceDrafts.length > 0 && (
                              <Link to="/tracking" className="text-[11px] font-black text-blue-700 hover:text-blue-800">
                                去发布追踪
                              </Link>
                            )}
                          </div>
                          {targetReferenceError && (
                            <div className="mb-2 rounded-md border border-rose-100 bg-rose-50 px-3 py-2 text-[11px] font-bold text-rose-700">{targetReferenceError}</div>
                          )}
                          <div className="grid gap-2 xl:grid-cols-2">
                            {(activeDetailedReferenceDrafts.length ? activeDetailedReferenceDrafts : activeReferenceDrafts).map((draft: TargetReferenceDraft) => {
                              const commentIssue = describeCommentIssue(draft);
                              const hasComments = Boolean(splitCommentLines(draft.commentsText).length);
                              return (
                                <div key={draft.url} className="grid min-w-0 grid-cols-[78px_minmax(0,1fr)] gap-3 rounded-lg border border-slate-200 bg-white p-2">
                                  <img
                                    src={draft.cover || NOTE_PLACEHOLDER}
                                    alt={draft.title || '目标笔记'}
                                    className="h-[108px] w-[78px] rounded-md bg-slate-100 object-cover"
                                    onError={(event) => {
                                      event.currentTarget.src = NOTE_PLACEHOLDER;
                                    }}
                                  />
                                  <div className="min-w-0">
                                    <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-black text-slate-500">
                                      <span className="rounded bg-blue-50 px-1.5 py-0.5 text-blue-700">{draft.category || activeTargetGroup.name}</span>
                                      {draft.saved && <span className="text-emerald-600">已进发布追踪</span>}
                                      {!hasComments && commentIssue && <span className="text-amber-600">{commentIssue}</span>}
                                    </div>
                                    <input
                                      value={draft.title}
                                      onChange={(event) => updateTargetReferenceDraft(draft.url, { title: event.target.value })}
                                      className="mt-1.5 h-8 w-full rounded-md border border-slate-200 bg-slate-50 px-2 text-xs font-black text-slate-900 outline-none focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-500/10"
                                      placeholder="标题"
                                    />
                                    <textarea
                                      value={draft.commentsText}
                                      onChange={(event) => {
                                        updateTargetReferenceDraft(draft.url, { commentsText: event.target.value, saved: false });
                                        setCommentPool((prev) => mergeUniqueLines(prev, splitCommentLines(event.target.value)));
                                      }}
                                      className="mt-1.5 h-16 w-full resize-none rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-xs font-semibold leading-5 text-slate-700 outline-none placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-500/10"
                                      placeholder="每行一条评论语"
                                    />
                                    <div className="mt-1.5 flex flex-wrap items-center gap-2">
                                      <button
                                        type="button"
                                        onClick={() => saveTargetReferenceToTracking(draft)}
                                        disabled={draft.saving}
                                        className="h-7 rounded-md bg-slate-900 px-2.5 text-[10px] font-black text-white transition hover:bg-slate-800 disabled:bg-slate-300"
                                      >
                                        {draft.saving ? '保存中' : draft.saved ? '重新保存' : '保存'}
                                      </button>
                                      <a href={draft.url} target="_blank" rel="noreferrer" className="truncate text-[11px] font-bold text-blue-700 hover:text-blue-800">
                                        原链接
                                      </a>
                                      {hasComments && <span className="text-[10px] font-black text-emerald-600">{splitCommentLines(draft.commentsText).length} 条评论</span>}
                                    </div>
                                  </div>
                                </div>
                              );
                            })}
                            {!activeReferenceDrafts.length && commentPreviewItems.map((item, index) => (
                              <label key={`${item.draft_url || item.note_url || item.display_label || index}`} className="block rounded-lg border border-slate-200 bg-white p-2">
                                <span className="mb-1 block truncate text-[11px] font-black text-slate-700">{item.display_label || item.title || `目标笔记 ${index + 1}`}</span>
                                <textarea
                                  value={safeArray(item.comments).join('\n')}
                                  onChange={(event) => updatePreviewItemComments(index, event.target.value)}
                                  className="h-20 w-full resize-none rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-xs font-semibold leading-5 text-slate-700 outline-none focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-500/10"
                                  placeholder={item.provider_status || normalizeCommentFetchError(item.fetch_error) || 'AI 未返回评论'}
                                />
                              </label>
                            ))}
                          </div>
                        </div>
                      )}
                    </section>

                    <div className="space-y-3">
                      <section className="overflow-hidden rounded-lg border border-slate-200 bg-white">
                        <button
                          type="button"
                          onClick={() => setMobilePriorityBloggerOpen((open) => !open)}
                          className="flex w-full items-center justify-between gap-3 border-b border-slate-200 px-4 py-3 text-left xl:cursor-default"
                        >
                          <span className="min-w-0">
                            <span className="flex items-center gap-2 text-sm font-black text-slate-950">
                              <Users className="h-4 w-4 text-blue-600" />
                              默认养号白名单
                            </span>
                            <span className="mt-0.5 block truncate text-[11px] font-bold text-slate-500">
                              已处理 {targetReferenceProcessedCount}/{targetReferenceTotalCount} 条 · 成功 {targetReferenceSucceededCount} · 失败 {targetReferenceFailedCount} · 识别 {currentTargetBloggers.length} 位
                            </span>
                          </span>
                          <span className="flex shrink-0 items-center gap-2">
                            {newTargetBloggers.length > 0 && (
                              <span className="rounded bg-blue-50 px-2 py-1 text-[10px] font-black text-blue-700">新增 {newTargetBloggers.length}</span>
                            )}
                            <ChevronDown className={cn('h-4 w-4 text-slate-400 transition xl:hidden', mobilePriorityBloggerOpen && 'rotate-180')} />
                          </span>
                        </button>

                        <div className={cn('space-y-3 p-3', !mobilePriorityBloggerOpen && 'hidden xl:block')}>
                          <div className="rounded-md bg-slate-50 px-3 py-2 text-[10px] font-bold leading-4 text-slate-500">
                            自然刷到并核验作者后优先点赞、收藏；不主动搜索，不关注、不评论，也不计入目标完成数。
                          </div>

                          {currentTargetBloggers.length ? (
                            <div className="max-h-[280px] divide-y divide-slate-100 overflow-y-auto rounded-md border border-slate-200 custom-scrollbar">
                              {currentTargetBloggers.map((profile) => {
                                const whitelisted = isPriorityBloggerWhitelisted(profile);
                                const selected = selectedPriorityBloggerKeys.includes(profile.identity_key);
                                const avatar = toXhsImageProxyUrl(toAssetUrl(profile.avatar_url));
                                return (
                                  <button
                                    type="button"
                                    key={profile.identity_key}
                                    disabled={whitelisted}
                                    onClick={() => setSelectedPriorityBloggerKeys((current) => (
                                      current.includes(profile.identity_key)
                                        ? current.filter((key) => key !== profile.identity_key)
                                        : [...current, profile.identity_key]
                                    ))}
                                    className={cn(
                                      'grid w-full grid-cols-[18px_34px_minmax(0,1fr)_auto] items-center gap-2 px-2.5 py-2 text-left transition',
                                      whitelisted ? 'cursor-default bg-slate-50/70' : 'hover:bg-blue-50/60',
                                    )}
                                  >
                                    <span className={cn('text-slate-400', selected && !whitelisted && 'text-blue-600')}>
                                      {whitelisted || selected ? <CheckSquare className="h-4 w-4" /> : <Square className="h-4 w-4" />}
                                    </span>
                                    <span className="relative grid h-8 w-8 place-items-center overflow-hidden rounded-full bg-blue-50 text-xs font-black text-blue-700">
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
                                      <span className="block truncate text-[11px] font-black text-slate-900">{profile.nickname || '昵称待补全'}</span>
                                      <span className={cn('mt-0.5 block truncate text-[10px] font-bold', profile.red_id ? 'text-slate-500' : 'text-amber-600')}>
                                        {profile.red_id ? `小红书号：${profile.red_id}` : '小红书号待补全'} · 来自 {profile.source_note_count || 1} 条笔记
                                      </span>
                                    </span>
                                    <span className={cn('rounded px-1.5 py-0.5 text-[9px] font-black', whitelisted ? 'bg-emerald-50 text-emerald-700' : 'bg-blue-50 text-blue-700')}>
                                      {whitelisted ? '已在名单' : '新识别'}
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                          ) : (
                            <div className="rounded-md border border-dashed border-slate-200 px-3 py-6 text-center text-[11px] font-bold text-slate-400">
                              粘贴目标笔记后，会在这里增量显示去重后的作者
                            </div>
                          )}

                          {(priorityBloggerResolveLoading || priorityBloggerResolveError) && unresolvedTargetBloggerCount > 0 && (
                            <div className={cn(
                              'flex items-center justify-between gap-2 rounded-md border px-2.5 py-2 text-[10px] font-bold',
                              priorityBloggerResolveError ? 'border-amber-100 bg-amber-50 text-amber-700' : 'border-indigo-100 bg-indigo-50 text-indigo-700',
                            )}>
                              <span className="min-w-0">
                                {priorityBloggerResolveLoading ? `正在整批补全 ${unresolvedTargetBloggerCount} 位博主资料` : priorityBloggerResolveError}
                              </span>
                              {priorityBloggerResolveError && !priorityBloggerResolveLoading && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setPriorityBloggerResolveError('');
                                    setPriorityBloggerResolveRetryToken((token) => token + 1);
                                  }}
                                  className="shrink-0 rounded-md border border-amber-200 bg-white px-2 py-1 font-black text-amber-700 transition hover:bg-amber-100"
                                >
                                  重试补全
                                </button>
                              )}
                            </div>
                          )}

                          {newTargetBloggers.length > 0 && !priorityBloggerReviewReady && (
                            <div className="rounded-md border border-indigo-100 bg-indigo-50 px-2.5 py-2 text-[10px] font-bold text-indigo-700">
                              正在继续提取作者；全部尝试结束后再整批确认，不会逐条保存。
                            </div>
                          )}

                          {newTargetBloggers.length > 0 && priorityBloggerReviewReady && !priorityBloggerConfirmationReady && (
                            <div className="rounded-md border border-indigo-100 bg-indigo-50 px-2.5 py-2 text-[10px] font-bold text-indigo-700">
                              正在整批补全博主资料，完成后一次确认。
                            </div>
                          )}

                          {newTargetBloggers.length > 0 && priorityBloggerConfirmationReady && dismissedPriorityBloggerSignature !== targetBloggerSignature && (
                            <div className="rounded-md border border-blue-100 bg-blue-50 p-2.5">
                              <div className="text-[11px] font-black text-blue-950">
                                是否将本次新识别的博主加入默认白名单？
                              </div>
                              <div className="mt-1 text-[10px] font-bold text-blue-700">
                                已选 {selectedPriorityBloggerKeys.length}/{newTargetBloggers.length} 位；整批只保存一次。
                              </div>
                              <div className="mt-2 grid grid-cols-[minmax(0,1fr)_88px] gap-2">
                                <button
                                  type="button"
                                  onClick={mergeSelectedPriorityBloggers}
                                  disabled={!selectedPriorityBloggerKeys.length || priorityBloggerMergeLoading}
                                  className="flex h-8 items-center justify-center gap-1.5 rounded-md bg-blue-600 px-2 text-[10px] font-black text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-blue-300"
                                >
                                  {priorityBloggerMergeLoading && <LoaderCircle className="h-3.5 w-3.5 animate-spin" />}
                                  加入已选 {selectedPriorityBloggerKeys.length} 位
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedPriorityBloggerKeys([]);
                                    setDismissedPriorityBloggerSignature(targetBloggerSignature);
                                    setPriorityBloggerMergeError('');
                                  }}
                                  className="h-8 rounded-md border border-blue-200 bg-white px-2 text-[10px] font-black text-blue-700 transition hover:bg-blue-100"
                                >
                                  本次不加入
                                </button>
                              </div>
                              {priorityBloggerMergeError && <div className="mt-2 text-[10px] font-bold text-rose-600">{priorityBloggerMergeError}</div>}
                            </div>
                          )}

                          <div className="border-t border-slate-100 pt-2.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[10px] font-black text-slate-500">当前名单 {priorityBloggerEntries.length} 位</span>
                              <Link to="/nurture-settings" className="text-[10px] font-black text-blue-700 hover:text-blue-800">查看全部 / 管理</Link>
                            </div>
                            {visiblePriorityBloggerProfiles.length > 0 && (
                              <div className="mt-2 divide-y divide-slate-100 rounded-md bg-slate-50 px-2">
                                {visiblePriorityBloggerProfiles.slice(0, 5).map((profile) => {
                                  const avatar = toXhsImageProxyUrl(toAssetUrl(profile.avatar_url));
                                  return (
                                    <div key={profile.identity_key} className="grid grid-cols-[24px_minmax(0,1fr)] items-center gap-2 py-1.5">
                                      <span className="relative grid h-6 w-6 place-items-center overflow-hidden rounded-full bg-white text-[9px] font-black text-blue-700">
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
                                        <span className="block truncate text-[10px] font-black text-slate-700">{profile.nickname || '昵称待补全'}</span>
                                        <span className={cn('block truncate text-[9px] font-bold', profile.red_id ? 'text-slate-400' : 'text-amber-600')}>
                                          {profile.red_id ? `小红书号：${profile.red_id}` : '小红书号待补全'}
                                        </span>
                                      </span>
                                    </div>
                                  );
                                })}
                                {visiblePriorityBloggerProfiles.length > 5 && <div className="py-1.5 text-[9px] font-black text-slate-400">另 {visiblePriorityBloggerProfiles.length - 5} 位</div>}
                              </div>
                            )}
                          </div>
                        </div>
                      </section>

                      <section className="rounded-lg border border-slate-200 bg-white">
                        <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-4 py-3">
                          <div>
                            <div className="text-sm font-black text-slate-950">账号</div>
                            <div className="mt-0.5 text-[11px] font-bold text-slate-500">{sourceSummaryDetail}</div>
                          </div>
                          <button
                            type="button"
                            onClick={() => setWorkflowStep('accounts')}
                            className="h-8 rounded-md border border-slate-200 bg-white px-2.5 text-[11px] font-black text-slate-700 transition hover:border-blue-200 hover:text-blue-700"
                          >
                            细选
                          </button>
                        </div>
                        <div className="p-3">
                          <div className="grid grid-cols-2 gap-1 rounded-md border border-slate-200 bg-slate-100 p-0.5">
                            <button
                              type="button"
                              onClick={() => setAccountSourceMode('existing')}
                              className={cn('h-8 rounded px-2 text-[11px] font-black transition', accountSourceMode === 'existing' ? 'bg-white text-slate-950 shadow-sm' : 'text-slate-500 hover:text-slate-900')}
                            >
                              已有号
                            </button>
                            <button
                              type="button"
                              onClick={() => setAccountSourceMode('new')}
                              className={cn('h-8 rounded px-2 text-[11px] font-black transition', accountSourceMode === 'new' ? 'bg-white text-slate-950 shadow-sm' : 'text-slate-500 hover:text-slate-900')}
                            >
                              新号
                            </button>
                          </div>
                          {accountSourceMode === 'new' ? (
                            <div className="mt-3">
                              <NumberField label="注册数量" value={newAccountCount} min={1} max={20} suffix="个" onChange={setNewAccountCount} />
                            </div>
                          ) : (
                            <>
                              <div className="mt-3 grid grid-cols-4 gap-1.5">
                                {[1, 3, 5, 10].map((count) => (
                                  <button
                                    type="button"
                                    key={count}
                                    onClick={() => quickSelectRecommendedAccounts(count)}
                                    className="h-9 rounded-md border border-slate-200 bg-white text-xs font-black text-slate-700 transition hover:border-blue-200 hover:bg-blue-50 hover:text-blue-700"
                                  >
                                    选 {count}
                                  </button>
                                ))}
                              </div>
                              <div className="mt-2 grid grid-cols-[minmax(0,1fr)_84px] gap-1.5">
                                <NumberField label="自选数量" value={quickSelectCount} min={1} max={200} suffix="号" onChange={setQuickSelectCount} />
                                <button
                                  type="button"
                                  onClick={() => quickSelectRecommendedAccounts(quickSelectCount)}
                                  className="mt-5 h-8 rounded-md border border-blue-200 bg-white text-[11px] font-black text-blue-700 transition hover:bg-blue-50"
                                >
                                  选数量
                                </button>
                              </div>
                              <div className="mt-3 flex flex-wrap gap-1.5">
                                {visibleSelectedAccounts.length ? visibleSelectedAccounts.map((account) => (
                                  <span key={account.id} className="inline-flex max-w-full items-center gap-1.5 rounded-md bg-blue-50 px-2 py-1 text-[10px] font-black text-blue-700">
                                    <img
                                      src={account.avatar}
                                      alt={account.name}
                                      onError={(event) => handleAvatarFallback(event, account.name)}
                                      className="h-4 w-4 rounded-full bg-white object-cover"
                                    />
                                    <span className="max-w-[130px] truncate">{account.name}</span>
                                  </span>
                                )) : (
                                  <span className="rounded-md bg-slate-100 px-2 py-1 text-[10px] font-black text-slate-500">未选账号</span>
                                )}
                                {selectedSummary.total > visibleSelectedAccounts.length && (
                                  <span className="rounded-md bg-blue-50 px-2 py-1 text-[10px] font-black text-blue-700">另 {selectedSummary.total - visibleSelectedAccounts.length} 个</span>
                                )}
                                {selectedAccounts.length > 0 && (
                                  <button
                                    type="button"
                                    onClick={() => setSelectedAccounts([])}
                                    className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[10px] font-black text-slate-500 transition hover:border-rose-200 hover:text-rose-600"
                                  >
                                    清空
                                  </button>
                                )}
                              </div>
                            </>
                          )}
                        </div>
                      </section>

                      <section className="rounded-lg border border-slate-200 bg-white">
                        <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-4 py-3">
                          <div>
                            <div className="text-sm font-black text-slate-950">策略</div>
                            <div className="mt-0.5 text-[11px] font-bold text-slate-500">{strategyModeSummary}</div>
                          </div>
                          <button
                            type="button"
                            onClick={() => setWorkflowStep('strategy')}
                            className="h-8 rounded-md border border-slate-200 bg-white px-2.5 text-[11px] font-black text-slate-700 transition hover:border-blue-200 hover:text-blue-700"
                          >
                            细调
                          </button>
                        </div>
                        <div className="space-y-3 p-3">
                          <div className="grid grid-cols-3 gap-1 rounded-md border border-slate-200 bg-slate-100 p-0.5">
                            {modeOptions.map((option) => (
                              <button
                                type="button"
                                key={option.id}
                                onClick={() => setMode(option.id as NurtureExecutionMode)}
                                className={cn('h-8 rounded px-1 text-[10px] font-black transition', mode === option.id ? 'bg-white text-slate-950 shadow-sm' : 'text-slate-500 hover:text-slate-900')}
                              >
                                {option.label}
                              </button>
                            ))}
                          </div>
                          <div className="grid grid-cols-2 gap-1.5">
                            <ActionToggleButton
                              icon={<Heart className="h-3.5 w-3.5" />}
                              label="点赞"
                              detail={likeEnabled && !allSelectedGroupsHomeFeedOnly ? '执行' : '关闭'}
                              checked={likeEnabled && !allSelectedGroupsHomeFeedOnly}
                              disabled={allSelectedGroupsHomeFeedOnly}
                              onChange={() => setLikeEnabled((prev) => !prev)}
                            />
                            <ActionToggleButton
                              icon={<Bookmark className="h-3.5 w-3.5" />}
                              label="收藏"
                              detail={collectEnabled && !allSelectedGroupsHomeFeedOnly ? '执行' : '关闭'}
                              checked={collectEnabled && !allSelectedGroupsHomeFeedOnly}
                              disabled={allSelectedGroupsHomeFeedOnly}
                              onChange={() => setCollectEnabled((prev) => !prev)}
                            />
                            <ActionToggleButton
                              icon={<MessageSquare className="h-3.5 w-3.5" />}
                              label="评论"
                              detail={planCommentEnabled ? `${effectiveMaxComments} 条` : '关闭'}
                              checked={planCommentEnabled}
                              disabled={allSelectedGroupsHomeFeedOnly}
                              onChange={() => {
                                if (commentMode === 'off') {
                                  setCommentMode('ai_from_note');
                                  if (maxComments <= 0) setMaxComments(1);
                                } else {
                                  setCommentMode('off');
                                }
                              }}
                            />
                            <ActionToggleButton
                              icon={<UserPlus className="h-3.5 w-3.5" />}
                              label="关注"
                              detail={followEnabled && !allSelectedGroupsHomeFeedOnly ? '执行' : '关闭'}
                              checked={followEnabled && !allSelectedGroupsHomeFeedOnly}
                              disabled={allSelectedGroupsHomeFeedOnly}
                              onChange={() => setFollowEnabled((prev) => !prev)}
                            />
                          </div>
                          <div className="grid grid-cols-2 gap-2 text-[10px] font-bold text-slate-500">
                            <div className="rounded-md bg-slate-50 px-2 py-1.5">
                              <span className="block text-slate-400">停止</span>
                              <span className="mt-0.5 block text-xs font-black text-slate-900">{stopRuleShortLabel}</span>
                            </div>
                            <div className="rounded-md bg-slate-50 px-2 py-1.5">
                              <span className="block text-slate-400">停留</span>
                              <span className="mt-0.5 block text-xs font-black text-slate-900">{dwellSummary}</span>
                            </div>
                          </div>
                        </div>
                      </section>

                      <section className="rounded-lg border border-slate-200 bg-white">
                        <div className="border-b border-slate-200 px-4 py-3">
                          <div className="text-sm font-black text-slate-950">{canSubmit ? '可以启动' : '还差一步'}</div>
                          <div className="mt-0.5 text-[11px] font-bold text-slate-500">{canSubmit ? '账号、目标和策略都已满足。' : submitHint}</div>
                        </div>
                        <div className="space-y-3 p-3">
                          <button
                            type="button"
                            onClick={runPrimaryAction}
                            disabled={primaryActionDisabled}
                            className={cn(
                              'flex h-12 w-full items-center justify-center gap-2 rounded-md text-sm font-black text-white transition',
                              canSubmit ? 'bg-slate-950 hover:bg-slate-800' : 'bg-blue-600 hover:bg-blue-700',
                            )}
                            title={submitHint}
                          >
                            {submitting ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" fill="currentColor" />}
                            {primaryActionLabel}
                          </button>
                          <div className="grid grid-cols-2 gap-1.5">
                            {launchChecks.map((item) => (
                              <button
                                type="button"
                                key={item.key}
                                onClick={() => scrollToSection(item.key as LaunchCheckKey)}
                                className={cn(
                                  'grid min-h-14 grid-cols-[20px_minmax(0,1fr)] items-start gap-1.5 rounded-md border px-2 py-2 text-left transition',
                                  item.ready ? 'border-emerald-100 bg-emerald-50/70' : 'border-amber-100 bg-amber-50/80',
                                )}
                              >
                                <span className={cn('mt-0.5 grid h-4 w-4 place-items-center rounded-full', item.ready ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700')}>
                                  {item.ready ? <CheckCircle2 className="h-3 w-3" /> : <AlertCircle className="h-3 w-3" />}
                                </span>
                                <span className="min-w-0">
                                  <span className="block truncate text-[10px] font-black text-slate-900">{item.title}</span>
                                  <span className="mt-0.5 block truncate text-[9px] font-bold text-slate-500">{item.detail}</span>
                                </span>
                              </button>
                            ))}
                          </div>
                          {trackingBatchId && (
                            <div className="rounded-lg border border-blue-100 bg-blue-50 p-3">
                              <div className="flex items-center justify-between gap-2">
                                <div className="min-w-0">
                                  <div className="truncate text-xs font-black text-blue-950">{progressModeLabel}</div>
                                  <div className="mt-0.5 truncate text-[10px] font-bold text-blue-700" title={trackingMessage}>{trackingMessage}</div>
                                </div>
                                <StatusBadge status={trackingBatch?.status} />
                              </div>
                              <div className="mt-3 flex items-center gap-2">
                                <div className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-white">
                                  <div
                                    className={cn('h-full rounded-full transition-all', trackingMode === 'register' ? 'bg-blue-500' : 'bg-emerald-500')}
                                    style={{ width: `${trackingProgress}%` }}
                                  />
                                </div>
                                <span className="shrink-0 text-[10px] font-black text-blue-700">{Math.round(trackingProgress)}%</span>
                              </div>
                            </div>
                          )}
                        </div>
                      </section>
                    </div>
                  </div>
                )}

                {workflowStep === 'accounts' && (
                  <div className="space-y-3">
                    <section className="rounded-lg border border-slate-200 bg-white">
                      <div className="grid gap-3 p-4 lg:grid-cols-[minmax(0,1fr)_260px]">
                        <div className="min-w-0">
                          <div className="grid max-w-md grid-cols-2 rounded-md border border-slate-200 bg-slate-100 p-0.5">
                            <button
                              type="button"
                              onClick={() => setAccountSourceMode('existing')}
                              className={cn(
                                'flex h-9 min-w-0 items-center justify-center gap-1.5 rounded px-3 text-xs font-black transition',
                                accountSourceMode === 'existing' ? 'bg-white text-slate-950 shadow-sm' : 'text-slate-500 hover:text-slate-900',
                              )}
                            >
                              <Users className="h-3.5 w-3.5" />
                              已有号
                            </button>
                            <button
                              type="button"
                              onClick={() => setAccountSourceMode('new')}
                              className={cn(
                                'flex h-9 min-w-0 items-center justify-center gap-1.5 rounded px-3 text-xs font-black transition',
                                accountSourceMode === 'new' ? 'bg-white text-slate-950 shadow-sm' : 'text-slate-500 hover:text-slate-900',
                              )}
                            >
                              <UserPlus className="h-3.5 w-3.5" />
                              新号
                            </button>
                          </div>
                          <div className="mt-3 grid gap-2 text-[11px] font-bold text-slate-500 sm:grid-cols-3">
                            <div className="rounded-md bg-slate-50 px-3 py-2">
                              <span className="block text-[10px] text-slate-400">本批来源</span>
                              <span className="mt-0.5 block truncate font-black text-slate-900">{sourceSummaryValue}</span>
                            </div>
                            <div className="rounded-md bg-slate-50 px-3 py-2">
                              <span className="block text-[10px] text-slate-400">可执行</span>
                              <span className="mt-0.5 block font-black text-emerald-700">{accountSourceMode === 'new' ? newAccountCount : selectableAccountCount}</span>
                            </div>
                            <div className="rounded-md bg-slate-50 px-3 py-2">
                              <span className="block text-[10px] text-slate-400">提醒</span>
                              <span className="mt-0.5 block font-black text-amber-700">{accountSourceMode === 'new' ? '设备页确认' : blockedCount + accountWarningCount}</span>
                            </div>
                          </div>
                        </div>

                        {accountSourceMode === 'new' ? (
                          <div className="rounded-lg border border-blue-100 bg-blue-50/80 p-3">
                            <NumberField label="注册数量" value={newAccountCount} min={1} max={20} suffix="个" onChange={setNewAccountCount} />
                            <Link
                              to="/device-slots"
                              className="mt-3 flex min-h-10 items-center justify-between gap-2 rounded-md border border-blue-100 bg-white px-3 py-2 text-left transition hover:border-blue-200 hover:bg-blue-50"
                            >
                              <span className="flex min-w-0 items-center gap-2">
                                <Smartphone className="h-4 w-4 shrink-0 text-blue-600" />
                                <span className="min-w-0">
                                  <span className="block truncate text-xs font-black text-slate-900">运行位置</span>
                                  <span className="block truncate text-[10px] font-bold text-slate-500">查看启用设备</span>
                                </span>
                              </span>
                              <ChevronsRight className="h-4 w-4 shrink-0 text-slate-400" />
                            </Link>
                          </div>
                        ) : (
                          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                            <div className="text-[11px] font-black text-slate-700">快速选择</div>
                            <div className="mt-2 grid grid-cols-4 gap-1.5">
                              {[1, 3, 5, 10].map((count) => (
                                <button
                                  type="button"
                                  key={count}
                                  onClick={() => quickSelectVisibleAccounts(count)}
                                  className="h-9 rounded-md border border-slate-200 bg-white text-xs font-black text-slate-700 transition hover:border-blue-200 hover:bg-blue-50 hover:text-blue-700"
                                >
                                  选 {count}
                                </button>
                              ))}
                            </div>
                            <div className="mt-2 grid grid-cols-[minmax(0,1fr)_84px] gap-1.5">
                              <NumberField label="数量" value={quickSelectCount} min={1} max={200} suffix="号" onChange={setQuickSelectCount} />
                              <button
                                type="button"
                                onClick={() => quickSelectVisibleAccounts(quickSelectCount)}
                                className="mt-5 h-8 rounded-md border border-blue-200 bg-white text-[11px] font-black text-blue-700 transition hover:bg-blue-50"
                              >
                                按当前筛选
                              </button>
                            </div>
                            <button
                              type="button"
                              onClick={() => quickSelectVisibleAccounts()}
                              className="mt-2 h-9 w-full rounded-md border border-slate-200 bg-white text-xs font-black text-slate-700 transition hover:border-blue-200 hover:text-blue-700"
                              title="先切换左侧状态、注册日期或自定义分类，再点这里"
                            >
                              选择当前分类/时间下全部可执行账号
                            </button>
                            {selectedAccounts.length > 0 && (
                              <button
                                type="button"
                                onClick={() => setSelectedAccounts([])}
                                className="mt-2 h-9 w-full rounded-md border border-slate-200 bg-white text-xs font-black text-slate-500 transition hover:border-rose-200 hover:text-rose-600"
                              >
                                清空已选
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </section>

                    {accountSourceMode === 'new' ? (
                      <section className="rounded-lg border border-slate-200 bg-white">
                        <div className="border-b border-slate-200 px-4 py-3">
                          <div className="text-sm font-black text-slate-950">新号任务包轮转</div>
                          <div className="mt-0.5 text-[11px] font-bold text-slate-500">提交后，新号会按可用任务包自动轮流分配。</div>
                        </div>
                        <div className="divide-y divide-slate-100">
                          {targetGroupSummaries.map((summary, index) => (
                            <button
                              type="button"
                              key={summary.group.id}
                              onClick={() => {
                                setActiveTargetGroupId(summary.group.id);
                                setWorkflowStep('targets');
                              }}
                              className="grid w-full grid-cols-[36px_minmax(0,1fr)_auto] items-center gap-3 px-4 py-3 text-left transition hover:bg-slate-50"
                            >
                              <span className="grid h-8 w-8 place-items-center rounded-md bg-slate-100 text-xs font-black text-slate-700">{index + 1}</span>
                              <span className="min-w-0">
                                <span className="block truncate text-xs font-black text-slate-900">{summary.group.name || `任务包 ${index + 1}`}</span>
                                <span className="mt-0.5 block truncate text-[10px] font-bold text-slate-500">
                                  {summary.isHomeFeedGroup ? '主页热身' : `${summary.targetNoteCount} 链接 / ${summary.searchKeywordCount || 0} 词`}
                                </span>
                              </span>
                              <span className={cn('rounded px-2 py-1 text-[10px] font-black', summary.ready ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700')}>
                                {summary.ready ? '可用' : '待补'}
                              </span>
                            </button>
                          ))}
                        </div>
                      </section>
                    ) : (
                      <section className="grid min-h-[480px] overflow-hidden rounded-lg border border-slate-200 bg-white lg:grid-cols-[280px_minmax(0,1fr)] xl:min-h-0">
                        <div className="space-y-3 border-b border-slate-200 p-3 lg:border-b-0 lg:border-r">
                          <div className="flex min-w-0 items-center gap-2 rounded-md border border-slate-200 bg-white px-3 transition focus-within:border-blue-500 focus-within:ring-2 focus-within:ring-blue-500/10">
                            <Search className="h-4 w-4 shrink-0 text-slate-400" />
                            <input
                              value={accountQuery}
                              onChange={(event) => setAccountQuery(event.target.value)}
                              placeholder="搜索账号、ID、分类、IP"
                              className="h-9 min-w-0 flex-1 bg-transparent text-xs font-semibold text-slate-800 outline-none placeholder:text-slate-400"
                            />
                          </div>

                          <div className="grid grid-cols-3 gap-1 rounded-md border border-slate-200 bg-slate-100 p-0.5">
                            {[
                              { id: 'status', label: '状态' },
                              { id: 'registered', label: '注册日期' },
                              { id: 'custom', label: '自定义' },
                            ].map((item) => (
                              <button
                                type="button"
                                key={item.id}
                                onClick={() => setAccountGroupMode(item.id as AccountClassificationMode)}
                                className={cn(
                                  'h-8 rounded px-2 text-[10px] font-black transition',
                                  accountGroupMode === item.id ? 'bg-white text-slate-950 shadow-sm' : 'text-slate-500 hover:text-slate-900',
                                )}
                              >
                                {item.label}
                              </button>
                            ))}
                          </div>

                          <div className="grid grid-cols-2 gap-1.5">
                            {accountFilterOptions.map((item) => (
                              <button
                                type="button"
                                key={item.id}
                                onClick={() => applyAccountFilterMode(item.id)}
                                className={cn(
                                  'flex h-9 min-w-0 items-center justify-between gap-1 rounded-md border px-2 text-[10px] font-black transition',
                                  accountFilterMode === item.id
                                    ? 'border-slate-900 bg-slate-900 text-white'
                                    : 'border-slate-200 bg-white text-slate-600 hover:border-blue-200 hover:text-blue-700',
                                )}
                              >
                                <span className="truncate">{item.label}</span>
                                <span className={cn('rounded px-1.5 py-0.5 text-[9px]', accountFilterMode === item.id ? 'bg-white/15 text-white' : 'bg-slate-100 text-slate-500')}>
                                  {item.count}
                                </span>
                              </button>
                            ))}
                          </div>

                          <button
                            type="button"
                            onClick={() => assignSelectedAccountsToGroup(activeTargetGroup.id)}
                            className="flex h-9 w-full items-center justify-center gap-1.5 rounded-md border border-blue-200 bg-blue-50 text-xs font-black text-blue-700 transition hover:bg-blue-100"
                          >
                            <Users className="h-4 w-4" />
                            已选账号执行全部任务包
                          </button>
                        </div>

                        <div className="min-h-0 overflow-y-auto custom-scrollbar">
                          {loading ? (
                            <div className="flex h-full min-h-64 flex-col items-center justify-center px-4 text-center text-xs font-bold text-slate-400">
                              <LoaderCircle className="mb-2 h-5 w-5 animate-spin" />
                              <div className="text-sm text-slate-500">正在快速读取账号</div>
                              <div className="mt-1 leading-5">{loadingSlow ? '完整状态读取偏慢，可以先刷新重试' : '正在读取账号完整运行信息'}</div>
                            </div>
                          ) : accountGroups.length ? (
                            <div className="divide-y divide-slate-200">
                              {refreshing && (
                                <div className="flex items-start gap-2 bg-blue-50 px-3 py-2 text-[11px] font-bold text-blue-700">
                                  <LoaderCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 animate-spin" />
                                  <span className="min-w-0 break-words leading-4">正在刷新账号运行信息，账号列表可先选择；提交时会再次确认运行位置。</span>
                                </div>
                              )}
                              {accountGroups.map((group) => {
                                const runnableIds = group.accounts.filter(isSelectableAccount).map((account) => account.id);
                                const allSelected = runnableIds.length > 0 && runnableIds.every((id) => selectedAccounts.includes(id));
                                const someSelected = runnableIds.some((id) => selectedAccounts.includes(id)) && !allSelected;
                                const isExpanded = accountGroupMode !== 'status' || expandedGroups.includes(group.id);
                                return (
                                  <section key={group.id} className="bg-white">
                                    <button
                                      type="button"
                                      onClick={() => toggleGroupSelect(group)}
                                      className={cn(
                                        'grid w-full grid-cols-[24px_20px_minmax(0,1fr)_auto] items-center gap-2 px-3 py-2.5 text-left transition',
                                        allSelected
                                          ? 'bg-blue-50 text-blue-700'
                                          : someSelected
                                            ? 'bg-blue-50/50 text-blue-700'
                                            : 'text-slate-700 hover:bg-slate-50',
                                      )}
                                    >
                                      <span
                                        onClick={(event) => toggleGroupExpand(event, group.id)}
                                        className="grid h-6 w-6 place-items-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                                      >
                                        <ChevronDown className={cn('h-4 w-4 transition', !isExpanded && '-rotate-90')} />
                                      </span>
	                                      {group.id === 'full-machine' ? (
	                                        <DatabaseBackup className="h-4 w-4 shrink-0 text-indigo-600" />
	                                      ) : group.id === 'blocked' ? (
	                                        <Ban className="h-4 w-4 shrink-0 text-rose-500" />
                                      ) : allSelected ? (
                                        <CheckSquare className="h-4 w-4 shrink-0 text-blue-600" />
                                      ) : someSelected ? (
                                        <Square className="h-4 w-4 shrink-0 text-blue-500" fill="currentColor" fillOpacity={0.18} />
                                      ) : (
                                        <Square className="h-4 w-4 shrink-0 text-slate-400" />
                                      )}
                                      <span className="min-w-0">
                                        <span className="block truncate text-xs font-black">{group.title}</span>
                                        <span className="mt-0.5 block break-words text-[10px] font-bold leading-4 text-slate-400">{group.subtitle}</span>
                                      </span>
                                      <span className="rounded bg-slate-100 px-2 py-1 text-[10px] font-black text-slate-500">{group.accounts.length}</span>
                                    </button>

                                    {isExpanded && (
                                      <div className="border-t border-slate-100">
	                                        {group.id === 'full-machine' && (
	                                          <div className="flex items-start gap-2 border-b border-indigo-100 bg-indigo-50 px-3 py-2 text-[11px] font-bold text-indigo-700">
	                                            <DatabaseBackup className="mt-0.5 h-3.5 w-3.5 shrink-0" />
	                                            <span className="min-w-0 break-words leading-4">这是完整云机备份，需要走整机恢复流程，当前不会加入普通应用号档养号执行。</span>
	                                          </div>
	                                        )}
	                                        {group.id === 'blocked' && (
	                                          <div className="flex items-start gap-2 border-b border-rose-100 bg-rose-50 px-3 py-2 text-[11px] font-bold text-rose-700">
                                            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                                            <span className="min-w-0 break-words leading-4">缺少可恢复号档或状态不完整的账号不会执行。</span>
                                          </div>
                                        )}
                                        {group.accounts.map((account) => {
                                          const selected = selectedAccounts.includes(account.id);
                                          const accountEnabled = isSelectableAccount(account);
                                          const accountGroupId = resolveAccountTargetGroupId(account.id);
                                          const accountGroupSummary = targetGroupSummaries.find((summary) => summary.group.id === accountGroupId) || rootTargetSummary;
                                          return (
                                            <div key={account.id}>
                                              <AccountSelectRow
                                                account={account}
                                                selected={selected}
                                                accountEnabled={accountEnabled}
                                                accountGroupId={accountGroupId}
                                                accountGroupName={accountGroupSummary?.group.name || '任务包'}
                                                selectedIp={accountIpMap[account.id] || account.ipOptions[0]?.value || ''}
                                                targetGroups={targetGroups}
                                                onToggle={toggleAccount}
                                                onGroupChange={(accountId, nextGroupId) => {
                                                  setAccountTargetGroupMap((prev) => ({ ...prev, [accountId]: nextGroupId }));
                                                  setActiveTargetGroupId(nextGroupId);
                                                }}
                                                onIpChange={setAccountSelectedIp}
                                              />
                                            </div>
                                          );
                                        })}
                                      </div>
                                    )}
                                  </section>
                                );
                              })}
                            </div>
                          ) : (
                            <div className="flex h-full min-h-64 flex-col items-center justify-center px-4 text-center text-xs font-bold text-slate-400">
                              <Users className="mb-2 h-7 w-7 opacity-40" />
                              <div className="text-sm text-slate-500">{bootstrapError ? '账号池加载失败' : '暂无可显示账号'}</div>
                              <div className="mt-1 max-w-[260px] leading-5">
                                {bootstrapError || (accountQuery || accountFilterMode !== 'all' ? '当前筛选条件没有匹配账号，可切回全部查看' : '未读取到可用于养号的账号，请刷新账号池或检查账号状态')}
                              </div>
                            </div>
                          )}
                        </div>
                      </section>
                    )}
                  </div>
                )}

                {workflowStep === 'targets' && (
                  <section className="overflow-hidden rounded-lg border border-slate-200 bg-white">
                    <div className="flex flex-col gap-3 border-b border-slate-200 px-4 py-3 lg:flex-row lg:items-center lg:justify-between">
                      <div className="min-w-0">
                        <div className="text-sm font-black text-slate-950">目标任务包</div>
                        <div className="mt-0.5 truncate text-[11px] font-bold text-slate-500" title={targetSummaryDetail}>{targetSummaryDetail}</div>
                      </div>
                      <div className="flex shrink-0 flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={pasteTargetFromClipboard}
                          disabled={activeTargetSummary?.isHomeFeedGroup}
                          className={cn(
                            'flex h-9 items-center justify-center gap-1.5 rounded-md border px-3 text-xs font-black transition',
                            activeTargetSummary?.isHomeFeedGroup
                              ? 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400'
                              : 'border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100',
                          )}
                        >
                          <ClipboardPaste className="h-4 w-4" />
                          智能粘贴
                        </button>
                        <button
                          type="button"
                          onClick={extractActiveTargetReferences}
                          disabled={targetReferenceLoading || activeTargetSummary?.isHomeFeedGroup || !(activeTargetSummary?.targetNoteCount || 0)}
                          className={cn(
                            'flex h-9 items-center justify-center gap-1.5 rounded-md border px-3 text-xs font-black transition',
                            targetReferenceLoading || activeTargetSummary?.isHomeFeedGroup || !(activeTargetSummary?.targetNoteCount || 0)
                              ? 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400'
                              : 'border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100',
                          )}
                        >
                          {targetReferenceLoading ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                          {targetReferenceLoading && targetReferenceProgress
                            ? `${targetReferenceProgress.current}/${targetReferenceProgress.total}`
                            : '提取对标'}
                        </button>
                        <button
                          type="button"
                          onClick={addTargetGroup}
                          className="flex h-9 items-center justify-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 text-xs font-black text-slate-700 transition hover:border-blue-200 hover:text-blue-700"
                        >
                          <TextCursorInput className="h-4 w-4" />
                          新增任务包
                        </button>
                      </div>
                    </div>

                    {targetGroupSummaries.length > 1 && (
                      <div className="flex gap-1 overflow-x-auto border-b border-slate-200 px-3 pt-2 custom-scrollbar">
                        {targetGroupSummaries.map((summary, index) => {
                          const selected = summary.group.id === activeTargetGroup.id;
                          return (
                            <div
                              key={summary.group.id}
                              className={cn(
                                'grid h-12 min-w-[190px] grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-2 border-b-2 px-2 transition',
                                selected ? 'border-slate-950 text-slate-950' : 'border-transparent text-slate-500 hover:text-slate-900',
                              )}
                            >
                              <button
                                type="button"
                                onClick={() => setActiveTargetGroupId(summary.group.id)}
                                className="min-w-0 text-left"
                              >
                                <span className="block truncate text-xs font-black">{summary.group.name || `任务包 ${index + 1}`}</span>
                                <span className="mt-0.5 block truncate text-[10px] font-bold opacity-70">
                                  {summary.isHomeFeedGroup
                                    ? '主页热身'
                                    : `${summary.targetNoteCount} 链接 / ${summary.searchKeywordCount || 0} 词${accountSourceMode === 'new' ? '' : ` / ${summary.assignedAccounts.length} 号`}`}
                                </span>
                              </button>
                              <span className={cn('rounded px-1.5 py-0.5 text-[10px] font-black', summary.ready ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700')}>
                                {summary.ready ? '就绪' : '待补'}
                              </span>
                              <button
                                type="button"
                                onClick={() => removeTargetGroup(summary.group.id)}
                                className="grid h-7 w-7 place-items-center rounded-md text-slate-400 transition hover:bg-rose-50 hover:text-rose-600"
                                title="删除任务包"
                              >
                                <X className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    <div className="grid gap-3 p-4 2xl:grid-cols-[minmax(0,1fr)_320px]">
                      <div className="min-w-0">
                        {targetGroupSummaries.length > 1 && (
                          <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_150px]">
                            <input
                              value={activeTargetGroup.name}
                              onChange={(event) => updateTargetGroup(activeTargetGroup.id, { name: event.target.value })}
                              className="h-9 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-black text-slate-900 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-500/10"
                              placeholder="任务包名称"
                            />
                            <select
                              value={activeTargetGroup.mode}
                              onChange={(event) => updateTargetGroup(activeTargetGroup.id, { mode: event.target.value as TargetGroupMode })}
                              className="h-9 rounded-md border border-slate-200 bg-white px-2 text-[11px] font-black text-slate-700 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-500/10"
                            >
                              {groupModeOptions.map((option) => (
                                <option key={option.id} value={option.id}>{option.label}</option>
                              ))}
                            </select>
                          </div>
                        )}

                        <div className={cn('grid gap-3 lg:grid-cols-2', targetGroupSummaries.length > 1 && 'mt-3')}>
                          <label className="min-w-0">
                            <span className="mb-1 flex items-center justify-between text-[11px] font-black text-slate-500">
                              <span className="flex items-center gap-1.5">
                                <Package className="h-3.5 w-3.5 text-blue-600" />
                                笔记链接
                              </span>
                              <span>{activeTargetSummary?.targetNoteCount || 0} 条</span>
                            </span>
                            <textarea
                              id="nurture-workflow-target-links"
                              value={activeTargetGroup.noteText}
                              onChange={(event) => handleTargetLinksChange(event.target.value)}
                              onPaste={handleTargetPaste}
                              disabled={activeTargetSummary?.isHomeFeedGroup}
                              className={cn(
                                textareaBaseClass,
                                activeReferenceDrafts.length ? 'h-28 text-slate-800' : 'h-40 text-slate-800',
                                activeTargetSummary?.isHomeFeedGroup
                                  ? 'border-slate-100 bg-slate-100 text-slate-400'
                                  : 'border-blue-200 bg-blue-50/50 focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-500/10',
                              )}
                              placeholder="直接粘贴小红书分享文案，系统会自动拆链接"
                            />
                          </label>

                          <label className="min-w-0">
                            <span className="mb-1 flex items-center justify-between text-[11px] font-black text-slate-500">
                              <span className="flex items-center gap-1.5">
                                <Search className="h-3.5 w-3.5 text-blue-600" />
                                可选关键词
                              </span>
                              <span>{activeTargetSummary?.searchKeywordCount || 0} 个</span>
                            </span>
                            <textarea
                              value={activeTargetGroup.keywordText}
                              onChange={(event) => updateTargetGroup(activeTargetGroup.id, { keywordText: event.target.value })}
                              disabled={activeTargetSummary?.isHomeFeedGroup}
                              placeholder="可以不填；需要指定搜索入口时每行一个关键词"
                              className={cn(
                                textareaBaseClass,
                                activeReferenceDrafts.length ? 'h-24 text-slate-900' : 'h-24 text-slate-900',
                                activeTargetSummary?.isHomeFeedGroup
                                  ? 'border-slate-100 bg-slate-100 text-slate-400'
                                  : 'border-slate-200 bg-white focus:border-blue-500 focus:ring-2 focus:ring-blue-500/10',
                              )}
                            />
                          </label>
                        </div>

                        {activeReferenceDrafts.length > 0 && (
                          <div className="mt-3 rounded-lg border border-slate-200 bg-white">
                            <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-3 py-2">
                              <div className="min-w-0">
                                <div className="text-xs font-black text-slate-900">已识别笔记</div>
                                <div className="mt-0.5 truncate text-[10px] font-bold text-slate-500">标题来自分享文案，封面会自动提取；失败可点“提取对标”重试</div>
                              </div>
                              <span className="rounded bg-blue-50 px-2 py-1 text-[10px] font-black text-blue-700">{activeReferenceDrafts.length} 条</span>
                            </div>
                            <div className="grid gap-2 p-3 sm:grid-cols-2 2xl:grid-cols-3">
                              {activeReferenceDrafts.map((draft) => {
                                const mapping = activeTargetSummary?.mappings.find((item) => item.note.url === draft.url);
                                return (
                                  <a
                                    key={draft.url}
                                    href={draft.url}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="grid min-w-0 grid-cols-[54px_minmax(0,1fr)] gap-2 rounded-md border border-slate-200 bg-slate-50 p-2 transition hover:border-blue-200 hover:bg-blue-50"
                                  >
                                    <img
                                      src={draft.cover || NOTE_PLACEHOLDER}
                                      alt={draft.title || '目标笔记'}
                                      className="h-[72px] w-[54px] rounded bg-white object-cover"
                                      onError={(event) => {
                                        event.currentTarget.src = NOTE_PLACEHOLDER;
                                      }}
                                    />
                                    <span className="min-w-0">
                                      <span className="line-clamp-2 text-[11px] font-black leading-4 text-slate-900">{draft.title || mapping?.note.noteId || '目标笔记'}</span>
                                      <span className="mt-1 block truncate text-[10px] font-bold text-slate-500">{draft.authorName || '未识别作者'}</span>
                                      <span className="mt-1 inline-flex max-w-full rounded bg-white px-1.5 py-0.5 text-[9px] font-black text-blue-700">
                                        <span className="truncate">{mapping?.keyword || '后台自动补关键词'}</span>
                                      </span>
                                    </span>
                                  </a>
                                );
                              })}
                            </div>
                          </div>
                        )}

                        {(targetReferenceLoading || targetReferenceError || activeDetailedReferenceDrafts.length > 0) && (
                          <div className="mt-3 rounded-lg border border-slate-200 bg-white">
                            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-3 py-2">
                              <div>
                                <div className="text-xs font-black text-slate-900">已提取对标</div>
                                <div className="mt-0.5 text-[10px] font-bold text-slate-500">标题和评论语可直接修改，保存后会进入发布跟踪</div>
                              </div>
                              <div className="flex flex-wrap items-center gap-2">
                                {targetReferenceLoading && targetReferenceProgress && (
                                  <span className="rounded bg-indigo-50 px-2 py-1 text-[10px] font-black text-indigo-700">
                                    {targetReferenceProgress.label} · {targetReferenceProgress.current}/{targetReferenceProgress.total}
                                  </span>
                                )}
                                {activeDetailedReferenceDrafts.length > 1 && (
                                  <button
                                    type="button"
                                    onClick={saveAllTargetReferencesToTracking}
                                    disabled={!unsavedReferenceDrafts.length || savingReferenceCount > 0}
                                    className="h-7 rounded-md border border-slate-200 bg-white px-2.5 text-[11px] font-black text-slate-700 transition hover:border-blue-200 hover:text-blue-700 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400"
                                  >
                                    {savingReferenceCount > 0 ? '保存中' : unsavedReferenceDrafts.length ? `保存未保存 ${unsavedReferenceDrafts.length}` : '已全部保存'}
                                  </button>
                                )}
                                {activeDetailedReferenceDrafts.length > 0 && (
                                  <Link to="/tracking" className="text-[11px] font-black text-blue-700 hover:text-blue-800">
                                    去发布跟踪
                                  </Link>
                                )}
                              </div>
                            </div>
                            {targetReferenceError && (
                              <div className="border-b border-rose-100 bg-rose-50 px-3 py-2 text-[11px] font-bold text-rose-700">
                                {targetReferenceError}
                              </div>
                            )}
                            {targetReferenceLoading && !activeDetailedReferenceDrafts.length && (
                              <div className="border-b border-indigo-100 bg-indigo-50 px-3 py-2 text-[11px] font-bold text-indigo-700">
                                正在提取对标笔记，个别链接可能需要几十秒；提取到的内容会先显示在下面。
                              </div>
                            )}
                            <div className="divide-y divide-slate-100">
                              {activeDetailedReferenceDrafts.map((draft: TargetReferenceDraft) => {
                                const commentIssue = describeCommentIssue(draft);
                                const hasComments = Boolean(splitCommentLines(draft.commentsText).length);
                                return (
                                  <div key={draft.url} className="grid gap-3 p-3 lg:grid-cols-[72px_minmax(0,0.92fr)_minmax(240px,1fr)]">
                                    <img
                                      src={draft.cover || NOTE_PLACEHOLDER}
                                      alt={draft.title || '对标笔记'}
                                      className="h-[96px] w-full rounded-md bg-slate-100 object-cover lg:h-[104px]"
                                      onError={(event) => {
                                        event.currentTarget.src = NOTE_PLACEHOLDER;
                                      }}
                                    />
                                    <div className="min-w-0 space-y-2">
                                      <div className="flex flex-wrap items-center gap-2 text-[10px] font-black text-slate-500">
                                        <span className="rounded bg-blue-50 px-2 py-0.5 text-blue-700">{draft.category || activeTargetGroup.name}</span>
                                        <span>{draft.authorName || '未识别作者'}</span>
                                        <span>{draft.fetchStatus === 'fetched' ? '已提取' : '已保存链接'}</span>
                                        {draft.saved && <span className="text-emerald-600">已进发布跟踪</span>}
                                      </div>
                                      <input
                                        value={draft.title}
                                        onChange={(event) => updateTargetReferenceDraft(draft.url, { title: event.target.value })}
                                        className="w-full rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-black text-slate-900 outline-none focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-500/10"
                                        placeholder="标题"
                                      />
                                      <div className="flex flex-wrap items-center gap-2">
                                        <button
                                          type="button"
                                          onClick={() => saveTargetReferenceToTracking(draft)}
                                          disabled={draft.saving}
                                          className="h-7 rounded-md bg-slate-900 px-2.5 text-[10px] font-black text-white transition hover:bg-slate-800 disabled:bg-slate-300"
                                        >
                                          {draft.saving ? '保存中' : draft.saved ? '重新保存' : '保存到发布跟踪'}
                                        </button>
                                        <a href={draft.url} target="_blank" rel="noreferrer" className="truncate text-[11px] font-bold text-blue-700 hover:text-blue-800">
                                          打开原链接
                                        </a>
                                      </div>
                                    </div>
                                    <div className="min-w-0 space-y-1.5">
                                      <div className="flex items-center justify-between gap-2 text-[10px] font-black">
                                        <span className="text-slate-500">评论语</span>
                                        {hasComments ? <span className="text-emerald-600">{splitCommentLines(draft.commentsText).length} 条</span> : null}
                                      </div>
                                      <textarea
                                        value={draft.commentsText}
                                        onChange={(event) => {
                                          updateTargetReferenceDraft(draft.url, { commentsText: event.target.value, saved: false });
                                          setCommentPool((prev) => mergeUniqueLines(prev, splitCommentLines(event.target.value)));
                                        }}
                                        className="h-[72px] w-full resize-none rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold leading-5 text-slate-700 outline-none placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-500/10"
                                        placeholder="每行一条评论语"
                                      />
                                      {!hasComments && commentIssue && (
                                        <div className="flex items-start gap-1.5 rounded-md border border-amber-100 bg-amber-50 px-2 py-1.5 text-[10px] font-bold leading-4 text-amber-700">
                                          <AlertCircle className="mt-0.5 h-3 w-3 shrink-0" />
                                          <span className="min-w-0 break-words">{commentIssue}</span>
                                        </div>
                                      )}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}

                        {!activeDetailedReferenceDrafts.length && commentPreviewItems.some((item) => item.comments.length || item.provider_status || item.fetch_error) && (
                          <div className="mt-3 rounded-lg border border-slate-200 bg-white">
                            <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-3 py-2">
                              <div className="min-w-0">
                                <div className="text-xs font-black text-slate-900">评论预览</div>
                                <div className="mt-0.5 truncate text-[10px] font-bold text-slate-500">{commentPreviewStatusText}</div>
                              </div>
                              <button
                                type="button"
                                onClick={generateCommentPreview}
                                disabled={!canGenerateCommentPreview}
                                className={cn(
                                  'flex h-7 shrink-0 items-center justify-center gap-1 rounded-md border px-2 text-[10px] font-black transition',
                                  canGenerateCommentPreview
                                    ? 'border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100'
                                    : 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400',
                                )}
                              >
                                {commentPreviewLoading ? <LoaderCircle className="h-3 w-3 animate-spin" /> : <Sparkles className="h-3 w-3" />}
                                重新生成
                              </button>
                            </div>
                            <div className="divide-y divide-slate-100">
                              {commentPreviewItems.map((item, index) => item.comments.length ? (
                                <label key={`${item.draft_url || item.note_url || item.display_label || index}`} className="grid gap-2 p-3 md:grid-cols-[180px_minmax(0,1fr)]">
                                  <span className="min-w-0">
                                    <span className="block truncate text-[11px] font-black text-slate-900">
                                      {item.display_label || item.title || `目标笔记 ${index + 1}`}
                                    </span>
                                    <span className="mt-1 block truncate text-[10px] font-bold text-slate-400">
                                      {item.author_name || item.note_id || '自动生成'}
                                    </span>
                                  </span>
                                  <textarea
                                    value={item.comments.join('\n')}
                                    onChange={(event) => updatePreviewItemComments(index, event.target.value)}
                                    className="h-16 w-full resize-none rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold leading-5 text-slate-700 outline-none transition focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-500/10"
                                  />
                                </label>
                              ) : (
                                <div key={`${item.draft_url || item.note_url || item.display_label || index}`} className="p-3">
                                  <div className="rounded-md border border-amber-100 bg-amber-50 px-2 py-1.5 text-[10px] font-bold leading-4 text-amber-700">
                                    <div className="truncate text-amber-900">{item.display_label || item.title || `目标笔记 ${index + 1}`}</div>
                                    <div>{item.provider_status || normalizeCommentFetchError(item.fetch_error) || 'AI 未返回评论'}</div>
                                    {item.source && <div className="text-amber-600">{item.source}</div>}
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>

                      <div className="min-w-0 overflow-hidden rounded-lg border border-slate-200 bg-slate-50">
                        <div className="border-b border-slate-200 px-3 py-2 text-[11px] font-black text-slate-600">分配与搜索对应</div>
                        <div className="divide-y divide-slate-200">
                          <div className="px-3 py-2">
                            <div className="flex items-center justify-between gap-2 text-[11px] font-black text-slate-600">
                              <span>{accountSourceMode === 'new' ? '新号轮转' : '分配账号'}</span>
                              <span>{accountSourceMode === 'new' ? `${newAccountCount} 个` : `${activeAssignedCount} 个`}</span>
                            </div>
                            {accountSourceMode === 'existing' && (
                              <button
                                type="button"
                                onClick={() => assignSelectedAccountsToGroup(activeTargetGroup.id)}
                                className="mt-1.5 flex h-8 w-full items-center justify-center gap-1 rounded-md border border-blue-200 bg-white text-[11px] font-black text-blue-700 transition hover:bg-blue-50"
                              >
                                <Users className="h-3.5 w-3.5" />
                                已选账号执行全部包
                              </button>
                            )}
                            <div className="mt-1.5 max-h-32 overflow-y-auto custom-scrollbar">
                              {accountSourceMode === 'new' ? (
                                <div className="border border-dashed border-blue-100 bg-white px-2 py-1.5 text-center text-[10px] font-bold leading-4 text-blue-600">
                                  提交后按可用任务包自动轮流分配
                                </div>
                              ) : activeTargetSummary?.assignedAccounts.length ? (
                                <div className="space-y-1">
                                  {activeTargetSummary.assignedAccounts.slice(0, 8).map((account) => (
                                    <div key={account.id} className="truncate bg-white px-2 py-1 text-[10px] font-bold leading-4 text-slate-600">{account.name}</div>
                                  ))}
                                  {activeTargetSummary.assignedAccounts.length > 8 && (
                                    <div className="bg-white px-2 py-1 text-[10px] font-black leading-4 text-blue-700">另 {activeTargetSummary.assignedAccounts.length - 8} 个账号</div>
                                  )}
                                </div>
                              ) : (
                                <div className="border border-dashed border-slate-200 bg-white px-2 py-1.5 text-center text-[10px] font-bold leading-4 text-slate-400">
                                  已选账号会执行全部任务包
                                </div>
                              )}
                            </div>
                          </div>

                          <div className="px-3 py-2">
                            <div className="mb-1.5 flex items-center justify-between gap-2 text-[11px] font-black text-slate-600">
                              <span>搜索对应</span>
                              <span className="truncate">{activeTargetSummary?.keywordLabel}</span>
                            </div>
                            {activeTargetSummary?.isHomeFeedGroup ? (
                              <div className="border border-dashed border-slate-200 bg-white px-2 py-2 text-[10px] font-bold text-slate-400">主页热身不进搜索</div>
                            ) : activeTargetSummary?.mappings.length ? (
                              <div className="max-h-56 space-y-1 overflow-y-auto custom-scrollbar">
                                {activeTargetSummary.mappings.map((item) => (
                                  <div key={`${item.note.url}-${item.index}`} className="grid grid-cols-[18px_28px_minmax(0,1fr)] items-center gap-1.5 bg-white px-2 py-1">
                                    <span className="flex h-4 w-4 items-center justify-center rounded bg-blue-50 text-[9px] font-black text-blue-700">{item.index + 1}</span>
                                    <img
                                      src={item.referenceDraft?.cover || NOTE_PLACEHOLDER}
                                      alt={item.referenceDraft?.title || item.note.noteId || '目标笔记'}
                                      className="h-9 w-7 rounded bg-slate-100 object-cover"
                                      onError={(event) => {
                                        event.currentTarget.src = NOTE_PLACEHOLDER;
                                      }}
                                    />
                                    <div className="min-w-0">
                                      <div className={cn('truncate text-[10px] font-black leading-4', item.keyword ? 'text-slate-800' : 'text-amber-600')}>
                                        {item.keyword || '后台自动补关键词'}
                                        {item.reused && <span className="ml-1 text-slate-400">复用</span>}
                                      </div>
                                      <div className="truncate text-[9px] font-semibold leading-4 text-slate-400">
                                        {item.referenceDraft?.title || item.note.noteId || item.note.host || item.note.url}
                                      </div>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            ) : (
                              <div className="border border-dashed border-slate-200 bg-white px-2 py-1.5 text-center text-[10px] font-bold text-slate-400">粘贴链接后显示</div>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  </section>
                )}

                {workflowStep === 'strategy' && (
                  <div className="space-y-3">
                    <section className="rounded-lg border border-slate-200 bg-white p-4">
                      <div className="grid gap-3 2xl:grid-cols-[minmax(0,1fr)_340px]">
                        <div className="min-w-0">
                          <div className="grid gap-2 md:grid-cols-3">
                            {modeOptions.map((option) => (
                              <button
                                type="button"
                                key={option.id}
                                onClick={() => setMode(option.id as NurtureExecutionMode)}
                                className={cn(
                                  'min-h-20 min-w-0 rounded-lg border px-3 py-2 text-left transition',
                                  mode === option.id
                                    ? 'border-slate-950 bg-slate-950 text-white shadow-sm'
                                    : 'border-slate-200 bg-white text-slate-700 hover:border-blue-200 hover:bg-blue-50',
                                )}
                              >
                                <span className="block text-xs font-black">{option.label}</span>
                                <span className={cn('mt-1 block text-[10px] font-bold leading-4', mode === option.id ? 'text-white/70' : 'text-slate-500')}>
                                  {option.description}
                                </span>
                              </button>
                            ))}
                          </div>

                          <div className="mt-3 grid grid-cols-2 gap-1.5 md:grid-cols-4">
                            {nurtureQuickPresets.map((preset) => (
                              <div key={preset.id} className="min-w-0">
                                <StrategyPresetButton
                                  preset={preset}
                                  active={activePresetId === preset.id}
                                  onClick={() => applyNurturePreset(preset)}
                                />
                              </div>
                            ))}
                          </div>

                          <div className="mt-3 grid gap-2 sm:grid-cols-3">
                            <div className="rounded-md bg-slate-50 px-3 py-2 text-[11px] font-bold text-slate-500">
                              <div className="text-[10px] text-slate-400">执行方式</div>
                              <div className="mt-0.5 truncate font-black text-slate-900" title={strategyModeSummary}>{strategyModeSummary}</div>
                            </div>
                            <div className="rounded-md bg-slate-50 px-3 py-2 text-[11px] font-bold text-slate-500">
                              <div className="text-[10px] text-slate-400">停止规则</div>
                              <div className="mt-0.5 truncate font-black text-slate-900" title={targetStopLabel}>{stopRuleShortLabel}</div>
                            </div>
                            <div className="rounded-md bg-slate-50 px-3 py-2 text-[11px] font-bold text-slate-500">
                              <div className="text-[10px] text-slate-400">停留</div>
                              <div className="mt-0.5 truncate font-black text-slate-900" title={dwellSummary}>{dwellSummary}</div>
                            </div>
                          </div>
                        </div>

                        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                          <div className="mb-2 flex items-center justify-between gap-2">
                            <div>
                              <div className="text-xs font-black text-slate-900">命中目标后的动作</div>
                              <div className="mt-0.5 text-[10px] font-bold text-slate-500">
                                {selectedGroupsAllTargeted ? '目标养号固定执行已开启动作' : effectiveInteractionRandomized ? '混合养号按概率执行互动' : '开关打开即执行'}
                              </div>
                            </div>
                            <button
                              type="button"
                              disabled={!canRandomizeInteractions}
                              onClick={() => setRandomizeInteractions((prev) => !prev)}
                              className={cn(
                                'flex h-7 shrink-0 items-center gap-1 rounded-md border px-2 text-[10px] font-black transition',
                                !canRandomizeInteractions
                                  ? 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400'
                                  : effectiveInteractionRandomized
                                    ? 'border-blue-200 bg-blue-50 text-blue-700'
                                    : 'border-slate-200 bg-white text-slate-500 hover:border-blue-200 hover:text-blue-700',
                              )}
                              title={selectedGroupsAllTargeted ? '目标养号不使用概率，命中后固定执行' : '仅混合养号可使用概率'}
                            >
                              <Shuffle className="h-3 w-3" />
                              {effectiveInteractionRandomized ? '按概率' : '固定'}
                            </button>
                          </div>

                          <div className="grid grid-cols-2 gap-1.5">
                            <ActionToggleButton
                              icon={<Heart className="h-3.5 w-3.5" />}
                              label="点赞"
                              detail={!likeEnabled || allSelectedGroupsHomeFeedOnly ? '关闭' : effectiveInteractionRandomized ? `${likeProbability}% 概率` : '命中后执行'}
                              checked={likeEnabled && !allSelectedGroupsHomeFeedOnly}
                              disabled={allSelectedGroupsHomeFeedOnly}
                              onChange={() => setLikeEnabled((prev) => !prev)}
                            />
                            <ActionToggleButton
                              icon={<Bookmark className="h-3.5 w-3.5" />}
                              label="收藏"
                              detail={!collectEnabled || allSelectedGroupsHomeFeedOnly ? '关闭' : effectiveInteractionRandomized ? `${collectProbability}% 概率` : '命中后执行'}
                              checked={collectEnabled && !allSelectedGroupsHomeFeedOnly}
                              disabled={allSelectedGroupsHomeFeedOnly}
                              onChange={() => setCollectEnabled((prev) => !prev)}
                            />
                            <ActionToggleButton
                              icon={<UserPlus className="h-3.5 w-3.5" />}
                              label="关注"
                              detail={!followEnabled || allSelectedGroupsHomeFeedOnly ? '关闭' : effectiveInteractionRandomized ? `${followProbability}% 概率` : '命中后执行'}
                              checked={followEnabled && !allSelectedGroupsHomeFeedOnly}
                              disabled={allSelectedGroupsHomeFeedOnly}
                              onChange={() => setFollowEnabled((prev) => !prev)}
                            />
                            <ActionToggleButton
                              icon={<MessageSquare className="h-3.5 w-3.5" />}
                              label="评论"
                              detail={planCommentEnabled ? `${commentMode === 'manual_pool' ? '手动池' : 'AI生成'} / ${effectiveMaxComments || 1} 条 · 每天最多 ${DAILY_ACCOUNT_COMMENT_LIMIT}` : '关闭'}
                              checked={planCommentEnabled}
                              disabled={allSelectedGroupsHomeFeedOnly}
                              onChange={() => {
                                if (commentMode === 'off') {
                                  setCommentMode('ai_from_note');
                                  if (maxComments <= 0) setMaxComments(1);
                                } else {
                                  setCommentMode('off');
                                }
                              }}
                            />
                          </div>

                          <div className="mt-2 grid grid-cols-[minmax(0,1fr)_88px] gap-1.5">
                            <div className="min-w-0 rounded-md border border-slate-200 bg-white p-1">
                              <div className="grid grid-cols-3 gap-1">
                                {[
                                  { id: 'ai_from_note', label: 'AI生成' },
                                  { id: 'manual_pool', label: '手动池' },
                                  { id: 'off', label: '关闭' },
                                ].map((option) => (
                                  <button
                                    type="button"
                                    key={option.id}
                                    disabled={allSelectedGroupsHomeFeedOnly}
                                    onClick={() => {
                                      setCommentMode(option.id as NurtureCommentMode);
                                      if (option.id !== 'off' && maxComments <= 0) setMaxComments(1);
                                    }}
                                    className={cn(
                                      'h-7 min-w-0 rounded px-1 text-[10px] font-black transition',
                                      allSelectedGroupsHomeFeedOnly
                                        ? 'cursor-not-allowed bg-slate-100 text-slate-400'
                                        : commentMode === option.id
                                          ? 'bg-blue-600 text-white'
                                          : 'bg-slate-50 text-slate-500 hover:bg-blue-50 hover:text-blue-700',
                                    )}
                                  >
                                    {option.label}
                                  </button>
                                ))}
                              </div>
                            </div>
                            <NumberField
                              label="上限"
                              value={planCommentEnabled ? effectiveMaxComments : 0}
                              min={commentMode === 'off' ? 0 : 1}
                              max={DAILY_ACCOUNT_COMMENT_LIMIT}
                              suffix="条"
                              onChange={setMaxComments}
                            />
                          </div>

                          {planCommentEnabled && !allSelectedGroupsHomeFeedOnly && (
                            <div className="mt-2 rounded-lg border border-slate-200 bg-white p-2">
                              <div className="flex items-center justify-between gap-2">
                                <div className="min-w-0 text-[11px] font-black text-slate-700">
                                  {commentMode === 'manual_pool' ? '手动评论池' : '评论风格'}
                                </div>
                                <div className="flex shrink-0 items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={generateCommentPreview}
                                    disabled={!canGenerateCommentPreview}
                                    className={cn(
                                      'flex h-7 items-center justify-center gap-1 rounded-md border px-2 text-[10px] font-black transition',
                                      canGenerateCommentPreview
                                        ? 'border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100'
                                        : 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400',
                                    )}
                                  >
                                    {commentPreviewLoading ? <LoaderCircle className="h-3 w-3 animate-spin" /> : <Sparkles className="h-3 w-3" />}
                                    预览
                                  </button>
                                  {commentMode === 'ai_from_note' && (
                                    <button
                                      type="button"
                                      onClick={() => setCommentPreviewConfirmed(true)}
                                      disabled={!aiCommentsComplete}
                                      className={cn(
                                        'flex h-7 items-center justify-center gap-1 rounded-md border px-2 text-[10px] font-black transition',
                                        aiCommentsComplete
                                          ? commentPreviewConfirmed
                                            ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                                            : 'border-amber-200 bg-amber-50 text-amber-700 hover:bg-amber-100'
                                          : 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400',
                                      )}
                                    >
                                      <CheckCircle2 className="h-3 w-3" />
                                      {commentPreviewConfirmed ? '已确认' : '确认'}
                                    </button>
                                  )}
                                </div>
                              </div>
                              {commentMode === 'manual_pool' ? (
                                <textarea
                                  value={commentPool}
                                  onChange={(event) => setCommentPool(event.target.value)}
                                  className={cn(textareaBaseClass, 'mt-2 h-24 border-slate-200 bg-slate-50 focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-500/10')}
                                  placeholder="每行一条评论"
                                />
                              ) : (
                                <input
                                  value={commentStyle}
                                  onChange={(event) => setCommentStyle(event.target.value)}
                                  className="mt-2 h-9 w-full rounded-md border border-slate-200 bg-slate-50 px-2.5 text-xs font-bold text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-500/10"
                                  placeholder="自然、简短、像真实用户"
                                />
                              )}
                              {(!activeDetailedReferenceDrafts.length || commentPreviewError) && (
                                <div className="mt-2 break-words text-[10px] font-bold leading-4 text-slate-400">{commentPreviewStatusText}</div>
                              )}
                              {commentMode === 'ai_from_note' && !activeDetailedReferenceDrafts.length && commentPreviewItems.some((item) => item.comments.length || item.provider_status || item.fetch_error) && (
                                <div className="mt-2 space-y-1">
                                  {commentPreviewItems.map((item, index) => item.comments.length ? (
                                    <label key={`${item.draft_url || item.note_url || item.display_label || index}`} className="block rounded-md bg-slate-50 px-2 py-1.5">
                                      <span className="mb-1 block truncate text-[10px] font-black text-slate-500">
                                        {item.display_label || item.title || `目标笔记 ${index + 1}`}
                                      </span>
                                      <textarea
                                        value={item.comments.join('\n')}
                                        onChange={(event) => updatePreviewItemComments(index, event.target.value)}
                                        className="h-16 w-full resize-none rounded border border-slate-200 bg-white px-2 py-1 text-[10px] font-semibold leading-4 text-slate-700 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-500/10"
                                      />
                                    </label>
                                  ) : (
                                    <div key={`${item.draft_url || item.note_url || item.display_label || index}`} className="rounded-md border border-amber-100 bg-amber-50 px-2 py-1.5 text-[10px] font-bold leading-4 text-amber-700">
                                      <div className="truncate text-amber-900">{item.display_label || item.title || `目标笔记 ${index + 1}`}</div>
                                      <div>{item.provider_status || normalizeCommentFetchError(item.fetch_error) || 'AI 未返回评论'}</div>
                                      {item.source && <div className="text-amber-600">{item.source}</div>}
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          )}

                          {effectiveInteractionRandomized && (
                            <div className="mt-2 grid grid-cols-2 gap-2">
                              {likeEnabled && <NumberField label="点赞概率" value={likeProbability} min={0} max={100} suffix="%" onChange={setLikeProbability} />}
                              {collectEnabled && <NumberField label="收藏概率" value={collectProbability} min={0} max={100} suffix="%" onChange={setCollectProbability} />}
                              {planCommentEnabled && <NumberField label="评论概率" value={commentProbability} min={0} max={100} suffix="%" onChange={setCommentProbability} />}
                              {followEnabled && <NumberField label="关注概率" value={followProbability} min={0} max={100} suffix="%" onChange={setFollowProbability} />}
                            </div>
                          )}
                        </div>
                      </div>
                    </section>

                    <section className="grid gap-3 2xl:grid-cols-[minmax(0,1fr)_340px]">
                      <div className="rounded-lg border border-slate-200 bg-white p-4">
                        <div className="mb-3 text-sm font-black text-slate-950">运行位置</div>
                        {accountSourceMode === 'new' ? (
                          <Link
                            to="/device-slots"
                            className="flex min-h-10 items-center justify-between gap-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-left transition hover:border-blue-200 hover:bg-blue-50"
                          >
                            <span className="flex min-w-0 items-center gap-2">
                              <Smartphone className="h-4 w-4 shrink-0 text-blue-600" />
                              <span className="min-w-0">
                                <span className="block truncate text-xs font-black text-slate-900">运行位置</span>
                                <span className="block truncate text-[10px] font-bold text-slate-500">随机使用后台启用的位置</span>
                              </span>
                            </span>
                            <ChevronsRight className="h-4 w-4 shrink-0 text-slate-400" />
                          </Link>
                        ) : (
                          <RestoreSlotPicker
                            restoreSlotsOpen={restoreSlotsOpen}
                            setRestoreSlotsOpen={setRestoreSlotsOpen}
                            restoreSlotModeLabel={restoreSlotModeLabel}
                            selectedRestoreSlotKeys={selectedRestoreSlotKeys}
                            setSelectedRestoreSlotKeys={setSelectedRestoreSlotKeys}
                            restoreSlotQueueHint={restoreSlotQueueHint}
                            restoreSlotOptions={restoreSlotOptions}
                            toggleRestoreSlot={toggleRestoreSlot}
                          />
                        )}
                      </div>

                      <div className="rounded-lg border border-slate-200 bg-white p-4">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="text-sm font-black text-slate-950">养号设置</div>
                          <div className="mt-1 text-[11px] font-bold leading-5 text-slate-500">
                              {allSelectedGroupsHomeFeedOnly
                                ? '只浏览只使用主页时长和并发设置。'
                                : selectedGroupsAllTargeted
                                  ? '目标养号按搜索词直接执行，概率只在混合养号里使用。'
                                  : '混合养号的主页占比、随机词和概率默认值在这里统一维护。'}
                            </div>
                          </div>
                          <Link
                            to="/nurture-settings"
                            className="grid h-9 w-9 shrink-0 place-items-center rounded-md bg-blue-50 text-blue-700 transition hover:bg-blue-100"
                            title="养号设置"
                            aria-label="养号设置"
                          >
                            <SlidersHorizontal className="h-4 w-4" />
                          </Link>
                        </div>
                        <div className="mt-3 grid grid-cols-2 gap-2 text-[10px] font-bold text-slate-500">
                          {accountSourceMode === 'existing' ? (
                            <NumberField label="同时坑位" value={concurrent} min={1} max={MAX_NURTURE_CONCURRENT} suffix="个" onChange={setConcurrent} />
                          ) : (
                            <div className="rounded-md bg-slate-50 px-2 py-1.5">
                              <span className="block text-slate-400">同时坑位</span>
                              <span className="mt-0.5 block text-xs font-black text-slate-900">{Math.max(1, Math.min(newAccountCount, MAX_NURTURE_CONCURRENT))} 个</span>
                            </div>
                          )}
                          <div className="rounded-md bg-slate-50 px-2 py-1.5">
                            <span className="block text-slate-400">{selectedGroupsAllTargeted ? '目标笔记' : allSelectedGroupsHomeFeedOnly ? '主页时长' : '目标上限'}</span>
                            <span className="mt-0.5 block text-xs font-black text-slate-900">
                              {selectedGroupsAllTargeted ? '全部完成' : allSelectedGroupsHomeFeedOnly ? `${durationMinutes} 分钟` : `${targetNotesPerUser} 篇/号`}
                            </span>
                          </div>
                          <div className="rounded-md bg-slate-50 px-2 py-1.5">
                            <span className="block text-slate-400">搜索</span>
                            <span className="mt-0.5 block text-xs font-black text-slate-900">{allSelectedGroupsHomeFeedOnly ? '不搜索' : `${searchMaxScrolls} 次/轮`}</span>
                          </div>
                          <div className="rounded-md bg-slate-50 px-2 py-1.5">
                            <span className="block text-slate-400">{selectedGroupsAllTargeted ? '结束' : '轮次'}</span>
                            <span className="mt-0.5 block text-xs font-black text-slate-900">{selectedGroupsAllTargeted ? '完成即停' : `${maxIterations} 轮`}</span>
                          </div>
                        </div>
                      </div>
                    </section>
                  </div>
                )}

                {workflowStep === 'review' && (
                  <div className="space-y-3">
                    {trackingBatchId && (
                      <section className="rounded-lg border border-blue-100 bg-blue-50 p-4">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="text-sm font-black text-blue-950">{progressModeLabel}</div>
                            <div className="mt-1 break-words text-[11px] font-bold leading-5 text-blue-700">{trackingMessage}</div>
                          </div>
                          <div className="flex shrink-0 items-center gap-2">
                            <StatusBadge status={trackingBatch?.status} />
                            <button
                              type="button"
                              onClick={() => {
                                if (trackingMode === 'register') {
                                  void loadRegisterBatchProgress(activeRegisterBatchId, { silent: true });
                                } else {
                                  void loadNurtureBatchSnapshot(activeBatchId);
                                  void loadBatchDetails(activeBatchId, { silent: true });
                                }
                              }}
                              className="grid h-8 w-8 place-items-center rounded-md border border-blue-100 bg-white text-blue-700 transition hover:bg-blue-50"
                              title="刷新进度"
                            >
                              <RefreshCw className={cn('h-4 w-4', (registerBatchLoading || batchDetailsLoading) && 'animate-spin')} />
                            </button>
                          </div>
                        </div>
                        <div className="mt-3 flex items-center gap-2">
                          <div className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-white">
                            <div
                              className={cn('h-full rounded-full transition-all', trackingMode === 'register' ? 'bg-blue-500' : 'bg-emerald-500')}
                              style={{ width: `${trackingProgress}%` }}
                            />
                          </div>
                          <span className="shrink-0 text-xs font-black text-blue-700">{Math.round(trackingProgress)}%</span>
                        </div>
                        <div className="mt-3 grid grid-cols-3 gap-2 text-center text-[11px] font-bold text-blue-700">
                          <div className="rounded-md bg-white px-2 py-1.5"><span className="mr-1 font-black text-blue-950">{trackingTotal}</span>总</div>
                          <div className="rounded-md bg-white px-2 py-1.5"><span className="mr-1 font-black text-emerald-600">{trackingSuccess}</span>成功</div>
                          <div className="rounded-md bg-white px-2 py-1.5"><span className="mr-1 font-black text-rose-600">{trackingFailed}</span>失败</div>
                        </div>
                      </section>
                    )}

                    <section className="rounded-lg border border-slate-200 bg-white">
                      <div className="border-b border-slate-200 px-4 py-3">
                        <div className="text-sm font-black text-slate-950">提交前检查</div>
                        <div className="mt-0.5 text-[11px] font-bold text-slate-500">{canSubmit ? '所有必要项已满足，可以提交。' : submitHint}</div>
                      </div>
                      <div className="grid gap-2 p-3 md:grid-cols-2">
                        {launchChecks.map((item) => (
                          <button
                            type="button"
                            key={item.key}
                            onClick={() => scrollToSection(item.key as LaunchCheckKey)}
                            className={cn(
                              'grid min-h-20 w-full grid-cols-[28px_minmax(0,1fr)] items-start gap-2 rounded-lg border px-3 py-3 text-left transition',
                              item.ready ? 'border-emerald-100 bg-emerald-50/70 hover:bg-emerald-50' : 'border-amber-100 bg-amber-50/80 hover:bg-amber-50',
                            )}
                          >
                            <span className={cn('mt-0.5 grid h-6 w-6 place-items-center rounded-full', item.ready ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700')}>
                              {item.ready ? <CheckCircle2 className="h-4 w-4" /> : <AlertCircle className="h-4 w-4" />}
                            </span>
                            <span className="min-w-0">
                              <span className="block truncate text-xs font-black text-slate-900" title={item.title}>{item.title}</span>
                              <span className="mt-1 block break-words text-[11px] font-bold leading-5 text-slate-500" title={item.detail}>{item.detail}</span>
                              <span className="mt-2 inline-flex rounded-md border border-white bg-white px-2 py-1 text-[10px] font-black text-slate-500">{item.actionLabel}</span>
                            </span>
                          </button>
                        ))}
                      </div>
                    </section>

                    <section className="rounded-lg border border-slate-200 bg-white">
                      <div className="border-b border-slate-200 px-4 py-3">
                        <div className="text-sm font-black text-slate-950">本批安全边界</div>
                        <div className="mt-0.5 text-[11px] font-bold text-slate-500">只影响本次提交；关闭后不会改动全局名单，也不会关闭只读资料审计。</div>
                      </div>
                      <div className="grid gap-2 p-3 md:grid-cols-2">
                        <ActionToggleButton
                          icon={<Users className="h-3.5 w-3.5" />}
                          label="博主白名单互动"
                          detail={enablePriorityBloggerWhitelist ? '启用全局和本批名单' : '本批忽略全部名单'}
                          checked={enablePriorityBloggerWhitelist}
                          onChange={() => setEnablePriorityBloggerWhitelist((prev) => !prev)}
                        />
                        <ActionToggleButton
                          icon={<SlidersHorizontal className="h-3.5 w-3.5" />}
                          label="成功后资料修复"
                          detail={autoRepairDefaultProfileAfterNurture ? '允许修复默认昵称和头像' : '仅审计，不修改资料'}
                          checked={autoRepairDefaultProfileAfterNurture}
                          onChange={() => setAutoRepairDefaultProfileAfterNurture((prev) => !prev)}
                        />
                      </div>
                    </section>

                    <section className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_300px]">
                      <div className="rounded-lg border border-slate-200 bg-white p-4">
                        <div className="mb-3 text-sm font-black text-slate-950">本批摘要</div>
                        <div className="grid gap-2 sm:grid-cols-2">
                          {[
                            ['账号来源', sourceSummaryValue, sourceSummaryDetail],
                            ['目标任务', targetSummaryValue, targetSummaryDetail],
                            ['互动策略', interactionSummary || '仅浏览', planCommentSummary],
                            ['停止规则', stopRuleValue, stopRuleDetail],
                            ['运行位置', runPositionValue, runPositionDetail],
                            ['执行强度', runtimeSummary, targetDetailSummary],
                            ['博主白名单', priorityBloggerSummary, priorityBloggerRule],
                            ['资料修复', autoRepairDefaultProfileAfterNurture ? '成功后允许' : '本批关闭', autoRepairDefaultProfileAfterNurture ? '仅在检测到平台默认资料时修复' : '保留资料审计，不修改昵称或头像'],
                          ].map(([label, value, detail]) => (
                            <div key={label} className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2">
                              <div className="text-[10px] font-bold text-slate-400">{label}</div>
                              <div className="mt-0.5 truncate text-xs font-black text-slate-900" title={value}>{value}</div>
                              <div className="mt-0.5 truncate text-[10px] font-bold text-slate-500" title={detail}>{detail}</div>
                            </div>
                          ))}
                        </div>
                        {visibleReviewTargetGroups.length > 0 && (
                          <div className="mt-3 overflow-hidden rounded-lg border border-slate-200 bg-white">
                            <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-3 py-2">
                              <div className="text-[11px] font-black text-slate-700">任务包明细</div>
                              <div className="text-[10px] font-bold text-slate-400">
                                {reviewTargetGroupSummaries.length} 个包
                              </div>
                            </div>
                            <div className="divide-y divide-slate-100">
                              {visibleReviewTargetGroups.map((summary, index) => (
                                <div key={summary.group.id} className="grid gap-1 px-3 py-2 text-[10px] font-bold text-slate-500 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
                                  <div className="min-w-0">
                                    <div className="flex min-w-0 items-center gap-1.5">
                                      <span className="grid h-4 w-4 shrink-0 place-items-center rounded bg-blue-50 text-[9px] font-black text-blue-700">{index + 1}</span>
                                      <span className="truncate text-[11px] font-black text-slate-900">{summary.group.name || `任务包 ${index + 1}`}</span>
                                      <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[9px] font-black text-slate-500">{getGroupModeLabel(summary.effectiveMode as TargetGroupMode)}</span>
                                    </div>
                                    <div className="mt-1 truncate" title={summary.keywords.slice(0, 3).join(' / ') || summary.keywordLabel}>
                                      {summary.isHomeFeedGroup ? '主页热身' : summary.keywords.slice(0, 3).join(' / ') || summary.keywordLabel}
                                    </div>
                                  </div>
                                  <div className="shrink-0 text-left font-black text-slate-700 sm:text-right">
                                    {summary.isHomeFeedGroup ? '不搜索' : `${summary.targetNoteCount} 条笔记`}
                                    {accountSourceMode === 'existing' && <span className="ml-1 text-slate-400">/ {summary.assignedAccounts.length} 号</span>}
                                  </div>
                                </div>
                              ))}
                              {hiddenReviewTargetGroupCount > 0 && (
                                <div className="px-3 py-2 text-[10px] font-black text-blue-700">另 {hiddenReviewTargetGroupCount} 个任务包</div>
                              )}
                            </div>
                          </div>
                        )}
                      </div>

                      <div className="rounded-lg border border-slate-200 bg-white p-4">
                        <div className="text-sm font-black text-slate-950">启动</div>
                        <div className="mt-1 text-[11px] font-bold leading-5 text-slate-500">{canSubmit ? '提交后这里会持续展示批次进度。' : submitHint}</div>
                        <button
                          type="button"
                          onClick={runPrimaryAction}
                          disabled={primaryActionDisabled}
                          className={cn(
                            'mt-4 flex h-12 w-full items-center justify-center gap-2 rounded-md text-sm font-black text-white transition',
                            canSubmit ? 'bg-slate-950 hover:bg-slate-800' : 'bg-blue-600 hover:bg-blue-700',
                          )}
                          title={submitHint}
                        >
                          {submitting ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" fill="currentColor" />}
                          {primaryActionLabel}
                        </button>
                        {accountSourceMode === 'existing' && visibleSelectedAccounts.length > 0 && (
                          <div className="mt-4 border-t border-slate-100 pt-3">
                            <div className="mb-2 text-[11px] font-black text-slate-500">已选账号</div>
                            <div className="flex flex-wrap gap-1.5">
                              {visibleSelectedAccounts.map((account) => (
                                <span key={account.id} className="inline-flex max-w-full items-center gap-1.5 rounded-md bg-slate-100 px-2 py-1 text-[10px] font-black text-slate-600">
                                  <img
                                    src={account.avatar}
                                    alt={account.name}
                                    onError={(event) => handleAvatarFallback(event, account.name)}
                                    className="h-4 w-4 rounded-full bg-white object-cover"
                                  />
                                  <span className="max-w-[120px] truncate">{account.name}</span>
                                </span>
                              ))}
                              {selectedSummary.total > visibleSelectedAccounts.length && (
                                <span className="rounded-md bg-blue-50 px-2 py-1 text-[10px] font-black text-blue-700">另 {selectedSummary.total - visibleSelectedAccounts.length} 个</span>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    </section>
                  </div>
                )}
              </motion.div>
            </AnimatePresence>
          </div>
        </main>

        <aside className={cn('hidden min-h-0 overflow-y-auto rounded-lg border border-slate-200 bg-white custom-scrollbar xl:block', workflowStep === 'dashboard' && 'xl:hidden')}>
          <div className="sticky top-0 z-10 border-b border-slate-200 bg-white px-4 py-3">
            <div className="text-sm font-black text-slate-950">{canSubmit ? '可以启动' : '还差一步'}</div>
            <div className="mt-0.5 text-[11px] font-bold text-slate-500">{canSubmit ? '账号、任务和策略都已满足。' : submitHint}</div>
            <button
              type="button"
              onClick={runPrimaryAction}
              disabled={primaryActionDisabled}
              className={cn(
                'mt-3 flex h-11 w-full items-center justify-center gap-2 rounded-md text-xs font-black text-white transition',
                canSubmit ? 'bg-slate-950 hover:bg-slate-800' : 'bg-blue-600 hover:bg-blue-700',
              )}
              title={submitHint}
            >
              {submitting ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" fill="currentColor" />}
              {primaryActionLabel}
            </button>
          </div>

          <div className="space-y-3 p-3">
            <section className="rounded-lg border border-slate-200 bg-slate-50">
              <div className="grid grid-cols-2 border-b border-slate-200 text-xs font-black">
                <div className="border-r border-slate-200 px-3 py-2">
                  <div className="text-[10px] text-slate-400">账号</div>
                  <div className="mt-0.5 text-lg text-slate-950">{displayAccountCount}</div>
                </div>
                <div className="px-3 py-2">
                  <div className="text-[10px] text-slate-400">任务包</div>
                  <div className="mt-0.5 text-lg text-slate-950">{taskPackageCount}</div>
                </div>
              </div>
              <div className="space-y-2 p-3 text-[11px] font-bold text-slate-500">
                <div className="flex items-center justify-between gap-3">
                  <span>互动动作</span>
                  <span className="truncate text-right font-black text-slate-800" title={interactionSummary}>{interactionSummary}</span>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span>评论</span>
                  <span className="truncate text-right font-black text-slate-800" title={planCommentSummary}>{planCommentSummary}</span>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span>结束规则</span>
                  <span className="truncate text-right font-black text-slate-800" title={targetStopLabel}>{targetStopLabel}</span>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span>运行位置</span>
                  <span className="truncate text-right font-black text-slate-800" title={runPositionDetail}>{runPositionValue}</span>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span>博主白名单</span>
                  <span className="truncate text-right font-black text-slate-800" title={priorityBloggerRule}>{priorityBloggerSummary}</span>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span>资料修复</span>
                  <span className="truncate text-right font-black text-slate-800">{autoRepairDefaultProfileAfterNurture ? '成功后允许' : '本批关闭'}</span>
                </div>
              </div>
            </section>

            {visibleReviewTargetGroups.length > 0 && (
              <section className="rounded-lg border border-slate-200 bg-white">
                <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-3 py-2">
                  <div className="text-[11px] font-black text-slate-600">任务包</div>
                  <div className="text-[10px] font-bold text-slate-400">{reviewTargetGroupSummaries.length} 个</div>
                </div>
                <div className="divide-y divide-slate-100">
                  {visibleReviewTargetGroups.map((summary, index) => (
                    <button
                      type="button"
                      key={summary.group.id}
                      onClick={() => {
                        setActiveTargetGroupId(summary.group.id);
                        setWorkflowStep('targets');
                      }}
                      className="grid w-full grid-cols-[18px_minmax(0,1fr)_auto] items-center gap-2 px-3 py-2 text-left transition hover:bg-slate-50"
                    >
                      <span className="grid h-4 w-4 place-items-center rounded bg-blue-50 text-[9px] font-black text-blue-700">{index + 1}</span>
                      <span className="min-w-0">
                        <span className="block truncate text-[11px] font-black text-slate-900">{summary.group.name || `任务包 ${index + 1}`}</span>
                        <span className="mt-0.5 block truncate text-[10px] font-bold text-slate-400">
                          {summary.isHomeFeedGroup ? '主页热身' : summary.keywords[0] || summary.keywordLabel}
                        </span>
                      </span>
                      <span className="shrink-0 text-[10px] font-black text-slate-500">{summary.isHomeFeedGroup ? '热身' : `${summary.targetNoteCount} 条`}</span>
                    </button>
                  ))}
                  {hiddenReviewTargetGroupCount > 0 && (
                    <div className="px-3 py-2 text-[10px] font-black text-blue-700">另 {hiddenReviewTargetGroupCount} 个任务包</div>
                  )}
                </div>
              </section>
            )}

            <section className="rounded-lg border border-slate-200 bg-white">
              <div className="border-b border-slate-200 px-3 py-2 text-[11px] font-black text-slate-600">检查项</div>
              <div className="space-y-1.5 p-2">
                {launchChecks.map((item) => (
                  <button
                    type="button"
                    key={item.key}
                    onClick={() => scrollToSection(item.key as LaunchCheckKey)}
                    className="grid w-full grid-cols-[22px_minmax(0,1fr)] items-start gap-2 rounded-md px-2 py-2 text-left transition hover:bg-slate-50"
                  >
                    <span className={cn('mt-0.5 grid h-5 w-5 place-items-center rounded-full', item.ready ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700')}>
                      {item.ready ? <CheckCircle2 className="h-3.5 w-3.5" /> : <AlertCircle className="h-3.5 w-3.5" />}
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-[11px] font-black text-slate-900" title={item.title}>{item.title}</span>
                      <span className="mt-0.5 block truncate text-[10px] font-bold text-slate-400" title={item.detail}>{item.detail}</span>
                    </span>
                  </button>
                ))}
              </div>
            </section>

            {trackingBatchId && (
              <section className="rounded-lg border border-blue-100 bg-blue-50">
                <div className="p-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="truncate text-xs font-black text-blue-950">{progressModeLabel}</div>
                      <div className="mt-0.5 truncate text-[10px] font-bold text-blue-700" title={trackingMessage}>{trackingMessage}</div>
                    </div>
                    <StatusBadge status={trackingBatch?.status} />
                  </div>
                  <div className="mt-3 flex items-center gap-2">
                    <div className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-white">
                      <div
                        className={cn('h-full rounded-full transition-all', trackingMode === 'register' ? 'bg-blue-500' : 'bg-emerald-500')}
                        style={{ width: `${trackingProgress}%` }}
                      />
                    </div>
                    <span className="shrink-0 text-[10px] font-black text-blue-700">{Math.round(trackingProgress)}%</span>
                    <button
                      type="button"
                      onClick={() => {
                        if (trackingMode === 'register') {
                          void loadRegisterBatchProgress(activeRegisterBatchId, { silent: true });
                        } else {
                          void loadNurtureBatchSnapshot(activeBatchId);
                          void loadBatchDetails(activeBatchId, { silent: true });
                        }
                      }}
                      className="grid h-7 w-7 shrink-0 place-items-center rounded-md border border-blue-100 bg-white text-blue-700 transition hover:bg-blue-50"
                      title="刷新进度"
                    >
                      <RefreshCw className={cn('h-3.5 w-3.5', (registerBatchLoading || batchDetailsLoading) && 'animate-spin')} />
                    </button>
                    {trackingMode === 'nurture' && trackingRunning && (
                      <button
                        type="button"
                        onClick={stopActiveBatch}
                        disabled={stoppingBatch}
                        className="grid h-7 w-7 shrink-0 place-items-center rounded-md border border-rose-100 bg-white text-rose-600 transition hover:bg-rose-50"
                        title="停止任务"
                      >
                        {stoppingBatch ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <PauseCircle className="h-3.5 w-3.5" />}
                      </button>
                    )}
                  </div>
                  <div className="mt-2 grid grid-cols-3 gap-1 text-center text-[10px] font-bold text-blue-700">
                    <div className="bg-white px-2 py-1"><span className="mr-1 font-black text-blue-950">{trackingTotal}</span>总</div>
                    <div className="bg-white px-2 py-1"><span className="mr-1 font-black text-emerald-600">{trackingSuccess}</span>成功</div>
                    <div className="bg-white px-2 py-1"><span className="mr-1 font-black text-rose-600">{trackingFailed}</span>失败</div>
                  </div>
                </div>
              </section>
            )}

            {recentBatches.length > 0 && (
              <section className="rounded-lg border border-slate-200 bg-white">
                <div className="border-b border-slate-200 px-3 py-2 text-[11px] font-black text-slate-600">最近批次</div>
                <div className="divide-y divide-slate-100">
                  {recentBatches.slice(0, 5).map((batch: any) => (
                    <button
                      type="button"
                      key={batch.batch_id}
                      onClick={() => {
                        setTrackingMode('nurture');
                        setActiveBatchId(String(batch.batch_id || ''));
                      }}
                      className={cn(
                        'grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-2 px-3 py-2 text-left transition hover:bg-slate-50',
                        activeBatchId === String(batch.batch_id || '') && trackingMode === 'nurture' ? 'bg-blue-50' : 'bg-white',
                      )}
                    >
                      <span className="min-w-0">
                        <span className="block truncate text-[11px] font-black text-slate-900">{batch.batch_name || batch.batch_id}</span>
                        <span className="mt-0.5 block truncate text-[10px] font-bold text-slate-400">{batch.summary || batch.latest_message || '--'}</span>
                      </span>
                      <StatusBadge status={batch.status} />
                    </button>
                  ))}
                </div>
              </section>
            )}
          </div>
        </aside>
      </div>

      <div className="absolute inset-x-0 bottom-0 z-20 border-t border-slate-200 bg-white/95 px-3 py-2 shadow-[0_-12px_28px_rgba(15,23,42,0.12)] backdrop-blur xl:hidden">
        <div className="flex min-w-0 items-center gap-2">
          <button
            type="button"
            onClick={() => setWorkflowStep(activeWorkflowStep.id)}
            className="grid h-10 w-10 shrink-0 place-items-center rounded-md bg-slate-100 text-xs font-black text-slate-700"
          >
            {activeWorkflowStep.step}
          </button>
          <div className="min-w-0 flex-1">
            <div className="truncate text-xs font-black text-slate-950">{mobileStatusTitle}</div>
            <div className="mt-0.5 truncate text-[10px] font-bold text-slate-500" title={mobileStatusDetail}>{mobileStatusDetail}</div>
          </div>
          <button
            type="button"
            onClick={runMobilePrimaryAction}
            disabled={primaryActionDisabled}
            className={cn(
              'flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-md px-3 text-xs font-black text-white transition',
              canSubmit || (workflowStep !== 'review' && activeWorkflowStep.ready) ? 'bg-slate-950 hover:bg-slate-800' : 'bg-blue-600 hover:bg-blue-700',
            )}
            title={submitHint}
          >
            {submitting ? <LoaderCircle className="h-4 w-4 animate-spin" /> : workflowStep !== 'review' && activeWorkflowStep.ready ? <ChevronsRight className="h-4 w-4" /> : <Play className="h-4 w-4" fill="currentColor" />}
            {mobilePrimaryLabel}
          </button>
        </div>
      </div>
    </div>
  );

}
