import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  ChevronRight,
  Clock,
  Copy,
  Cpu,
  Eye,
  EyeOff,
  ImagePlus,
  KeyRound,
  Layers3,
  LoaderCircle,
  MapPin,
  Minus,
  NotebookPen,
  Pencil,
  Plus,
  Play,
  RadioTower,
  RefreshCw,
  Settings2,
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  UserPlus,
  X,
} from 'lucide-react';
import { cn } from '../lib/utils';
import { fetchDeviceInventory, fetchSlotTopology, normalizeBusinessDisplayName } from '../data/controlCenter.js';
import {
  createRegisterBatch,
  fetchRegisterBatch,
  fetchRegisterBatchDetails,
  fetchRegisterBootstrap,
  fetchRegisterTasks,
  fetchSmsCatalog,
  pauseRegisterBatch,
  testCaptchaAi,
  updateCaptchaAiSettings,
  updateRegisterSmsSettings,
  uploadRegisterAsset,
} from '../data/extraApis.js';
import { normalizeApiErrorMessage } from '../data/http.js';
import { readPageCache, writePageCache } from '../lib/pageCache';

type DeviceItem = {
  id: number;
  device_name: string;
  device_id: string;
  ip_address: string;
  port?: number | null;
  status: string;
  group_name?: string;
  current_account_name?: string;
  current_task_name?: string;
  current_task_status?: string;
  proxy_region?: string;
  display_subtitle?: string;
  remark?: string;
};

type RuntimeSlotItem = {
  id: number;
  slot_code: string;
  slot_name: string;
  host_ip: string;
  index_num: number;
  local_index?: number | null;
  target_index?: number | null;
  enabled?: boolean;
  last_sync_status?: string | null;
  active_cloud?: {
    id?: number;
    cloud_name?: string;
    api_port?: number | null;
    adb_port?: number | null;
    runtime_ip?: string | null;
    status?: string | null;
    is_running?: boolean;
    local_device_id?: number | null;
  } | null;
  active_device?: {
    id?: number;
    device_name?: string;
    status?: string | null;
    ip_address?: string | null;
    proxy_region?: string | null;
    port?: number | null;
    current_task_name?: string | null;
    current_task_status?: string | null;
  } | null;
  current_account?: {
    id?: number;
    display_name?: string | null;
    nickname?: string | null;
    xhs_user_id?: string | null;
  } | null;
};

type SlotBindingItem = {
  slot: number;
  local_index?: number;
  order_id?: number | null;
  needs_order_id?: boolean;
  register_available?: boolean;
  order_conflict?: {
    message?: string;
    order_id?: number | string | null;
    conflict_slots?: number[];
  } | null;
  name?: string;
  device_name?: string;
  device_ip?: string;
  host_ip?: string;
  host_api_url?: string;
  api_port?: number | null;
  adb_port?: number | null;
  api_version?: string;
  ensure_running?: boolean;
  source?: string;
};

type RecentTask = {
  batch_id: string;
  status: string;
  total_count?: number;
  success_count?: number;
  failed_count?: number;
  running_count?: number;
  progress_percentage?: number;
  created_at?: string;
  started_at?: string;
  completed_at?: string;
  updated_at?: string;
};

type ActiveRegisterSlotTask = {
  batchId: string;
  deviceId?: number;
  deviceName?: string;
  hostIp?: string;
  apiPort?: number | null;
  adbPort?: number | null;
  targetIndex?: number | null;
  localTargetIndex?: number | null;
  status: string;
  progress?: number;
  message?: string;
  currentStage?: string;
  nickname?: string;
  xhsUserId?: string;
  updatedAt?: string;
};

type SlotRow = {
  index: number;
  targetIndex: number;
  slotId?: number;
  sourceKey: string;
  localIndex: number;
  groupNumber: number;
  groupKey: string;
  groupLabel: string;
  groupSubtitle?: string;
  hostIp?: string;
  slotName?: string;
  cloudName?: string;
  accountName?: string;
  taskName?: string;
  taskStatus?: string;
  hostApiUrl?: string;
  apiPort?: number | null;
  adbPort?: number | null;
  activeTask?: ActiveRegisterSlotTask;
  binding?: SlotBindingItem;
  device?: DeviceItem;
  runnable: boolean;
  idle: boolean;
  status: string;
};

type SlotGroup = {
  key: string;
  number: number;
  label: string;
  subtitle: string;
  hostIp?: string;
  slots: SlotRow[];
};

type DeviceAliasMap = Record<string, string>;

const deviceAliasStorageKey = 'mytxt.register.deviceAliases.v2';
const REGISTER_FAST_CACHE_KEY = 'mytxt.batchRegister.fastCache.v1';
const STANDARD_PROFILE_KEYWORDS = '生活日常,家居,苏州,美食,通勤,周末';

const defaultForm = {
  registerCount: 1,
  concurrent: 1,
  sms_country: 'netherlands',
  sms_platform: 'grizzly_sms',
  proxyProvince: '',
  proxyCity: '',
  avatarMode: 'random',
  nicknameMode: 'random',
  nickname: '',
  nurtureMode: 'none',
  nurtureKeywords: '',
  publishEnabled: false,
  publishAssignmentMode: 'cycle',
};

type PublishNoteDraft = {
  id: string;
  title: string;
  body: string;
  topics: string;
  source: 'upload' | 'existing';
  imagePaths: string;
  files: File[];
};

const splitTextList = (value: any) => String(value || '')
  .split(/[\n,，]+/)
  .map((item) => item.trim())
  .filter(Boolean);

const createPublishNoteDraft = (patch: Partial<PublishNoteDraft> = {}): PublishNoteDraft => ({
  id: `note-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
  title: '',
  body: '',
  topics: '',
  source: 'upload',
  imagePaths: '',
  files: [],
  ...patch,
});

const publishNoteTouched = (note: PublishNoteDraft) => Boolean(
  note.title.trim()
  || note.body.trim()
  || note.topics.trim()
  || note.imagePaths.trim()
  || note.files.length,
);

const getPublishNoteImageCount = (note: PublishNoteDraft) => (
  note.source === 'upload' ? note.files.length : splitTextList(note.imagePaths).length
);

const publishNoteReady = (note: PublishNoteDraft) => getPublishNoteImageCount(note) > 0;

const defaultCaptchaForm = {
  captcha_ai_url: '',
  captcha_ai_api_key: '',
  captcha_ai_timeout_seconds: 30,
  captcha_ai_prefer: true,
  captcha_upstream_base_url: '',
  captcha_upstream_api_key: '',
  captcha_upstream_model: 'gpt-5.4-mini',
  captcha_upstream_model_candidates: '',
  captcha_upstream_attempts: 2,
};

const statusToneMap: Record<string, string> = {
  pending: 'border-slate-200 bg-slate-100 text-slate-600',
  queued: 'border-slate-200 bg-slate-100 text-slate-600',
  running: 'border-amber-200 bg-amber-50 text-amber-700',
  success: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  completed: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  completed_with_failures: 'border-amber-200 bg-amber-50 text-amber-700',
  failed: 'border-rose-200 bg-rose-50 text-rose-700',
  cancelled: 'border-slate-200 bg-slate-100 text-slate-600',
  online: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  busy: 'border-amber-200 bg-amber-50 text-amber-700',
  working: 'border-amber-200 bg-amber-50 text-amber-700',
  processing: 'border-amber-200 bg-amber-50 text-amber-700',
  idle: 'border-slate-200 bg-slate-50 text-slate-500',
  offline: 'border-slate-200 bg-slate-100 text-slate-500',
  unreachable: 'border-rose-200 bg-rose-50 text-rose-700',
  cloud_missing: 'border-rose-200 bg-rose-50 text-rose-700',
  proxy_missing: 'border-amber-200 bg-amber-50 text-amber-700',
  exited: 'border-slate-200 bg-slate-100 text-slate-500',
  stopped: 'border-slate-200 bg-slate-100 text-slate-500',
  error: 'border-rose-200 bg-rose-50 text-rose-700',
  empty: 'border-slate-200 bg-white text-slate-400',
};

const statusLabelMap: Record<string, string> = {
  pending: '等待',
  queued: '排队',
  running: '执行中',
  success: '成功',
  completed: '完成',
  completed_with_failures: '部分完成',
  failed: '失败',
  cancelled: '取消',
  online: '在线',
  busy: '忙碌',
  working: '执行中',
  processing: '执行中',
  idle: '未开',
  offline: '离线',
  unreachable: '不可达',
  cloud_missing: '未找到',
  proxy_missing: '未绑IP',
  exited: '已关机',
  stopped: '已关机',
  error: '异常',
  empty: '空',
};

const busyTaskStatuses = new Set(['pending', 'queued', 'running', 'working', 'processing']);
const unavailableSlotStatuses = new Set(['unreachable', 'cloud_missing', 'error', 'empty']);

const normalizeSlotBinding = (item: any): SlotBindingItem | null => {
  if (!item || typeof item !== 'object') return null;
  const slot = Number(item.slot ?? item.target_index);
  if (!Number.isFinite(slot) || slot < 1) return null;
  const localIndex = Number(item.local_index ?? item.index_num);
  return {
    slot,
    local_index: Number.isFinite(localIndex) && localIndex > 0 ? localIndex : undefined,
    order_id: item.order_id ?? null,
    needs_order_id: Boolean(item.needs_order_id),
    register_available: item.register_available !== false,
    order_conflict: item.order_conflict || null,
    name: item.name || '',
    device_name: item.device_name || '',
    device_ip: item.device_ip || item.host_ip || '',
    host_ip: item.host_ip || item.device_ip || '',
    host_api_url: item.host_api_url || '',
    api_port: item.api_port ?? null,
    adb_port: item.adb_port ?? null,
    api_version: item.api_version || 'v3',
    ensure_running: item.ensure_running !== false,
    source: item.source || '',
  };
};

const bootstrapToOptions = (payload: any) => {
  const data = payload?.data || {};
  const fresh = data?.fresh_cloud || {};
  const smsCatalog = data?.sms_catalog || {};
  const proxy = data?.proxy || {};
  return {
    targetSlotOptions: Array.isArray(fresh.target_slot_options) ? fresh.target_slot_options : [],
    defaultTargetIndexes: Array.isArray(fresh.default_target_indexes) && fresh.default_target_indexes.length
      ? fresh.default_target_indexes
      : (Array.isArray(fresh.auto_target_indexes) ? fresh.auto_target_indexes : []),
    slotBindings: Array.isArray(fresh.slot_bindings) ? fresh.slot_bindings.map(normalizeSlotBinding).filter(Boolean) as SlotBindingItem[] : [],
    defaultSmsCountry: data?.sms_country || smsCatalog?.items?.[0]?.country || 'netherlands',
    defaultSmsPlatform: smsCatalog?.provider || data?.sms_platform || 'grizzly_sms',
    smsCountries: Array.isArray(smsCatalog.items) ? smsCatalog.items : [],
    provinceOptions: Array.isArray(proxy.province_options) ? proxy.province_options : [],
    cityOptionsByRegion: proxy.city_options_by_region && typeof proxy.city_options_by_region === 'object' ? proxy.city_options_by_region : {},
  };
};

const normalizeFreshCloudMode = (value: any) => {
  const mode = String(value || '').trim().toLowerCase();
  return ['existing_backup_slot', 'import', 'copy', 'create'].includes(mode) ? mode : 'existing_backup_slot';
};

const getFreshCloudModeLabel = (value: any) => {
  const mode = normalizeFreshCloudMode(value);
  if (mode === 'existing_backup_slot') return '备份坑位注册';
  if (mode === 'copy') return '复制注册';
  if (mode === 'create') return '新机注册';
  return '完整备份导入';
};

const getFileName = (value: any) => {
  const text = String(value || '').trim();
  if (!text) return '';
  return text.split(/[\\/]/).filter(Boolean).pop() || text;
};

const fallbackCityOptionsByRegion: Record<string, { value: string; label: string }[]> = {
  江苏省: ['南京', '苏州', '张家港', '太仓', '虎丘', '相城'].map((city) => ({ value: city, label: city })),
  浙江省: ['杭州', '舟山'].map((city) => ({ value: city, label: city })),
  河北省: ['石家庄'].map((city) => ({ value: city, label: city })),
  安徽省: ['合肥', '芜湖'].map((city) => ({ value: city, label: city })),
  湖北省: ['武汉'].map((city) => ({ value: city, label: city })),
};

const fallbackProvinceOptions = Object.keys(fallbackCityOptionsByRegion).map((region) => ({ value: region, label: region }));

const inputClass = 'h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-800 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-500/10';
const compactInputClass = 'h-8 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-800 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-500/10';
const textareaClass = 'w-full resize-none rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-semibold leading-5 text-slate-800 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-500/10';

const getStatusLabel = (value?: string) => {
  const key = String(value || '').toLowerCase();
  return statusLabelMap[key] || value || '--';
};

const bindingOrderMissing = (binding?: SlotBindingItem | null) => {
  if (!binding) return true;
  if (binding.needs_order_id) return true;
  const orderId = String(binding.order_id ?? '').trim();
  return !orderId || orderId === '0';
};

const bindingOrderConflictMessage = (binding?: SlotBindingItem | null) => {
  const conflict = binding?.order_conflict;
  if (!conflict || typeof conflict !== 'object') return '';
  const message = String(conflict.message || '').trim();
  if (message) return message;
  const orderId = String(conflict.order_id || binding?.order_id || '').trim();
  const conflictSlots = Array.isArray(conflict.conflict_slots)
    ? conflict.conflict_slots.filter(Boolean).join(',')
    : '';
  if (orderId && conflictSlots) return `IP订单 ${orderId} 同时绑定坑位 ${conflictSlots}`;
  if (orderId) return `IP订单 ${orderId} 存在重复绑定`;
  return 'IP订单存在重复绑定';
};

const bindingBlocksRegister = (binding?: SlotBindingItem | null) => {
  if (!binding) return true;
  if (!String(binding.host_ip || binding.device_ip || '').trim()) return true;
  if (!binding.api_port || !binding.adb_port) return true;
  return Boolean(bindingOrderConflictMessage(binding));
};

const slotUnavailableReason = (slot: SlotRow) => {
  const conflictMessage = bindingOrderConflictMessage(slot.binding);
  if (conflictMessage) return conflictMessage;
  if (!slot.binding) return '缺少坑位绑定';
  if (!String(slot.binding.host_ip || slot.binding.device_ip || slot.hostIp || '').trim()) return '缺少宿主 IP';
  if (!slot.binding.api_port || !slot.binding.adb_port) return '端口待同步';
  return '';
};

const slotWarningReason = (slot: SlotRow) => {
  const warnings = [];
  if (bindingOrderMissing(slot.binding)) warnings.push('未绑IP');
  const status = String(slot.status || '').toLowerCase();
  if (status === 'offline') warnings.push('离线');
  if (status === 'exited' || status === 'stopped') warnings.push('已关机');
  if (status === 'proxy_missing' && !warnings.includes('未绑IP')) warnings.push('未绑IP');
  return warnings.join(' / ');
};

const getSlotIndex = (device: DeviceItem) => {
  const texts = [
    device.device_name,
    device.device_id,
    device.display_subtitle,
    device.group_name,
    device.remark,
  ].map((item) => String(item || '').trim()).filter(Boolean);
  const text = texts.join(' ');
  const match = text.match(/xhs-regbackup-slot\s*(\d+)/i)
    || text.match(/slot[-_ ]?(\d+)/i)
    || text.match(/注册云机\s*(\d+)/)
    || text.match(/席位\s*(\d+)/)
    || text.match(/坑位\s*(\d+)/);
  return match ? Number(match[1]) : null;
};

const getLocalSlotIndex = (slotIndex: number) => {
  if (slotIndex >= 8 && slotIndex <= 10) return slotIndex - 7;
  if (slotIndex >= 11 && slotIndex <= 13) return slotIndex - 10;
  return ((Math.max(slotIndex, 1) - 1) % 7) + 1;
};

const getDeviceAliasKey = (value?: string) => {
  const text = String(value || '').trim();
  if (!text) return '';
  const host = text.replace(/^host-/, '');
  return host ? `host:${host}` : text;
};

const normalizeDeviceAliases = (value: any): DeviceAliasMap => {
  if (!value || typeof value !== 'object') return {};
  return Object.fromEntries(
    Object.entries(value)
      .map(([key, label]) => [String(key), String(label || '').trim().slice(0, 24)])
      .filter(([, label]) => Boolean(label)),
  );
};

const readDeviceAliases = (): DeviceAliasMap => {
  if (typeof window === 'undefined') return {};
  try {
    return normalizeDeviceAliases(JSON.parse(window.localStorage.getItem(deviceAliasStorageKey) || '{}'));
  } catch {
    return {};
  }
};

const saveDeviceAliases = (aliases: DeviceAliasMap) => {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(deviceAliasStorageKey, JSON.stringify(normalizeDeviceAliases(aliases)));
};

const buildSlotGroupMeta = (slotIndex: number) => {
  const groupNumber = Math.floor((Math.max(slotIndex, 1) - 1) / 7) + 1;
  return {
    groupNumber,
    groupKey: `device-${groupNumber}`,
    groupLabel: '未识别设备',
    localIndex: getLocalSlotIndex(slotIndex),
  };
};

const formatSlotRange = (slots: SlotRow[]) => {
  const indexes = slots.map((slot) => slot.localIndex || slot.index).sort((a, b) => a - b);
  if (!indexes.length) return '无坑位';
  const first = indexes[0];
  const last = indexes[indexes.length - 1];
  return first === last ? `本机坑位 ${first}` : `本机坑位 ${first}-${last}`;
};

const getDeviceScore = (device: DeviceItem) => {
  const status = String(device.status || '').toLowerCase();
  if (status === 'online') return 4;
  if (status === 'busy') return 3;
  if (status === 'offline') return 1;
  return 0;
};

const getSlotDeviceLabel = (value: string, index: number) => {
  const text = String(value || '').trim();
  if (!text) return '未备注设备';
  if (text === 'local' || text === 'default') return '本机设备';
  const host = text.replace(/^host-/, '');
  if (/^\d+\.\d+\.\d+\.\d+$/.test(host)) {
    return host;
  }
  return text;
};

const getSlotPortLabel = (slot: SlotRow) => {
  const parts = [];
  if (slot.apiPort) parts.push(`API ${slot.apiPort}`);
  if (slot.adbPort) parts.push(`ADB ${slot.adbPort}`);
  if (!parts.length && slot.device?.port) parts.push(`API ${slot.device.port}`);
  return parts.join(' / ') || '端口待同步';
};

const getSlotAccountLabel = (slot: SlotRow) => {
  const account = String(slot.accountName || slot.device?.current_account_name || '').trim();
  return account || '无账号/待注册';
};

const getSlotStatusLabel = (slot: SlotRow) => {
  const activeTaskIsStateSource = Boolean(
    slot.activeTask && (
      isActiveTaskStatus(slot.activeTask.status)
      || slot.taskName === `注册 ${slot.activeTask.batchId}`
    ),
  );
  if (slot.activeTask && activeTaskIsStateSource) {
    const status = String(slot.activeTask.status || '').toLowerCase();
    if (isActiveTaskStatus(status)) return `执行中 ${Math.round(Number(slot.activeTask.progress || 0))}%`;
    if (status === 'success' || status === 'completed') return '注册成功';
    if (status === 'failed') return '注册失败';
  }
  const unavailableReason = slotUnavailableReason(slot);
  if (unavailableReason) return unavailableReason.includes('重复') || unavailableReason.includes('同时绑定') ? '订单冲突' : unavailableReason;
  return slot.idle ? '空闲' : getStatusLabel(slot.status);
};

const getSlotTitleLabel = (slot: SlotRow, deviceLabel: string) => {
  const parts = [
    deviceLabel,
    `坑位 ${slot.localIndex}`,
    getSlotStatusLabel(slot),
    getSlotCloudLabel(slot),
    getSlotAccountLabel(slot),
    getSlotPortLabel(slot),
  ];
  const unavailableReason = slotUnavailableReason(slot);
  if (unavailableReason) parts.push(unavailableReason);
  const warningReason = slotWarningReason(slot);
  if (warningReason) parts.push(warningReason);
  if (slot.activeTask?.message) parts.push(`最近注册：${slot.activeTask.message}`);
  if (slot.activeTask?.batchId) parts.push(`注册批次 ${slot.activeTask.batchId}`);
  return parts.filter(Boolean).join(' · ');
};

const getSlotCloudLabel = (slot: SlotRow) => {
  return String(slot.cloudName || slot.device?.device_name || slot.binding?.device_name || '').trim() || '待准备云机';
};

const getSlotGroupMetaFromIndex = (slotIndex: number, binding?: SlotBindingItem) => {
  const groupNumber = Math.floor((Math.max(slotIndex, 1) - 1) / 7) + 1;
  const host = String(binding?.host_ip || binding?.device_ip || '').trim();
  return {
    groupNumber,
    groupKey: host ? `host-${host}` : `device-${groupNumber}`,
    groupLabel: host ? getSlotDeviceLabel(`host-${host}`, groupNumber - 1) : '未识别设备',
    groupSubtitle: host,
    localIndex: Number(binding?.local_index || getLocalSlotIndex(slotIndex)),
  };
};

const getSlotGroupMetaFromRuntime = (slot: RuntimeSlotItem, groupNumber: number, localIndex: number) => {
  const host = String(slot.host_ip || '').trim();
  const groupKey = groupRuntimeSlotByHost(slot);
  return {
    groupNumber,
    groupKey,
    groupLabel: getSlotDeviceLabel(groupKey, groupNumber - 1),
    groupSubtitle: host,
    localIndex,
  };
};

const groupRuntimeSlotByHost = (slot: RuntimeSlotItem) => `host-${String(slot.host_ip || 'default-device').trim() || 'default-device'}`;

const buildRuntimeTargetIndex = (slot: RuntimeSlotItem, position: number) => {
  const configuredTarget = Number(slot.target_index || 0);
  if (Number.isFinite(configuredTarget) && configuredTarget > 0) {
    return configuredTarget;
  }
  const hostDigits = String(slot.host_ip || '')
    .split('.')
    .map((part) => Number(part))
    .filter((part) => Number.isFinite(part) && part >= 0 && part <= 255);
  const hostTail = hostDigits.length ? hostDigits[hostDigits.length - 1] : 900 + position;
  const localIndex = Number(slot.local_index || slot.index_num || 0);
  return hostTail * 1000 + Math.max(localIndex, 1);
};

const slotTaskBusy = (taskName?: string | null, taskStatus?: string | null) => {
  const name = String(taskName || '').trim();
  const status = String(taskStatus || '').trim().toLowerCase();
  if (!name && !status) return false;
  if (!status) return Boolean(name);
  return busyTaskStatuses.has(status);
};

const normalizeRuntimeSlotStatus = (slot: RuntimeSlotItem, device?: DeviceItem) => {
  const deviceStatus = String(device?.status || '').trim().toLowerCase();
  const syncStatus = String(slot.last_sync_status || '').trim().toLowerCase();
  const cloudStatus = String(slot.active_cloud?.status || '').trim().toLowerCase();
  if (syncStatus === 'proxy_missing') return 'proxy_missing';
  if (syncStatus === 'cloud_missing' || syncStatus === 'unreachable' || syncStatus === 'error') return syncStatus;
  if (slot.active_cloud?.is_running) return 'online';
  if (cloudStatus === 'exited' || cloudStatus === 'stopped') return cloudStatus;
  if (syncStatus) return syncStatus;
  if (deviceStatus === 'offline') return 'offline';
  if (deviceStatus && deviceStatus !== 'unknown') return deviceStatus;
  return slot.active_cloud ? 'offline' : 'empty';
};

const isSlotRunnableStatus = (status?: string) => {
  const normalized = String(status || '').toLowerCase();
  return Boolean(normalized && !unavailableSlotStatuses.has(normalized));
};

const isSlotIdle = (slot: SlotRow) => {
  if (!slot.runnable) return false;
  if (slotTaskBusy(slot.taskName, slot.taskStatus)) return false;
  return true;
};

const isPreferredAutoSlot = (slot: SlotRow) => isSlotIdle(slot) && !slotWarningReason(slot);

const getRandomItem = <T,>(items: T[]) => {
  if (!items.length) return undefined;
  return items[Math.floor(Math.random() * items.length)];
};

const getRandomIdleTargetIndexes = (groups: SlotGroup[], defaultIndexes: number[]) => {
  if (!groups.length) return defaultIndexes;
  const group = getRandomItem(groups.filter((item) => item.slots.some(isPreferredAutoSlot)))
    || getRandomItem(groups.filter((item) => item.slots.some(isSlotIdle)))
    || getRandomItem(groups.filter((item) => item.slots.some((slot) => slot.runnable)))
    || groups[0];
  const picked = getRandomItem(group.slots.filter(isPreferredAutoSlot))
    || getRandomItem(group.slots.filter(isSlotIdle))
    || getRandomItem(group.slots.filter((slot) => slot.runnable));
  if (picked) return [picked.index];
  const matchedDefaults = defaultIndexes.filter((index) => groups.some((group) => group.slots.some((slot) => slot.index === index)));
  if (matchedDefaults.length) return matchedDefaults;
  const fallback = getRandomItem(groups.flatMap((group) => group.slots));
  return fallback ? [fallback.index] : [];
};

const getRandomIdleTargetIndexesForGroup = (group?: SlotGroup) => {
  if (!group) return [];
  const picked = getRandomItem(group.slots.filter(isPreferredAutoSlot))
    || getRandomItem(group.slots.filter(isSlotIdle))
    || getRandomItem(group.slots.filter((slot) => slot.runnable))
    || group.slots[0];
  return picked ? [picked.index] : [];
};

const toOptionalNumber = (value: any) => {
  const number = Number(value);
  return Number.isFinite(number) ? number : undefined;
};

const clampInteger = (value: any, min: number, max: number) => {
  const number = Math.floor(Number(value));
  if (!Number.isFinite(number)) return min;
  return Math.min(Math.max(number, min), max);
};

const formatTime = (value?: string) => {
  if (!value) return '--';
  const timestamp = parseTimeValue(value);
  const date = timestamp ? new Date(timestamp) : new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
};

const parseTimeValue = (value?: string) => {
  if (!value) return undefined;
  const text = String(value || '').trim();
  const normalized = /^\d{4}-\d{2}-\d{2}[T\s]\d{2}:\d{2}:\d{2}(?:\.\d+)?$/.test(text)
    ? `${text.replace(' ', 'T')}Z`
    : text;
  const timestamp = new Date(normalized).getTime();
  return Number.isFinite(timestamp) ? timestamp : undefined;
};

const getLocalDateKey = (timestamp = Date.now()) => {
  const date = new Date(timestamp);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const taskHappenedOnLocalDate = (task: RecentTask, dateKey: string) => {
  const candidates = [task.completed_at, task.updated_at, task.started_at, task.created_at];
  return candidates.some((value) => {
    const timestamp = parseTimeValue(value);
    return timestamp ? getLocalDateKey(timestamp) === dateKey : false;
  });
};

const formatDurationSeconds = (seconds?: number) => {
  if (!Number.isFinite(seconds)) return '--';
  const safeSeconds = Math.max(0, Math.round(Number(seconds)));
  if (safeSeconds < 60) return `${safeSeconds}秒`;
  const minutes = Math.floor(safeSeconds / 60);
  const remainderSeconds = safeSeconds % 60;
  if (minutes < 60) return remainderSeconds ? `${minutes}分${remainderSeconds}秒` : `${minutes}分`;
  const hours = Math.floor(minutes / 60);
  const remainderMinutes = minutes % 60;
  return remainderMinutes ? `${hours}小时${remainderMinutes}分` : `${hours}小时`;
};

const isActiveTaskStatus = (status?: string) => ['pending', 'queued', 'running'].includes(String(status || '').toLowerCase());

const getElapsedLabel = (start?: string, end?: string, status?: string) => {
  const startAt = parseTimeValue(start);
  if (!startAt) return '--';
  const endAt = parseTimeValue(end);
  const effectiveEndAt = endAt || (isActiveTaskStatus(status) ? Date.now() : undefined);
  if (!effectiveEndAt || effectiveEndAt < startAt) return '--';
  return formatDurationSeconds((effectiveEndAt - startAt) / 1000);
};

const getTaskDetailMessage = (item: any) => {
  const status = String(item?.status || '').toLowerCase();
  if (status === 'failed') {
    return String(
      item?.failure_message
      || item?.failure_reason
      || item?.message
      || item?.error
      || '失败原因待同步',
    ).trim();
  }
  return String(item?.current_stage || item?.message || '--').trim();
};

const parsePortLocalIndex = (value: any) => {
  const port = Number(value);
  if (!Number.isFinite(port) || port < 30001) return undefined;
  return Math.floor((port - 30001) / 100) + 1;
};

const activeTaskKeys = (task?: ActiveRegisterSlotTask | null) => {
  if (!task) return [];
  const keys: string[] = [];
  const host = String(task.hostIp || '').trim();
  const localIndex = Number(task.localTargetIndex || parsePortLocalIndex(task.apiPort) || 0);
  const targetIndex = Number(task.targetIndex || 0);
  if (host && localIndex > 0) keys.push(`host:${host}:local:${localIndex}`);
  if (host && targetIndex > 0) keys.push(`host:${host}:target:${targetIndex}`);
  if (targetIndex > 0) keys.push(`target:${targetIndex}`);
  if (task.deviceId) keys.push(`device:${task.deviceId}`);
  return keys.filter((key, index, list) => key && list.indexOf(key) === index);
};

const slotTaskKeys = (slot: SlotRow) => {
  const keys: string[] = [];
  const host = String(slot.hostIp || slot.binding?.host_ip || slot.binding?.device_ip || '').trim();
  const localIndex = Number(slot.localIndex || slot.binding?.local_index || parsePortLocalIndex(slot.apiPort) || 0);
  const targetIndex = Number(slot.index || slot.targetIndex || 0);
  if (host && localIndex > 0) keys.push(`host:${host}:local:${localIndex}`);
  if (host && targetIndex > 0) keys.push(`host:${host}:target:${targetIndex}`);
  if (targetIndex > 0) keys.push(`target:${targetIndex}`);
  if (slot.device?.id) keys.push(`device:${slot.device.id}`);
  return keys.filter((key, index, list) => key && list.indexOf(key) === index);
};

const normalizeActiveRegisterTask = (batchId: string, item: any, batchStatus?: string): ActiveRegisterSlotTask | null => {
  if (!item || typeof item !== 'object') return null;
  const rawStatus = String(item.status || '').trim().toLowerCase();
  const parentStatus = String(batchStatus || '').trim().toLowerCase();
  const status = !isActiveTaskStatus(parentStatus) && isActiveTaskStatus(rawStatus) && parentStatus
    ? parentStatus
    : rawStatus;
  if (!status) return null;
  const targetIndex = Number(item.target_index);
  const localTargetIndex = Number(item.local_target_index);
  const apiPort = Number(item.api_port ?? item.port);
  const adbPort = Number(item.adb_port);
  const deviceId = Number(item.device_id);
  const nickname = String(item.nickname || '').trim();
  const xhsUserId = String(item.xhs_user_id || '').trim();
  return {
    batchId,
    deviceId: Number.isFinite(deviceId) && deviceId > 0 ? deviceId : undefined,
    deviceName: String(item.device_name || item.cloud_name || '').trim(),
    hostIp: String(item.host_ip || item.ip_address || '').trim(),
    apiPort: Number.isFinite(apiPort) && apiPort > 0 ? apiPort : null,
    adbPort: Number.isFinite(adbPort) && adbPort > 0 ? adbPort : null,
    targetIndex: Number.isFinite(targetIndex) && targetIndex > 0 ? targetIndex : null,
    localTargetIndex: Number.isFinite(localTargetIndex) && localTargetIndex > 0
      ? localTargetIndex
      : parsePortLocalIndex(apiPort) || null,
    status,
    progress: Number.isFinite(Number(item.progress)) ? Number(item.progress) : undefined,
    message: getTaskDetailMessage(item),
    currentStage: String(item.current_stage || '').trim(),
    nickname,
    xhsUserId,
    updatedAt: item.updated_at || item.completed_at || item.started_at || '',
  };
};

const newerTaskFirst = (left: ActiveRegisterSlotTask, right: ActiveRegisterSlotTask) => {
  const leftActive = isActiveTaskStatus(left.status);
  const rightActive = isActiveTaskStatus(right.status);
  if (leftActive !== rightActive) return rightActive ? 1 : -1;
  const leftTime = parseTimeValue(left.updatedAt);
  const rightTime = parseTimeValue(right.updatedAt);
  return (rightTime || 0) - (leftTime || 0);
};

const getTaskAccountLabel = (task?: ActiveRegisterSlotTask | null) => {
  if (!task) return '';
  const name = normalizeBusinessDisplayName(task.nickname) || String(task.nickname || '').trim();
  const id = normalizeBusinessDisplayName(task.xhsUserId) || String(task.xhsUserId || '').trim();
  return [name, id].filter(Boolean).join(' / ');
};

const getActiveTaskDisplayStatus = (task?: ActiveRegisterSlotTask | null) => {
  if (!task) return '';
  const status = String(task.status || '').toLowerCase();
  if (status === 'success' || status === 'completed') return 'success';
  if (status === 'failed') return 'failed';
  if (isActiveTaskStatus(status)) return 'busy';
  return status;
};

const mergeActiveTaskIntoSlot = (slot: SlotRow, task?: ActiveRegisterSlotTask): SlotRow => {
  if (!task) return slot;
  const taskStatus = String(task.status || '').toLowerCase();
  const taskIsActive = isActiveTaskStatus(taskStatus);
  const slotHasBusyTask = slotTaskBusy(slot.taskName, slot.taskStatus);
  const shouldUseTaskAsState = taskIsActive || !slotHasBusyTask;
  const activeAccount = getTaskAccountLabel(task);
  const merged: SlotRow = {
    ...slot,
    activeTask: task,
    taskName: shouldUseTaskAsState ? `注册 ${task.batchId}` : slot.taskName,
    taskStatus: shouldUseTaskAsState ? taskStatus : slot.taskStatus,
    status: shouldUseTaskAsState ? getActiveTaskDisplayStatus(task) || slot.status : slot.status,
    accountName: activeAccount || slot.accountName,
    cloudName: slot.cloudName || task.deviceName || '',
    apiPort: task.apiPort ?? slot.apiPort,
    adbPort: task.adbPort ?? slot.adbPort,
    runnable: taskIsActive ? false : slot.runnable,
  };
  return {
    ...merged,
    idle: isSlotIdle(merged),
  };
};

type RegisterFastCache = {
  bootstrap?: any;
  devices?: DeviceItem[];
  runtimeSlots?: RuntimeSlotItem[];
  recentTasks?: RecentTask[];
  activeSlotTasks?: ActiveRegisterSlotTask[];
  currentTask?: any | null;
  currentTaskDetails?: any[];
};

const loadRegisterFastCache = () => readPageCache<RegisterFastCache>(REGISTER_FAST_CACHE_KEY, 30 * 60 * 1000);

const patchRegisterFastCache = (patch: RegisterFastCache) => {
  const current = loadRegisterFastCache() || {};
  writePageCache(REGISTER_FAST_CACHE_KEY, { ...current, ...patch });
};

const normalizeDeviceItems = (items: any[]): DeviceItem[] => items.map((item: any) => ({
  id: Number(item.id),
  device_name: item.device_name,
  device_id: item.device_id,
  ip_address: item.ip_address,
  port: item.port ?? null,
  status: item.status,
  group_name: item.group_name,
  current_account_name: item.current_account_name,
  current_task_name: item.current_task_name,
  current_task_status: item.current_task_status,
  proxy_region: item.proxy_region,
  display_subtitle: item.display_subtitle,
  remark: item.remark,
}));

const normalizeRuntimeSlotItems = (items: any[]): RuntimeSlotItem[] => items.map((item: any) => ({
  id: Number(item.id),
  slot_code: item.slot_code,
  slot_name: item.slot_name,
  host_ip: item.host_ip,
  index_num: Number(item.index_num),
  local_index: item.local_index ?? null,
  target_index: item.target_index ?? null,
  enabled: item.enabled,
  last_sync_status: item.last_sync_status,
  active_cloud: item.active_cloud || null,
  active_device: item.active_device || null,
  current_account: item.current_account || null,
})).filter((item: RuntimeSlotItem) => Number.isFinite(item.index_num));

export default function BatchRegister() {
  const initialFastCache = useMemo(() => loadRegisterFastCache(), []);
  const [devices, setDevices] = useState<DeviceItem[]>(() => initialFastCache?.devices || []);
  const [runtimeSlots, setRuntimeSlots] = useState<RuntimeSlotItem[]>(() => initialFastCache?.runtimeSlots || []);
  const [selectedTargetIndexes, setSelectedTargetIndexes] = useState<number[]>([]);
  const [form, setForm] = useState(defaultForm);
  const smsSettingsTouchedRef = useRef(false);
  const [captchaForm, setCaptchaForm] = useState(defaultCaptchaForm);
  const [bootstrap, setBootstrap] = useState<any>(() => initialFastCache?.bootstrap || null);
  const [smsCountryOptions, setSmsCountryOptions] = useState<any[]>(() => bootstrapToOptions(initialFastCache?.bootstrap).smsCountries);
  const [bootstrapLoading, setBootstrapLoading] = useState(false);
  const [deviceLoading, setDeviceLoading] = useState(false);
  const [deviceInventoryLoaded, setDeviceInventoryLoaded] = useState(false);
  const [slotLoading, setSlotLoading] = useState(false);
  const [slotTopologyLoaded, setSlotTopologyLoaded] = useState(false);
  const [slotsHidden, setSlotsHidden] = useState(false);
  const [autoPickedTargets, setAutoPickedTargets] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsSaving, setSettingsSaving] = useState(false);
  const [settingsTesting, setSettingsTesting] = useState(false);
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [publishNotes, setPublishNotes] = useState<PublishNoteDraft[]>(() => [createPublishNoteDraft()]);
  const [uploadingAssets, setUploadingAssets] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [recentTasks, setRecentTasks] = useState<RecentTask[]>(() => initialFastCache?.recentTasks || []);
  const [activeSlotTasks, setActiveSlotTasks] = useState<ActiveRegisterSlotTask[]>(() => initialFastCache?.activeSlotTasks || []);
  const [taskLoading, setTaskLoading] = useState(false);
  const [currentTask, setCurrentTask] = useState<any | null>(() => initialFastCache?.currentTask || null);
  const [currentTaskDetails, setCurrentTaskDetails] = useState<any[]>(() => initialFastCache?.currentTaskDetails || []);
  const [cancellingBatchId, setCancellingBatchId] = useState('');
  const [deviceAliases, setDeviceAliases] = useState<DeviceAliasMap>(() => readDeviceAliases());
  const [editingDeviceAliasKey, setEditingDeviceAliasKey] = useState('');
  const [deviceAliasDraft, setDeviceAliasDraft] = useState('');

  const loadBootstrap = async () => {
    setBootstrapLoading(true);
    try {
      const response = await fetchRegisterBootstrap();
      setBootstrap(response);
      patchRegisterFastCache({ bootstrap: response });
      const options = bootstrapToOptions(response);
      if (!autoPickedTargets && !runtimeSlots.length && options.defaultTargetIndexes.length) {
        setSelectedTargetIndexes(options.defaultTargetIndexes);
        setAutoPickedTargets(true);
      }
      if (!smsSettingsTouchedRef.current) {
        setSmsCountryOptions(options.smsCountries);
      }
      setForm((prev) => {
        return {
          ...prev,
          sms_country: smsSettingsTouchedRef.current ? prev.sms_country : options.defaultSmsCountry,
          sms_platform: smsSettingsTouchedRef.current ? prev.sms_platform : options.defaultSmsPlatform,
          proxyProvince: options.provinceOptions.some((item: any) => item.value === prev.proxyProvince)
            ? prev.proxyProvince
            : '',
        };
      });
      setCaptchaForm((prev) => ({
        ...prev,
        ...(response?.data?.captcha || {}),
      }));
    } catch (error: any) {
      setFeedback({ type: 'error', text: normalizeApiErrorMessage(error, '加载注册配置失败') });
    } finally {
      setBootstrapLoading(false);
    }
  };

  const loadDevices = async () => {
    setDeviceLoading(true);
    setDeviceInventoryLoaded(false);
    try {
      const result = await fetchDeviceInventory();
      if (result.source === 'error') {
        setFeedback({ type: 'error', text: result.message || '设备加载失败' });
        return;
      }
      const nextDevices = normalizeDeviceItems(result.items || []);
      setDevices(nextDevices);
      patchRegisterFastCache({ devices: nextDevices });
    } finally {
      setDeviceInventoryLoaded(true);
      setDeviceLoading(false);
    }
  };

  const loadSlots = async (syncBefore = false) => {
    setSlotLoading(true);
    setSlotTopologyLoaded(false);
    try {
      const result = await fetchSlotTopology({ syncBefore });
      if (result.source === 'error') {
        setFeedback({ type: 'error', text: result.message || '坑位加载失败' });
        return;
      }
      const nextRuntimeSlots = normalizeRuntimeSlotItems(result.items || []);
      setRuntimeSlots(nextRuntimeSlots);
      patchRegisterFastCache({ runtimeSlots: nextRuntimeSlots });
    } finally {
      setSlotTopologyLoaded(true);
      setSlotLoading(false);
    }
  };

  const loadTasks = async () => {
    setTaskLoading(true);
    try {
      const response = await fetchRegisterTasks({ task_type: 'register', limit: 100, offset: 0 });
      const data = Array.isArray(response?.data) ? response.data : [];
      setRecentTasks(data);
      patchRegisterFastCache({ recentTasks: data });
      const tasksWithSlotDetails = data.slice(0, 8);
      if (tasksWithSlotDetails.length) {
        const detailResults = await Promise.all(
          tasksWithSlotDetails.map(async (task: RecentTask) => {
            try {
              const detailRes = await fetchRegisterBatchDetails(task.batch_id);
              return (Array.isArray(detailRes?.data) ? detailRes.data : [])
                .map((item: any) => normalizeActiveRegisterTask(task.batch_id, item, task.status))
                .filter(Boolean) as ActiveRegisterSlotTask[];
            } catch {
              return [];
            }
          }),
        );
        const nextActiveSlotTasks = detailResults.flat().sort(newerTaskFirst);
        setActiveSlotTasks(nextActiveSlotTasks);
        patchRegisterFastCache({ activeSlotTasks: nextActiveSlotTasks });
      } else {
        setActiveSlotTasks([]);
        patchRegisterFastCache({ activeSlotTasks: [] });
      }
      if (!currentTask && data.length) {
        await openTask(data[0].batch_id);
      }
    } catch (error: any) {
      setFeedback({ type: 'error', text: normalizeApiErrorMessage(error, '加载注册任务失败') });
      setActiveSlotTasks([]);
    } finally {
      setTaskLoading(false);
    }
  };

  const openTask = async (batchId: string) => {
    try {
      const [taskRes, detailRes] = await Promise.all([
        fetchRegisterBatch(batchId),
        fetchRegisterBatchDetails(batchId),
      ]);
      const nextTask = taskRes?.data || null;
      const nextDetails = detailRes?.data || [];
      setCurrentTask(nextTask);
      setCurrentTaskDetails(nextDetails);
      patchRegisterFastCache({ currentTask: nextTask, currentTaskDetails: nextDetails });
    } catch (error: any) {
      setFeedback({ type: 'error', text: normalizeApiErrorMessage(error, '读取任务详情失败') });
    }
  };

  useEffect(() => {
    loadBootstrap();
    loadDevices();
    loadSlots(false);
    loadTasks();
    window.setTimeout(() => {
      void loadSlots(true);
    }, 1000);
  }, []);

  useEffect(() => {
    if (!currentTask?.batch_id || currentTask.status !== 'running') return;
    const timer = window.setInterval(() => {
      openTask(currentTask.batch_id);
      loadTasks();
    }, 5000);
    return () => window.clearInterval(timer);
  }, [currentTask?.batch_id, currentTask?.status]);

  const targetSlotOptions = useMemo(() => bootstrapToOptions(bootstrap).targetSlotOptions, [bootstrap]);
  const slotBindings = useMemo(() => bootstrapToOptions(bootstrap).slotBindings, [bootstrap]);
  const slotBindingMap = useMemo(() => new Map(slotBindings.map((item) => [Number(item.slot), item])), [slotBindings]);
  const activeSlotTaskMap = useMemo(() => {
    const map = new Map<string, ActiveRegisterSlotTask>();
    activeSlotTasks.forEach((task) => {
      activeTaskKeys(task).forEach((key) => {
        const current = map.get(key);
        if (!current || newerTaskFirst(current, task) > 0) {
          map.set(key, task);
        }
      });
    });
    return map;
  }, [activeSlotTasks]);
  const provinceOptions = useMemo(() => {
    const options = bootstrapToOptions(bootstrap).provinceOptions;
    return options.length ? options : fallbackProvinceOptions;
  }, [bootstrap]);
  const cityOptionsByRegion = useMemo(() => {
    const options = bootstrapToOptions(bootstrap).cityOptionsByRegion;
    return Object.keys(options).length ? options : fallbackCityOptionsByRegion;
  }, [bootstrap]);
  const cityOptions = useMemo(
    () => cityOptionsByRegion[form.proxyProvince] || [],
    [cityOptionsByRegion, form.proxyProvince],
  );
  const selectedCityOption = useMemo(
    () => cityOptions.find((item: any) => item.value === form.proxyCity),
    [cityOptions, form.proxyCity],
  );

  useEffect(() => {
    if (!provinceOptions.length) return;
    if (!form.proxyProvince) return;
    if (provinceOptions.some((item: any) => item.value === form.proxyProvince)) return;
    setForm((prev) => ({ ...prev, proxyProvince: '', proxyCity: '' }));
  }, [form.proxyProvince, provinceOptions]);

  useEffect(() => {
    if (!form.proxyCity) return;
    if (cityOptions.some((item: any) => item.value === form.proxyCity)) return;
    setForm((prev) => ({ ...prev, proxyCity: '' }));
  }, [cityOptions, form.proxyCity]);

  const slotRows = useMemo<SlotRow[]>(() => {
    const applyActiveTasks = (rows: SlotRow[]) => rows.map((slot) => {
      const task = slotTaskKeys(slot)
        .map((key) => activeSlotTaskMap.get(key))
        .find(Boolean);
      return mergeActiveTaskIntoSlot(slot, task);
    });

      const bindingRows = (sourceRows: SlotRow[], appendMissingBindings = true) => {
      if (!appendMissingBindings) {
        return [...sourceRows].sort((left, right) => {
          const hostCompare = String(left.hostIp || '').localeCompare(String(right.hostIp || ''), 'zh-CN');
          if (hostCompare !== 0) return hostCompare;
          return left.localIndex - right.localIndex;
        });
      }
      const rowsByIndex = new Map(sourceRows.map((slot) => [slot.index, slot]));
      slotBindings.forEach((binding) => {
        const index = Number(binding.slot);
        if (!Number.isFinite(index) || index < 1 || rowsByIndex.has(index)) return;
        const groupMeta = getSlotGroupMetaFromIndex(index, binding);
        const hostIp = String(binding.host_ip || binding.device_ip || '').trim();
        const device: DeviceItem | undefined = binding.device_name || binding.api_port ? {
          id: -index,
          device_name: binding.device_name || `坑位 ${index}`,
          device_id: binding.name || `slot-${index}`,
          ip_address: hostIp,
          port: binding.api_port ?? null,
          status: 'online',
          proxy_region: '',
          current_task_name: '',
          current_task_status: '',
        } : undefined;
        const bindingBlocked = bindingBlocksRegister(binding);
        const row: SlotRow = {
          index,
          targetIndex: index,
          sourceKey: `binding:${index}:${hostIp}`,
          ...groupMeta,
          hostIp,
          hostApiUrl: binding.host_api_url || '',
          apiPort: binding.api_port ?? null,
          adbPort: binding.adb_port ?? null,
          slotName: `坑位 ${index}`,
          cloudName: binding.device_name || '',
          taskName: '',
          taskStatus: '',
          binding,
          device,
          status: bindingOrderMissing(binding) ? 'proxy_missing' : binding.ensure_running === false ? 'offline' : 'online',
          runnable: !bindingBlocked,
          idle: !bindingBlocked,
        };
        rowsByIndex.set(index, row);
      });
      return [...rowsByIndex.values()].sort((left, right) => left.index - right.index);
    };

    if (runtimeSlots.length) {
      const sortedSlots = [...runtimeSlots]
        .filter((slot) => {
          return Boolean(slot.host_ip || slot.active_cloud);
        })
        .sort((left, right) => {
        const hostCompare = String(left.host_ip || '').localeCompare(String(right.host_ip || ''), 'zh-CN');
        if (hostCompare !== 0) return hostCompare;
        return Number(left.index_num || 0) - Number(right.index_num || 0);
      });
      const groupKeys = [...new Set(sortedSlots.map(groupRuntimeSlotByHost))];
      const groupNumberMap = new Map(groupKeys.map((key, index) => [key, index + 1]));

      const runtimeRows = sortedSlots.map((slot, position) => {
        const groupKey = groupRuntimeSlotByHost(slot);
        const fallbackGroupNumber = groupNumberMap.get(groupKey) || 1;
        const localIndex = Number(slot.local_index || slot.index_num);
        const hostIp = String(slot.host_ip || '').trim();
        const matchedBinding = slotBindings.find((binding) => {
          const bindingHost = String(binding.host_ip || binding.device_ip || '').trim();
          const bindingLocalIndex = Number(binding.local_index || getLocalSlotIndex(Number(binding.slot)));
          return bindingHost === hostIp && bindingLocalIndex === localIndex;
        });
        const targetIndex = Number(matchedBinding?.slot || slot.target_index || buildRuntimeTargetIndex(slot, position));
        const configuredBinding = slotBindingMap.get(targetIndex);
        const binding = {
          ...(configuredBinding || {}),
          slot: targetIndex,
          local_index: localIndex,
          host_ip: hostIp,
          device_ip: hostIp,
          host_api_url: configuredBinding?.host_api_url || (hostIp ? `http://${hostIp}:8000` : ''),
          api_port: slot.active_cloud?.api_port ?? configuredBinding?.api_port ?? null,
          adb_port: slot.active_cloud?.adb_port ?? configuredBinding?.adb_port ?? null,
          device_name: slot.active_cloud?.cloud_name || configuredBinding?.device_name || '',
        } as SlotBindingItem;
        const groupMeta = getSlotGroupMetaFromRuntime(slot, fallbackGroupNumber, localIndex);
        const activeDevice = slot.active_device || null;
        const device: DeviceItem | undefined = activeDevice ? {
          id: Number(activeDevice.id || 0),
          device_name: activeDevice.device_name || slot.active_cloud?.cloud_name || slot.slot_name,
          device_id: String(activeDevice.id || slot.active_cloud?.id || slot.id),
          ip_address: activeDevice.ip_address || slot.host_ip || '',
          port: activeDevice.port ?? slot.active_cloud?.api_port ?? null,
          status: String(slot.active_cloud?.is_running ? 'online' : (activeDevice.status || slot.last_sync_status || 'offline')).toLowerCase(),
          current_account_name: slot.current_account?.display_name || slot.current_account?.nickname || slot.current_account?.xhs_user_id || '',
          current_task_name: activeDevice.current_task_name || '',
          current_task_status: activeDevice.current_task_status || '',
          proxy_region: activeDevice.proxy_region || '',
        } : undefined;
        const bindingBlocked = bindingBlocksRegister(binding);
        const status = bindingOrderMissing(binding) ? 'proxy_missing' : normalizeRuntimeSlotStatus(slot, device);
        const taskName = activeDevice?.current_task_name || '';
        const taskStatus = activeDevice?.current_task_status || '';
        const runnable = Boolean(slot.enabled !== false && isSlotRunnableStatus(status) && !bindingBlocked);
        const row = {
          index: targetIndex,
          targetIndex,
          slotId: Number(slot.id),
          sourceKey: `${groupKey}:${slot.index_num}:${slot.id}`,
          ...groupMeta,
          groupNumber: fallbackGroupNumber,
          groupKey,
          groupLabel: getSlotDeviceLabel(groupKey, fallbackGroupNumber - 1),
          groupSubtitle: slot.host_ip || binding?.host_ip || binding?.device_ip || '',
          hostIp: binding?.host_ip || binding?.device_ip || slot.host_ip,
          hostApiUrl: binding?.host_api_url || '',
          apiPort: slot.active_cloud?.api_port ?? binding?.api_port ?? null,
          adbPort: slot.active_cloud?.adb_port ?? binding?.adb_port ?? null,
          slotName: slot.slot_name,
          cloudName: slot.active_cloud?.cloud_name || '',
          accountName: slot.current_account?.display_name || slot.current_account?.nickname || slot.current_account?.xhs_user_id || '',
          taskName,
          taskStatus,
          binding,
          device,
          status,
          runnable,
          idle: false,
        };
        return {
          ...row,
          idle: isSlotIdle(row),
        };
      });
      return applyActiveTasks(bindingRows(runtimeRows, false));
    }

    const map = new Map<number, DeviceItem>();
    devices.forEach((device) => {
      const slot = getSlotIndex(device);
      if (!slot) return;
      const current = map.get(slot);
      if (!current || getDeviceScore(device) > getDeviceScore(current)) {
        map.set(slot, device);
      }
    });

    const deviceSlotOptions = [...map.keys()].sort((left, right) => left - right);
    const effectiveSlotOptions = deviceSlotOptions.length
      ? deviceSlotOptions
      : deviceInventoryLoaded
        ? targetSlotOptions
        : [];

    const rows = effectiveSlotOptions.map((index: number) => {
      const device = map.get(index);
      const status = String(device?.status || 'empty').toLowerCase();
      const binding = slotBindingMap.get(index);
      const hostIp = String(device?.ip_address || binding?.host_ip || binding?.device_ip || '').trim();
      const fallbackBinding = hostIp
        ? {
          ...(binding || {}),
          slot: index,
          local_index: binding?.local_index || getLocalSlotIndex(index),
          host_ip: hostIp,
          device_ip: hostIp,
          host_api_url: binding?.host_api_url || `http://${hostIp}:8000`,
        } as SlotBindingItem
        : binding;
      const groupMeta = fallbackBinding ? getSlotGroupMetaFromIndex(index, fallbackBinding) : buildSlotGroupMeta(index);
      return {
        index,
        targetIndex: index,
        sourceKey: `fallback:${index}`,
        ...groupMeta,
        hostIp,
        hostApiUrl: fallbackBinding?.host_api_url || '',
        apiPort: device?.port ?? fallbackBinding?.api_port ?? null,
        adbPort: fallbackBinding?.adb_port ?? null,
        binding: fallbackBinding,
        device,
        status,
        runnable: Boolean(!bindingBlocksRegister(fallbackBinding) && fallbackBinding && isSlotRunnableStatus(status)) || Boolean(device && !bindingBlocksRegister(fallbackBinding) && isSlotRunnableStatus(status)),
        idle: Boolean((fallbackBinding || device) && !bindingBlocksRegister(fallbackBinding) && isSlotRunnableStatus(status) && !slotTaskBusy(device?.current_task_name, device?.current_task_status)),
      };
    });
    return applyActiveTasks(bindingRows(rows));
  }, [activeSlotTaskMap, deviceInventoryLoaded, devices, runtimeSlots, slotBindingMap, slotBindings, targetSlotOptions]);

  const slotGroups = useMemo<SlotGroup[]>(() => {
    const groups = new Map<string, SlotGroup>();
    const hostGroupKeys = [...new Set(slotRows.map((slot) => slot.groupKey))].sort((left, right) => {
      const leftHost = slotRows.find((slot) => slot.groupKey === left)?.hostIp || left;
      const rightHost = slotRows.find((slot) => slot.groupKey === right)?.hostIp || right;
      return String(leftHost).localeCompare(String(rightHost), 'zh-CN');
    });
    const groupNumberByKey = new Map(hostGroupKeys.map((key, index) => [key, index + 1]));
    slotRows.forEach((slot) => {
      const number = groupNumberByKey.get(slot.groupKey) || slot.groupNumber;
      const hostLabel = slot.hostIp ? getSlotDeviceLabel(slot.hostIp, number - 1) : slot.groupLabel || '未识别设备';
      const group = groups.get(slot.groupKey) || {
        key: slot.groupKey,
        number,
        label: hostLabel,
        subtitle: slot.hostIp || slot.groupSubtitle || '',
        hostIp: slot.hostIp || slot.groupSubtitle || '',
        slots: [],
      };
      group.slots.push(slot);
      groups.set(slot.groupKey, group);
    });
    return [...groups.values()]
      .sort((left, right) => left.number - right.number)
      .map((group) => ({
        ...group,
        label: getSlotDeviceLabel(group.key, group.number - 1),
        slots: group.slots.sort((left, right) => left.localIndex - right.localIndex),
        subtitle: [
          `${group.slots.length} 个坑位`,
          formatSlotRange(group.slots),
          `忙碌 ${group.slots.filter((slot) => slot.activeTask && isActiveTaskStatus(slot.activeTask.status)).length}`,
          `空闲 ${group.slots.filter(isSlotIdle).length}`,
        ].join(' · '),
      }));
  }, [slotRows]);

  const getGroupAliasKey = (group: SlotGroup) => getDeviceAliasKey(group.hostIp || group.key);
  const getGroupAlias = (group: SlotGroup) => deviceAliases[getGroupAliasKey(group)] || '';
  const getGroupDisplayLabel = (group: SlotGroup) => {
    const alias = getGroupAlias(group);
    return alias ? `${group.label} · ${alias}` : group.label;
  };
  const startEditDeviceAlias = (group: SlotGroup) => {
    setEditingDeviceAliasKey(getGroupAliasKey(group));
    setDeviceAliasDraft(getGroupAlias(group));
  };
  const commitDeviceAlias = () => {
    const key = editingDeviceAliasKey;
    if (!key) return;
    const label = deviceAliasDraft.trim().slice(0, 24);
    setDeviceAliases((prev) => {
      const next = { ...prev };
      if (label) {
        next[key] = label;
      } else {
        delete next[key];
      }
      saveDeviceAliases(next);
      return next;
    });
    setEditingDeviceAliasKey('');
    setDeviceAliasDraft('');
  };

  useEffect(() => {
    if (autoPickedTargets || !slotGroups.length) return;
    if (!slotTopologyLoaded) return;
    const defaults = bootstrapToOptions(bootstrap).defaultTargetIndexes;
    const timer = window.setTimeout(() => {
      setSelectedTargetIndexes((prev) => {
        if (prev.length) return prev;
        return getRandomIdleTargetIndexes(slotGroups, defaults);
      });
      setAutoPickedTargets(true);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [autoPickedTargets, bootstrap, runtimeSlots.length, slotBindings.length, slotGroups, slotTopologyLoaded]);

  const captchaPayload = () => ({
    captcha_ai_url: String(captchaForm.captcha_ai_url || '').trim(),
    captcha_ai_api_key: String(captchaForm.captcha_ai_api_key || '').trim(),
    captcha_ai_timeout_seconds: toOptionalNumber(captchaForm.captcha_ai_timeout_seconds),
    captcha_ai_prefer: Boolean(captchaForm.captcha_ai_prefer),
    captcha_upstream_base_url: String(captchaForm.captcha_upstream_base_url || '').trim(),
    captcha_upstream_api_key: String(captchaForm.captcha_upstream_api_key || '').trim(),
    captcha_upstream_model: String(captchaForm.captcha_upstream_model || '').trim(),
    captcha_upstream_model_candidates: String(captchaForm.captcha_upstream_model_candidates || '').trim(),
    captcha_upstream_attempts: toOptionalNumber(captchaForm.captcha_upstream_attempts),
  });

  const loadSmsOptions = async (provider: string, currentCountry = form.sms_country) => {
    try {
      const response = await fetchSmsCatalog(provider);
      const items = Array.isArray(response?.data?.items) ? response.data.items : [];
      setSmsCountryOptions(items);
      if (items.length && !items.some((item: any) => item.country === currentCountry)) {
        setForm((prev) => ({ ...prev, sms_country: items[0].country }));
      }
    } catch (error: any) {
      setFeedback({ type: 'error', text: normalizeApiErrorMessage(error, '加载接码国家失败') });
    }
  };

  const handleSmsPlatformChange = async (value: string) => {
    smsSettingsTouchedRef.current = true;
    setForm((prev) => ({ ...prev, sms_platform: value }));
    await loadSmsOptions(value);
  };

  const saveSettings = async () => {
    setSettingsSaving(true);
    setFeedback(null);
    try {
      const [smsResponse, captchaResponse] = await Promise.all([
        updateRegisterSmsSettings({
          sms_country: form.sms_country,
          sms_platform: form.sms_platform,
        }),
        updateCaptchaAiSettings(captchaPayload()),
      ]);
      if (smsResponse?.success && captchaResponse?.success) {
        smsSettingsTouchedRef.current = false;
        setFeedback({ type: 'success', text: '设置已保存' });
        await loadBootstrap();
      } else {
        setFeedback({ type: 'error', text: smsResponse?.message || captchaResponse?.message || '保存设置失败' });
      }
    } catch (error: any) {
      setFeedback({ type: 'error', text: normalizeApiErrorMessage(error, '保存设置失败') });
    } finally {
      setSettingsSaving(false);
    }
  };

  const testSettings = async () => {
    setSettingsTesting(true);
    setFeedback(null);
    try {
      const response = await testCaptchaAi(captchaPayload());
      setFeedback({
        type: response?.success ? 'success' : 'error',
        text: response?.message || (response?.success ? 'AI 验证码连接正常' : 'AI 验证码连接失败'),
      });
    } catch (error: any) {
      setFeedback({ type: 'error', text: normalizeApiErrorMessage(error, 'AI 验证码测试失败') });
    } finally {
      setSettingsTesting(false);
    }
  };

  const refreshSlotPlan = async () => {
    setAutoPickedTargets(false);
    await Promise.all([loadDevices(), loadSlots(true)]);
  };

  const randomPickIdleSlots = () => {
    const selectedGroup = slotGroups.find((group) => group.slots.some((slot) => selectedTargetIndexes.includes(slot.index)));
    setSelectedTargetIndexes(selectedGroup ? getRandomIdleTargetIndexesForGroup(selectedGroup) : getRandomIdleTargetIndexes(slotGroups, []));
    setAutoPickedTargets(true);
  };

  const getAutoGroupIndexes = (group: SlotGroup) => {
    const preferred = group.slots.filter(isPreferredAutoSlot).map((slot) => slot.index);
    if (preferred.length) return preferred;
    return group.slots.filter(isSlotIdle).map((slot) => slot.index);
  };

  const replaceGroupSelection = (group: SlotGroup, indexes: number[]) => {
    const groupIndexes = new Set(group.slots.map((slot) => slot.index));
    const nextIndexes = indexes.length ? indexes : getRandomIdleTargetIndexesForGroup(group);
    setSelectedTargetIndexes((prev) => [
      ...prev.filter((index) => !groupIndexes.has(index)),
      ...nextIndexes,
    ].filter((index, position, list) => list.indexOf(index) === position).sort((a, b) => a - b));
  };

  const toggleSlot = (index: number) => {
    const slot = slotRows.find((item) => item.index === index);
    if (slot && !slot.runnable) {
      setFeedback({ type: 'error', text: `坑位 ${slot.localIndex || index} 当前不可选：${slotUnavailableReason(slot) || getStatusLabel(slot.status)}` });
      return;
    }
    setSelectedTargetIndexes((prev) => {
      if (prev.includes(index)) return prev.filter((item) => item !== index);
      return [...new Set([...prev, index])].sort((a, b) => a - b);
    });
  };

  const lineList = (value: string) => String(value || '')
    .split(/[\n,，]+/)
    .map((item) => item.trim())
    .filter(Boolean);

  const activePublishNotes = useMemo(
    () => publishNotes.filter((note) => publishNoteTouched(note)),
    [publishNotes],
  );

  const readyPublishNotes = useMemo(
    () => activePublishNotes.filter(publishNoteReady),
    [activePublishNotes],
  );

  const updatePublishNote = (id: string, patch: Partial<PublishNoteDraft>) => {
    setPublishNotes((prev) => prev.map((note) => (note.id === id ? { ...note, ...patch } : note)));
  };

  const addPublishNote = (patch: Partial<PublishNoteDraft> = {}) => {
    setPublishNotes((prev) => [...prev, createPublishNoteDraft(patch)]);
  };

  const removePublishNote = (id: string) => {
    setPublishNotes((prev) => {
      const next = prev.filter((note) => note.id !== id);
      return next.length ? next : [createPublishNoteDraft()];
    });
  };

  const duplicatePublishNote = (note: PublishNoteDraft) => {
    addPublishNote({
      title: note.title,
      body: note.body,
      topics: note.topics,
      source: note.source,
      imagePaths: note.imagePaths,
      files: note.files,
    });
  };

  const movePublishNote = (id: string, direction: -1 | 1) => {
    setPublishNotes((prev) => {
      const index = prev.findIndex((note) => note.id === id);
      const nextIndex = index + direction;
      if (index < 0 || nextIndex < 0 || nextIndex >= prev.length) return prev;
      const next = [...prev];
      [next[index], next[nextIndex]] = [next[nextIndex], next[index]];
      return next;
    });
  };

  const buildAccountsPayload = () => {
    const slots = [...selectedTargetIndexes].sort((a, b) => a - b);
    const perSlotCount = clampInteger(form.registerCount, 1, 1000);
    const accountCount = slots.length ? slots.length * perSlotCount : perSlotCount;
    return Array.from({ length: accountCount }, (_, index) => {
      const accountIndex = index + 1;
      const targetIndex = slots.length ? slots[index % slots.length] : undefined;
      const targetSlot = slotRows.find((slot) => slot.index === targetIndex);
      const waveIndex = slots.length ? Math.floor(index / slots.length) + 1 : 1;
      const account: Record<string, any> = {
        plan_key: `account-${accountIndex}`,
        account_index: accountIndex,
        wave_index: waveIndex,
        device_name: targetIndex
          ? `备份坑位 ${targetSlot?.localIndex || targetIndex} · 第 ${waveIndex} 波 · 账号 ${accountIndex}`
          : `自动空闲坑位 · 账号 ${accountIndex}`,
      };
      if (targetIndex) account.target_index = targetIndex;
      if (targetIndex) account.local_target_index = targetSlot?.localIndex || targetIndex;
      if (targetSlot?.hostIp) account.host_ip = targetSlot.hostIp;
      if (targetSlot?.hostApiUrl) account.host_api_url = targetSlot.hostApiUrl;
      return account;
    });
  };

  const buildFreshCloudPayload = () => {
    const fresh = bootstrap?.data?.fresh_cloud || {};
    const targetIndexes = [...selectedTargetIndexes].sort((a, b) => a - b);
    const perSlotCount = clampInteger(form.registerCount, 1, 1000);
    const plannedAccountCount = targetIndexes.length ? targetIndexes.length * perSlotCount : perSlotCount;
    const safeParallel = Math.max(1, Math.min(targetIndexes.length || plannedAccountCount || 1, plannedAccountCount || 1));
    const selectedSlots = slotRows.filter((slot) => targetIndexes.includes(slot.index));
    const selectedHosts = [...new Set(selectedSlots.map((slot) => String(slot.hostIp || '').trim()).filter(Boolean))];
    const selectedHost = selectedHosts[0] || '';
    const isSingleHostSelection = selectedHosts.length === 1;
    const hostApiUrl = selectedHost && isSingleHostSelection
      ? String(selectedSlots.find((slot) => slot.hostIp === selectedHost)?.hostApiUrl || fresh.host_api_url || bootstrap?.data?.host_api_url || '').trim() || `http://${selectedHost}:8000`
      : '';
    const slotIndexMap = Object.fromEntries(selectedSlots.map((slot) => [String(slot.index), slot.localIndex || slot.index]));
    const slotHostMap = Object.fromEntries(selectedSlots.filter((slot) => slot.hostIp).map((slot) => [String(slot.index), slot.hostIp]));
    const slotHostApiUrlMap = Object.fromEntries(selectedSlots.filter((slot) => slot.hostApiUrl).map((slot) => [String(slot.index), slot.hostApiUrl]));
    const slotBindingsPayload = selectedSlots.map((slot) => ({
      ...(slot.binding || {}),
      slot: slot.index,
      local_index: slot.localIndex || slot.index,
      host_ip: slot.hostIp,
      device_ip: slot.hostIp,
      host_api_url: slot.hostApiUrl,
      api_port: slot.apiPort,
      adb_port: slot.adbPort,
      device_name: slot.cloudName || slot.device?.device_name || slot.binding?.device_name,
    }));
    return {
      fresh_cloud_mode: 'existing_backup_slot',
      template_cloud_name: fresh.template_cloud_name || undefined,
      template_backup_file: fresh.template_backup_file || undefined,
      fresh_create_image: fresh.fresh_create_image || undefined,
      fresh_create_dns: fresh.fresh_create_dns || undefined,
      local_model: fresh.local_model || undefined,
      host_ip: selectedHost && isSingleHostSelection ? selectedHost : undefined,
      host_api_url: hostApiUrl || undefined,
      target_indexes: targetIndexes,
      slot_index_map: Object.keys(slotIndexMap).length ? slotIndexMap : undefined,
      slot_host_map: Object.keys(slotHostMap).length ? slotHostMap : undefined,
      slot_host_api_url_map: Object.keys(slotHostApiUrlMap).length ? slotHostApiUrlMap : undefined,
      slot_bindings: slotBindingsPayload.length ? slotBindingsPayload : undefined,
      fresh_cloud_prepare_concurrency: toOptionalNumber(fresh.fresh_cloud_prepare_concurrency) || safeParallel,
      fresh_cloud_import_concurrency: toOptionalNumber(fresh.fresh_cloud_import_concurrency) || safeParallel,
    };
  };

  const buildPublishPlans = async () => {
    if (!form.publishEnabled) return [];

    const notes = activePublishNotes.filter(publishNoteReady);
    const uploadResults = await Promise.all(notes.map(async (note) => {
      if (note.source !== 'upload') return lineList(note.imagePaths);
      const uploadedImages = await Promise.all(
        note.files.map((file) => uploadRegisterAsset(file, 'note-image')),
      );
      return uploadedImages.map((item) => item.absolute_path).filter(Boolean);
    }));

    return notes.map((note, index) => ({
      enabled: true,
      title: note.title.trim(),
      body: note.body.trim(),
      topics: lineList(note.topics),
      images: uploadResults[index] || [],
      fail_pipeline_on_error: true,
    }));
  };

  const applyPublishPlansToAccounts = (accounts: Record<string, any>[], publishPlans: Record<string, any>[]) => {
    if (!form.publishEnabled || !publishPlans.length) return accounts;
    const useOnePerAccount = form.publishAssignmentMode === 'one_each' && publishPlans.length >= accounts.length;
    return accounts.map((account, index) => ({
      ...account,
      publish: publishPlans[useOnePerAccount ? index : index % publishPlans.length],
    }));
  };

  const buildDefaultsPayload = async () => {
    let avatarPath = '';

    if (form.avatarMode === 'specific' && avatarFile) {
      const uploaded = await uploadRegisterAsset(avatarFile, 'profile-avatar');
      avatarPath = uploaded.absolute_path || '';
    }

    const profileEnabled = form.avatarMode === 'random'
      || form.nicknameMode === 'random'
      || Boolean(form.nickname.trim())
      || Boolean(avatarPath);

    const postRegisterProfile = profileEnabled ? {
      enabled: true,
      nickname: form.nicknameMode === 'specific' ? form.nickname.trim() : undefined,
      avatar_path: form.avatarMode === 'specific' ? avatarPath : undefined,
      keyword_text: form.nicknameMode === 'random' || form.avatarMode === 'random' ? STANDARD_PROFILE_KEYWORDS : undefined,
      skip_avatar: form.avatarMode === 'keep',
      skip_nickname: form.nicknameMode === 'keep',
      fail_pipeline_on_error: true,
      timeout_seconds: 200,
      avatar_retry_attempts: 2,
      full_retry_attempts: 1,
    } : undefined;

    const postRegisterNurture = form.nurtureMode === 'none' ? undefined : {
      enabled: true,
      browse_entry_mode: form.nurtureMode === 'random' ? 'home_feed' : 'search',
      browse_only: form.nurtureMode === 'random',
      random_search_keywords: form.nurtureMode === 'random' ? ['家居', '装修', '园林', '生活方式'] : [],
      search_tasks: form.nurtureMode === 'specific'
        ? lineList(form.nurtureKeywords).map((keyword) => ({ keyword }))
        : [],
      duration_minutes: form.nurtureMode === 'random' ? 6 : 8,
      fail_pipeline_on_error: false,
    };

    return {
      post_register_profile: postRegisterProfile,
      post_register_nurture: postRegisterNurture,
      post_register_publish: undefined,
    };
  };

  const submitRegister = async () => {
    setSubmitting(true);
    setUploadingAssets(true);
    setFeedback(null);
    try {
      const blockedSelectedSlots = slotRows.filter((slot) => selectedTargetIndexes.includes(slot.index) && slotUnavailableReason(slot));
      if (blockedSelectedSlots.length) {
        const preview = blockedSelectedSlots
          .slice(0, 3)
          .map((slot) => `${slot.hostIp || '设备'}:${slot.localIndex || slot.index} ${slotUnavailableReason(slot)}`)
          .join('，');
        setFeedback({ type: 'error', text: `已选坑位不可执行：${preview}` });
        return;
      }
      if (form.publishEnabled) {
        if (!activePublishNotes.length) {
          setFeedback({ type: 'error', text: '请先添加至少一篇笔记素材' });
          return;
        }
        const incompleteNoteIndex = activePublishNotes.findIndex((note) => !publishNoteReady(note));
        if (incompleteNoteIndex >= 0) {
          setFeedback({ type: 'error', text: `第 ${incompleteNoteIndex + 1} 篇笔记至少需要一张图片` });
          return;
        }
      }
      const defaults = await buildDefaultsPayload();
      const proxyRegions = form.proxyProvince ? [form.proxyProvince] : [];
      const proxyCities = form.proxyCity ? [form.proxyCity] : [];
      const publishPlans = await buildPublishPlans();
      const accounts = applyPublishPlansToAccounts(buildAccountsPayload(), publishPlans);
      const effectiveConcurrent = Math.max(1, Math.min(selectedTargetIndexes.length || accounts.length || 1, accounts.length || 1));
      const payload = {
        workflow_mode: 'fresh_cloud',
        device_ids: [],
        sms_country: form.sms_country,
        sms_platform: form.sms_platform,
        concurrent: effectiveConcurrent,
        non_interactive: true,
        proxy_target_region: proxyRegions,
        proxy_target_city: proxyCities,
        proxy_region_match_source: proxyRegions.length ? 'provider_preferred' : undefined,
        proxy_prefer_city_match: Boolean(form.proxyCity),
        proxy_city_fallback_to_region: true,
        require_proxy_region_match: proxyRegions.length ? true : undefined,
        benfuip_change_cityid: selectedCityOption?.cityid || undefined,
        captcha_solver: 'jshook',
        ...captchaPayload(),
        fresh_cloud: buildFreshCloudPayload(),
        defaults,
        accounts,
      };

      const response = await createRegisterBatch(payload);
      if (response?.success) {
        setFeedback({ type: 'success', text: '备份注册批次已创建' });
        await loadTasks();
        if (response.data?.batch_id) {
          await openTask(response.data.batch_id);
        }
      } else {
        setFeedback({ type: 'error', text: response?.message || '创建任务失败' });
      }
    } catch (error: any) {
      setFeedback({ type: 'error', text: normalizeApiErrorMessage(error, '启动备份注册失败') });
    } finally {
      setSubmitting(false);
      setUploadingAssets(false);
    }
  };

  const cancelRegisterBatch = async (batchId?: string, event?: React.MouseEvent) => {
    event?.stopPropagation();
    const targetBatchId = String(batchId || '').trim();
    if (!targetBatchId || cancellingBatchId) return;
    const confirmed = window.confirm(`确认取消正在执行的注册任务？\n${targetBatchId}`);
    if (!confirmed) return;
    setCancellingBatchId(targetBatchId);
    setFeedback(null);
    try {
      const response = await pauseRegisterBatch(targetBatchId);
      if (!response?.success) {
        throw new Error(response?.message || '取消任务失败');
      }
      setFeedback({ type: 'success', text: '已发送取消指令，正在收尾' });
      await loadTasks();
      await openTask(targetBatchId);
    } catch (error: any) {
      setFeedback({ type: 'error', text: normalizeApiErrorMessage(error, '取消任务失败') });
    } finally {
      setCancellingBatchId('');
    }
  };

  const perSlotRegisterCount = clampInteger(form.registerCount, 1, 1000);
  const selectedSlotCount = selectedTargetIndexes.length;
  const plannedAccountCount = selectedSlotCount ? selectedSlotCount * perSlotRegisterCount : perSlotRegisterCount;
  const plannedWaveCount = selectedSlotCount ? perSlotRegisterCount : 1;
  const publishNoteSummary = form.publishEnabled
    ? readyPublishNotes.length
      ? `${readyPublishNotes.length} 篇素材 · ${readyPublishNotes.length >= plannedAccountCount ? '每号可不重复' : `少于账号数，${form.publishAssignmentMode === 'one_each' ? '会按顺序循环补齐' : '会循环复用'}`}`
      : '待添加笔记素材'
    : '未启用发笔记';
  const effectiveConcurrent = Math.max(1, Math.min(selectedSlotCount || plannedAccountCount || 1, plannedAccountCount || 1));
  const currentStatus = String(currentTask?.status || '').toLowerCase();
  const currentProgress = Math.round(Number(currentTask?.progress_percentage || 0));
  const canCancelCurrentTask = Boolean(currentTask?.batch_id && isActiveTaskStatus(currentStatus));
  const activeSlots = slotRows.filter((slot) => selectedTargetIndexes.includes(slot.index));
  const selectedSummary = activeSlots.length
    ? activeSlots
      .slice()
      .sort((left, right) => {
        const hostCompare = String(left.hostIp || '').localeCompare(String(right.hostIp || ''), 'zh-CN');
        if (hostCompare !== 0) return hostCompare;
        return left.localIndex - right.localIndex;
      })
      .map((slot) => `${slot.hostIp || '设备'}:${slot.localIndex}`)
      .join(' / ')
    : selectedTargetIndexes.length
      ? `${selectedTargetIndexes.length} 个坑位`
    : '未选';
  const selectedHostCount = new Set(activeSlots.map((slot) => slot.groupKey)).size;
  const runnableSelectedCount = activeSlots.filter((slot) => slot.runnable).length;
  const warningSelectedCount = activeSlots.filter((slot) => slotWarningReason(slot) && !slotUnavailableReason(slot)).length;
  const blockedSelectedCount = activeSlots.filter(slotUnavailableReason).length;
  const idleSlotCount = slotRows.filter(isSlotIdle).length;
  const preferredIdleSlotCount = slotRows.filter(isPreferredAutoSlot).length;
  const activeRegisterSlotCount = slotRows.filter((slot) => slot.activeTask && isActiveTaskStatus(slot.activeTask.status)).length;
  const busySlotCount = slotRows.filter((slot) => !isSlotIdle(slot) && slot.runnable).length;
  const noticeSlotCount = slotRows.filter((slot) => slotWarningReason(slot) && !slotUnavailableReason(slot)).length;
  const blockedSlotCount = slotRows.filter(slotUnavailableReason).length;
  const canSubmit = perSlotRegisterCount > 0 && (selectedSlotCount > 0 || idleSlotCount > 0);
  const emptySlotCount = slotRows.filter((slot) => !slot.device && !slot.cloudName).length;
  const currentProgressSafe = Math.min(Math.max(currentProgress, 0), 100);
  const currentTaskStartedAt = currentTask?.started_at || currentTask?.created_at;
  const currentTaskEndedAt = currentTask?.completed_at || (!isActiveTaskStatus(currentStatus) ? currentTask?.updated_at : undefined);
  const currentTaskElapsed = getElapsedLabel(currentTaskStartedAt, currentTaskEndedAt, currentStatus);
  const currentTaskCompletedLabel = currentTask?.completed_at
    ? formatTime(currentTask.completed_at)
    : isActiveTaskStatus(currentStatus) && currentTaskStartedAt
      ? '进行中'
      : '--';
  const freshConfig = bootstrap?.data?.fresh_cloud || {};
  const freshModeLabel = getFreshCloudModeLabel(freshConfig.fresh_cloud_mode);
  const backupFileName = getFileName(freshConfig.template_backup_file);
  const currentModeSummary = normalizeFreshCloudMode(freshConfig.fresh_cloud_mode) === 'existing_backup_slot'
    ? freshModeLabel
    : backupFileName
      ? `${freshModeLabel} · ${backupFileName}`
      : freshModeLabel;
  const automationSummary = [
    currentModeSummary,
    form.avatarMode === 'random' ? '随机头像' : form.avatarMode === 'specific' ? '指定头像' : '保留头像',
    form.nicknameMode === 'random' ? '随机名称' : form.nicknameMode === 'specific' ? '指定名称' : '保留名称',
    form.nurtureMode === 'none' ? '不养号' : form.nurtureMode === 'random' ? '随机养号' : '指定养号',
    form.publishEnabled ? publishNoteSummary : '不发笔记',
  ];
  const locationSummary = form.proxyProvince ? `${form.proxyProvince}${form.proxyCity ? ` · ${form.proxyCity}` : ' · 随机城市'}` : '随机地区';
  const riskSummary = blockedSelectedCount
    ? `${blockedSelectedCount} 个已选坑位缺宿主/端口或订单冲突`
    : warningSelectedCount
      ? `${warningSelectedCount} 个已选坑位需注意，仍可启动`
    : selectedSlotCount
      ? activeSlots.some((slot) => !slot.idle)
        ? '所选坑位可执行，含非空闲'
        : '所选坑位空闲可执行'
      : preferredIdleSlotCount
        ? `未选坑位时优先自动挑 ${Math.min(plannedAccountCount, preferredIdleSlotCount)} 个完整空闲坑位`
        : idleSlotCount
          ? `未选坑位时自动挑 ${Math.min(plannedAccountCount, idleSlotCount)} 个可执行坑位`
        : '暂无空闲坑位可自动选择';
  const latestDeviceDetails = currentTaskDetails.slice(0, 6);
  const currentFailureText = currentTaskDetails
    .map(getTaskDetailMessage)
    .find((message, index) => String(currentTaskDetails[index]?.status || '').toLowerCase() === 'failed' && message && message !== '--');
  const latestTasks = recentTasks.slice(0, 4);
  const activeDeviceGroupCount = slotGroups.filter((group) => group.slots.some((slot) => selectedTargetIndexes.includes(slot.index))).length;
  const deviceGroupCount = slotGroups.length;
  const selectedGroupSummary = activeDeviceGroupCount ? `${activeDeviceGroupCount}/${deviceGroupCount} 个 IP` : '未选 IP';
  const multiHostWarning = selectedHostCount > 1 ? '已按设备分别绑定宿主' : '';
  const todayDateKey = getLocalDateKey();
  const todayRegisterSuccessCount = recentTasks
    .filter((task) => taskHappenedOnLocalDate(task, todayDateKey))
    .reduce((sum, task) => sum + Number(task.success_count || 0), 0);

  return (
    <div className="relative h-full min-h-0 overflow-hidden text-slate-900">
      {feedback && (
        <div className={cn(
          'absolute left-1/2 top-2 z-30 -translate-x-1/2 rounded-xl border px-4 py-2 text-sm font-semibold shadow-lg',
          feedback.type === 'success'
            ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
            : 'border-rose-200 bg-rose-50 text-rose-700',
        )}>
          {feedback.text}
        </div>
      )}

      <div className="flex h-full min-h-0 flex-col gap-3">
        <header className="shrink-0 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="grid gap-3 px-4 py-3 xl:grid-cols-[minmax(0,1fr)_auto] xl:items-center">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-blue-100 bg-blue-50 px-2 py-0.5 text-[10px] font-black text-blue-700">
                  <ShieldCheck className="h-3 w-3" />
                  {freshModeLabel}
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-bold text-slate-500">
                  <RadioTower className="h-3 w-3" />
                  多设备调度
                </span>
                <button
                  onClick={() => setSettingsOpen(true)}
                  className="inline-flex h-6 items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2 text-[10px] font-black text-slate-600 transition hover:border-blue-200 hover:text-blue-700"
                >
                  <Settings2 className="h-3 w-3" />
                  设置
                </button>
              </div>
              <h1 className="mt-1.5 text-xl font-black tracking-tight text-slate-950">注册作战台</h1>
              <p className="mt-0.5 text-xs font-semibold text-slate-500">
                {selectedGroupSummary} · {selectedSlotCount ? `${selectedSlotCount} 个坑位` : '自动选坑位'} · 每坑 {perSlotRegisterCount} · 共 {plannedAccountCount} 个账号
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:w-[500px]">
              <HeaderMetric icon={Smartphone} label="可选 IP" value={deviceGroupCount} hint={`已选 ${activeDeviceGroupCount} 个`} />
              <HeaderMetric icon={Cpu} label="已选坑位" value={selectedSlotCount} hint={`空闲 ${idleSlotCount} · 忙碌 ${activeRegisterSlotCount}`} />
              <HeaderMetric icon={UserPlus} label="今日注册" value={todayRegisterSuccessCount} hint={`本次计划 ${plannedAccountCount}`} />
              <HeaderMetric icon={Clock} label="可启动" value={runnableSelectedCount} hint={riskSummary} tone={(blockedSelectedCount || warningSelectedCount) ? 'warning' : 'success'} />
            </div>
          </div>
        </header>

        <main className="grid min-h-0 flex-1 auto-rows-max items-start gap-4 overflow-auto pr-1 custom-scrollbar xl:grid-cols-[minmax(360px,0.86fr)_minmax(430px,1fr)_minmax(360px,0.88fr)] xl:grid-rows-[minmax(0,1fr)] xl:items-stretch xl:overflow-hidden xl:pr-0">
          <section className="flex min-h-0 flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
            <PanelHead
              icon={SlidersHorizontal}
              title="启动计划"
              subtitle={`每坑 ${perSlotRegisterCount} · 共 ${plannedAccountCount} 个账号 · ${plannedWaveCount || 0} 波 · ${locationSummary}`}
              action={bootstrapLoading ? <LoaderCircle className="h-4 w-4 animate-spin text-slate-400" /> : null}
            />

            <div className="min-h-0 flex-1 space-y-3 overflow-auto p-4 custom-scrollbar">
              <div className="grid grid-cols-[1fr_auto] gap-3 rounded-2xl border border-blue-100 bg-blue-50 p-3">
                <div className="min-w-0">
                  <div className="text-[11px] font-black text-blue-700">本次启动</div>
                  <div className="mt-1 flex flex-wrap items-end gap-x-2 gap-y-1">
                    <span className="text-3xl font-black leading-none text-slate-950">{plannedAccountCount}</span>
                    <span className="pb-1 text-sm font-black text-slate-700">个账号</span>
                    <span className="pb-1 text-xs font-bold text-blue-700">每坑 {perSlotRegisterCount}</span>
                    <span className="pb-1 text-xs font-bold text-blue-700">{selectedGroupSummary}</span>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    <PlanChip label={`${plannedWaveCount || 0} 波`} />
                    <PlanChip label={`并发 ${effectiveConcurrent}`} />
                    <PlanChip label={selectedSlotCount ? `坑位 ${selectedSummary}` : '自动选空闲坑位'} />
                    <PlanChip label={locationSummary} />
                  </div>
                </div>
                <button
                  onClick={submitRegister}
                  disabled={!canSubmit || submitting || uploadingAssets}
                  className="inline-flex h-12 shrink-0 items-center justify-center gap-2 self-end rounded-2xl bg-blue-600 px-5 text-sm font-black text-white shadow-[0_12px_30px_rgba(37,99,235,0.24)] transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:shadow-none"
                >
                  {submitting || uploadingAssets ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4 fill-current" />}
                  开始
                </button>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <ConfigBlock title="每坑注册数量" icon={UserPlus}>
                  <div className="grid grid-cols-[32px_minmax(0,1fr)_32px] items-center gap-2">
                    <IconButton
                      title="减少"
                      onClick={() => setForm((prev) => ({ ...prev, registerCount: clampInteger(Number(prev.registerCount) - 1, 1, 1000) }))}
                    >
                      <Minus className="h-4 w-4" />
                    </IconButton>
                    <input
                      type="number"
                      min={1}
                      max={1000}
                      value={form.registerCount}
                      onChange={(e) => setForm((prev) => ({ ...prev, registerCount: clampInteger(e.target.value, 1, 1000) }))}
                      className={cn(compactInputClass, 'h-11 text-center text-lg font-black')}
                    />
                    <IconButton
                      title="增加"
                      onClick={() => setForm((prev) => ({ ...prev, registerCount: clampInteger(Number(prev.registerCount) + 1, 1, 1000) }))}
                    >
                      <Plus className="h-4 w-4" />
                    </IconButton>
                  </div>
                  <div className="mt-2 grid grid-cols-4 gap-1">
                    {[1, 2, 5, 10].map((count) => (
                      <button
                        key={count}
                        type="button"
                        onClick={() => setForm((prev) => ({ ...prev, registerCount: count }))}
                        className={cn(
                          'h-8 rounded-xl border px-2 text-[11px] font-black transition',
                          perSlotRegisterCount === count
                            ? 'border-blue-300 bg-blue-50 text-blue-700'
                            : 'border-slate-200 bg-white text-slate-500 hover:border-blue-200',
                        )}
                      >
                        {count}
                      </button>
                    ))}
                  </div>
                  <div className="mt-2 text-[11px] font-bold text-slate-500">
                    {selectedSlotCount
                      ? `已选 ${selectedSlotCount} 坑，每坑 ${perSlotRegisterCount} 个，共 ${plannedAccountCount} 个，预计 ${plannedWaveCount || 0} 波`
                      : `未选坑位时自动挑空闲坑位，共 ${plannedAccountCount} 个账号`}
                  </div>
                </ConfigBlock>

                <ConfigBlock title="代理地区" icon={MapPin}>
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={form.proxyProvince}
                      onChange={(e) => setForm((prev) => ({ ...prev, proxyProvince: e.target.value, proxyCity: '' }))}
                      className={cn(compactInputClass, 'h-10')}
                    >
                      <option value="">随机</option>
                      {provinceOptions.map((item: any) => (
                        <option key={item.value} value={item.value}>{item.label || item.value}</option>
                      ))}
                    </select>
                    <select
                      value={form.proxyCity}
                      onChange={(e) => setForm((prev) => ({ ...prev, proxyCity: e.target.value }))}
                      className={cn(compactInputClass, 'h-10')}
                    >
                      <option value="">随机</option>
                      {cityOptions.map((item: any) => (
                        <option key={`${item.value}-${item.cityid || ''}`} value={item.value}>{item.label || item.value}</option>
                      ))}
                    </select>
                  </div>
                  <div className="mt-2 truncate text-[11px] font-bold text-slate-500">{locationSummary}</div>
                </ConfigBlock>
              </div>

              <ConfigBlock title="注册后动作" icon={Layers3}>
                <div className="grid gap-2">
                  <ActionChoiceGrid
                    value={form.nurtureMode}
                    onChange={(value) => setForm((prev) => ({ ...prev, nurtureMode: value }))}
                    options={[
                      { value: 'none', title: '只注册', description: '注册后停止' },
                      { value: 'random', title: '养号', description: '浏览推荐流' },
                      { value: 'specific', title: '指定养号', description: '按关键词搜索' },
                    ]}
                  />
                  <ActionChoiceGrid
                    value={form.publishEnabled ? 'yes' : 'no'}
                    onChange={(value) => setForm((prev) => ({ ...prev, publishEnabled: value === 'yes' }))}
                    options={[
                      { value: 'no', title: '不发笔记', description: '只保留账号' },
                      { value: 'yes', title: '注册后发笔记', description: '按素材队列分配' },
                    ]}
                  />
                </div>
                {form.nurtureMode !== 'none' && (
                  <div className="mt-2 rounded-2xl border border-emerald-100 bg-emerald-50 p-2">
                    <div className="mb-1 text-[11px] font-black text-emerald-700">
                      {form.nurtureMode === 'random' ? '随机养号：主页浏览约 6 分钟' : '指定养号关键词'}
                    </div>
                    {form.nurtureMode === 'specific' ? (
                      <textarea
                        value={form.nurtureKeywords}
                        onChange={(e) => setForm((prev) => ({ ...prev, nurtureKeywords: e.target.value }))}
                        placeholder="搜索词，一行一个"
                        className={cn(textareaClass, 'h-14 bg-white')}
                      />
                    ) : (
                      <div className="text-[11px] font-semibold text-emerald-700">会随机浏览家居、装修、园林、生活方式内容。</div>
                    )}
                  </div>
                )}
                {form.publishEnabled && (
                  <div className="mt-2 space-y-2 rounded-2xl border border-blue-100 bg-blue-50 p-2">
                    <div className="grid gap-2 xl:grid-cols-[minmax(0,1fr)_170px] xl:items-center">
                      <div className="min-w-0 rounded-xl border border-blue-100 bg-white px-3 py-2">
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0 truncate text-[11px] font-black text-blue-700">笔记素材队列</div>
                          <span className="shrink-0 text-[10px] font-black text-slate-400">
                            {readyPublishNotes.length}/{publishNotes.length} 可用
                          </span>
                        </div>
                        <div className="mt-0.5 truncate text-[10px] font-semibold text-slate-500">{publishNoteSummary}</div>
                      </div>
                      <Segmented
                        value={form.publishAssignmentMode}
                        options={[
                          { value: 'cycle', label: '循环分配' },
                          { value: 'one_each', label: '一号一篇' },
                        ]}
                        onChange={(value) => setForm((prev) => ({ ...prev, publishAssignmentMode: value }))}
                      />
                    </div>

                    <div className="max-h-[420px] space-y-2 overflow-auto pr-1 custom-scrollbar">
                      {publishNotes.map((note, index) => {
                        const imageCount = getPublishNoteImageCount(note);
                        const ready = publishNoteReady(note);
                        return (
                          <div key={note.id} className={cn(
                            'rounded-2xl border bg-white p-2',
                            ready || !publishNoteTouched(note) ? 'border-blue-100' : 'border-amber-200',
                          )}>
                            <div className="mb-2 flex items-center justify-between gap-2">
                              <div className="flex min-w-0 items-center gap-2">
                                <span className={cn(
                                  'grid h-6 w-6 shrink-0 place-items-center rounded-lg text-[11px] font-black',
                                  ready ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-500',
                                )}>
                                  {index + 1}
                                </span>
                                <div className="min-w-0">
                                  <div className="truncate text-[11px] font-black text-slate-800">
                                    {note.title.trim() || `笔记 ${index + 1}`}
                                  </div>
                                  <div className={cn('truncate text-[10px] font-semibold', ready ? 'text-slate-400' : 'text-amber-600')}>
                                    {imageCount ? `${imageCount} 张图片` : '待添加图片'}
                                  </div>
                                </div>
                              </div>
                              <div className="flex shrink-0 items-center gap-1">
                                <IconButton title="上移" onClick={() => movePublishNote(note.id, -1)}>
                                  <ArrowUp className="h-3.5 w-3.5" />
                                </IconButton>
                                <IconButton title="下移" onClick={() => movePublishNote(note.id, 1)}>
                                  <ArrowDown className="h-3.5 w-3.5" />
                                </IconButton>
                                <IconButton title="复制" onClick={() => duplicatePublishNote(note)}>
                                  <Copy className="h-3.5 w-3.5" />
                                </IconButton>
                                <IconButton title="删除" onClick={() => removePublishNote(note.id)}>
                                  <X className="h-3.5 w-3.5" />
                                </IconButton>
                              </div>
                            </div>

                            <div className="grid gap-2 xl:grid-cols-[0.9fr_1.1fr]">
                              <Segmented
                                value={note.source}
                                options={[
                                  { value: 'upload', label: '上传图片' },
                                  { value: 'existing', label: '图片路径' },
                                ]}
                                onChange={(value) => updatePublishNote(note.id, { source: value as PublishNoteDraft['source'] })}
                              />
                              <input
                                value={note.title}
                                onChange={(e) => updatePublishNote(note.id, { title: e.target.value })}
                                placeholder="标题"
                                className={compactInputClass}
                              />
                            </div>
                            <textarea
                              value={note.body}
                              onChange={(e) => updatePublishNote(note.id, { body: e.target.value })}
                              placeholder="正文"
                              className={cn(textareaClass, 'mt-2 h-14')}
                            />
                            <input
                              value={note.topics}
                              onChange={(e) => updatePublishNote(note.id, { topics: e.target.value })}
                              placeholder="话题，逗号分隔"
                              className={cn(compactInputClass, 'mt-2')}
                            />
                            {note.source === 'existing' ? (
                              <input
                                value={note.imagePaths}
                                onChange={(e) => updatePublishNote(note.id, { imagePaths: e.target.value })}
                                placeholder="图片路径，逗号分隔"
                                className={cn(compactInputClass, 'mt-2')}
                              />
                            ) : (
                              <label className="mt-2 flex h-9 cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-blue-200 bg-blue-50 px-2 text-xs font-bold text-blue-700">
                                <NotebookPen className="h-4 w-4" />
                                <span className="truncate">{note.files.length ? `${note.files.length} 张图片` : '上传本篇图片'}</span>
                                <input
                                  type="file"
                                  accept="image/*"
                                  multiple
                                  className="hidden"
                                  onChange={(e) => updatePublishNote(note.id, { files: Array.from(e.target.files || []) })}
                                />
                              </label>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    <button
                      type="button"
                      onClick={() => addPublishNote()}
                      className="inline-flex h-9 w-full items-center justify-center gap-2 rounded-xl border border-blue-200 bg-white px-3 text-xs font-black text-blue-700 transition hover:bg-blue-50"
                    >
                      <Plus className="h-4 w-4" />
                      添加一篇笔记
                    </button>
                  </div>
                )}
              </ConfigBlock>

              <div className="grid gap-3 sm:grid-cols-2">
                <ConfigBlock title="头像" icon={ImagePlus}>
                  <Segmented
                    value={form.avatarMode}
                    options={[
                      { value: 'random', label: '随机' },
                      { value: 'specific', label: '指定' },
                    ]}
                    onChange={(value) => setForm((prev) => ({ ...prev, avatarMode: value }))}
                  />
                  {form.avatarMode === 'specific' && (
                    <label className="mt-2 flex h-9 cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-blue-200 bg-blue-50 px-2 text-xs font-bold text-blue-700">
                      <ImagePlus className="h-4 w-4" />
                      <span className="truncate">{avatarFile ? avatarFile.name : '上传头像'}</span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => setAvatarFile(e.target.files?.[0] || null)}
                      />
                    </label>
                  )}
                </ConfigBlock>

                <ConfigBlock title="名称" icon={Sparkles}>
                  <Segmented
                    value={form.nicknameMode}
                    options={[
                      { value: 'random', label: '随机' },
                      { value: 'specific', label: '指定' },
                    ]}
                    onChange={(value) => setForm((prev) => ({ ...prev, nicknameMode: value }))}
                  />
                  {form.nicknameMode === 'specific' && (
                    <input
                      value={form.nickname}
                      onChange={(e) => setForm((prev) => ({ ...prev, nickname: e.target.value }))}
                      placeholder="输入指定名称"
                      className={cn(compactInputClass, 'mt-2 h-9')}
                    />
                  )}
                </ConfigBlock>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3">
                <div className="mb-2 text-[11px] font-black text-slate-500">当前链路</div>
                <div className="flex flex-wrap gap-1.5">
                  {automationSummary.map((item) => (
                    <span key={item} className="min-w-0">
                      <PlanChip label={item} muted />
                    </span>
                  ))}
                </div>
                <button
                  onClick={() => setSettingsOpen(true)}
                  className="mt-3 inline-flex h-9 w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-sm font-bold text-slate-700 transition hover:border-blue-200 hover:text-blue-600"
                >
                  <Settings2 className="h-4 w-4" />
                  接码与 AI 验证码设置
                </button>
              </div>
            </div>
          </section>

          <section className="flex min-h-0 flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
            <PanelHead
              icon={Smartphone}
              title="IP 与坑位"
              subtitle={`${deviceGroupCount} 个 IP · ${slotRows.length} 个坑位 · 空闲 ${idleSlotCount} · 忙碌 ${activeRegisterSlotCount} · 提示 ${noticeSlotCount} · 受限 ${blockedSlotCount}`}
              action={(
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={randomPickIdleSlots}
                    className="h-8 rounded-xl border border-slate-200 px-2.5 text-[11px] font-bold text-slate-600 transition hover:bg-slate-50"
                  >
                    随机空闲坑位
                  </button>
                  <button
                    onClick={() => setSlotsHidden((value) => !value)}
                    className="inline-flex h-8 items-center gap-1 rounded-xl border border-slate-200 px-2.5 text-[11px] font-bold text-slate-600 transition hover:bg-slate-50"
                  >
                    {slotsHidden ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                    {slotsHidden ? '显示坑位' : '隐藏坑位'}
                  </button>
                  <button
                    onClick={() => setSelectedTargetIndexes([])}
                    className="h-8 rounded-xl border border-slate-200 px-2.5 text-[11px] font-bold text-slate-600 transition hover:bg-slate-50"
                  >
                    清空
                  </button>
                  <button
                    onClick={refreshSlotPlan}
                    className="flex h-8 w-8 items-center justify-center rounded-xl border border-slate-200 text-slate-500 transition hover:bg-slate-50"
                    title="刷新坑位"
                  >
                    <RefreshCw className={cn('h-4 w-4', (deviceLoading || slotLoading) && 'animate-spin')} />
                  </button>
                </div>
              )}
            />

            <div className="min-h-0 flex-1 space-y-2 overflow-auto p-3 custom-scrollbar">
              <div className={cn(
                'flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs',
                blockedSelectedCount || warningSelectedCount
                  ? 'border-amber-200 bg-amber-50 text-amber-800'
                  : 'border-emerald-200 bg-emerald-50 text-emerald-800',
              )}>
                {blockedSelectedCount || warningSelectedCount ? <AlertCircle className="h-3.5 w-3.5 shrink-0" /> : <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />}
                <div className="min-w-0 truncate font-black">{riskSummary}</div>
                <div className="ml-auto shrink-0 text-[11px] font-semibold opacity-80">
                  已选 {selectedSlotCount} · IP {activeDeviceGroupCount || 0} · 可执行 {runnableSelectedCount} · 空闲 {idleSlotCount}{multiHostWarning ? ` · ${multiHostWarning}` : ''}
                </div>
              </div>

              <div className="grid grid-cols-3 gap-1">
                {slotGroups.map((group) => {
                  const selectedInGroup = group.slots.filter((slot) => selectedTargetIndexes.includes(slot.index)).length;
                  const idleInGroup = group.slots.filter(isSlotIdle).length;
                  const noticeInGroup = group.slots.filter((slot) => slotWarningReason(slot) && !slotUnavailableReason(slot)).length;
                  const alias = getGroupAlias(group);
                  return (
                    <button
                      key={`summary-${group.key}`}
                      type="button"
                      onClick={() => {
                        const groupIndexes = getAutoGroupIndexes(group);
                        replaceGroupSelection(group, groupIndexes.sort((a, b) => a - b));
                      }}
                      className={cn(
                        'rounded-lg border px-2 py-1.5 text-left transition hover:border-blue-200 hover:bg-blue-50/50',
                        selectedInGroup ? 'border-blue-200 bg-blue-50/70' : 'border-slate-200 bg-white',
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="min-w-0 truncate text-[11px] font-black text-slate-950">{getGroupDisplayLabel(group)}</span>
                        <span className={cn('shrink-0 text-[10px] font-black', idleInGroup ? 'text-emerald-700' : 'text-slate-400')}>
                          {idleInGroup} 空
                        </span>
                      </div>
                      <div className="mt-0.5 truncate text-[10px] font-black text-slate-400">
                        {alias || group.hostIp || '未备注'}
                      </div>
                      <div className="mt-0.5 truncate text-[10px] font-semibold text-slate-500">{group.slots.length} 坑 · 提示 {noticeInGroup} · 已选 {selectedInGroup}</div>
                    </button>
                  );
                })}
              </div>

              {!slotsHidden && (
                <div className="space-y-2 overflow-visible">
                  {slotGroups.map((group) => {
                  const selectedInGroup = group.slots.filter((slot) => selectedTargetIndexes.includes(slot.index)).length;
                  const aliasKey = getGroupAliasKey(group);
                  const alias = getGroupAlias(group);
                  const editingAlias = editingDeviceAliasKey === aliasKey;
                  return (
                    <section key={group.key} className="rounded-lg border border-slate-200 bg-white p-2">
                      <div className="mb-1.5 grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <div className="text-xs font-black text-slate-950">{getGroupDisplayLabel(group)}</div>
                            <button
                              type="button"
                              onClick={() => startEditDeviceAlias(group)}
                              className="grid h-5 w-5 place-items-center rounded-md border border-slate-200 bg-white text-slate-400 transition hover:border-blue-200 hover:text-blue-700"
                              title="编辑设备备注"
                            >
                              <Pencil className="h-3 w-3" />
                            </button>
                            {alias && (
                              <span className="rounded-md border border-blue-100 bg-blue-50 px-1.5 py-0.5 text-[10px] font-black text-blue-700">
                                {alias}
                              </span>
                            )}
                            {group.hostIp && (
                              <span className="rounded-md border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-black text-slate-500">
                                IP {group.hostIp}
                              </span>
                            )}
                          </div>
                          <div className="mt-0.5 truncate text-[10px] font-semibold text-slate-500">
                            {group.slots.length} 坑 · {formatSlotRange(group.slots)} · 忙碌 {group.slots.filter((slot) => !isSlotIdle(slot) && slot.runnable).length} · 空闲 {group.slots.filter(isSlotIdle).length} · 提示 {group.slots.filter((slot) => slotWarningReason(slot) && !slotUnavailableReason(slot)).length} · 已选 {selectedInGroup}
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              const groupIndexes = getAutoGroupIndexes(group);
                              replaceGroupSelection(group, groupIndexes.sort((a, b) => a - b));
                            }}
                            className="h-7 rounded-lg border border-slate-200 bg-white px-2 text-[11px] font-bold text-slate-600 transition hover:border-blue-200 hover:text-blue-700"
                          >
                            选空闲
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const groupIndexes = new Set(group.slots.map((slot) => slot.index));
                              setSelectedTargetIndexes((prev) => prev.filter((index) => !groupIndexes.has(index)));
                            }}
                            className="h-7 rounded-lg border border-slate-200 bg-white px-2 text-[11px] font-bold text-slate-600 transition hover:bg-white"
                          >
                            清空
                          </button>
                        </div>
                      </div>
                      {editingAlias && (
                        <div className="mb-2 flex items-center gap-2 rounded-lg border border-blue-100 bg-white p-1.5">
                          <input
                            value={deviceAliasDraft}
                            onChange={(e) => setDeviceAliasDraft(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') commitDeviceAlias();
                              if (e.key === 'Escape') {
                                setEditingDeviceAliasKey('');
                                setDeviceAliasDraft('');
                              }
                            }}
                            placeholder="例如：左边手机 / 新设备 / 客厅主机"
                            className={cn(compactInputClass, 'h-8')}
                            autoFocus
                          />
                          <button
                            type="button"
                            onClick={commitDeviceAlias}
                            className="h-8 shrink-0 rounded-lg bg-blue-600 px-3 text-[11px] font-black text-white transition hover:bg-blue-700"
                          >
                            保存
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingDeviceAliasKey('');
                              setDeviceAliasDraft('');
                            }}
                            className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-slate-200 text-slate-500 transition hover:bg-slate-50"
                            title="取消"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}
                      <div className="grid grid-cols-5 gap-1 xl:grid-cols-6 2xl:grid-cols-7">
                        {group.slots.map((slot) => (
                          <SlotButton
                            key={slot.sourceKey}
                            slot={slot}
                            deviceLabel={getGroupDisplayLabel(group)}
                            active={selectedTargetIndexes.includes(slot.index)}
                            onClick={() => toggleSlot(slot.index)}
                          />
                        ))}
                      </div>
                    </section>
                  );
                  })}
                </div>
              )}

              <div className="grid grid-cols-4 gap-2">
                <CompactStat label="IP" value={deviceGroupCount} />
                <CompactStat label="提示" value={noticeSlotCount} tone={noticeSlotCount ? 'warning' : 'neutral'} />
                <CompactStat label="忙碌" value={busySlotCount} tone="warning" />
                <CompactStat label="空闲" value={idleSlotCount} />
              </div>
            </div>
          </section>

          <section className="flex min-h-0 flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
            <PanelHead
              icon={RadioTower}
              title="执行状态"
              subtitle={currentTask?.batch_id || '暂无当前批次'}
              action={(
                <button
                  onClick={loadTasks}
                  className="flex h-8 w-8 items-center justify-center rounded-xl border border-slate-200 text-slate-500 transition hover:bg-slate-50"
                  title="刷新批次"
                >
                  <RefreshCw className={cn('h-4 w-4', taskLoading && 'animate-spin')} />
                </button>
              )}
            />

            <div className="min-h-0 flex-1 space-y-4 overflow-auto p-4 custom-scrollbar">
              <div className="rounded-3xl border border-slate-200 bg-slate-50 p-4">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className={cn(
                      'inline-flex shrink-0 rounded-full border px-3 py-1 text-xs font-black',
                      statusToneMap[currentStatus] || statusToneMap.empty,
                    )}>
                      {getStatusLabel(currentStatus)}
                    </span>
                    {canCancelCurrentTask && (
                      <button
                        type="button"
                        onClick={(event) => cancelRegisterBatch(currentTask.batch_id, event)}
                        disabled={cancellingBatchId === currentTask.batch_id}
                        className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full border border-rose-200 bg-white px-2.5 text-[11px] font-black text-rose-600 transition hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        {cancellingBatchId === currentTask.batch_id ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <X className="h-3.5 w-3.5" />}
                        取消任务
                      </button>
                    )}
                  </div>
                  <div className="text-2xl font-black tabular-nums text-slate-950">{currentProgressSafe}%</div>
                </div>
                <div className="mt-4 h-2.5 overflow-hidden rounded-full bg-white">
                  <div
                    className="h-full rounded-full bg-blue-600 transition-all duration-500"
                    style={{ width: `${currentProgressSafe}%` }}
                  />
                </div>
                <div className="mt-4 grid grid-cols-3 gap-2 text-center">
                  <MiniMetric label="总数" value={currentTask?.total_count || 0} />
                  <MiniMetric label="成功" value={currentTask?.success_count || 0} tone="success" />
                  <MiniMetric label="失败" value={currentTask?.failed_count || 0} tone="danger" />
                </div>
                <div className="mt-3 grid grid-cols-3 gap-2 text-center text-[10px] font-semibold text-slate-500">
                  <div className="min-w-0 rounded-2xl bg-white px-2 py-1.5">
                    <div className="text-slate-400">开始</div>
                    <div className="truncate text-slate-700">{formatTime(currentTaskStartedAt)}</div>
                  </div>
                  <div className="min-w-0 rounded-2xl bg-white px-2 py-1.5">
                    <div className="text-slate-400">总耗时</div>
                    <div className="truncate text-slate-700">{currentTaskElapsed}</div>
                  </div>
                  <div className="min-w-0 rounded-2xl bg-white px-2 py-1.5">
                    <div className="text-slate-400">完成</div>
                    <div className="truncate text-slate-700">{currentTaskCompletedLabel}</div>
                  </div>
                </div>
                {currentStatus === 'failed' && currentFailureText && (
                  <div className="mt-3 rounded-2xl border border-rose-100 bg-rose-50 px-3 py-2 text-[11px] font-semibold leading-5 text-rose-700">
                    {currentFailureText}
                  </div>
                )}
              </div>

              <div>
                <div className="mb-2 flex items-center justify-between">
                  <div className="text-xs font-black text-slate-700">设备进度</div>
                  <span className="text-[11px] font-bold text-slate-400">{currentTaskDetails.length} 台</span>
                </div>
                <div className="max-h-[280px] space-y-2 overflow-auto pr-1 custom-scrollbar">
                  {latestDeviceDetails.length ? latestDeviceDetails.map((item) => {
                    const status = String(item.status || '').toLowerCase();
                    const deviceStartedAt = item.started_at || currentTaskStartedAt;
                    const deviceEndedAt = item.completed_at || (!isActiveTaskStatus(status) ? item.updated_at : undefined);
                    const deviceElapsed = getElapsedLabel(deviceStartedAt, deviceEndedAt, status);
                    return (
                      <div key={`${item.device_id}-${item.updated_at || item.current_stage}`} className="rounded-2xl border border-slate-200 bg-white px-3 py-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0 truncate text-xs font-black text-slate-800">{item.device_name || item.device_id}</div>
                          <span className={cn('shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold', statusToneMap[status] || statusToneMap.empty)}>
                            {getStatusLabel(status)}
                          </span>
                        </div>
                        <div className="mt-1 flex items-center justify-between gap-2 text-[11px] text-slate-500">
                          <span className="truncate">{getTaskDetailMessage(item)}</span>
                          <span className="font-bold text-slate-600">{Math.round(Number(item.progress || 0))}%</span>
                        </div>
                        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100">
                          <div
                            className="h-full rounded-full bg-blue-500 transition-all"
                            style={{ width: `${Math.min(Math.max(Math.round(Number(item.progress || 0)), 0), 100)}%` }}
                          />
                        </div>
                        <div className="mt-1.5 flex items-center justify-between gap-2 text-[10px] font-semibold text-slate-400">
                          <span className="shrink-0">耗时 {deviceElapsed}</span>
                          <span className="min-w-0 truncate">更新 {formatTime(item.updated_at || item.completed_at || item.started_at)}</span>
                        </div>
                      </div>
                    );
                  }) : (
                    <div className="rounded-2xl border border-dashed border-slate-200 px-3 py-10 text-center text-xs font-semibold text-slate-400">
                      暂无设备进度
                    </div>
                  )}
                </div>
              </div>

              <div>
                <div className="mb-2 flex items-center justify-between">
                  <div className="text-xs font-black text-slate-700">最近批次</div>
                  <span className="text-[11px] font-bold text-slate-400">点击切换</span>
                </div>
                <div className="space-y-2">
                  {latestTasks.length ? latestTasks.map((task) => {
                    const status = String(task.status || '').toLowerCase();
                    const taskStartedAt = task.started_at || task.created_at;
                    const taskEndedAt = task.completed_at || (!isActiveTaskStatus(status) ? task.updated_at : undefined);
                    const canCancelTask = isActiveTaskStatus(status);
                    return (
                      <div
                        key={task.batch_id}
                        onClick={() => openTask(task.batch_id)}
                        className={cn(
                          'group w-full cursor-pointer rounded-2xl border px-3 py-2.5 text-left transition hover:bg-slate-50',
                          currentTask?.batch_id === task.batch_id ? 'border-blue-300 bg-blue-50/60' : 'border-slate-200 bg-white',
                        )}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="min-w-0 truncate text-[11px] font-bold text-slate-700">{task.batch_id}</span>
                          <div className="flex shrink-0 items-center gap-1.5">
                            {canCancelTask && (
                              <button
                                type="button"
                                onClick={(event) => cancelRegisterBatch(task.batch_id, event)}
                                disabled={cancellingBatchId === task.batch_id}
                                className="inline-flex h-6 items-center gap-1 rounded-full border border-rose-200 bg-white px-2 text-[10px] font-black text-rose-600 transition hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-60"
                              >
                                {cancellingBatchId === task.batch_id ? <LoaderCircle className="h-3 w-3 animate-spin" /> : <X className="h-3 w-3" />}
                                取消
                              </button>
                            )}
                            <span className={cn('rounded-full border px-2 py-0.5 text-[10px] font-bold', statusToneMap[status] || statusToneMap.empty)}>
                              {getStatusLabel(status)}
                            </span>
                            <ChevronRight className="h-3.5 w-3.5 text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-blue-500" />
                          </div>
                        </div>
                        <div className="mt-1 flex items-center justify-between gap-2 text-[10px] text-slate-400">
                          <span className="truncate">开始 {formatTime(taskStartedAt)}</span>
                          <span>{task.success_count || 0} 成功 / {task.failed_count || 0} 失败</span>
                        </div>
                        <div className="mt-1 flex items-center justify-between gap-2 text-[10px] font-semibold text-slate-400">
                          <span>耗时 {getElapsedLabel(taskStartedAt, taskEndedAt, status)}</span>
                          <span className="tabular-nums">{Math.round(Number(task.progress_percentage || 0))}%</span>
                        </div>
                      </div>
                    );
                  }) : (
                    <div className="rounded-2xl border border-dashed border-slate-200 px-3 py-5 text-center text-xs font-semibold text-slate-400">
                      暂无批次
                    </div>
                  )}
                </div>
              </div>
            </div>
          </section>
        </main>
      </div>

      {settingsOpen && (
        <SettingsDrawer
          form={form}
          captchaForm={captchaForm}
          smsCountryOptions={smsCountryOptions}
          saving={settingsSaving}
          testing={settingsTesting}
          onClose={() => setSettingsOpen(false)}
          onSave={saveSettings}
          onTest={testSettings}
          onFormChange={(patch) => {
            if ('sms_country' in patch || 'sms_platform' in patch) {
              smsSettingsTouchedRef.current = true;
            }
            setForm((prev) => ({ ...prev, ...patch }));
          }}
          onCaptchaChange={(patch) => setCaptchaForm((prev) => ({ ...prev, ...patch }))}
          onSmsPlatformChange={handleSmsPlatformChange}
        />
      )}
    </div>
  );
}

function HeaderMetric({
  icon: Icon,
  label,
  value,
  hint,
  tone = 'neutral',
}: {
  icon: any;
  label: string;
  value: string | number;
  hint: string;
  tone?: 'neutral' | 'success' | 'warning';
}) {
  return (
    <div className={cn(
      'min-w-0 rounded-xl border px-2.5 py-2',
      tone === 'success' && 'border-emerald-200 bg-emerald-50',
      tone === 'warning' && 'border-amber-200 bg-amber-50',
      tone === 'neutral' && 'border-slate-200 bg-slate-50',
    )}>
      <div className="flex items-center justify-between gap-2">
        <span className="truncate text-[11px] font-bold text-slate-500">{label}</span>
        <Icon className={cn(
          'h-4 w-4 shrink-0',
          tone === 'success' && 'text-emerald-600',
          tone === 'warning' && 'text-amber-600',
          tone === 'neutral' && 'text-slate-400',
        )} />
      </div>
      <div className="mt-0.5 text-lg font-black tabular-nums text-slate-950">{value}</div>
      <div className="mt-0.5 truncate text-[10px] font-bold text-slate-500">{hint}</div>
    </div>
  );
}

function PanelHead({
  icon: Icon,
  title,
  subtitle,
  action,
}: {
  icon: any;
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex min-h-14 items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
      <div className="flex min-w-0 items-center gap-2.5">
        <div className="grid h-9 w-9 shrink-0 place-items-center rounded-2xl border border-blue-100 bg-blue-50 text-blue-600">
          <Icon className="h-4 w-4" />
        </div>
        <div className="min-w-0">
          <div className="truncate text-sm font-black text-slate-950">{title}</div>
          {subtitle && <div className="mt-0.5 truncate text-xs font-semibold text-slate-500">{subtitle}</div>}
        </div>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

function PlanChip({ label, muted = false }: { label: string; muted?: boolean }) {
  return (
    <span className={cn(
      'inline-flex max-w-full items-center rounded-full border px-2 py-1 text-[11px] font-black',
      muted ? 'border-slate-200 bg-white text-slate-600' : 'border-blue-200 bg-white/70 text-blue-700',
    )}>
      <span className="truncate">{label}</span>
    </span>
  );
}

function CompactStat({ label, value, tone = 'neutral' }: { label: string; value: string | number; tone?: 'neutral' | 'success' | 'warning' | 'danger' }) {
  return (
    <div className={cn(
      'rounded-2xl border px-3 py-3',
      tone === 'success' && 'border-emerald-200 bg-emerald-50',
      tone === 'warning' && 'border-amber-200 bg-amber-50',
      tone === 'danger' && 'border-rose-200 bg-rose-50',
      tone === 'neutral' && 'border-slate-200 bg-slate-50',
    )}>
      <div className="text-[11px] font-bold text-slate-500">{label}</div>
      <div className="mt-1 text-xl font-black text-slate-950">{value}</div>
    </div>
  );
}

function IconButton({ title, onClick, children }: { title: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      className="grid h-9 w-9 place-items-center rounded-xl border border-slate-200 bg-white text-slate-600 transition hover:border-blue-200 hover:text-blue-700"
    >
      {children}
    </button>
  );
}

function ActionChoiceGrid({
  value,
  options,
  onChange,
}: {
  value: string;
  options: { value: string; title: string; description: string }[];
  onChange: (value: string) => void;
}) {
  return (
    <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          onClick={() => onChange(option.value)}
          className={cn(
            'min-h-[58px] rounded-2xl border px-3 py-2 text-left transition',
            value === option.value
              ? 'border-blue-300 bg-white text-blue-700 shadow-sm ring-2 ring-blue-500/10'
              : 'border-slate-200 bg-white text-slate-600 hover:border-blue-200',
          )}
        >
          <div className="truncate text-xs font-black">{option.title}</div>
          <div className="mt-1 truncate text-[10px] font-semibold opacity-70">{option.description}</div>
        </button>
      ))}
    </div>
  );
}

function MiniMetric({ label, value, tone = 'neutral' }: { label: string; value: string | number; tone?: 'neutral' | 'success' | 'danger' }) {
  return (
    <div className={cn(
      'rounded-2xl border px-2 py-2',
      tone === 'success' && 'border-emerald-100 bg-emerald-50',
      tone === 'danger' && 'border-rose-100 bg-rose-50',
      tone === 'neutral' && 'border-white bg-white',
    )}>
      <div className="text-[10px] font-bold text-slate-400">{label}</div>
      <div className="text-sm font-black text-slate-900">{value}</div>
    </div>
  );
}

function SlotButton({
  slot,
  active,
  deviceLabel,
  onClick,
}: {
  key?: React.Key;
  slot: SlotRow;
  active: boolean;
  deviceLabel: string;
  onClick: () => void;
}) {
  const status = String(slot.status || 'empty').toLowerCase();
  const statusTone = statusToneMap[status] || statusToneMap.empty;
  const accountLabel = getSlotAccountLabel(slot);
  const shortAccountLabel = accountLabel === '无账号/待注册' ? '待注册' : accountLabel;
  const displayStatus = getSlotStatusLabel(slot);
  const warningReason = slotWarningReason(slot);
  const showWarning = Boolean(warningReason && !slotUnavailableReason(slot));

  return (
      <button
        onClick={onClick}
        disabled={!slot.runnable && !active}
        className={cn(
        'group h-[52px] rounded-lg border px-1.5 py-1 text-left transition hover:border-blue-200 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:border-slate-200 disabled:hover:bg-white',
        active && 'border-blue-500 bg-blue-50 shadow-sm ring-2 ring-blue-500/10',
        !active && 'border-slate-200 bg-white',
      )}
      title={getSlotTitleLabel(slot, deviceLabel)}
    >
      <div className="flex items-center justify-between gap-1 leading-none">
        <span className={cn('text-[13px] font-black', active ? 'text-blue-700' : 'text-slate-950')}>
          {slot.localIndex}
        </span>
        <span className={cn('rounded px-1 py-0.5 text-[9px] font-bold', statusTone)}>
          {displayStatus}
        </span>
      </div>
      <div className="mt-1 truncate text-[10px] font-semibold text-slate-500">{shortAccountLabel}</div>
      {showWarning && <div className="mt-0.5 truncate text-[9px] font-black text-amber-600">{warningReason}</div>}
    </button>
  );
}

function ConfigBlock({ title, icon: Icon, children, className }: { title: string; icon?: any; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn('rounded-2xl border border-slate-200 bg-slate-50 p-3', className)}>
      <div className="mb-2 flex items-center gap-2 text-xs font-black text-slate-800">
        {Icon && <Icon className="h-3.5 w-3.5 text-blue-600" />}
        {title}
      </div>
      {children}
    </section>
  );
}

function Segmented({
  value,
  options,
  onChange,
}: {
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
}) {
  return (
    <div className="grid gap-1 rounded-lg bg-slate-200/70 p-1" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          onClick={() => onChange(option.value)}
          className={cn(
            'h-7 rounded-md text-xs font-black transition',
            value === option.value ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-500 hover:text-slate-800',
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

function SettingsDrawer({
  form,
  captchaForm,
  smsCountryOptions,
  saving,
  testing,
  onClose,
  onSave,
  onTest,
  onFormChange,
  onCaptchaChange,
  onSmsPlatformChange,
}: {
  form: typeof defaultForm;
  captchaForm: typeof defaultCaptchaForm;
  smsCountryOptions: any[];
  saving: boolean;
  testing: boolean;
  onClose: () => void;
  onSave: () => void;
  onTest: () => void;
  onFormChange: (patch: Partial<typeof defaultForm>) => void;
  onCaptchaChange: (patch: Partial<typeof defaultCaptchaForm>) => void;
  onSmsPlatformChange: (value: string) => void;
}) {
  return (
    <div className="absolute inset-0 z-40 flex justify-end bg-slate-950/20 backdrop-blur-[2px]">
      <div className="flex h-full w-[720px] max-w-full flex-col border-l border-slate-200 bg-white shadow-2xl">
        <div className="flex h-12 shrink-0 items-center justify-between border-b border-slate-200 px-5">
          <div className="flex items-center gap-2 text-sm font-black text-slate-900">
            <Settings2 className="h-4 w-4 text-blue-600" />
            设置
          </div>
          <button onClick={onClose} className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-500 transition hover:bg-slate-50">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid min-h-0 flex-1 grid-cols-[0.78fr_1.22fr] gap-4 overflow-hidden p-4">
          <section className="min-h-0 rounded-2xl border border-slate-200 bg-slate-50 p-4">
            <div className="mb-3 flex items-center gap-2 text-sm font-black text-slate-900">
              <Smartphone className="h-4 w-4 text-blue-600" />
              接码
            </div>
            <div className="grid grid-cols-1 gap-3">
              <Field label="接码国家">
                <select
                  value={form.sms_country}
                  onChange={(e) => onFormChange({ sms_country: e.target.value })}
                  className={inputClass}
                >
                  {form.sms_country && !smsCountryOptions.some((item: any) => item.country === form.sms_country) && (
                    <option value={form.sms_country}>{form.sms_country}</option>
                  )}
                  {smsCountryOptions.length ? smsCountryOptions.map((item: any) => (
                    <option key={item.country} value={item.country}>
                      {item.country_label || item.country}
                    </option>
                  )) : (
                    <>
                      <option value="portugal">葡萄牙</option>
                      <option value="australia">澳大利亚</option>
                      <option value="england">英国</option>
                    </>
                  )}
                </select>
              </Field>

              <Field label="接码平台">
                <select
                  value={form.sms_platform}
                  onChange={(e) => onSmsPlatformChange(e.target.value)}
                  className={inputClass}
                >
                  <option value="grizzly_sms">GrizzlySMS</option>
                  <option value="fivesim">5sim</option>
                </select>
              </Field>

              <Field label="并发策略">
                <div className="flex h-9 items-center rounded-lg border border-slate-200 bg-white px-3 text-sm font-black text-slate-700">
                  按已选坑位自动计算
                </div>
              </Field>
            </div>
          </section>

          <section className="min-h-0 rounded-2xl border border-slate-200 bg-slate-50 p-4">
            <div className="mb-3 flex items-center gap-2 text-sm font-black text-slate-900">
              <KeyRound className="h-4 w-4 text-blue-600" />
              AI 验证码
            </div>
            <div className="space-y-2">
              <Field label="本地 URL">
                <input
                  value={captchaForm.captcha_ai_url}
                  onChange={(e) => onCaptchaChange({ captcha_ai_url: e.target.value })}
                  className={inputClass}
                  placeholder="http://127.0.0.1:18081/solve"
                />
              </Field>
              <Field label="本地 Key">
                <input
                  type="password"
                  value={captchaForm.captcha_ai_api_key}
                  onChange={(e) => onCaptchaChange({ captcha_ai_api_key: e.target.value })}
                  className={inputClass}
                  placeholder="可为空"
                />
              </Field>

              <div className="grid grid-cols-2 gap-2">
                <Field label="超时秒数">
                  <input
                    type="number"
                    min={5}
                    max={180}
                    value={captchaForm.captcha_ai_timeout_seconds}
                    onChange={(e) => onCaptchaChange({ captcha_ai_timeout_seconds: Number(e.target.value) || 30 })}
                    className={inputClass}
                  />
                </Field>
                <Field label="单模型尝试">
                  <input
                    type="number"
                    min={1}
                    max={5}
                    value={captchaForm.captcha_upstream_attempts}
                    onChange={(e) => onCaptchaChange({ captcha_upstream_attempts: Number(e.target.value) || 1 })}
                    className={inputClass}
                  />
                </Field>
              </div>

              <Field label="上游 URL">
                <input
                  value={captchaForm.captcha_upstream_base_url}
                  onChange={(e) => onCaptchaChange({ captcha_upstream_base_url: e.target.value })}
                  className={inputClass}
                  placeholder="https://api.example.com/v1"
                />
              </Field>
              <Field label="上游 Key">
                <input
                  type="password"
                  value={captchaForm.captcha_upstream_api_key}
                  onChange={(e) => onCaptchaChange({ captcha_upstream_api_key: e.target.value })}
                  className={inputClass}
                  placeholder="sk-..."
                />
              </Field>
              <div className="grid grid-cols-2 gap-2">
                <Field label="模型">
                  <input
                    value={captchaForm.captcha_upstream_model}
                    onChange={(e) => onCaptchaChange({ captcha_upstream_model: e.target.value })}
                    className={inputClass}
                  />
                </Field>
                <Field label="备用模型">
                  <input
                    value={captchaForm.captcha_upstream_model_candidates}
                    onChange={(e) => onCaptchaChange({ captcha_upstream_model_candidates: e.target.value })}
                    className={inputClass}
                  />
                </Field>
              </div>

              <label className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-bold text-slate-700">
                优先使用 AI
                <input
                  type="checkbox"
                  checked={captchaForm.captcha_ai_prefer}
                  onChange={(e) => onCaptchaChange({ captcha_ai_prefer: e.target.checked })}
                  className="h-4 w-4"
                />
              </label>
            </div>
          </section>
        </div>

        <div className="flex shrink-0 items-center justify-end gap-2 border-t border-slate-200 p-4">
          <button
            onClick={onTest}
            disabled={testing}
            className="inline-flex h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-bold text-slate-700 transition hover:bg-slate-50 disabled:opacity-60"
          >
            {testing && <LoaderCircle className="h-4 w-4 animate-spin" />}
            测试 AI
          </button>
          <button
            onClick={onSave}
            disabled={saving}
            className="inline-flex h-10 items-center gap-2 rounded-xl bg-blue-600 px-4 text-sm font-black text-white transition hover:bg-blue-700 disabled:opacity-60"
          >
            {saving && <LoaderCircle className="h-4 w-4 animate-spin" />}
            保存设置
          </button>
        </div>
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <div className="mb-1 text-[11px] font-bold text-slate-500">{label}</div>
      {children}
    </label>
  );
}
