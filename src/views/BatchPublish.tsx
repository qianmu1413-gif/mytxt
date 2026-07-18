import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  CircleDashed,
  Copy,
  Hash,
  ImagePlus,
  Images,
  LoaderCircle,
  Plus,
  RefreshCw,
  Search,
  Send,
  Shuffle,
  Smartphone,
  Trash2,
  Upload,
  UploadCloud,
  UserPlus,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import { cn } from '../lib/utils';
import {
  createAccountOpsPublishBatch,
  formatDateTime,
  fetchAccountOpsPublishAccounts,
  fetchSlotTopology,
  resolveReadableAccountName,
  uploadAccountOpsAsset,
} from '../data/controlCenter.js';
import {
  createRegisterBatch,
  fetchRegisterBatchDetails,
  fetchRegisterBootstrap,
  fetchRegisterTasks,
  fetchSmsCatalog,
  uploadRegisterAsset,
} from '../data/extraApis.js';
import { fetchContentStudioBootstrap } from '../data/contentStudio.js';
import { normalizeApiErrorMessage, toAssetUrl } from '../data/http.js';
import { buildBrandAvatar } from '../lib/brand';
import { readPageCache, writePageCache } from '../lib/pageCache';

type PublishTargetMode = 'existing' | 'register';

type PublishAsset = {
  id: string;
  name: string;
  src: string;
  reference?: string;
  file?: File;
  source: 'upload' | 'draft';
};

type PublishNoteDraft = {
  id: string;
  title: string;
  body: string;
  topicText: string;
  assets: PublishAsset[];
  coverAssetId: string;
};

type AccountOption = {
  id: string;
  name: string;
  avatar: string;
  canPublish: boolean;
  group: string;
  ipRegion: string;
  registeredLabel: string;
};

type DraftOption = {
  id: string;
  name: string;
  title: string;
  body: string;
  topics: string[];
  images: string[];
};

type RegisterSlot = {
  index: number;
  localIndex: number;
  hostIp: string;
  hostApiUrl: string;
  apiPort?: number | null;
  adbPort?: number | null;
  orderId?: number | string | null;
  cloudName?: string;
  status?: string;
  enabled?: boolean;
  needsOrderId?: boolean;
  ensureRunning?: boolean;
  orderConflict?: {
    message?: string;
    order_id?: number | string | null;
    conflict_slots?: number[];
  } | null;
  taskName?: string;
  taskStatus?: string;
  binding?: Record<string, any>;
};

type NoteQueueTarget = {
  label: string;
  detail: string;
  avatar?: string;
  tone: 'account' | 'register' | 'pending';
};

type TopicTemplate = {
  id: string;
  name: string;
  topics: string[];
  custom?: boolean;
};

type SmsCountryOption = {
  country: string;
  country_label?: string;
};

const TITLE_LIMIT = 20;
const BODY_LIMIT = 1000;
const MAX_IMAGES_PER_NOTE = 18;
const DEFAULT_PROFILE_KEYWORDS = '生活日常,家居,苏州,美食,通勤,周末';
const TOPIC_TEMPLATE_STORAGE_KEY = 'moyunteng_publish_topic_templates';
const PUBLISH_FAST_CACHE_KEY = 'mytxt.batchPublish.fastCache.v2';
const NOTE_PLACEHOLDER =
  'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="420" height="560" viewBox="0 0 420 560"><rect width="420" height="560" fill="%23f1f5f9"/><text x="50%25" y="50%25" dominant-baseline="middle" text-anchor="middle" fill="%2394a3b8" font-family="Arial" font-size="22">预览空位</text></svg>';

const DEFAULT_TOPIC_TEMPLATES: TopicTemplate[] = [
  { id: 'daily-life', name: '日常', topics: ['生活日常', '今日分享', '小红书日常'] },
  { id: 'home-style', name: '家居', topics: ['家居好物', '家居灵感', '生活方式'] },
  { id: 'shopping-seed', name: '种草', topics: ['好物分享', '平价好物', '种草清单'] },
  { id: 'local-food', name: '探店', topics: ['周末去哪儿', '本地探店', '美食分享'] },
  { id: 'beauty-care', name: '护肤', topics: ['护肤分享', '干皮护肤', '变美日常'] },
  { id: 'outfit', name: '穿搭', topics: ['今日穿搭', '通勤穿搭', '穿搭灵感'] },
];

const defaultSmsSettings = {
  sms_country: 'netherlands',
  sms_platform: 'grizzly_sms',
};

const fallbackSmsCountryOptions: SmsCountryOption[] = [
  { country: 'netherlands', country_label: '荷兰' },
  { country: 'england', country_label: '英国' },
  { country: 'australia', country_label: '澳大利亚' },
  { country: 'portugal', country_label: '葡萄牙' },
  { country: 'france', country_label: '法国' },
  { country: 'morocco', country_label: '摩洛哥' },
  { country: 'unitedstates', country_label: '美国' },
];

const getSmsCountryOptionsFromBootstrap = (payload: any): SmsCountryOption[] => {
  const items = payload?.data?.sms_catalog?.items;
  return Array.isArray(items) && items.length ? items : fallbackSmsCountryOptions;
};

const getSmsSettingsFromBootstrap = (payload: any) => {
  const data = payload?.data || {};
  const smsCatalog = data?.sms_catalog || {};
  return {
    sms_country: data?.sms_country || smsCatalog.items?.[0]?.country || defaultSmsSettings.sms_country,
    sms_platform: smsCatalog.provider || data?.sms_platform || defaultSmsSettings.sms_platform,
  };
};

const makeId = (prefix: string) => `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

const textList = (value: any) => {
  if (Array.isArray(value)) return value.map((item) => String(item || '').trim()).filter(Boolean);
  const text = String(value || '').trim();
  if (!text) return [];
  try {
    const parsed = JSON.parse(text);
    if (Array.isArray(parsed)) return parsed.map((item) => String(item || '').trim()).filter(Boolean);
  } catch {
    // Plain text input.
  }
  return text.split(/\n|,|，|、|#/).map((item) => item.trim()).filter(Boolean);
};

const normalizeTopicTemplate = (item: any): TopicTemplate | null => {
  if (!item || typeof item !== 'object') return null;
  const topics = textList(item.topics);
  const name = String(item.name || topics.slice(0, 2).join(' / ') || '').trim();
  if (!name || !topics.length) return null;
  return {
    id: String(item.id || makeId('topic')),
    name: name.slice(0, 12),
    topics,
    custom: Boolean(item.custom),
  };
};

const loadStoredTopicTemplates = () => {
  if (typeof window === 'undefined') return [];
  try {
    const parsed = JSON.parse(window.localStorage.getItem(TOPIC_TEMPLATE_STORAGE_KEY) || '[]');
    return Array.isArray(parsed) ? parsed.map(normalizeTopicTemplate).filter(Boolean) as TopicTemplate[] : [];
  } catch {
    return [];
  }
};

const busyTaskStatuses = new Set(['pending', 'queued', 'running', 'processing', 'in_progress']);

const slotStatusLabelMap: Record<string, string> = {
  online: '空闲',
  ready: '空闲',
  idle: '空闲',
  offline: '离线',
  exited: '已关机',
  stopped: '已关机',
  proxy_missing: '未绑IP',
  busy: '有任务',
  cloud_missing: '缺云机',
  unreachable: '不可达',
  error: '异常',
};

const slotOrderMissing = (slot?: RegisterSlot | null) => {
  if (!slot) return true;
  if (slot.needsOrderId) return true;
  const orderId = String(slot.orderId ?? '').trim();
  return !orderId || orderId === '0';
};

const slotOrderConflictMessage = (slot?: RegisterSlot | null) => {
  const conflict = slot?.orderConflict || slot?.binding?.order_conflict;
  if (!conflict || typeof conflict !== 'object') return '';
  const message = String(conflict.message || '').trim();
  if (message) return message;
  const orderId = String(conflict.order_id || slot?.orderId || '').trim();
  const conflictSlots = Array.isArray(conflict.conflict_slots)
    ? conflict.conflict_slots.filter(Boolean).join(',')
    : '';
  if (orderId && conflictSlots) return `IP订单 ${orderId} 同时绑定坑位 ${conflictSlots}`;
  if (orderId) return `IP订单 ${orderId} 存在重复绑定`;
  return 'IP订单存在重复绑定';
};

const slotHasBusyTask = (slot?: RegisterSlot | null) => {
  if (!slot) return false;
  const status = String(slot.taskStatus || '').trim().toLowerCase();
  const taskName = String(slot.taskName || '').trim();
  if (!status) return Boolean(taskName);
  return busyTaskStatuses.has(status);
};

const getRegisterSlotBlockReason = (slot?: RegisterSlot | null) => {
  if (!slot) return '缺少坑位';
  const conflictMessage = slotOrderConflictMessage(slot);
  if (conflictMessage) return conflictMessage;
  if (!String(slot.hostIp || slot.hostApiUrl || '').trim()) return '缺少宿主 IP';
  if (!slot.apiPort || !slot.adbPort) return '端口待同步';
  if (slot.enabled === false) return '坑位已禁用';
  if (slotHasBusyTask(slot)) return '有任务执行中';
  return '';
};

const getRegisterSlotWarning = (slot?: RegisterSlot | null) => {
  if (!slot) return '';
  const warnings: string[] = [];
  const status = String(slot.status || '').trim().toLowerCase();
  if (slotOrderMissing(slot)) warnings.push('未绑IP');
  if (status === 'offline') warnings.push('离线');
  if (status === 'exited' || status === 'stopped') warnings.push('已关机');
  if (status === 'proxy_missing' && !warnings.includes('未绑IP')) warnings.push('未绑IP');
  return warnings.join(' / ');
};

const isRegisterSlotRunnable = (slot: RegisterSlot) => !getRegisterSlotBlockReason(slot);
const isPreferredRegisterSlot = (slot: RegisterSlot) => isRegisterSlotRunnable(slot) && !getRegisterSlotWarning(slot);

const getRegisterSlotStatusLabel = (slot: RegisterSlot) => {
  const blockReason = getRegisterSlotBlockReason(slot);
  if (blockReason) return blockReason.includes('任务') ? '有任务' : blockReason;
  const warning = getRegisterSlotWarning(slot);
  if (warning) return warning;
  const status = String(slot.status || '').trim().toLowerCase();
  return slotStatusLabelMap[status] || '空闲';
};

const shuffleItems = <T,>(items: T[]) => {
  const next = [...items];
  for (let index = next.length - 1; index > 0; index -= 1) {
    const randomIndex = Math.floor(Math.random() * (index + 1));
    [next[index], next[randomIndex]] = [next[randomIndex], next[index]];
  }
  return next;
};

const pickRandomExecutionSlots = (slots: RegisterSlot[], accountCount: number) => {
  const runnable = slots.filter(isRegisterSlotRunnable);
  const preferred = runnable.filter(isPreferredRegisterSlot);
  const pool = preferred.length ? preferred : runnable;
  const take = Math.max(1, Math.min(pool.length, accountCount || 1));
  return shuffleItems(pool).slice(0, take);
};

const clampText = (value: string, limit: number) => String(value || '').slice(0, limit);

const getLocalSlotIndex = (slotIndex: number) => {
  if (slotIndex >= 8 && slotIndex <= 10) return slotIndex - 7;
  if (slotIndex >= 11 && slotIndex <= 13) return slotIndex - 10;
  return ((Math.max(slotIndex, 1) - 1) % 7) + 1;
};

const parsePortLocalIndex = (value: any) => {
  const port = Number(value);
  if (!Number.isFinite(port) || port < 30001) return undefined;
  return Math.floor((port - 30001) / 100) + 1;
};

const isActiveRegisterTaskStatus = (status?: string) => ['pending', 'queued', 'running'].includes(String(status || '').toLowerCase());

const getActiveRegisterTaskKeys = (item: any) => {
  if (!item || typeof item !== 'object') return [];
  if (!isActiveRegisterTaskStatus(item.status)) return [];
  const keys: string[] = [];
  const host = String(item.host_ip || item.ip_address || '').trim();
  const targetIndex = Number(item.target_index || 0);
  const localIndex = Number(item.local_target_index || parsePortLocalIndex(item.api_port ?? item.port) || 0);
  if (targetIndex > 0) keys.push(`target:${targetIndex}`);
  if (host && targetIndex > 0) keys.push(`host:${host}:target:${targetIndex}`);
  if (host && localIndex > 0) keys.push(`host:${host}:local:${localIndex}`);
  return keys.filter((key, index, list) => key && list.indexOf(key) === index);
};

const getRegisterSlotKeys = (slot: RegisterSlot) => {
  const keys: string[] = [];
  const host = String(slot.hostIp || slot.binding?.host_ip || slot.binding?.device_ip || '').trim();
  const targetIndex = Number(slot.index || 0);
  const localIndex = Number(slot.localIndex || slot.binding?.local_index || parsePortLocalIndex(slot.apiPort) || 0);
  if (targetIndex > 0) keys.push(`target:${targetIndex}`);
  if (host && targetIndex > 0) keys.push(`host:${host}:target:${targetIndex}`);
  if (host && localIndex > 0) keys.push(`host:${host}:local:${localIndex}`);
  return keys.filter((key, index, list) => key && list.indexOf(key) === index);
};

const slotMatchesBusyRegisterTask = (slot: RegisterSlot, busyKeys: Set<string>) => (
  getRegisterSlotKeys(slot).some((key) => busyKeys.has(key))
);

const normalizeBinding = (item: any): RegisterSlot | null => {
  if (!item || typeof item !== 'object') return null;
  const index = Number(item.slot ?? item.target_index);
  if (!Number.isFinite(index) || index < 1) return null;
  const localIndex = Number(item.local_index ?? item.index_num);
  const hostIp = String(item.host_ip || item.device_ip || '').trim();
  return {
    index,
    localIndex: Number.isFinite(localIndex) && localIndex > 0 ? localIndex : getLocalSlotIndex(index),
    hostIp,
    hostApiUrl: String(item.host_api_url || (hostIp ? `http://${hostIp}:8000` : '')).trim(),
    apiPort: item.api_port ?? null,
    adbPort: item.adb_port ?? null,
    orderId: item.order_id ?? null,
    needsOrderId: Boolean(item.needs_order_id),
    orderConflict: item.order_conflict || null,
    ensureRunning: item.ensure_running !== false,
    cloudName: item.device_name || item.cloud_name || '',
    status: item.ensure_running === false ? 'offline' : 'ready',
    enabled: item.enabled !== false,
    binding: item,
  };
};

const normalizeRuntimeSlot = (item: any, fallback?: RegisterSlot): RegisterSlot | null => {
  if (!item || typeof item !== 'object') return fallback || null;
  const targetIndex = Number(fallback?.index || item.target_index || item.index_num);
  if (!Number.isFinite(targetIndex) || targetIndex < 1) return fallback || null;
  const hostIp = String(item.host_ip || fallback?.hostIp || '').trim();
  return {
    ...(fallback || {}),
    index: targetIndex,
    localIndex: Number(item.local_index || item.index_num || fallback?.localIndex || getLocalSlotIndex(targetIndex)),
    hostIp,
    hostApiUrl: fallback?.hostApiUrl || (hostIp ? `http://${hostIp}:8000` : ''),
    apiPort: item.active_cloud?.api_port ?? fallback?.apiPort ?? null,
    adbPort: item.active_cloud?.adb_port ?? fallback?.adbPort ?? null,
    orderId: fallback?.orderId ?? null,
    needsOrderId: fallback?.needsOrderId ?? false,
    orderConflict: fallback?.orderConflict ?? null,
    ensureRunning: fallback?.ensureRunning ?? true,
    cloudName: item.active_cloud?.cloud_name || fallback?.cloudName || '',
    status: item.active_cloud?.is_running ? 'online' : (item.last_sync_status || item.active_cloud?.status || fallback?.status || 'ready'),
    enabled: item.enabled !== false && fallback?.enabled !== false,
    taskName: item.active_device?.current_task_name || fallback?.taskName || '',
    taskStatus: item.active_device?.current_task_status || fallback?.taskStatus || '',
    binding: fallback?.binding || {},
  };
};

type PublishFastCache = {
  accounts?: AccountOption[];
  drafts?: DraftOption[];
  registerSlots?: RegisterSlot[];
  registerBootstrap?: any;
};

const loadPublishFastCache = () => readPageCache<PublishFastCache>(PUBLISH_FAST_CACHE_KEY, 30 * 60 * 1000);

const patchPublishFastCache = (patch: PublishFastCache) => {
  const current = loadPublishFastCache() || {};
  writePageCache(PUBLISH_FAST_CACHE_KEY, { ...current, ...patch });
};

const firstPublishableAccountIds = (items: AccountOption[]) => {
  const firstReady = items.find((account) => account.canPublish);
  return firstReady ? [firstReady.id] : [];
};

const resolveAccountIpRegion = (account: any) => {
  const region = String(account.proxy_region || '').trim();
  const city = String(account.proxy_city || '').trim();
  if (region && city && !region.includes(city)) return `${region} ${city}`;
  return city || region || '未标记';
};

const normalizePublishAccounts = (items: any[]): AccountOption[] => items.map((account: any) => {
  const displayName = resolveReadableAccountName(account);
  return {
    id: String(account.id),
    name: displayName,
    avatar: toAssetUrl(account.avatar_url || account.avatar_local_path) || buildBrandAvatar(displayName.slice(0, 2) || '账号'),
    canPublish: Boolean(account.operation_flags?.can_publish),
    group: account.operation_flags?.readiness === 'ready'
      ? '可直接发布'
      : account.operation_flags?.can_publish ? '可发布，云机待启动' : '不可发布',
    ipRegion: resolveAccountIpRegion(account),
    registeredLabel: account.register_date || account.created_at ? formatDateTime(account.register_date || account.created_at, 'YYYY-MM-DD') : '未记录',
  };
});

const normalizePublishDrafts = (items: any[]): DraftOption[] => items.map((draft: any) => ({
  id: String(draft.id),
  name: draft.folder || `草稿 ${draft.id}`,
  title: draft.title || '',
  body: draft.body_text || '',
  topics: textList(draft.topics),
  images: [draft.cover_image_url, ...textList(draft.image_urls)].filter(Boolean).map((url) => toAssetUrl(url) || url),
}));

const mergeRegisterSlots = (
  registerResponse: any,
  slotResponse: any,
  busySlotKeys = new Set<string>(),
): RegisterSlot[] => {
  const fresh = registerResponse?.data?.fresh_cloud || {};
  const bindings = Array.isArray(fresh.slot_bindings)
    ? fresh.slot_bindings.map(normalizeBinding).filter(Boolean) as RegisterSlot[]
    : [];
  const bindingMap = new Map(bindings.map((slot) => [`${slot.hostIp}:${slot.localIndex}`, slot]));
  const runtimeSlots = Array.isArray(slotResponse?.items)
    ? slotResponse.items.map((item: any) => {
      const hostIp = String(item.host_ip || '').trim();
      const localIndex = Number(item.local_index || item.index_num || 0);
      return normalizeRuntimeSlot(item, bindingMap.get(`${hostIp}:${localIndex}`));
    }).filter(Boolean) as RegisterSlot[]
    : [];
  const merged = new Map<number, RegisterSlot>();
  bindings.forEach((slot) => merged.set(slot.index, slot));
  runtimeSlots.forEach((slot) => merged.set(slot.index, { ...(merged.get(slot.index) || {}), ...slot }));
  return [...merged.values()]
    .filter((slot) => slot.hostIp || slot.hostApiUrl)
    .map((slot) => slotMatchesBusyRegisterTask(slot, busySlotKeys)
      ? { ...slot, taskName: slot.taskName || '注册任务', taskStatus: slot.taskStatus || 'running' }
      : slot)
    .sort((left, right) => {
      const hostCompare = String(left.hostIp || '').localeCompare(String(right.hostIp || ''), 'zh-CN');
      return hostCompare || left.localIndex - right.localIndex;
    });
};

const assetFromFile = (file: File): PublishAsset => ({
  id: makeId('asset'),
  name: file.name,
  src: URL.createObjectURL(file),
  file,
  source: 'upload',
});

const assetFromUrl = (url: string, index: number): PublishAsset => ({
  id: makeId('draft'),
  name: `草稿图片 ${index + 1}`,
  src: toAssetUrl(url) || url,
  reference: url,
  source: 'draft',
});

const cloneAsset = (asset: PublishAsset): PublishAsset => ({
  ...asset,
  id: makeId(asset.source),
  src: asset.file ? URL.createObjectURL(asset.file) : asset.src,
});

const getAssetBackendReference = (asset: PublishAsset) => {
  const reference = String(asset.reference || '').trim();
  if (reference.startsWith('/') && !reference.startsWith('/message-assets/') && !reference.startsWith('/api/') && !reference.startsWith('/assets/')) {
    return reference;
  }
  return String(asset.src || reference || '').trim();
};

const imageExtensionFromMime = (mimeType: string) => {
  const text = mimeType.toLowerCase();
  if (text.includes('jpeg') || text.includes('jpg')) return 'jpg';
  if (text.includes('webp')) return 'webp';
  if (text.includes('gif')) return 'gif';
  if (text.includes('heic')) return 'heic';
  if (text.includes('heif')) return 'heif';
  return 'png';
};

const createNoteDraft = (patch: Partial<PublishNoteDraft> = {}): PublishNoteDraft => ({
  id: makeId('note'),
  title: '',
  body: '',
  topicText: '',
  assets: [],
  coverAssetId: '',
  ...patch,
});

const getCoverAsset = (note?: PublishNoteDraft) => (
  note?.assets.find((asset) => asset.id === note.coverAssetId) || note?.assets[0]
);

const getNoteTopics = (note?: PublishNoteDraft) => textList(note?.topicText || '');

const isNoteTouched = (note: PublishNoteDraft) => Boolean(
  note.title.trim()
  || note.body.trim()
  || note.topicText.trim()
  || note.assets.length,
);

const validateNote = (note: PublishNoteDraft, index: number) => {
  const prefix = `第 ${index + 1} 篇`;
  if (!note.assets.length) return `${prefix}请先上传封面或副图`;
  if (!getCoverAsset(note)) return `${prefix}请选择封面`;
  if (!note.title.trim()) return `${prefix}标题不能为空`;
  if (note.title.length > TITLE_LIMIT) return `${prefix}标题最多 ${TITLE_LIMIT} 字`;
  if (!note.body.trim()) return `${prefix}文案不能为空`;
  if (note.body.length > BODY_LIMIT) return `${prefix}文案最多 ${BODY_LIMIT} 字`;
  return '';
};

const isNoteReady = (note: PublishNoteDraft, index: number) => !validateNote(note, index);

const getNoteMissingItems = (note: PublishNoteDraft, index: number) => {
  const items: string[] = [];
  if (!note.assets.length) items.push('图片');
  else if (!getCoverAsset(note)) items.push('封面');
  if (!note.title.trim()) items.push('标题');
  else if (note.title.length > TITLE_LIMIT) items.push(`标题超 ${note.title.length - TITLE_LIMIT} 字`);
  if (!note.body.trim()) items.push('文案');
  else if (note.body.length > BODY_LIMIT) items.push(`文案超 ${note.body.length - BODY_LIMIT} 字`);
  return items.length ? items : index >= 0 ? ['可发布'] : [];
};

const revokeAsset = (asset?: PublishAsset) => {
  if (asset?.source === 'upload' && asset.src.startsWith('blob:')) {
    URL.revokeObjectURL(asset.src);
  }
};

const revokeAssets = (assets: PublishAsset[]) => assets.forEach(revokeAsset);

export default function BatchPublish() {
  const [targetMode, setTargetMode] = useState<PublishTargetMode>('existing');
  const initialNote = useMemo(() => createNoteDraft(), []);
  const initialFastCache = useMemo(() => loadPublishFastCache(), []);
  const [notes, setNotes] = useState<PublishNoteDraft[]>(() => [initialNote]);
  const [activeNoteId, setActiveNoteId] = useState(initialNote.id);
  const [accounts, setAccounts] = useState<AccountOption[]>(() => initialFastCache?.accounts || []);
  const [selectedAccountIds, setSelectedAccountIds] = useState<string[]>(() => firstPublishableAccountIds(initialFastCache?.accounts || []));
  const [registerSlots, setRegisterSlots] = useState<RegisterSlot[]>(() => initialFastCache?.registerSlots || []);
  const [selectedSlotIndexes, setSelectedSlotIndexes] = useState<number[]>([]);
  const [registerAccountTarget, setRegisterAccountTarget] = useState(1);
  const [registerBootstrap, setRegisterBootstrap] = useState<any>(() => initialFastCache?.registerBootstrap || null);
  const [smsSettings, setSmsSettings] = useState(() => getSmsSettingsFromBootstrap(initialFastCache?.registerBootstrap));
  const [smsCountryOptions, setSmsCountryOptions] = useState<SmsCountryOption[]>(() => getSmsCountryOptionsFromBootstrap(initialFastCache?.registerBootstrap));
  const [drafts, setDrafts] = useState<DraftOption[]>(() => initialFastCache?.drafts || []);
  const [customTopicTemplates, setCustomTopicTemplates] = useState<TopicTemplate[]>(loadStoredTopicTemplates);
  const [accountQuery, setAccountQuery] = useState('');
  const [slotQuery, setSlotQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [draggingAssets, setDraggingAssets] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const smsSettingsTouchedRef = useRef(false);

  const notesRef = useRef(notes);
  useEffect(() => { notesRef.current = notes; }, [notes]);
  useEffect(() => () => {
    notesRef.current.forEach((note) => revokeAssets(note.assets));
  }, []);
  useEffect(() => {
    window.localStorage.setItem(TOPIC_TEMPLATE_STORAGE_KEY, JSON.stringify(customTopicTemplates));
  }, [customTopicTemplates]);

  const activeNote = notes.find((note) => note.id === activeNoteId) || notes[0] || createNoteDraft();
  const activeNoteIndex = Math.max(0, notes.findIndex((note) => note.id === activeNote.id));
  const activeTopics = useMemo(() => getNoteTopics(activeNote), [activeNote]);
  const topicTemplates = useMemo(() => [...DEFAULT_TOPIC_TEMPLATES, ...customTopicTemplates], [customTopicTemplates]);
  const activeCoverAsset = getCoverAsset(activeNote);
  const activeSecondaryAssets = activeNote.assets.filter((asset) => asset.id !== activeCoverAsset?.id);
  const readyNotes = notes.filter((note, index) => isNoteReady(note, index));
  const touchedIncompleteNotes = notes.filter((note, index) => isNoteTouched(note) && !isNoteReady(note, index));
  const selectedAccounts = accounts.filter((account) => selectedAccountIds.includes(account.id));
  const selectedSlotCandidates = registerSlots.filter((slot) => selectedSlotIndexes.includes(slot.index));
  const runnableSlotCandidates = (selectedSlotCandidates.length ? selectedSlotCandidates : registerSlots).filter(isRegisterSlotRunnable);
  const registerAccountCount = Math.max(1, registerAccountTarget);
  const selectedTargetCount = targetMode === 'existing' ? selectedAccounts.length : registerAccountCount;
  const firstAuthor = targetMode === 'existing'
    ? selectedAccounts[0]?.name || '待选择账号'
    : runnableSlotCandidates[0] ? '新号 1' : '新注册账号';
  const submitLabel = targetMode === 'existing' ? '用已选账号发布' : '注册新号并发布';
  const activeMissingItems = getNoteMissingItems(activeNote, activeNoteIndex).filter((item) => item !== '可发布');
  const runnableRegisterSlotCount = registerSlots.filter(isRegisterSlotRunnable).length;
  const preferredRegisterSlotCount = registerSlots.filter(isPreferredRegisterSlot).length;
  const blockedRegisterSlotCount = registerSlots.filter((slot) => getRegisterSlotBlockReason(slot)).length;
  const warningRegisterSlotCount = registerSlots.filter((slot) => getRegisterSlotWarning(slot) && !getRegisterSlotBlockReason(slot)).length;
  const candidateModeLabel = selectedSlotCandidates.length
    ? `候选 ${runnableSlotCandidates.length}/${selectedSlotCandidates.length} 可用`
    : `自动全局 ${runnableSlotCandidates.length} 可用`;

  const applyAccounts = (nextAccounts: AccountOption[]) => {
    setAccounts(nextAccounts);
    setSelectedAccountIds((prev) => {
      const usablePrevious = prev.filter((id) => nextAccounts.some((account) => account.id === id && account.canPublish));
      if (usablePrevious.length) return usablePrevious;
      return firstPublishableAccountIds(nextAccounts);
    });
  };

  const applyRegisterSlots = (slots: RegisterSlot[]) => {
    setRegisterSlots(slots);
    setSelectedSlotIndexes((prev) => prev.filter((index) => slots.some((slot) => slot.index === index)));
  };

  const loadAccounts = async () => {
    const opsResponse = await fetchAccountOpsPublishAccounts();
    if (opsResponse.source === 'error') {
      throw new Error(opsResponse.message || '账号池加载失败');
    }
    const normalizedAccounts = normalizePublishAccounts(opsResponse.data?.accounts || []);
    applyAccounts(normalizedAccounts);
    patchPublishFastCache({ accounts: normalizedAccounts });
  };

  const loadDrafts = async () => {
    const studioResponse = await fetchContentStudioBootstrap();
    const normalizedDrafts = normalizePublishDrafts(studioResponse.data?.recent_drafts || []);
    setDrafts(normalizedDrafts);
    patchPublishFastCache({ drafts: normalizedDrafts });
  };

  const loadRegisterPlan = async () => {
    const [registerResponse, slotResponse] = await Promise.all([
      fetchRegisterBootstrap(),
      fetchSlotTopology({ syncBefore: false }),
    ]);
    setRegisterBootstrap(registerResponse);
    if (!smsSettingsTouchedRef.current) {
      setSmsSettings(getSmsSettingsFromBootstrap(registerResponse));
      setSmsCountryOptions(getSmsCountryOptionsFromBootstrap(registerResponse));
    }
    const slots = mergeRegisterSlots(registerResponse, slotResponse);
    applyRegisterSlots(slots);
    patchPublishFastCache({ registerBootstrap: registerResponse, registerSlots: slots });
  };

  const loadSmsOptions = async (provider: string, currentCountry = smsSettings.sms_country) => {
    try {
      const response = await fetchSmsCatalog(provider);
      const items = Array.isArray(response?.data?.items) && response.data.items.length
        ? response.data.items
        : fallbackSmsCountryOptions;
      setSmsCountryOptions(items);
      if (!items.some((item: SmsCountryOption) => item.country === currentCountry)) {
        setSmsSettings((prev) => ({ ...prev, sms_country: items[0]?.country || defaultSmsSettings.sms_country }));
      }
    } catch (caught) {
      setSmsCountryOptions(fallbackSmsCountryOptions);
      setNotice(normalizeApiErrorMessage(caught, '加载接码国家失败'));
    }
  };

  const changeSmsPlatform = async (value: string) => {
    smsSettingsTouchedRef.current = true;
    setSmsSettings((prev) => ({ ...prev, sms_platform: value }));
    await loadSmsOptions(value);
  };

  const changeSmsCountry = (value: string) => {
    smsSettingsTouchedRef.current = true;
    setSmsSettings((prev) => ({ ...prev, sms_country: value }));
  };

  const loadBusySlotOverlay = async () => {
    try {
      const taskResponse = await fetchRegisterTasks({ task_type: 'register', limit: 40, offset: 0 });
      const recentTasks = Array.isArray(taskResponse?.data) ? taskResponse.data : [];
      const tasksWithDetails = recentTasks.filter((task: any) => isActiveRegisterTaskStatus(task?.status)).slice(0, 8);
      const busySlotKeys = new Set<string>();
      if (tasksWithDetails.length) {
        const detailResults = await Promise.all(tasksWithDetails.map(async (task: any) => {
          try {
            const detailRes = await fetchRegisterBatchDetails(task.batch_id);
            return Array.isArray(detailRes?.data) ? detailRes.data : [];
          } catch {
            return [];
          }
        }));
        detailResults.flat().forEach((item: any) => {
          getActiveRegisterTaskKeys(item).forEach((key) => busySlotKeys.add(key));
        });
      }
      setRegisterSlots((prev) => {
        const next = prev.map((slot) => slotMatchesBusyRegisterTask(slot, busySlotKeys)
          ? { ...slot, taskName: slot.taskName || '注册任务', taskStatus: slot.taskStatus || 'running' }
          : slot);
        patchPublishFastCache({ registerSlots: next });
        return next;
      });
    } catch {
      // Busy state is secondary; base account/slot data remains usable.
    }
  };

  const loadData = async () => {
    setLoading(true);
    setError('');
    const results = await Promise.allSettled([loadAccounts(), loadDrafts(), loadRegisterPlan()]);
    const failed = results.find((result) => result.status === 'rejected') as PromiseRejectedResult | undefined;
    if (failed) setError(normalizeApiErrorMessage(failed.reason, '发布页初始化失败'));
    setLoading(false);
    void loadBusySlotOverlay();
  };

  useEffect(() => { loadData(); }, []);
  useEffect(() => {
    if (!activeNoteId && notes[0]) setActiveNoteId(notes[0].id);
  }, [activeNoteId, notes]);

  const updateNote = (noteId: string, updater: (note: PublishNoteDraft) => PublishNoteDraft) => {
    setNotes((prev) => prev.map((note) => (note.id === noteId ? updater(note) : note)));
  };

  const addFilesToNote = (noteId: string, fileList: FileList | null, makeFirstCover = false) => {
    const files = Array.from(fileList || []).filter((file) => file.type.startsWith('image/'));
    if (!files.length) return;
    const newAssets = files.map(assetFromFile);
    updateNote(noteId, (note) => {
      const nextAssets = [...note.assets, ...newAssets].slice(0, MAX_IMAGES_PER_NOTE);
      const firstNewAsset = newAssets.find((asset) => nextAssets.some((item) => item.id === asset.id));
      return {
        ...note,
        assets: nextAssets,
        coverAssetId: makeFirstCover && firstNewAsset ? firstNewAsset.id : (note.coverAssetId || nextAssets[0]?.id || ''),
      };
    });
  };

  const dropFilesToActiveNote = (fileList: FileList | null) => {
    const shouldUseFirstAsCover = !activeNote.assets.length;
    addFilesToNote(activeNote.id, fileList, shouldUseFirstAsCover);
    setDraggingAssets(false);
  };

  const removeAssetFromNote = (noteId: string, assetId: string) => {
    updateNote(noteId, (note) => {
      const removed = note.assets.find((asset) => asset.id === assetId);
      revokeAsset(removed);
      const nextAssets = note.assets.filter((asset) => asset.id !== assetId);
      return {
        ...note,
        assets: nextAssets,
        coverAssetId: note.coverAssetId === assetId ? nextAssets[0]?.id || '' : note.coverAssetId,
      };
    });
  };

  const createBlankNote = () => {
    const next = createNoteDraft();
    setNotes((prev) => [...prev, next]);
    setActiveNoteId(next.id);
  };

  const duplicateNote = (note: PublishNoteDraft) => {
    const clonedAssets = note.assets.map(cloneAsset);
    const coverIndex = Math.max(0, note.assets.findIndex((asset) => asset.id === note.coverAssetId));
    const duplicated = createNoteDraft({
      title: note.title,
      body: note.body,
      topicText: note.topicText,
      assets: clonedAssets,
      coverAssetId: clonedAssets[coverIndex]?.id || '',
    });
    setNotes((prev) => [...prev, duplicated]);
    setActiveNoteId(duplicated.id);
  };

  const removeNote = (noteId: string) => {
    setNotes((prev) => {
      if (prev.length <= 1) {
        const only = prev[0];
        revokeAssets(only?.assets || []);
        const fresh = createNoteDraft();
        setActiveNoteId(fresh.id);
        return [fresh];
      }
      const removed = prev.find((note) => note.id === noteId);
      revokeAssets(removed?.assets || []);
      const next = prev.filter((note) => note.id !== noteId);
      if (activeNoteId === noteId) setActiveNoteId(next[0]?.id || '');
      return next;
    });
  };

  const applyDraft = (draft: DraftOption) => {
    const draftAssets = draft.images.map(assetFromUrl);
    updateNote(activeNote.id, (note) => {
      revokeAssets(note.assets);
      return {
        ...note,
        title: clampText(draft.title, TITLE_LIMIT),
        body: clampText(draft.body, BODY_LIMIT),
        topicText: draft.topics.join('，'),
        assets: draftAssets,
        coverAssetId: draftAssets[0]?.id || '',
      };
    });
    setNotice(`已载入草稿到第 ${activeNoteIndex + 1} 篇：${draft.title || draft.name}`);
  };

  const applyTopicTemplate = (template: TopicTemplate) => {
    updateNote(activeNote.id, (note) => ({ ...note, topicText: template.topics.join('，') }));
    setNotice(`已套用话题模板：${template.name}`);
  };

  const saveCurrentTopicTemplate = () => {
    const topics = getNoteTopics(activeNote);
    if (!topics.length) {
      setNotice('请先输入话题，再保存为模板');
      return;
    }
    const name = topics.slice(0, 2).join(' / ').slice(0, 12);
    const signature = topics.join('|');
    setCustomTopicTemplates((prev) => {
      if (prev.some((template) => template.topics.join('|') === signature)) return prev;
      return [...prev, { id: makeId('topic'), name, topics, custom: true }].slice(-12);
    });
    setNotice(`已保存话题模板：${name}`);
  };

  const removeTopicTemplate = (templateId: string) => {
    setCustomTopicTemplates((prev) => prev.filter((template) => template.id !== templateId));
  };

  const toggleAccount = (account: AccountOption) => {
    if (!account.canPublish) {
      setNotice('该账号当前不可发布，请先确认账号已绑定云机/坑位');
      return;
    }
    setSelectedAccountIds((prev) => (
      prev.includes(account.id) ? prev.filter((id) => id !== account.id) : [...prev, account.id]
    ));
  };

  const toggleSlot = (slot: RegisterSlot) => {
    const blockReason = getRegisterSlotBlockReason(slot);
    if (blockReason) {
      setNotice(`坑位 ${slot.localIndex || slot.index} 当前不能作为候选：${blockReason}`);
      return;
    }
    setSelectedSlotIndexes((prev) => (
      prev.includes(slot.index) ? prev.filter((index) => index !== slot.index) : [...prev, slot.index]
    ));
  };

  const validationMessage = () => {
    if (!readyNotes.length) {
      const firstTouched = notes.findIndex(isNoteTouched);
      return firstTouched >= 0 ? validateNote(notes[firstTouched], firstTouched) : '请先添加至少一篇完整笔记';
    }
    if (touchedIncompleteNotes.length) {
      const firstIndex = notes.findIndex((note) => touchedIncompleteNotes[0]?.id === note.id);
      return validateNote(notes[firstIndex], firstIndex);
    }
    if (targetMode === 'existing' && !selectedAccounts.length) return '请选择要发布的已有账号';
    if (targetMode === 'existing' && selectedAccounts.length !== readyNotes.length) {
      return selectedAccounts.length > readyNotes.length
        ? '一号一篇：账号数多于可发布笔记'
        : '一号一篇：笔记数多于已选账号';
    }
    if (targetMode === 'register' && !runnableSlotCandidates.length) {
      return selectedSlotCandidates.length ? '已选坑位都有任务或缺少端口' : '当前没有可用注册坑位';
    }
    if (targetMode === 'register' && registerAccountCount !== readyNotes.length) {
      return registerAccountCount > readyNotes.length
        ? '一号一篇：新号数多于可发布笔记'
        : '一号一篇：笔记数多于新号数';
    }
    return '';
  };
  const currentValidationMessage = validationMessage();

  const uploadNoteAssetsForExistingPublish = async (note: PublishNoteDraft) => {
    const coverAsset = getCoverAsset(note);
    const uploaded = await Promise.all(note.assets.map(async (asset) => {
      if (!asset.file) return getAssetBackendReference(asset);
      const result = await uploadAccountOpsAsset(asset.file, asset.id === coverAsset?.id ? 'publish-cover' : 'publish-image');
      return result.absolute_path || result.public_url || asset.src;
    }));
    const coverIndex = Math.max(0, note.assets.findIndex((asset) => asset.id === coverAsset?.id));
    const coverPath = uploaded[coverIndex] || uploaded[0];
    const imagePaths = uploaded.filter((_, index) => index !== coverIndex);
    return { coverPath, imagePaths };
  };

  const uploadNoteAssetsForRegisterPublish = async (note: PublishNoteDraft) => {
    const coverAsset = getCoverAsset(note);
    const uploaded = await Promise.all(note.assets.map(async (asset) => {
      if (!asset.file) {
        const reference = getAssetBackendReference(asset);
        if (reference.startsWith('/') && !reference.startsWith('/message-assets/') && !reference.startsWith('/api/') && !reference.startsWith('/assets/')) {
          return reference;
        }
        const response = await fetch(asset.src);
        if (!response.ok) throw new Error(`图片读取失败：${asset.name}`);
        const blob = await response.blob();
        const file = new File([blob], `${asset.id}.${imageExtensionFromMime(blob.type)}`, { type: blob.type || 'image/png' });
        const result = await uploadRegisterAsset(file, asset.id === coverAsset?.id ? 'note-cover' : 'note-image');
        return result.absolute_path || reference || asset.src;
      }
      const result = await uploadRegisterAsset(asset.file, asset.id === coverAsset?.id ? 'note-cover' : 'note-image');
      return result.absolute_path || asset.src;
    }));
    const coverIndex = Math.max(0, note.assets.findIndex((asset) => asset.id === coverAsset?.id));
    const coverPath = uploaded[coverIndex] || uploaded[0];
    const imagePaths = uploaded.filter((_, index) => index !== coverIndex);
    return { coverPath, imagePaths };
  };

  const buildPublishPlan = (note: PublishNoteDraft, coverPath: string, imagePaths: string[]) => ({
    enabled: true,
    mode: 'publish',
    title: note.title.trim(),
    body: note.body.trim(),
    topics: getNoteTopics(note),
    cover_image: coverPath,
    images: imagePaths,
    timeout_seconds: 420,
    fail_pipeline_on_error: true,
  });

  const pickPlanForTarget = (plans: Record<string, any>[], targetIndex: number) => {
    const plan = plans[targetIndex];
    if (!plan) throw new Error('一号一篇：目标和笔记数量不一致');
    return plan;
  };

  const submitExistingPublish = async () => {
    const uploadResults = await Promise.all(readyNotes.map(uploadNoteAssetsForExistingPublish));
    const publishPlans = readyNotes.map((note, index) => buildPublishPlan(note, uploadResults[index].coverPath, uploadResults[index].imagePaths));
    const response = await createAccountOpsPublishBatch({
      account_ids: selectedAccounts.map((account) => Number(account.id)),
      concurrent: Math.min(2, Math.max(1, selectedAccounts.length)),
      stop_cloud_after_run: false,
      defaults: {
        publish: publishPlans[0],
        nurture: { enabled: false },
      },
      overrides: selectedAccounts.map((account, index) => ({
        account_id: Number(account.id),
        publish: pickPlanForTarget(publishPlans, index),
      })),
    });
    return response?.message || `已有账号发布任务已创建：${selectedAccounts.length} 个账号，${readyNotes.length} 篇笔记`;
  };

  const buildRegisterFreshCloudPayload = (executionSlots: RegisterSlot[]) => {
    const fresh = registerBootstrap?.data?.fresh_cloud || {};
    const slotIndexMap = Object.fromEntries(executionSlots.map((slot) => [String(slot.index), slot.localIndex || slot.index]));
    const slotHostMap = Object.fromEntries(executionSlots.filter((slot) => slot.hostIp).map((slot) => [String(slot.index), slot.hostIp]));
    const slotHostApiUrlMap = Object.fromEntries(executionSlots.filter((slot) => slot.hostApiUrl).map((slot) => [String(slot.index), slot.hostApiUrl]));
    const selectedHosts = [...new Set(executionSlots.map((slot) => String(slot.hostIp || '').trim()).filter(Boolean))];
    const selectedHost = selectedHosts[0] || '';
    const isSingleHostSelection = selectedHosts.length === 1;
    const hostApiUrl = selectedHost && isSingleHostSelection
      ? String(executionSlots.find((slot) => slot.hostIp === selectedHost)?.hostApiUrl || fresh.host_api_url || registerBootstrap?.data?.host_api_url || '').trim() || `http://${selectedHost}:8000`
      : '';
    return {
      fresh_cloud_mode: 'existing_backup_slot',
      template_cloud_name: fresh.template_cloud_name || undefined,
      template_backup_file: fresh.template_backup_file || undefined,
      fresh_create_image: fresh.fresh_create_image || undefined,
      fresh_create_dns: fresh.fresh_create_dns || undefined,
      local_model: fresh.local_model || undefined,
      host_ip: selectedHost && isSingleHostSelection ? selectedHost : undefined,
      host_api_url: hostApiUrl || undefined,
      target_indexes: executionSlots.map((slot) => slot.index),
      slot_index_map: slotIndexMap,
      slot_host_map: slotHostMap,
      slot_host_api_url_map: slotHostApiUrlMap,
      slot_bindings: executionSlots.map((slot) => ({
        ...(slot.binding || {}),
        slot: slot.index,
        local_index: slot.localIndex,
        host_ip: slot.hostIp,
        device_ip: slot.hostIp,
        host_api_url: slot.hostApiUrl,
        api_port: slot.apiPort,
        adb_port: slot.adbPort,
        device_name: slot.cloudName,
      })),
      fresh_cloud_prepare_concurrency: Math.max(1, Math.min(executionSlots.length, registerAccountCount || 1)),
      fresh_cloud_import_concurrency: Math.max(1, Math.min(executionSlots.length, registerAccountCount || 1)),
    };
  };

  const submitRegisterThenPublish = async () => {
    const executionSlots = pickRandomExecutionSlots(selectedSlotCandidates.length ? selectedSlotCandidates : registerSlots, registerAccountCount);
    if (!executionSlots.length) {
      throw new Error(selectedSlotCandidates.length ? '已选坑位都有任务或缺少端口，不能用于注册发布' : '当前没有可用注册坑位');
    }
    const uploadResults = await Promise.all(readyNotes.map(uploadNoteAssetsForRegisterPublish));
    const publishPlans = readyNotes.map((note, index) => buildPublishPlan(note, uploadResults[index].coverPath, uploadResults[index].imagePaths));
    const accountsPayload = Array.from({ length: registerAccountCount }, (_, index) => {
      const slot = executionSlots[index % executionSlots.length];
      const waveIndex = Math.floor(index / executionSlots.length) + 1;
      return {
        plan_key: `register-publish-${index + 1}`,
        account_index: index + 1,
        wave_index: waveIndex,
        target_index: slot.index,
        local_target_index: slot.localIndex,
        host_ip: slot.hostIp,
        host_api_url: slot.hostApiUrl,
        device_name: `${slot.hostIp || '注册 IP'} · 坑位 ${slot.localIndex} · 第 ${waveIndex} 波`,
        publish: pickPlanForTarget(publishPlans, index),
      };
    });
    const response = await createRegisterBatch({
      workflow_mode: 'fresh_cloud',
      device_ids: [],
      sms_country: smsSettings.sms_country,
      sms_platform: smsSettings.sms_platform,
      concurrent: Math.max(1, Math.min(executionSlots.length, registerAccountCount || 1)),
      non_interactive: true,
      captcha_solver: 'jshook',
      fresh_cloud: buildRegisterFreshCloudPayload(executionSlots),
      defaults: {
        post_register_profile: {
          enabled: true,
          keyword_text: DEFAULT_PROFILE_KEYWORDS,
          fail_pipeline_on_error: true,
          timeout_seconds: 200,
          avatar_retry_attempts: 2,
          full_retry_attempts: 1,
        },
        post_register_nurture: undefined,
        post_register_publish: undefined,
      },
      accounts: accountsPayload,
    });
    return response?.message || `注册新号并发布任务已创建：${registerAccountCount} 个账号，${readyNotes.length} 篇笔记`;
  };

  const submitPublish = async () => {
    const reason = validationMessage();
    if (reason) {
      setNotice(reason);
      return;
    }
    setSubmitting(true);
    setNotice('');
    setError('');
    try {
      const message = targetMode === 'existing'
        ? await submitExistingPublish()
        : await submitRegisterThenPublish();
      setNotice(message);
    } catch (caught) {
      setError(normalizeApiErrorMessage(caught, '发布任务创建失败'));
    } finally {
      setSubmitting(false);
    }
  };

  const filteredAccounts = accounts.filter((account) => {
    const query = accountQuery.trim().toLowerCase();
    if (!query) return true;
    return [account.name, account.group, account.ipRegion, account.registeredLabel]
      .some((item) => String(item || '').toLowerCase().includes(query));
  });

  const filteredSlots = registerSlots.filter((slot) => {
    const query = slotQuery.trim().toLowerCase();
    if (!query) return true;
    return [slot.hostIp, slot.cloudName, String(slot.localIndex), String(slot.index), String(slot.orderId || '')]
      .some((item) => String(item || '').toLowerCase().includes(query));
  });

  const accountSelectAll = () => {
    const nextIds = filteredAccounts.filter((account) => account.canPublish).map((account) => account.id);
    setSelectedAccountIds((prev) => {
      const allVisibleSelected = nextIds.length > 0 && nextIds.every((id) => prev.includes(id));
      return allVisibleSelected ? prev.filter((id) => !nextIds.includes(id)) : [...new Set([...prev, ...nextIds])];
    });
  };

  const slotSelectAll = () => {
    const nextIndexes = filteredSlots.filter(isRegisterSlotRunnable).map((slot) => slot.index);
    setSelectedSlotIndexes((prev) => {
      const allVisibleSelected = nextIndexes.length > 0 && nextIndexes.every((index) => prev.includes(index));
      return allVisibleSelected ? prev.filter((index) => !nextIndexes.includes(index)) : [...new Set([...prev, ...nextIndexes])];
    });
  };

  const randomizeSlotCandidates = () => {
    const picked = pickRandomExecutionSlots(registerSlots, registerAccountCount).map((slot) => slot.index);
    setSelectedSlotIndexes(picked);
    setNotice(picked.length ? `已随机选入 ${picked.length} 个候选坑位` : '当前没有可用坑位');
  };

  const clearTargets = () => {
    if (targetMode === 'existing') setSelectedAccountIds([]);
    else setSelectedSlotIndexes([]);
  };

  const targetSummary = targetMode === 'existing'
    ? `${selectedAccounts.length} 个已有账号`
    : selectedSlotCandidates.length
      ? `${selectedSlotCandidates.length} 个候选坑位 · ${registerAccountCount} 个新号`
      : `自动随机坑位 · ${registerAccountCount} 个新号`;
  const getQueueTarget = (noteIndex: number): NoteQueueTarget => {
    if (targetMode === 'existing') {
      if (!selectedAccounts.length) return { label: '未选账号', detail: '先选发布账号', tone: 'pending' };
      const account = selectedAccounts[noteIndex];
      return account
        ? { label: account.name, detail: `${account.ipRegion} · ${account.registeredLabel}`, avatar: account.avatar, tone: 'account' }
        : { label: '未分配', detail: '账号少于笔记', tone: 'pending' };
    }

    if (!runnableSlotCandidates.length) return { label: '无可用坑位', detail: '检查任务/端口', tone: 'pending' };
    if (noteIndex >= registerAccountCount) {
      return { label: '未分配', detail: '新号数少于笔记', tone: 'pending' };
    }
    const firstAccountIndex = noteIndex;
    const slot = runnableSlotCandidates[firstAccountIndex % runnableSlotCandidates.length];
    return {
      label: `新号 ${firstAccountIndex + 1}`,
      detail: `随机坑位 ${slot?.localIndex || '--'}`,
      tone: 'register',
    };
  };
  const readyToSubmit = !currentValidationMessage;

  return (
    <div className="flex h-full min-h-0 flex-col gap-2 overflow-hidden bg-slate-50 text-slate-900">
      <header className="shrink-0 rounded-xl border border-slate-200 bg-white px-3 py-2 shadow-sm">
        <div className="flex min-w-0 items-center justify-between gap-3">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <span className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-blue-100 bg-blue-50 px-2 py-1 text-[11px] font-black text-blue-700">
              <Send className="h-3.5 w-3.5" />
              发笔记
            </span>
            <span className="hidden min-w-0 truncate text-xs font-black text-slate-700 lg:block">{targetSummary}</span>
            <span className="hidden shrink-0 rounded-md bg-slate-100 px-2 py-1 text-[11px] font-black text-slate-600 lg:inline-flex">
              {readyNotes.length}/{notes.length} 篇
            </span>
            <span className={cn(
              'min-w-0 truncate text-xs font-black',
              readyToSubmit ? 'text-emerald-600' : 'text-amber-600',
            )}>
              {readyToSubmit ? '可以提交' : currentValidationMessage}
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {(notice || error) && (
              <div className={cn(
                'hidden max-w-[360px] items-center gap-1.5 truncate rounded-lg border px-2.5 py-1.5 text-[11px] font-bold xl:flex',
                error ? 'border-rose-200 bg-rose-50 text-rose-700' : 'border-blue-100 bg-blue-50 text-blue-700',
              )}>
                <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{error || notice}</span>
              </div>
            )}
            <button
              type="button"
              onClick={loadData}
              disabled={loading}
              className="grid h-8 w-8 place-items-center rounded-lg border border-slate-200 bg-white text-slate-500 transition hover:border-blue-200 hover:text-blue-700 disabled:opacity-60"
              title="刷新"
            >
              <RefreshCw className={cn('h-3.5 w-3.5', loading && 'animate-spin')} />
            </button>
            <button
              type="button"
              onClick={submitPublish}
              disabled={submitting || Boolean(currentValidationMessage)}
              className="inline-flex h-8 items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-3 text-xs font-black text-white shadow-[0_8px_18px_rgba(37,99,235,0.18)] transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:shadow-none"
            >
              {submitting ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
              {submitLabel}
            </button>
          </div>
        </div>
      </header>

      <main className="grid min-h-0 flex-1 gap-2 overflow-hidden xl:grid-cols-[276px_minmax(560px,1fr)_286px] xl:grid-rows-[minmax(0,1fr)]">
        <section className="flex min-h-0 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <PanelHead
            icon={Users}
            title="发布对象"
            subtitle={targetMode === 'existing' ? `已选 ${selectedAccounts.length} 个账号` : `计划注册 ${registerAccountCount} 个账号`}
          />
          <div className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-hidden p-2 custom-scrollbar">
            <div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1">
              <ModeButton active={targetMode === 'existing'} icon={Users} label="已有账号" onClick={() => setTargetMode('existing')} />
              <ModeButton active={targetMode === 'register'} icon={UserPlus} label="注册新号" onClick={() => setTargetMode('register')} />
            </div>

            <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-[11px] font-bold">
              <span className="text-slate-600">固定一号一篇</span>
              <span className="text-slate-400">{readyNotes.length} 篇可用</span>
            </div>

            {targetMode === 'existing' ? (
              <>
                <div className="grid grid-cols-[1fr_auto] gap-2">
                  <SearchBox value={accountQuery} onChange={setAccountQuery} placeholder="搜索账号 / 属地 / 注册时间" />
                  <div className="flex gap-1">
                    <button
                      type="button"
                      onClick={accountSelectAll}
                      className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-black text-slate-600 transition hover:border-blue-200 hover:text-blue-700"
                    >
                      全选
                    </button>
                    <button
                      type="button"
                      onClick={clearTargets}
                      className="grid h-8 w-8 place-items-center rounded-lg border border-slate-200 bg-white text-slate-400 transition hover:border-rose-200 hover:text-rose-600"
                      title="清空已选账号"
                    >
                      <XCircle className="h-4 w-4" />
                    </button>
                  </div>
                </div>
                <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-[11px] font-bold text-slate-500">
                  <span>显示 {filteredAccounts.length} 个账号</span>
                  <span className="text-blue-700">已选 {selectedAccounts.length}</span>
                </div>
                <div className="min-h-0 flex-1 space-y-1.5 overflow-auto pr-1 custom-scrollbar">
                  {filteredAccounts.map((account) => {
                    const selected = selectedAccountIds.includes(account.id);
                    return (
                      <button
                        key={account.id}
                        type="button"
                        onClick={() => toggleAccount(account)}
                        className={cn(
                          'w-full rounded-lg border px-2 py-1.5 text-left transition',
                          selected ? 'border-blue-300 bg-blue-50 ring-2 ring-blue-500/10' : 'border-slate-200 bg-white hover:border-blue-200',
                          !account.canPublish && 'opacity-60',
                        )}
                      >
                        <div className="flex items-center gap-2">
                          <img src={account.avatar} className="h-8 w-8 rounded-full border border-slate-200 bg-slate-100" alt="" />
                          <div className="min-w-0 flex-1">
                            <div className="flex min-w-0 items-center gap-1.5">
                              <span className="truncate text-xs font-black text-slate-900">{account.name}</span>
                              <span className={cn(
                                'shrink-0 rounded px-1 py-0.5 text-[9px] font-black',
                                account.canPublish ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-600',
                              )}>
                                {account.group}
                              </span>
                            </div>
                            <div className="mt-0.5 truncate text-[11px] font-bold text-slate-500">
                              IP属地 {account.ipRegion} · 注册 {account.registeredLabel}
                            </div>
                          </div>
                          {selected && <CheckCircle2 className="h-4 w-4 text-blue-600" />}
                        </div>
                      </button>
                    );
                  })}
                  {!filteredAccounts.length && <EmptyState text="没有匹配的账号" />}
                </div>
              </>
            ) : (
              <>
                <div className="rounded-lg border border-blue-100 bg-blue-50 p-2">
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <div className="text-xs font-black text-blue-700">本次新号数量</div>
                    <div className="text-[10px] font-black text-blue-700">{candidateModeLabel}</div>
                  </div>
                  <div className="grid grid-cols-[30px_1fr_30px] gap-1">
                    <button
                      type="button"
                      onClick={() => setRegisterAccountTarget((value) => Math.max(1, value - 1))}
                      className="grid h-8 place-items-center rounded-lg border border-blue-100 bg-white text-blue-700 transition hover:bg-blue-100"
                    >
                      -
                    </button>
                    <input
                      type="number"
                      min={1}
                      max={50}
                      value={registerAccountTarget}
                      onChange={(event) => setRegisterAccountTarget(Math.max(1, Math.min(50, Math.floor(Number(event.target.value) || 1))))}
                      className="h-8 w-full rounded-lg border border-blue-100 bg-white px-3 text-center text-sm font-black outline-none focus:border-blue-400"
                    />
                    <button
                      type="button"
                      onClick={() => setRegisterAccountTarget((value) => Math.min(50, value + 1))}
                      className="grid h-8 place-items-center rounded-lg border border-blue-100 bg-white text-blue-700 transition hover:bg-blue-100"
                    >
                      +
                    </button>
                  </div>
                  <div className="mt-1.5 grid grid-cols-4 gap-1 text-center">
                    <SlotMiniStat label="优先" value={preferredRegisterSlotCount} tone="good" />
                    <SlotMiniStat label="可用" value={runnableRegisterSlotCount} tone="good" />
                    <SlotMiniStat label="提示" value={warningRegisterSlotCount} tone="warn" />
                    <SlotMiniStat label="占用" value={blockedRegisterSlotCount} tone="bad" />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-1.5 rounded-lg border border-slate-200 bg-white p-1.5">
                  <select
                    value={smsSettings.sms_country}
                    onChange={(event) => changeSmsCountry(event.target.value)}
                    className="h-7 min-w-0 rounded-md border border-slate-200 bg-slate-50 px-1.5 text-[11px] font-black text-slate-700 outline-none transition focus:border-blue-400 focus:bg-white"
                    title="本次注册接码国家"
                  >
                    {smsSettings.sms_country && !smsCountryOptions.some((item) => item.country === smsSettings.sms_country) && (
                      <option value={smsSettings.sms_country}>{smsSettings.sms_country}</option>
                    )}
                    {smsCountryOptions.map((item) => (
                      <option key={item.country} value={item.country}>
                        {item.country_label || item.country}
                      </option>
                    ))}
                  </select>
                  <select
                    value={smsSettings.sms_platform}
                    onChange={(event) => void changeSmsPlatform(event.target.value)}
                    className="h-7 min-w-0 rounded-md border border-slate-200 bg-slate-50 px-1.5 text-[11px] font-black text-slate-700 outline-none transition focus:border-blue-400 focus:bg-white"
                    title="本次注册接码平台"
                  >
                    <option value="grizzly_sms">GrizzlySMS</option>
                    <option value="fivesim">5sim</option>
                  </select>
                </div>
                <div className="grid grid-cols-[1fr_auto] gap-2">
                  <SearchBox value={slotQuery} onChange={setSlotQuery} placeholder="搜索坑位 / IP / 订单" />
                  <div className="flex gap-1">
                    <button
                      type="button"
                      onClick={slotSelectAll}
                      className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-black text-slate-600 transition hover:border-blue-200 hover:text-blue-700"
                    >
                      可用
                    </button>
                    <button
                      type="button"
                      onClick={clearTargets}
                      className="grid h-8 w-8 place-items-center rounded-lg border border-slate-200 bg-white text-slate-400 transition hover:border-rose-200 hover:text-rose-600"
                      title="清空已选坑位"
                    >
                      <XCircle className="h-4 w-4" />
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-[1fr_auto] gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-[11px] font-bold text-slate-500">
                  <span className="truncate">未选时自动随机；已选时只在候选里随机</span>
                  <button
                    type="button"
                    onClick={randomizeSlotCandidates}
                    className="inline-flex h-6 items-center gap-1 rounded-lg border border-blue-100 bg-white px-2 text-[10px] font-black text-blue-700 transition hover:bg-blue-50"
                  >
                    <Shuffle className="h-3.5 w-3.5" />
                    随机
                  </button>
                </div>
                <div className="grid min-h-0 flex-1 grid-cols-2 content-start gap-1.5 overflow-auto pr-1 custom-scrollbar">
                  {filteredSlots.map((slot) => {
                    const selected = selectedSlotIndexes.includes(slot.index);
                    const blockReason = getRegisterSlotBlockReason(slot);
                    const warning = getRegisterSlotWarning(slot);
                    const statusLabel = getRegisterSlotStatusLabel(slot);
                    return (
                      <button
                        key={slot.index}
                        type="button"
                        onClick={() => toggleSlot(slot)}
                        className={cn(
                          'h-[60px] rounded-lg border px-1.5 py-1 text-left transition',
                          selected ? 'border-blue-300 bg-blue-50 ring-2 ring-blue-500/10' : 'border-slate-200 bg-white hover:border-blue-200',
                          blockReason && !selected && 'opacity-60 hover:border-slate-200',
                        )}
                        title={[`坑位 ${slot.localIndex}`, slot.hostIp, statusLabel, blockReason, warning].filter(Boolean).join(' · ')}
                      >
                        <div className="flex items-start justify-between gap-1">
                          <div className={cn('text-xs font-black', selected ? 'text-blue-700' : 'text-slate-950')}>坑位 {slot.localIndex}</div>
                          <span className={cn(
                            'max-w-[68px] truncate rounded px-1 py-0.5 text-[9px] font-black',
                            blockReason ? 'bg-rose-50 text-rose-600' : warning ? 'bg-amber-50 text-amber-700' : 'bg-emerald-50 text-emerald-700',
                          )}>
                            {statusLabel}
                          </span>
                        </div>
                        <div className="mt-0.5 truncate text-[10px] font-semibold text-slate-500">{slot.hostIp || '未知 IP'}</div>
                        <div className="mt-0.5 truncate text-[10px] font-semibold text-slate-400">
                          {slot.orderId ? `单 ${slot.orderId}` : '未绑IP'} · {slot.cloudName || '待准备'}
                        </div>
                        <div className="mt-0.5 flex h-3.5 items-center justify-between">
                          <span className={cn('truncate text-[9px] font-black', blockReason ? 'text-rose-500' : warning ? 'text-amber-600' : 'text-emerald-600')}>
                            {blockReason || warning || '可随机'}
                          </span>
                          {selected && <CheckCircle2 className="h-4 w-4 shrink-0 text-blue-600" />}
                        </div>
                      </button>
                    );
                  })}
                  {!filteredSlots.length && <EmptyState text="没有匹配的坑位" />}
                </div>
              </>
            )}
          </div>
        </section>

        <section className="flex min-h-0 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <PanelHead
            icon={Images}
            title="内容与素材"
            subtitle={`当前第 ${activeNoteIndex + 1} 篇 · 封面 ${activeCoverAsset ? '已选' : '未选'} · 副图 ${activeSecondaryAssets.length}`}
          />
          <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-hidden p-2 custom-scrollbar">
            <div className="flex min-h-0 flex-1 flex-col gap-2">
              <div className="shrink-0 rounded-lg border border-slate-200 bg-slate-50 p-1.5">
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-black text-slate-900">笔记队列</div>
                    <div className="truncate text-[10px] font-semibold text-slate-500">固定一号一篇，队列里直接看目标账号。</div>
                  </div>
                  <button
                    type="button"
                    onClick={createBlankNote}
                    className="inline-flex h-7 shrink-0 items-center gap-1 rounded-lg bg-blue-600 px-2 text-[11px] font-black text-white transition hover:bg-blue-700"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    新增
                  </button>
                </div>
                <div className="flex gap-1.5 overflow-x-auto pb-0.5 custom-scrollbar">
                  {notes.map((note, index) => (
                    <NoteQueueButton
                      key={note.id}
                      index={index}
                      note={note}
                      active={note.id === activeNote.id}
                      ready={isNoteReady(note, index)}
                      target={getQueueTarget(index)}
                      onClick={() => setActiveNoteId(note.id)}
                      onDuplicate={() => duplicateNote(note)}
                      onRemove={() => removeNote(note.id)}
                    />
                  ))}
                </div>
              </div>

              <div className="grid min-h-0 flex-1 gap-2 2xl:grid-cols-[minmax(0,1fr)_190px]">
                <div className="grid min-h-0 gap-2 lg:grid-cols-[188px_minmax(0,1fr)]">
                  <div className="grid min-h-0 grid-rows-[minmax(0,1fr)_auto] gap-2 overflow-hidden">
                    <div
                      onDragEnter={(event) => {
                        event.preventDefault();
                        setDraggingAssets(true);
                      }}
                      onDragOver={(event) => {
                        event.preventDefault();
                        setDraggingAssets(true);
                      }}
                      onDragLeave={(event) => {
                        if (!event.currentTarget.contains(event.relatedTarget as Node)) setDraggingAssets(false);
                      }}
                      onDrop={(event) => {
                        event.preventDefault();
                        dropFilesToActiveNote(event.dataTransfer.files);
                      }}
                      className={cn(
                        'flex min-h-0 flex-col rounded-lg border bg-white p-2 transition',
                        draggingAssets ? 'border-blue-300 bg-blue-50/40 ring-4 ring-blue-100' : 'border-slate-200',
                      )}
                    >
                      <div className="mb-1.5 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs font-black text-slate-900">封面</div>
                          <div className="truncate text-[10px] font-semibold text-slate-500">一次上传，首图自动封面。</div>
                        </div>
                        <label className="inline-flex h-7 shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-blue-100 bg-blue-50 px-2 text-[10px] font-black text-blue-700 transition hover:border-blue-200 hover:bg-blue-100">
                          <Upload className="h-3.5 w-3.5" />
                          封面+副图
                          <input
                            type="file"
                            accept="image/*"
                            multiple
                            className="hidden"
                            onChange={(event) => {
                              addFilesToNote(activeNote.id, event.target.files, true);
                              event.currentTarget.value = '';
                            }}
                          />
                        </label>
                      </div>
                      <label className={cn(
                        'group relative block min-h-0 flex-1 cursor-pointer overflow-hidden rounded-lg border border-dashed transition',
                        activeCoverAsset ? 'border-slate-200 bg-slate-100' : 'border-blue-200 bg-blue-50 hover:bg-blue-100/70',
                      )}>
                        {activeCoverAsset ? (
                          <>
                            <img src={activeCoverAsset.src} className="h-full w-full object-cover" alt="" />
                            <div className="absolute inset-x-0 bottom-0 bg-slate-950/65 px-2 py-1.5 text-[11px] font-black text-white opacity-0 transition group-hover:opacity-100">
                              点击更换封面
                            </div>
                          </>
                        ) : (
                          <div className="flex h-full flex-col items-center justify-center text-blue-700">
                            {draggingAssets ? <UploadCloud className="h-7 w-7" /> : <ImagePlus className="h-7 w-7" />}
                            <div className="mt-1.5 text-xs font-black">{draggingAssets ? '松开添加' : '上传封面+副图'}</div>
                            <div className="mt-0.5 text-[10px] font-semibold text-blue-600">第一张会作为封面</div>
                          </div>
                        )}
                        <input
                          type="file"
                          accept="image/*"
                          multiple
                          className="hidden"
                          onChange={(event) => {
                            addFilesToNote(activeNote.id, event.target.files, true);
                            event.currentTarget.value = '';
                          }}
                        />
                      </label>
                    </div>

                    <div className="shrink-0 rounded-lg border border-slate-200 bg-white p-2">
                      <div className="mb-1.5 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs font-black text-slate-900">副图</div>
                          <div className="truncate text-[10px] font-semibold text-slate-500">
                            {activeNote.assets.length}/{MAX_IMAGES_PER_NOTE} 张，点图可换封面。
                          </div>
                        </div>
                        <label className="inline-flex h-7 shrink-0 cursor-pointer items-center gap-1 rounded-lg bg-blue-600 px-2 text-[10px] font-black text-white transition hover:bg-blue-700">
                          <Upload className="h-3.5 w-3.5" />
                          追加
                          <input
                            type="file"
                            accept="image/*"
                            multiple
                            className="hidden"
                            onChange={(event) => {
                              addFilesToNote(activeNote.id, event.target.files);
                              event.currentTarget.value = '';
                            }}
                          />
                        </label>
                      </div>
                      <div className="grid max-h-[112px] grid-cols-4 gap-1 overflow-auto pr-0.5 custom-scrollbar">
                        {activeNote.assets.map((asset) => (
                          <AssetTile
                            key={asset.id}
                            asset={asset}
                            isCover={asset.id === activeCoverAsset?.id}
                            onCover={() => updateNote(activeNote.id, (note) => ({ ...note, coverAssetId: asset.id }))}
                            onRemove={() => removeAssetFromNote(activeNote.id, asset.id)}
                          />
                        ))}
                        <label className="flex aspect-square cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 bg-white text-slate-400 transition hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700">
                          <Plus className="h-4 w-4" />
                          <span className="mt-0.5 text-[9px] font-black">上传</span>
                          <input
                            type="file"
                            accept="image/*"
                            multiple
                            className="hidden"
                            onChange={(event) => {
                              addFilesToNote(activeNote.id, event.target.files);
                              event.currentTarget.value = '';
                            }}
                          />
                        </label>
                      </div>
                    </div>
                  </div>

                  <div className="flex min-h-0 flex-col rounded-lg border border-slate-200 bg-white p-2.5">
                    <div className="shrink-0">
                        <div className="mb-1 flex items-center justify-between">
                          <label className="flex items-center gap-2 text-xs font-black text-slate-900">
                            标题
                            {!activeNote.title.trim() && <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] text-amber-700">必填</span>}
                          </label>
                          <Counter value={activeNote.title.length} limit={TITLE_LIMIT} />
                        </div>
                        <input
                          value={activeNote.title}
                          maxLength={TITLE_LIMIT}
                          onChange={(event) => updateNote(activeNote.id, (note) => ({ ...note, title: clampText(event.target.value, TITLE_LIMIT) }))}
                          placeholder="标题最多 20 字"
                          className="h-8 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-sm font-black outline-none transition focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-500/10"
                        />
                      </div>

                      <div className="mt-2 flex min-h-0 flex-1 flex-col">
                        <div className="mb-1 flex items-center justify-between">
                          <label className="flex items-center gap-2 text-xs font-black text-slate-900">
                            文案
                            {!activeNote.body.trim() && <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] text-amber-700">必填</span>}
                          </label>
                          <Counter value={activeNote.body.length} limit={BODY_LIMIT} />
                        </div>
                        <textarea
                          value={activeNote.body}
                          maxLength={BODY_LIMIT}
                          onChange={(event) => updateNote(activeNote.id, (note) => ({ ...note, body: clampText(event.target.value, BODY_LIMIT) }))}
                          placeholder="正文最多 1000 字"
                          className="min-h-0 flex-1 resize-none rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-sm font-semibold leading-5 text-slate-800 outline-none transition focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-500/10"
                        />
                      </div>

                      <div className="mt-2 shrink-0">
                        <div className="mb-1 flex items-center gap-1.5 text-xs font-black text-slate-900">
                          <Hash className="h-3.5 w-3.5 text-blue-600" />
                          话题
                        </div>
                        <div className="grid grid-cols-[1fr_auto] gap-1.5">
                          <input
                            value={activeNote.topicText}
                            onChange={(event) => updateNote(activeNote.id, (note) => ({ ...note, topicText: event.target.value }))}
                            placeholder="话题用逗号分隔，例如 家居，生活日常"
                            className="h-8 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-sm font-semibold outline-none transition focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-500/10"
                          />
                          <button
                            type="button"
                            onClick={saveCurrentTopicTemplate}
                            className="h-8 rounded-lg border border-blue-100 bg-blue-50 px-2 text-[10px] font-black text-blue-700 transition hover:bg-blue-100"
                            title="保存当前话题为模板"
                          >
                            存模板
                          </button>
                        </div>
                        <div className="mt-1 flex max-h-9 gap-1 overflow-x-auto pb-0.5 custom-scrollbar">
                          {topicTemplates.map((template) => (
                            <div
                              key={template.id}
                              className={cn(
                                'inline-flex h-7 shrink-0 items-center overflow-hidden rounded-lg border text-[10px] font-black',
                                template.custom ? 'border-blue-100 bg-blue-50 text-blue-700' : 'border-slate-200 bg-white text-slate-600',
                              )}
                            >
                              <button
                                type="button"
                                onClick={() => applyTopicTemplate(template)}
                                className="h-full px-2 transition hover:bg-blue-100/60"
                                title={template.topics.map((topic) => `#${topic}`).join(' ')}
                              >
                                {template.name}
                              </button>
                              {template.custom && (
                                <button
                                  type="button"
                                  onClick={() => removeTopicTemplate(template.id)}
                                  className="grid h-full w-6 place-items-center border-l border-blue-100 text-blue-400 transition hover:bg-rose-50 hover:text-rose-600"
                                  title="删除话题模板"
                                >
                                  <X className="h-3 w-3" />
                                </button>
                              )}
                            </div>
                          ))}
                        </div>
                        <div className="mt-1 flex max-h-8 flex-wrap gap-1 overflow-auto custom-scrollbar">
                          {activeTopics.length ? activeTopics.map((topic) => (
                            <span key={topic} className="rounded border border-blue-100 bg-blue-50 px-1.5 py-0.5 text-[10px] font-black text-blue-700">
                              #{topic}
                            </span>
                          )) : (
                            <span className="text-[11px] font-semibold text-slate-400">不填也可以发布。</span>
                          )}
                        </div>
                      </div>
                  </div>
                </div>

                <div className="hidden min-h-0 flex-col overflow-hidden 2xl:flex">
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <div className="text-xs font-black text-slate-700">最近草稿</div>
                    <div className="text-[10px] font-bold text-slate-400">{drafts.length} 个</div>
                  </div>
                  <div className="min-h-0 flex-1 space-y-1.5 overflow-auto pr-1 custom-scrollbar">
                    {drafts.slice(0, 12).map((draft) => (
                      <button
                        key={draft.id}
                        type="button"
                        onClick={() => applyDraft(draft)}
                        className="w-full rounded-lg border border-slate-200 bg-white p-1.5 text-left transition hover:border-blue-200 hover:bg-blue-50/40"
                      >
                        <div className="flex gap-2">
                          <img src={draft.images[0] || NOTE_PLACEHOLDER} className="h-10 w-10 rounded-md object-cover" alt="" />
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-[11px] font-black text-slate-900">{draft.title || draft.name}</div>
                            <div className="mt-0.5 line-clamp-2 text-[10px] font-semibold leading-3.5 text-slate-500">{draft.body || '无正文'}</div>
                          </div>
                        </div>
                      </button>
                    ))}
                    {!drafts.length && <EmptyState text="暂无草稿" />}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        <PreviewPanel
          note={activeNote}
          author={firstAuthor}
          authorAvatar={selectedAccounts[0]?.avatar || buildBrandAvatar(firstAuthor.slice(0, 2))}
          selectedTargetCount={selectedTargetCount}
          readyNoteCount={readyNotes.length}
          missingItems={activeMissingItems}
          submitLabel={submitLabel}
          blockedReason={currentValidationMessage}
          submitting={submitting}
          onSubmit={submitPublish}
        />
      </main>
    </div>
  );
}

function SearchBox({ value, onChange, placeholder }: { value: string; onChange: (value: string) => void; placeholder: string }) {
  return (
    <div className="relative">
      <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
      <input
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        className="h-8 w-full rounded-lg border border-slate-200 bg-white pl-8 pr-2.5 text-xs font-semibold outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-500/10"
      />
    </div>
  );
}

function EmptyState({ text }: { text: string }) {
  return (
    <div className="rounded-lg border border-dashed border-slate-200 p-3 text-center text-xs font-semibold text-slate-400">
      {text}
    </div>
  );
}

function Counter({ value, limit }: { value: number; limit: number }) {
  return (
    <span className={cn(
      'rounded-full px-2 py-0.5 text-xs font-black',
      value >= limit ? 'bg-rose-50 text-rose-600' : 'bg-slate-100 text-slate-500',
    )}>
      {value}/{limit}
    </span>
  );
}

function SlotMiniStat({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone: 'good' | 'warn' | 'bad';
}) {
  const toneClass = {
    good: 'bg-emerald-50 text-emerald-700',
    warn: 'bg-amber-50 text-amber-700',
    bad: 'bg-rose-50 text-rose-600',
  }[tone];
  return (
    <div className={cn('rounded-md px-1 py-1', toneClass)}>
      <div className="text-[9px] font-black">{label}</div>
      <div className="text-xs font-black tabular-nums">{value}</div>
    </div>
  );
}

function PanelHead({ icon: Icon, title, subtitle }: { icon: any; title: string; subtitle?: string }) {
  return (
    <div className="flex h-10 shrink-0 items-center gap-2 border-b border-slate-200 px-3">
      <div className="grid h-7 w-7 shrink-0 place-items-center rounded-lg border border-blue-100 bg-blue-50 text-blue-600">
        <Icon className="h-3.5 w-3.5" />
      </div>
      <div className="min-w-0">
        <div className="truncate text-xs font-black text-slate-950">{title}</div>
        {subtitle && <div className="truncate text-[10px] font-semibold text-slate-500">{subtitle}</div>}
      </div>
    </div>
  );
}

function ModeButton({
  active,
  icon: Icon,
  label,
  onClick,
}: {
  active: boolean;
  icon: any;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'inline-flex h-7 items-center justify-center gap-1.5 rounded-lg text-[11px] font-black transition',
        active ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-500 hover:text-slate-900',
      )}
    >
      <Icon className="h-3.5 w-3.5" />
      {label}
    </button>
  );
}

function NoteQueueButton({
  index,
  note,
  active,
  ready,
  target,
  onClick,
  onDuplicate,
  onRemove,
}: {
  key?: React.Key;
  index: number;
  note: PublishNoteDraft;
  active: boolean;
  ready: boolean;
  target: NoteQueueTarget;
  onClick: () => void;
  onDuplicate: () => void;
  onRemove: () => void;
}) {
  const coverAsset = getCoverAsset(note);
  const summary = note.body.trim() || note.topicText.trim() || (ready ? '内容已就绪' : '待补全文案');
  const targetToneClass = {
    account: 'border-blue-100 bg-blue-50 text-blue-700',
    register: 'border-emerald-100 bg-emerald-50 text-emerald-700',
    pending: 'border-amber-100 bg-amber-50 text-amber-700',
  }[target.tone];
  return (
    <div className={cn(
      'group flex w-[228px] shrink-0 items-stretch gap-2 rounded-lg border bg-white p-1.5 transition',
      active ? 'border-blue-400 ring-2 ring-blue-500/10' : 'border-slate-200 hover:border-blue-200',
    )}>
      <button type="button" onClick={onClick} className="flex min-w-0 flex-1 items-stretch gap-2 text-left">
        <span className="relative h-[64px] w-[50px] shrink-0 overflow-hidden rounded-md border border-slate-200 bg-slate-100">
          {coverAsset ? (
            <img src={coverAsset.src} className="h-full w-full object-cover" alt="" />
          ) : (
            <span className="flex h-full w-full items-center justify-center text-slate-400">
              <ImagePlus className="h-4 w-4" />
            </span>
          )}
          <span className={cn(
            'absolute left-1 top-1 grid h-5 w-5 place-items-center rounded text-[10px] font-black',
            ready ? 'bg-blue-600 text-white' : 'bg-white/90 text-slate-500',
          )}>
            {index + 1}
          </span>
        </span>
        <span className="flex min-w-0 flex-1 flex-col py-0.5">
          <span className="truncate text-[11px] font-black text-slate-900">{note.title.trim() || `笔记 ${index + 1}`}</span>
          <span className="mt-0.5 line-clamp-2 min-h-[24px] text-[10px] font-semibold leading-3 text-slate-500">
            {summary}
          </span>
          <span className={cn('mt-auto flex min-w-0 items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-black', targetToneClass)}>
            {target.avatar && <img src={target.avatar} className="h-3.5 w-3.5 shrink-0 rounded-full" alt="" />}
            <span className="truncate">{target.label}</span>
            <span className="shrink-0 text-current/70">{target.detail}</span>
          </span>
        </span>
      </button>
      <div className="flex shrink-0 flex-col gap-1">
        <button type="button" onClick={onDuplicate} className="grid h-6 w-6 place-items-center rounded-md text-slate-400 transition hover:bg-blue-50 hover:text-blue-700" title="复制笔记">
          <Copy className="h-3.5 w-3.5" />
        </button>
        <button type="button" onClick={onRemove} className="grid h-6 w-6 place-items-center rounded-md text-slate-400 transition hover:bg-rose-50 hover:text-rose-600" title="删除笔记">
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}

function AssetTile({
  asset,
  isCover,
  onCover,
  onRemove,
}: {
  key?: React.Key;
  asset: PublishAsset;
  isCover: boolean;
  onCover: () => void;
  onRemove: () => void;
}) {
  return (
    <div className={cn(
      'group relative aspect-square overflow-hidden rounded-lg border bg-white transition',
      isCover ? 'border-blue-500 ring-2 ring-blue-500/20' : 'border-slate-200 hover:border-blue-200',
    )}>
      <button type="button" onClick={onCover} className="h-full w-full" title="设为封面">
        <img src={asset.src} className="h-full w-full object-cover" alt="" />
      </button>
      <button
        type="button"
        onClick={onCover}
        className={cn(
          'absolute left-1 top-1 rounded px-1 py-0.5 text-[9px] font-black text-white',
          isCover ? 'bg-blue-600' : 'bg-slate-900/60',
        )}
      >
        {isCover ? '封' : '设'}
      </button>
      <button
        type="button"
        onClick={onRemove}
        className="absolute right-1 top-1 grid h-5 w-5 place-items-center rounded bg-slate-950/60 text-white opacity-0 transition group-hover:opacity-100"
        title="删除图片"
      >
        <X className="h-3 w-3" />
      </button>
    </div>
  );
}

function PreviewPanel({
  note,
  author,
  authorAvatar,
  selectedTargetCount,
  readyNoteCount,
  missingItems,
  submitLabel,
  blockedReason,
  submitting,
  onSubmit,
}: {
  note: PublishNoteDraft;
  author: string;
  authorAvatar: string;
  selectedTargetCount: number;
  readyNoteCount: number;
  missingItems: string[];
  submitLabel: string;
  blockedReason: string;
  submitting: boolean;
  onSubmit: () => void;
}) {
  const coverAsset = getCoverAsset(note);
  const secondaryAssets = note.assets.filter((asset) => asset.id !== coverAsset?.id);
  const topics = getNoteTopics(note);
  const checks = [
    { label: coverAsset ? '封面已选' : '需要封面', ok: Boolean(coverAsset) },
    { label: note.title.trim() ? '标题已填' : '需要标题', ok: Boolean(note.title.trim()) },
    { label: note.body.trim() ? '文案已填' : '需要文案', ok: Boolean(note.body.trim()) },
    { label: selectedTargetCount > 0 ? '目标已选' : '需要发布目标', ok: selectedTargetCount > 0 },
  ];
  return (
    <section className="flex min-h-0 flex-col overflow-hidden rounded-xl border border-slate-200 bg-slate-50 shadow-sm">
      <PanelHead icon={Smartphone} title="发布预览" subtitle={`${readyNoteCount} 篇可发 · ${selectedTargetCount} 个目标`} />
      <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-hidden p-2 custom-scrollbar">
        <div className="mx-auto min-h-0 w-full max-w-[222px] flex-1 overflow-hidden rounded-[24px] border-[6px] border-slate-900 bg-white shadow-xl">
          <div className="flex h-full flex-col">
            <div className="flex items-center justify-between border-b border-slate-100 px-3 pb-1.5 pt-4">
              <div className="flex items-center gap-2">
                <img src={authorAvatar} className="h-7 w-7 rounded-full" alt="" />
                <div className="min-w-0">
                  <div className="max-w-[110px] truncate text-xs font-black text-slate-900">{author}</div>
                  <div className="text-[10px] font-semibold text-slate-400">刚刚发布</div>
                </div>
              </div>
              <button type="button" className="rounded-full bg-[#ff2442] px-2.5 py-1 text-[10px] font-black text-white">关注</button>
            </div>

            <div className="min-h-0 flex-1 overflow-auto custom-scrollbar">
              <div className="relative aspect-[4/5] bg-slate-100">
                <img src={coverAsset?.src || NOTE_PLACEHOLDER} className="h-full w-full object-cover" alt="" />
                {note.assets.length > 1 && (
                  <div className="absolute right-2 top-2 rounded-full bg-slate-950/60 px-1.5 py-0.5 text-[10px] font-black text-white">
                    1/{note.assets.length}
                  </div>
                )}
              </div>
              <div className="p-3">
                <h2 className="line-clamp-2 break-words text-sm font-black leading-snug text-slate-950">
                  {note.title || '标题预览'}
                </h2>
                <div className="mt-2 line-clamp-5 whitespace-pre-wrap break-words text-xs font-medium leading-5 text-slate-800">
                  {note.body || '正文内容会在这里预览。'}
                </div>
                <div className="mt-2 flex flex-wrap gap-x-1.5 gap-y-1">
                  {topics.map((topic) => (
                    <span key={topic} className="text-xs font-bold text-[#13306d]">#{topic}</span>
                  ))}
                </div>
                {secondaryAssets.length > 0 && (
                  <div className="mt-2 grid grid-cols-4 gap-1">
                    {secondaryAssets.slice(0, 8).map((asset) => (
                      <img key={asset.id} src={asset.src} className="aspect-square rounded object-cover" alt="" />
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="flex h-9 shrink-0 items-center justify-between border-t border-slate-100 px-3 text-[10px] font-bold text-slate-500">
              <span>说点什么...</span>
              <span>赞 · 收藏 · 评论</span>
            </div>
          </div>
        </div>
        <div className="shrink-0 rounded-xl border border-slate-200 bg-white p-2">
          <div className="mb-2 flex items-center justify-between gap-2">
            <div className="text-xs font-black text-slate-900">发布前检查</div>
            <span className={cn(
              'rounded-full px-2 py-0.5 text-[11px] font-black',
              blockedReason ? 'bg-amber-50 text-amber-700' : 'bg-emerald-50 text-emerald-700',
            )}>
              {blockedReason ? '待补齐' : '已就绪'}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {checks.map((check) => (
              <div key={check.label} className="flex min-w-0 items-center gap-1.5 rounded-lg bg-slate-50 px-2 py-1.5">
                {check.ok ? <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" /> : <CircleDashed className="h-3.5 w-3.5 shrink-0 text-amber-500" />}
                <span className="truncate text-[10px] font-black text-slate-600">{check.label}</span>
              </div>
            ))}
          </div>
          {missingItems.length > 0 && (
            <div className="mt-2 truncate rounded-lg border border-amber-100 bg-amber-50 px-2 py-1.5 text-[11px] font-bold text-amber-700">
              当前笔记还缺：{missingItems.join('、')}
            </div>
          )}
          <button
            type="button"
            onClick={onSubmit}
            disabled={submitting || Boolean(blockedReason)}
            className="mt-2 inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-lg bg-blue-600 text-xs font-black text-white shadow-[0_8px_18px_rgba(37,99,235,0.16)] transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:shadow-none"
          >
            {submitting ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
            {submitLabel}
          </button>
          {blockedReason && <div className="mt-1 truncate text-center text-[10px] font-semibold text-slate-400">{blockedReason}</div>}
        </div>
      </div>
    </section>
  );
}
