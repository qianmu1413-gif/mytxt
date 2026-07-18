import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  DatabaseBackup,
  Edit3,
  Eye,
  HardDrive,
  LoaderCircle,
  Layers3,
  Plus,
  Power,
  RefreshCw,
  Save,
  ScanLine,
  Search,
  Server,
  ShieldCheck,
  Smartphone,
  SlidersHorizontal,
  Unlink,
  XCircle,
} from 'lucide-react';
import { cn } from '../lib/utils';
import {
  createNewDeviceSlotConfig,
  discoverSlotConfigs,
  fetchSlotConfigs,
  fetchSlotTopology,
  normalizeApiErrorMessage,
  previewNewDeviceSlotConfig,
  syncSlotRuntimeTopology,
  updateSlotConfig,
} from '../data/controlCenter.js';

type SlotBinding = {
  slot: number;
  local_index?: number;
  index_num?: number;
  name?: string;
  device_name?: string;
  device_ip?: string;
  host_ip?: string;
  host_api_url?: string;
  api_port?: number;
  adb_port?: number;
  order_id?: number;
  api_version?: string;
  ensure_running?: boolean;
  enabled?: boolean;
  disabled?: boolean;
  disabled_reason?: string;
  source?: string;
};

type RuntimeSlot = {
  id: number;
  slot_name?: string;
  host_ip?: string;
  index_num?: number;
  local_index?: number;
  target_index?: number;
  last_sync_status?: string;
  runtime_reachable?: boolean;
  host_api_error?: string;
  active_cloud?: {
    cloud_name?: string;
    api_port?: number;
    adb_port?: number;
    runtime_ip?: string;
    status?: string;
    is_running?: boolean;
  } | null;
  active_device?: {
    proxy_ip?: string;
    proxy_region?: string;
    current_task_name?: string;
    current_task_status?: string;
  } | null;
  current_account?: {
    display_name?: string;
    nickname?: string;
    xhs_user_id?: string;
  } | null;
  binding?: SlotBinding;
};

type SlotRow = SlotBinding & {
  key: string;
  source: string;
  config_path?: string;
  status: string;
  active: boolean;
  can_update: boolean;
  same_slot_count: number;
  conflict: boolean;
  conflict_reasons: string[];
  runtime?: RuntimeSlot;
  runtime_ip?: string;
  proxy_ip?: string;
  proxy_region?: string;
  account_name?: string;
  task_name?: string;
  task_status?: string;
  host_api_error?: string;
};

type FilterStatus = 'all' | 'active' | 'disabled' | 'conflict' | 'missing_order' | 'unreachable';
type PanelMode = 'edit' | 'scan';

const emptyDeviceForm = {
  extra_hosts: '',
};

const emptyEditForm = {
  device_name: '',
  order_id: '',
  device_ip: '',
  host_api_url: '',
  local_index: '',
  api_port: '',
  adb_port: '',
  name: '',
  api_version: 'v3',
  ensure_running: true,
  enabled: true,
  disabled_reason: '',
};

const statusToneMap: Record<string, string> = {
  running: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  online: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  configured: 'border-blue-200 bg-blue-50 text-blue-700',
  disabled: 'border-slate-200 bg-slate-100 text-slate-500',
  idle: 'border-slate-200 bg-slate-100 text-slate-600',
  cloud_missing: 'border-amber-200 bg-amber-50 text-amber-700',
  unreachable: 'border-rose-200 bg-rose-50 text-rose-700',
  offline: 'border-slate-200 bg-slate-100 text-slate-500',
};

const statusLabelMap: Record<string, string> = {
  running: '运行中',
  online: '在线',
  configured: '已配置',
  disabled: '已解绑',
  idle: '未开机',
  cloud_missing: '云机缺失',
  unreachable: '主机不可达',
  offline: '离线',
};

const toNumber = (value: any, fallback = 0) => {
  if (value === undefined || value === null || value === '') return fallback;
  const next = Number(value);
  return Number.isFinite(next) ? next : fallback;
};

const toOptionalNumber = (value: any) => {
  if (value === undefined || value === null || value === '') return undefined;
  const next = Number(value);
  return Number.isFinite(next) ? next : undefined;
};

const bindingEnabled = (binding: Partial<SlotBinding>) => binding.enabled !== false && binding.disabled !== true;

const hostLocalKey = (host: any, localIndex: any) => `${String(host || '').trim()}::${Number(localIndex || 0)}`;

const rowHostLocalKey = (row: Partial<SlotBinding>) => hostLocalKey(row.device_ip || row.host_ip, row.local_index || row.index_num);

const runtimeHostLocalKey = (runtime: RuntimeSlot) => hostLocalKey(runtime.host_ip, runtime.local_index || runtime.index_num);

const suggestionKey = (row: Partial<SlotBinding>) => `${String(row.host_ip || row.device_ip || '').trim()}::${Number(row.local_index || 0)}::${Number(row.slot || 0)}`;

const normalizeStatus = (row: Partial<SlotRow>) => {
  if (row.active === false || !bindingEnabled(row)) return 'disabled';
  const status = String(row.status || row.runtime?.last_sync_status || row.runtime?.active_cloud?.status || '').toLowerCase();
  if (status === 'proxy_missing' && row.runtime?.active_device?.proxy_ip) return 'running';
  if (status) return status;
  if (row.runtime?.active_cloud?.is_running) return 'running';
  return 'configured';
};

const accountName = (runtime?: RuntimeSlot) => {
  const account = runtime?.current_account;
  return String(account?.display_name || account?.nickname || account?.xhs_user_id || '').trim();
};

const hostFromUrl = (value: string) => {
  try {
    return new URL(value).hostname;
  } catch {
    return '';
  }
};

const flattenConfigBindings = (configs: any[] = []) => {
  const rows: SlotBinding[] = [];
  configs.forEach((config) => {
    const defaultUrl = String(config?.host_api_url || '').trim();
    const defaultHost = defaultUrl ? hostFromUrl(defaultUrl) : '';
    const bindings = Array.isArray(config?.slot_bindings) ? config.slot_bindings : [];
    bindings.forEach((item: any) => {
      if (!item || typeof item !== 'object') return;
      const host = String(item.device_ip || item.host_ip || defaultHost || '').trim();
      const hostApiUrl = String(item.host_api_url || defaultUrl || (host ? `http://${host}:8000` : '')).trim();
      rows.push({
        ...item,
        slot: toNumber(item.slot),
        local_index: toNumber(item.local_index || item.index_num || 0),
        device_ip: host,
        host_ip: host,
        host_api_url: hostApiUrl,
        source: String(config?.file_name || item.source || '').trim(),
      });
    });
  });
  return rows;
};

const buildConflictMap = (rows: SlotBinding[]) => {
  const activeRows = rows.filter((row) => bindingEnabled(row));
  const messages = new Map<string, string[]>();
  const addMessage = (row: SlotBinding, text: string) => {
    const key = String(row.slot || '');
    messages.set(key, [...(messages.get(key) || []), text]);
  };

  const checkDuplicate = (
    items: SlotBinding[],
    keyBuilder: (row: SlotBinding) => string,
    labelBuilder: (key: string) => string,
  ) => {
    const groups = new Map<string, SlotBinding[]>();
    items.forEach((row) => {
      const key = keyBuilder(row);
      if (!key) return;
      groups.set(key, [...(groups.get(key) || []), row]);
    });
    groups.forEach((group, key) => {
      if (group.length <= 1) return;
      const slots = group.map((row) => `#${row.slot}`).join('、');
      group.forEach((row) => addMessage(row, `${labelBuilder(key)} 被 ${slots} 同时占用`));
    });
  };

  checkDuplicate(activeRows, (row) => (toNumber(row.order_id) > 0 ? String(row.order_id) : ''), (key) => `订单 ${key}`);
  checkDuplicate(activeRows, (row) => (toNumber(row.slot) > 0 ? String(row.slot) : ''), (key) => `坑位 ${key}`);
  checkDuplicate(
    activeRows,
    (row) => {
      const host = String(row.device_ip || row.host_ip || '').trim();
      const localIndex = toNumber(row.local_index || row.index_num || 0);
      return host && localIndex > 0 ? `${host}::${localIndex}` : '';
    },
    (key) => {
      const [host, localIndex] = key.split('::');
      return `${host} 本机 ${localIndex}`;
    },
  );

  return messages;
};

const orderLabel = (value: any) => {
  const orderId = toNumber(value);
  return orderId > 0 ? String(orderId) : '待绑定';
};

const patchFromEditForm = (editForm: typeof emptyEditForm) => {
  const enabled = Boolean(editForm.enabled);
  return {
    device_name: String(editForm.device_name || '').trim(),
    order_id: toNumber(editForm.order_id),
    device_ip: String(editForm.device_ip || '').trim(),
    host_ip: String(editForm.device_ip || '').trim(),
    host_api_url: String(editForm.host_api_url || '').trim(),
    local_index: toOptionalNumber(editForm.local_index),
    api_port: toOptionalNumber(editForm.api_port),
    adb_port: toOptionalNumber(editForm.adb_port),
    name: String(editForm.name || '').trim(),
    api_version: String(editForm.api_version || 'v3').trim() || 'v3',
    ensure_running: Boolean(editForm.ensure_running),
    enabled,
    disabled: !enabled,
    disabled_reason: enabled ? '' : String(editForm.disabled_reason || '手动解绑，暂不参与注册和养号').trim(),
  };
};

export default function DeviceSlots() {
  const [runtimeSlots, setRuntimeSlots] = useState<RuntimeSlot[]>([]);
  const [configRows, setConfigRows] = useState<SlotBinding[]>([]);
  const [configs, setConfigs] = useState<any[]>([]);
  const [remoteValidation, setRemoteValidation] = useState<any>({ ok: true, errors: [], warnings: [] });
  const [selectedSlotKey, setSelectedSlotKey] = useState<string | null>(null);
  const [editForm, setEditForm] = useState({ ...emptyEditForm });
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<FilterStatus>('all');
  const [hostFilter, setHostFilter] = useState('all');
  const [sourceFilter, setSourceFilter] = useState('all');
  const [panelMode, setPanelMode] = useState<PanelMode>('edit');
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [busySlot, setBusySlot] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error' | 'warning'; text: string } | null>(null);
  const [deviceForm, setDeviceForm] = useState(emptyDeviceForm);
  const [preview, setPreview] = useState<any | null>(null);
  const [discovery, setDiscovery] = useState<any | null>(null);
  const [suggestionOrders, setSuggestionOrders] = useState<Record<string, string>>({});
  const [previewing, setPreviewing] = useState(false);
  const [discovering, setDiscovering] = useState(false);

  const loadAll = async (syncBefore = false) => {
    setLoading(true);
    setFeedback(null);
    try {
      const [topologyResult, configResult] = await Promise.all([
        fetchSlotTopology({ syncBefore }),
        fetchSlotConfigs(),
      ]);
      setRuntimeSlots(topologyResult.items || []);
      const data = configResult?.data || {};
      const loadedConfigs = Array.isArray(data.configs) ? data.configs : [];
      const fullRows = flattenConfigBindings(loadedConfigs);
      setConfigs(loadedConfigs);
      setConfigRows(fullRows.length ? fullRows : (Array.isArray(data.slots) ? data.slots : []));
      setRemoteValidation(data.validation || { ok: true, errors: [], warnings: [] });
      if (topologyResult.source === 'error') {
        setFeedback({ type: 'error', text: topologyResult.message || '坑位状态加载失败' });
      }
    } catch (error: any) {
      setFeedback({ type: 'error', text: normalizeApiErrorMessage(error, '设备坑位加载失败') });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const rows = useMemo<SlotRow[]>(() => {
    const runtimeByGlobalSlot = new Map<number, RuntimeSlot>();
    const runtimeByHostLocal = new Map<string, RuntimeSlot>();
    const slotCounts = new Map<number, number>();
    configRows.forEach((binding) => {
      const slot = toNumber(binding.slot);
      if (slot > 0) slotCounts.set(slot, (slotCounts.get(slot) || 0) + 1);
    });
    runtimeSlots.forEach((item) => {
      const bindingSlot = toNumber(item.binding?.slot || item.target_index || item.index_num || 0);
      if (bindingSlot > 0) runtimeByGlobalSlot.set(bindingSlot, item);
      runtimeByHostLocal.set(runtimeHostLocalKey(item), item);
    });

    const conflictMap = buildConflictMap(configRows);
    const byKey = new Map<string, SlotRow>();

    configRows.forEach((binding, index) => {
      const slot = toNumber(binding.slot);
      if (slot <= 0) return;
      const localIndex = toNumber(binding.local_index || binding.index_num || 0);
      const runtime = runtimeByHostLocal.get(hostLocalKey(binding.host_ip || binding.device_ip, localIndex))
        || runtimeByGlobalSlot.get(slot);
      const active = bindingEnabled(binding);
      const conflictReasons = conflictMap.get(String(slot)) || [];
      const sameSlotCount = slotCounts.get(slot) || 1;
      const key = `${binding.source || 'config'}::${slot}::${index}`;
      byKey.set(key, {
        ...binding,
        key,
        slot,
        local_index: localIndex,
        source: binding.source || '',
        runtime,
        active,
        can_update: active || sameSlotCount <= 1,
        same_slot_count: sameSlotCount,
        status: active ? normalizeStatus({ runtime, status: runtime?.last_sync_status, active }) : 'disabled',
        conflict: conflictReasons.length > 0,
        conflict_reasons: conflictReasons,
        runtime_ip: runtime?.active_cloud?.runtime_ip || '',
        proxy_ip: runtime?.active_device?.proxy_ip || '',
        proxy_region: runtime?.active_device?.proxy_region || '',
        account_name: accountName(runtime),
        task_name: runtime?.active_device?.current_task_name || '',
        task_status: runtime?.active_device?.current_task_status || '',
        host_api_error: runtime?.host_api_error || '',
      });
    });

    runtimeSlots.forEach((runtime) => {
      const slot = toNumber(runtime.binding?.slot || runtime.target_index || runtime.index_num || 0);
      const host = String(runtime.host_ip || '').trim();
      const localIndex = toNumber(runtime.local_index || runtime.index_num || 0);
      const hasConfigRow = [...byKey.values()].some((row) => {
        return row.slot === slot || rowHostLocalKey(row) === hostLocalKey(host, localIndex);
      });
      if (hasConfigRow) return;
      const binding = runtime.binding || {};
      byKey.set(`runtime::${runtime.id}`, {
        ...binding,
        slot: slot || toNumber(runtime.index_num),
        local_index: localIndex,
        device_ip: host,
        host_ip: host,
        device_name: runtime.active_cloud?.cloud_name || binding.device_name || '',
        api_port: runtime.active_cloud?.api_port || binding.api_port,
        adb_port: runtime.active_cloud?.adb_port || binding.adb_port,
        source: '运行状态',
        key: `runtime::${runtime.id}`,
        runtime,
        active: true,
        can_update: false,
        same_slot_count: 0,
        status: normalizeStatus({ runtime, active: true }),
        conflict: false,
        conflict_reasons: [],
        runtime_ip: runtime.active_cloud?.runtime_ip || '',
        proxy_ip: runtime.active_device?.proxy_ip || '',
        proxy_region: runtime.active_device?.proxy_region || '',
        account_name: accountName(runtime),
        task_name: runtime.active_device?.current_task_name || '',
        task_status: runtime.active_device?.current_task_status || '',
        host_api_error: runtime.host_api_error || '',
      });
    });

    return [...byKey.values()].sort((left, right) => {
      const hostCompare = String(left.device_ip || left.host_ip || '').localeCompare(String(right.device_ip || right.host_ip || ''));
      if (hostCompare) return hostCompare;
      return toNumber(left.local_index || left.slot) - toNumber(right.local_index || right.slot);
    });
  }, [runtimeSlots, configRows]);

  const selectedSlot = useMemo(() => {
    if (!selectedSlotKey) return rows[0] || null;
    return rows.find((row) => row.key === selectedSlotKey) || rows[0] || null;
  }, [rows, selectedSlotKey]);

  useEffect(() => {
    if (!selectedSlot) {
      setEditForm({ ...emptyEditForm });
      return;
    }
    setEditForm({
      device_name: selectedSlot.device_name || '',
      order_id: selectedSlot.order_id ? String(selectedSlot.order_id) : '',
      device_ip: selectedSlot.device_ip || selectedSlot.host_ip || '',
      host_api_url: selectedSlot.host_api_url || '',
      local_index: selectedSlot.local_index ? String(selectedSlot.local_index) : '',
      api_port: selectedSlot.api_port ? String(selectedSlot.api_port) : '',
      adb_port: selectedSlot.adb_port ? String(selectedSlot.adb_port) : '',
      name: selectedSlot.name || '',
      api_version: selectedSlot.api_version || 'v3',
      ensure_running: selectedSlot.ensure_running !== false,
      enabled: selectedSlot.active,
      disabled_reason: selectedSlot.disabled_reason || '',
    });
  }, [selectedSlot?.key]);

  const hostOptions = useMemo(() => {
    const hosts = rows
      .map((row) => String(row.device_ip || row.host_ip || '未识别主机').trim())
      .filter((item): item is string => Boolean(item));
    return Array.from(new Set<string>(hosts)).sort((a, b) => a.localeCompare(b));
  }, [rows]);

  const sourceOptions = useMemo(() => {
    const sources = rows
      .map((row) => String(row.source || '').trim())
      .filter((item): item is string => Boolean(item));
    return Array.from(new Set<string>(sources)).sort((a, b) => a.localeCompare(b));
  }, [rows]);

  const filteredRows = useMemo(() => {
    const keyword = search.trim().toLowerCase();
    return rows.filter((row) => {
      if (hostFilter !== 'all' && String(row.device_ip || row.host_ip || '') !== hostFilter) return false;
      if (sourceFilter !== 'all' && row.source !== sourceFilter) return false;
      if (statusFilter === 'active' && !row.active) return false;
      if (statusFilter === 'disabled' && row.active) return false;
      if (statusFilter === 'conflict' && !row.conflict) return false;
      if (statusFilter === 'missing_order' && (!row.active || toNumber(row.order_id) > 0)) return false;
      if (statusFilter === 'unreachable' && !['unreachable', 'cloud_missing', 'offline'].includes(normalizeStatus(row))) return false;
      if (!keyword) return true;
      return [
        row.slot,
        row.local_index,
        row.device_ip,
        row.host_ip,
        row.device_name,
        row.order_id,
        row.source,
        row.account_name,
        row.task_name,
        row.disabled_reason,
        row.conflict_reasons.join(' '),
      ].join(' ').toLowerCase().includes(keyword);
    });
  }, [rows, search, statusFilter, hostFilter, sourceFilter]);

  const metrics = useMemo(() => {
    const activeRows = rows.filter((row) => row.active);
    const disabledRows = rows.filter((row) => !row.active);
    return {
      total: rows.length,
      active: activeRows.length,
      disabled: disabledRows.length,
      orders: new Set(activeRows.map((row) => toNumber(row.order_id)).filter((item) => item > 0)).size,
      conflicts: rows.filter((row) => row.conflict).length,
      missingOrders: activeRows.filter((row) => toNumber(row.order_id) <= 0).length,
      hosts: hostOptions.length,
      unreachable: activeRows.filter((row) => ['unreachable', 'cloud_missing', 'offline'].includes(normalizeStatus(row))).length,
      discovered: Number(discovery?.suggestions?.length || 0),
    };
  }, [rows, hostOptions.length, discovery]);

  const hostSummaries = useMemo(() => {
    return hostOptions.map((host) => {
      const hostRows = rows.filter((row) => String(row.device_ip || row.host_ip || '未识别主机').trim() === host);
      const activeRows = hostRows.filter((row) => row.active);
      const disabledRows = hostRows.filter((row) => !row.active);
      const conflictCount = hostRows.filter((row) => row.conflict).length;
      const issueCount = activeRows.filter((row) => ['unreachable', 'cloud_missing', 'offline'].includes(normalizeStatus(row))).length;
      return {
        host,
        total: hostRows.length,
        active: activeRows.length,
        disabled: disabledRows.length,
        conflicts: conflictCount,
        issues: issueCount,
      };
    });
  }, [hostOptions, rows]);

  const primaryHealth = useMemo(() => {
    if (metrics.conflicts > 0) return { label: '有冲突', tone: 'rose' as const, icon: AlertTriangle };
    if (metrics.missingOrders > 0) return { label: '缺订单', tone: 'amber' as const, icon: AlertTriangle };
    if (metrics.unreachable > 0) return { label: '设备不可达', tone: 'amber' as const, icon: AlertTriangle };
    return { label: '配置正常', tone: 'emerald' as const, icon: CheckCircle2 };
  }, [metrics.conflicts, metrics.missingOrders, metrics.unreachable]);

  const localValidation = useMemo(() => ({
    ok: metrics.conflicts === 0,
    errors: rows.flatMap((row) => row.conflict_reasons.map((reason) => `坑位 #${row.slot}：${reason}`)),
  }), [metrics.conflicts, rows]);

  const remoteLooksStale = Boolean(remoteValidation?.ok === false && localValidation.ok);

  const discoverDevices = async (showFeedback = true) => {
    setDiscovering(true);
    if (showFeedback) setFeedback(null);
    try {
      const result = await discoverSlotConfigs({ hosts: deviceForm.extra_hosts });
      setDiscovery(result.data || {});
      setSuggestionOrders({});
      setPreview(null);
      if (showFeedback) {
      const count = Number(result.data?.suggestions?.length || 0);
      if (count > 0) setPanelMode('scan');
      setFeedback({ type: 'success', text: count ? `发现 ${count} 个未管理坑位` : '没有发现新的未管理坑位' });
      }
    } catch (error: any) {
      if (showFeedback) setFeedback({ type: 'error', text: normalizeApiErrorMessage(error, '自动扫描失败') });
    } finally {
      setDiscovering(false);
    }
  };

  const runSync = async () => {
    setSyncing(true);
    setFeedback(null);
    try {
      await syncSlotRuntimeTopology();
      await loadAll(true);
      setFeedback({ type: 'success', text: '设备坑位状态已刷新' });
    } catch (error: any) {
      setFeedback({ type: 'error', text: normalizeApiErrorMessage(error, '刷新坑位状态失败') });
    } finally {
      setSyncing(false);
    }
  };

  const copySlotSnippet = async (row: SlotRow) => {
    const snippet = JSON.stringify({
      slot: row.slot,
      enabled: row.active,
      order_id: row.order_id || 0,
      device_name: row.device_name || '',
      device_ip: row.device_ip || row.host_ip || '',
      local_index: row.local_index || 0,
      api_port: row.api_port || 0,
      adb_port: row.adb_port || 0,
      host_api_url: row.host_api_url || '',
      source: row.source || '',
    }, null, 2);
    await navigator.clipboard?.writeText(snippet);
    setFeedback({ type: 'success', text: `坑位 #${row.slot} 配置已复制` });
  };

  const saveSlot = async () => {
    if (!selectedSlot) return;
    if (!selectedSlot.can_update) {
      setFeedback({ type: 'warning', text: `坑位 #${selectedSlot.slot} 是只读历史记录，不能直接改绑` });
      return;
    }
    setSaving(true);
    setBusySlot(selectedSlot.slot);
    setFeedback(null);
    try {
      const result = await updateSlotConfig(selectedSlot.slot, patchFromEditForm(editForm));
      await loadAll();
      const released = Number(result?.data?.released_bindings?.length || 0);
      setFeedback({
        type: 'success',
        text: released > 0
          ? `坑位 #${selectedSlot.slot} 已保存，并自动解绑 ${released} 个旧占用坑位`
          : `坑位 #${selectedSlot.slot} 已保存`,
      });
    } catch (error: any) {
      setFeedback({ type: 'error', text: normalizeApiErrorMessage(error, '保存坑位失败') });
    } finally {
      setSaving(false);
      setBusySlot(null);
    }
  };

  const releaseSlot = async (row: SlotRow) => {
    if (!row.active) return;
    if (!row.can_update) {
      setFeedback({ type: 'warning', text: `坑位 #${row.slot} 是只读历史记录，不能直接解绑` });
      return;
    }
    const ok = window.confirm(`确认解绑坑位 #${row.slot}？解绑后注册和养号不会再使用这个坑位。`);
    if (!ok) return;
    setBusySlot(row.slot);
    setFeedback(null);
    try {
      await updateSlotConfig(row.slot, {
        enabled: false,
        disabled: true,
        disabled_reason: '手动解绑，暂不参与注册和养号',
      });
      await loadAll();
      setFeedback({ type: 'success', text: `坑位 #${row.slot} 已解绑` });
    } catch (error: any) {
      setFeedback({ type: 'error', text: normalizeApiErrorMessage(error, '解绑失败') });
    } finally {
      setBusySlot(null);
    }
  };

  const enableSlot = async (row: SlotRow) => {
    if (!row.can_update) {
      setFeedback({ type: 'warning', text: `坑位 #${row.slot} 是旧停用记录，不能直接启用；请使用唯一坑位或扫描新设备保存` });
      return;
    }
    if (toNumber(row.order_id) <= 0) {
      setSelectedSlotKey(row.key);
      setPanelMode('edit');
      setFeedback({ type: 'warning', text: `坑位 #${row.slot} 需要先填写 IP 订单号` });
      return;
    }
    setBusySlot(row.slot);
    setFeedback(null);
    try {
      const result = await updateSlotConfig(row.slot, {
        enabled: true,
        disabled: false,
        disabled_reason: '',
      });
      await loadAll();
      const released = Number(result?.data?.released_bindings?.length || 0);
      setFeedback({
        type: 'success',
        text: released > 0
          ? `坑位 #${row.slot} 已启用，并自动解绑 ${released} 个旧占用坑位`
          : `坑位 #${row.slot} 已启用`,
      });
    } catch (error: any) {
      setFeedback({ type: 'error', text: normalizeApiErrorMessage(error, '启用失败') });
    } finally {
      setBusySlot(null);
    }
  };

  const buildDevicePayload = () => ({
    slot_bindings: (discovery?.suggestions || []).map((item: any) => ({
      ...item,
      order_id: toNumber(suggestionOrders[suggestionKey(item)] || item.order_id || 0),
      enabled: true,
    })),
    api_version: 'v3',
    ensure_running: true,
  });

  const previewDevice = async () => {
    setPreviewing(true);
    setFeedback(null);
    try {
      const result = await previewNewDeviceSlotConfig(buildDevicePayload());
      setPreview(result.data);
    } catch (error: any) {
      setPreview(null);
      setFeedback({ type: 'error', text: normalizeApiErrorMessage(error, '新增设备检查失败') });
    } finally {
      setPreviewing(false);
    }
  };

  const createDevice = async () => {
    setSaving(true);
    setFeedback(null);
    try {
      await createNewDeviceSlotConfig(buildDevicePayload());
      setDeviceForm(emptyDeviceForm);
      setSuggestionOrders({});
      setPreview(null);
      setDiscovery(null);
      await loadAll();
      setFeedback({ type: 'success', text: '新设备坑位已保存' });
    } catch (error: any) {
      setFeedback({ type: 'error', text: normalizeApiErrorMessage(error, '保存新设备失败') });
    } finally {
      setSaving(false);
    }
  };

  const suggestions = Array.isArray(discovery?.suggestions) ? discovery.suggestions : [];
  const missingSuggestionOrders = suggestions.filter((item: SlotBinding) => !toNumber(suggestionOrders[suggestionKey(item)] || item.order_id || 0)).length;
  const canCreate = Boolean(preview?.validation?.ok && suggestions.length > 0 && missingSuggestionOrders === 0);
  const HealthIcon = primaryHealth.icon;

  return (
    <div className="flex h-full min-h-[760px] flex-col overflow-hidden bg-white text-slate-900">
      <section className="shrink-0 border-b border-slate-200 bg-white">
        <div className="flex flex-col gap-4 px-5 py-4 2xl:flex-row 2xl:items-center 2xl:justify-between">
          <div className="flex min-w-0 items-center gap-4">
            <div className={cn(
              'flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border',
              primaryHealth.tone === 'emerald' && 'border-emerald-200 bg-emerald-50 text-emerald-700',
              primaryHealth.tone === 'amber' && 'border-amber-200 bg-amber-50 text-amber-700',
              primaryHealth.tone === 'rose' && 'border-rose-200 bg-rose-50 text-rose-700',
            )}>
              <HealthIcon className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-[11px] font-black uppercase tracking-[0.2em] text-blue-600">
                <HardDrive className="h-4 w-4" />
                设备坑位
              </div>
              <h1 className="mt-1 truncate text-xl font-black text-slate-950">坑位和 IP 订单绑定</h1>
              <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-bold text-slate-500">
                <span>{primaryHealth.label}</span>
                <span>{metrics.active} 个启用</span>
                <span>{metrics.orders} 个订单</span>
                <span>{metrics.disabled} 个已解绑</span>
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-full sm:w-80">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="搜索设备、坑位、订单"
                className="h-10 w-full rounded-lg border border-slate-200 bg-slate-50 pl-9 pr-3 text-sm font-medium outline-none transition focus:border-blue-500 focus:bg-white"
              />
            </div>
            <button
              onClick={() => loadAll()}
              className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-sm font-bold text-slate-700 transition hover:bg-slate-50"
            >
              <RefreshCw className={cn('h-4 w-4', loading && 'animate-spin')} />
              刷新
            </button>
            <button
              onClick={runSync}
              disabled={syncing || loading}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-slate-900 px-3 text-sm font-black text-white transition hover:bg-slate-800 disabled:opacity-60"
            >
              <ShieldCheck className={cn('h-4 w-4', syncing && 'animate-spin')} />
              同步状态
            </button>
          </div>
        </div>

        <div className="border-t border-slate-100 px-5 py-3">
          <div className="grid gap-2 md:grid-cols-4 2xl:grid-cols-6">
            <TopMetric icon={Server} label="设备" value={metrics.hosts} tone="slate" />
            <TopMetric icon={Layers3} label="坑位" value={`${metrics.active}/${metrics.total}`} tone="emerald" />
            <TopMetric icon={ShieldCheck} label="订单" value={metrics.orders} tone="blue" />
            <TopMetric icon={Unlink} label="已解绑" value={metrics.disabled} tone="slate" />
            <TopMetric icon={AlertTriangle} label="待处理" value={metrics.conflicts + metrics.missingOrders + metrics.unreachable} tone={metrics.conflicts + metrics.missingOrders + metrics.unreachable ? 'amber' : 'emerald'} />
            <TopMetric icon={ScanLine} label="新发现" value={metrics.discovered} tone={metrics.discovered ? 'blue' : 'slate'} />
          </div>
          {hostSummaries.length > 0 && (
            <div className="mt-3 flex gap-2 overflow-x-auto pb-1 custom-scrollbar">
              {hostSummaries.map((item) => (
                <button
                  key={item.host}
                  onClick={() => setHostFilter(item.host)}
                  className={cn(
                    'flex h-9 shrink-0 items-center gap-2 rounded-lg border px-3 text-xs font-black transition',
                    hostFilter === item.host ? 'border-blue-300 bg-blue-50 text-blue-700' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50',
                  )}
                >
                  <Server className="h-3.5 w-3.5" />
                  <span>{item.host}</span>
                  <span className="text-slate-400">{item.active}/{item.total}</span>
                  {(item.conflicts > 0 || item.issues > 0) && <AlertTriangle className="h-3.5 w-3.5 text-amber-500" />}
                </button>
              ))}
            </div>
          )}
        </div>

        {(feedback || !localValidation.ok || remoteLooksStale || remoteValidation?.warnings?.length > 0) && (
          <div className="space-y-2 px-5 pb-3">
            {feedback && <Notice type={feedback.type} text={feedback.text} />}
            {!localValidation.ok && <Notice type="error" text={localValidation.errors.slice(0, 3).join('；')} />}
            {remoteLooksStale && (
              <Notice
                type="warning"
                text="页面按当前配置检查已正常；接口仍返回旧的重复订单提示，需要服务重载后注册和养号才会同步使用新规则。"
              />
            )}
            {remoteValidation?.warnings?.length > 0 && <Notice type="warning" text={remoteValidation.warnings.join('；')} />}
          </div>
        )}
      </section>

      <section className="grid min-h-0 flex-1 grid-cols-1 overflow-hidden xl:grid-cols-[minmax(680px,1fr)_400px]">
        <div className="flex min-w-0 flex-col border-r border-slate-200">
          <div className="shrink-0 border-b border-slate-200 bg-slate-50 px-4 py-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
              <SegmentedFilter value={statusFilter} onChange={setStatusFilter} />
              <select
                value={hostFilter}
                onChange={(event) => setHostFilter(event.target.value)}
                className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs font-bold text-slate-600 outline-none focus:border-blue-500"
              >
                <option value="all">全部设备</option>
                {hostOptions.map((host) => <option key={host} value={host}>{host}</option>)}
              </select>
              <select
                value={sourceFilter}
                onChange={(event) => setSourceFilter(event.target.value)}
                className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs font-bold text-slate-600 outline-none focus:border-blue-500"
              >
                <option value="all">全部配置</option>
                {sourceOptions.map((source) => <option key={source} value={source}>{source}</option>)}
              </select>
              {(hostFilter !== 'all' || sourceFilter !== 'all' || statusFilter !== 'all' || search) && (
                <button
                  onClick={() => {
                    setSearch('');
                    setHostFilter('all');
                    setSourceFilter('all');
                    setStatusFilter('all');
                  }}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-black text-slate-500"
                >
                  <XCircle className="h-3.5 w-3.5" />
                  清空
                </button>
              )}
              </div>
              <div className="flex items-center gap-2 text-xs font-bold text-slate-500">
                <SlidersHorizontal className="h-3.5 w-3.5" />
                显示 {filteredRows.length} / {rows.length}
              </div>
            </div>
          </div>

          <div className="min-h-0 flex-1 overflow-auto custom-scrollbar">
            {!loading && filteredRows.length === 0 && (
              <div className="m-5 rounded-lg border border-dashed border-slate-200 bg-slate-50 px-6 py-12 text-center text-sm font-medium text-slate-500">
                没有匹配的坑位
              </div>
            )}
            <table className="w-full min-w-[920px] text-left">
              <thead className="sticky top-0 z-10 border-b border-slate-200 bg-white text-[11px] font-black uppercase tracking-widest text-slate-400">
                <tr>
                  <th className="px-4 py-3">坑位</th>
                  <th className="px-4 py-3">设备与云机</th>
                  <th className="px-4 py-3">订单</th>
                  <th className="px-4 py-3">运行</th>
                  <th className="px-4 py-3">账号 / 任务</th>
                  <th className="px-4 py-3 text-right">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredRows.map((row) => {
                  const status = normalizeStatus(row);
                  const selected = selectedSlot?.key === row.key;
                  return (
                    <tr key={row.key} className={cn('transition hover:bg-slate-50', !row.active && 'bg-slate-50/60', selected && 'bg-blue-50/80 ring-1 ring-inset ring-blue-200')}>
                      <td className="px-4 py-3 align-top">
                        <div className="flex items-center gap-2">
                          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-900 text-sm font-black text-white">#{row.slot}</div>
                          <div className="min-w-0">
                            <div className="text-xs font-black text-slate-500">本机 {row.local_index || '--'}</div>
                            <div className="mt-0.5 max-w-[140px] truncate text-[10px] font-medium text-slate-400">{row.source || '--'}</div>
                          </div>
                          {row.conflict && <AlertTriangle className="h-4 w-4 text-rose-500" />}
                          {!row.can_update && <span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] font-black text-slate-400">只读</span>}
                        </div>
                      </td>
                      <td className="px-4 py-3 align-top">
                        <div className="max-w-[230px] truncate text-sm font-black text-slate-800">{row.device_name || '--'}</div>
                        <div className="mt-1 flex flex-wrap gap-x-2 gap-y-1 text-[11px] font-medium text-slate-400">
                          <span>{row.device_ip || row.host_ip || '--'}</span>
                          <span>API {row.api_port || '--'}</span>
                          <span>ADB {row.adb_port || '--'}</span>
                        </div>
                        <div className="mt-0.5 max-w-[260px] truncate text-[11px] text-slate-400">{row.host_api_url || '--'}</div>
                      </td>
                      <td className="px-4 py-3 align-top">
                        <div className={cn('font-mono text-base font-black tabular-nums', toNumber(row.order_id) > 0 ? 'text-slate-900' : 'text-amber-600')}>
                          {orderLabel(row.order_id)}
                        </div>
                        {!row.active && row.disabled_reason && (
                          <div className="mt-1 max-w-[180px] truncate text-[11px] text-slate-400">{row.disabled_reason}</div>
                        )}
                        {row.conflict_reasons.length > 0 && (
                          <div className="mt-1 max-w-[210px] truncate text-[11px] font-bold text-rose-600">{row.conflict_reasons[0]}</div>
                        )}
                      </td>
                      <td className="px-4 py-3 align-top">
                        <span className={cn('inline-flex rounded-full border px-2 py-1 text-xs font-black', statusToneMap[status] || statusToneMap.configured)}>
                          {statusLabelMap[status] || status}
                        </span>
                        {row.host_api_error && <div className="mt-1 max-w-[170px] truncate text-[11px] text-rose-600">{row.host_api_error}</div>}
                        {row.proxy_ip && <div className="mt-1 max-w-[170px] truncate text-[11px] text-slate-400">代理 {row.proxy_ip}</div>}
                      </td>
                      <td className="px-4 py-3 align-top">
                        <div className="max-w-[190px] truncate text-sm font-semibold text-slate-700">{row.account_name || row.task_name || '--'}</div>
                        <div className="mt-0.5 max-w-[190px] truncate text-[11px] text-slate-400">{row.task_status || row.proxy_region || row.runtime_ip || '--'}</div>
                      </td>
                      <td className="px-4 py-3 align-top">
                        <div className="flex justify-end gap-2">
                          <IconButton title="复制配置" onClick={() => copySlotSnippet(row)}>
                            <Copy className="h-4 w-4" />
                          </IconButton>
                          {row.active ? (
                            <IconButton title="解绑" onClick={() => releaseSlot(row)} disabled={busySlot === row.slot}>
                              {busySlot === row.slot ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Unlink className="h-4 w-4" />}
                            </IconButton>
                          ) : (
                            <IconButton title="启用" onClick={() => enableSlot(row)} disabled={busySlot === row.slot}>
                              {busySlot === row.slot ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Power className="h-4 w-4" />}
                            </IconButton>
                          )}
                          <button
                            onClick={() => {
                              setSelectedSlotKey(row.key);
                              setPanelMode('edit');
                            }}
                            className={cn(
                              'inline-flex h-8 w-8 items-center justify-center rounded-lg text-white transition',
                              selected ? 'bg-blue-600' : 'bg-slate-900 hover:bg-slate-800',
                            )}
                            title="编辑"
                          >
                            <Edit3 className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        <WorkbenchPanel
          mode={panelMode}
          setMode={setPanelMode}
          slot={selectedSlot}
          editForm={editForm}
          setEditForm={setEditForm}
          onSave={saveSlot}
          form={deviceForm}
          setForm={setDeviceForm}
          suggestionOrders={suggestionOrders}
          setSuggestionOrders={setSuggestionOrders}
          setPreview={setPreview}
          preview={preview}
          previewing={previewing}
          discovering={discovering}
          saving={saving}
          discovery={discovery}
          suggestions={suggestions}
          missingOrders={missingSuggestionOrders}
          canCreate={canCreate}
          onDiscover={() => discoverDevices(true)}
          onPreview={previewDevice}
          onCreate={createDevice}
        />
      </section>
    </div>
  );
}

function TopMetric({
  icon: Icon,
  label,
  value,
  tone,
}: {
  icon: any;
  label: string;
  value: number | string;
  tone: 'slate' | 'blue' | 'emerald' | 'amber' | 'rose';
}) {
  const toneClass = {
    slate: 'text-slate-950',
    blue: 'text-blue-700',
    emerald: 'text-emerald-700',
    amber: 'text-amber-700',
    rose: 'text-rose-700',
  }[tone];
  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
      <div className="flex items-center gap-1.5 text-[10px] font-black text-slate-400">
        <Icon className="h-3.5 w-3.5" />
        {label}
      </div>
      <div className={cn('mt-1 text-lg font-black tabular-nums', toneClass)}>{value}</div>
    </div>
  );
}

function Notice({ type, text }: { type: 'success' | 'error' | 'warning'; text: string }) {
  return (
    <div className={cn(
      'rounded-lg border px-3 py-2 text-sm font-bold',
      type === 'success' && 'border-emerald-200 bg-emerald-50 text-emerald-700',
      type === 'error' && 'border-rose-200 bg-rose-50 text-rose-700',
      type === 'warning' && 'border-amber-200 bg-amber-50 text-amber-700',
    )}>
      {text}
    </div>
  );
}

function SegmentedFilter({ value, onChange }: { value: FilterStatus; onChange: (value: FilterStatus) => void }) {
  const items: Array<{ value: FilterStatus; label: string }> = [
    { value: 'all', label: '全部' },
    { value: 'active', label: '启用' },
    { value: 'disabled', label: '已解绑' },
    { value: 'conflict', label: '冲突' },
    { value: 'missing_order', label: '缺订单' },
    { value: 'unreachable', label: '不可达' },
  ];
  return (
    <div className="flex h-9 overflow-hidden rounded-lg border border-slate-200 bg-white p-1">
      {items.map((item) => (
        <button
          key={item.value}
          onClick={() => onChange(item.value)}
          className={cn(
            'rounded-md px-2.5 text-xs font-black transition',
            value === item.value ? 'bg-slate-900 text-white' : 'text-slate-500 hover:bg-slate-50',
          )}
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}

function IconButton({
  title,
  onClick,
  disabled = false,
  children,
}: {
  title: string;
  onClick: () => void;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 transition hover:bg-slate-50 hover:text-slate-900 disabled:opacity-50"
      title={title}
    >
      {children}
    </button>
  );
}

function WorkbenchPanel({
  mode,
  setMode,
  slot,
  editForm,
  setEditForm,
  onSave,
  form,
  setForm,
  suggestionOrders,
  setSuggestionOrders,
  setPreview,
  preview,
  previewing,
  discovering,
  saving,
  discovery,
  suggestions,
  missingOrders,
  canCreate,
  onDiscover,
  onPreview,
  onCreate,
}: {
  mode: PanelMode;
  setMode: (mode: PanelMode) => void;
  slot: SlotRow | null;
  editForm: typeof emptyEditForm;
  setEditForm: React.Dispatch<React.SetStateAction<typeof emptyEditForm>>;
  onSave: () => void;
  form: typeof emptyDeviceForm;
  setForm: React.Dispatch<React.SetStateAction<typeof emptyDeviceForm>>;
  suggestionOrders: Record<string, string>;
  setSuggestionOrders: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  setPreview: React.Dispatch<React.SetStateAction<any | null>>;
  preview: any | null;
  previewing: boolean;
  discovering: boolean;
  saving: boolean;
  discovery: any | null;
  suggestions: SlotBinding[];
  missingOrders: number;
  canCreate: boolean;
  onDiscover: () => void;
  onPreview: () => void;
  onCreate: () => void;
}) {
  return (
    <aside className="flex min-h-0 flex-col bg-slate-50">
      <div className="shrink-0 border-b border-slate-200 bg-white px-4 py-3">
        <div className="grid grid-cols-2 gap-1 rounded-lg border border-slate-200 bg-slate-50 p-1">
          <button
            onClick={() => setMode('edit')}
            className={cn(
              'inline-flex h-9 items-center justify-center gap-2 rounded-md text-xs font-black transition',
              mode === 'edit' ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-500 hover:text-slate-800',
            )}
          >
            <Edit3 className="h-4 w-4" />
            编辑绑定
          </button>
          <button
            onClick={() => setMode('scan')}
            className={cn(
              'inline-flex h-9 items-center justify-center gap-2 rounded-md text-xs font-black transition',
              mode === 'scan' ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-500 hover:text-slate-800',
            )}
          >
            <ScanLine className="h-4 w-4" />
            扫描新设备
          </button>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-hidden">
        {mode === 'edit' ? (
          <SlotEditor
            slot={slot}
            editForm={editForm}
            setEditForm={setEditForm}
            onSave={onSave}
            saving={saving}
          />
        ) : (
          <DeviceDiscoveryPanel
            form={form}
            setForm={setForm}
            suggestionOrders={suggestionOrders}
            setSuggestionOrders={setSuggestionOrders}
            setPreview={setPreview}
            preview={preview}
            previewing={previewing}
            discovering={discovering}
            saving={saving}
            discovery={discovery}
            suggestions={suggestions}
            missingOrders={missingOrders}
            canCreate={canCreate}
            onDiscover={onDiscover}
            onPreview={onPreview}
            onCreate={onCreate}
          />
        )}
      </div>
    </aside>
  );
}

function SlotEditor({
  slot,
  editForm,
  setEditForm,
  onSave,
  saving,
}: {
  slot: SlotRow | null;
  editForm: typeof emptyEditForm;
  setEditForm: React.Dispatch<React.SetStateAction<typeof emptyEditForm>>;
  onSave: () => void;
  saving: boolean;
}) {
  const update = (key: keyof typeof emptyEditForm, value: string | boolean) => {
    setEditForm((prev) => ({ ...prev, [key]: value }));
  };

  if (!slot) {
    return (
      <div className="min-h-0 bg-slate-50 p-5">
        <div className="flex h-full flex-col items-center justify-center rounded-lg border border-dashed border-slate-200 bg-white px-6 text-center text-sm font-medium text-slate-400">
          <Smartphone className="mb-3 h-8 w-8" />
          暂无坑位
        </div>
      </div>
    );
  }

  return (
    <div className="h-full min-h-0 overflow-auto bg-slate-50 custom-scrollbar">
      <div className="sticky top-0 z-10 border-b border-slate-200 bg-white px-5 py-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[11px] font-black uppercase tracking-widest text-blue-600">编辑坑位 #{slot.slot}</div>
            <h2 className="mt-1 truncate text-base font-black text-slate-950">{slot.device_name || '未命名坑位'}</h2>
          </div>
          <span className={cn('shrink-0 rounded-full border px-2 py-1 text-xs font-black', editForm.enabled ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-slate-200 bg-slate-100 text-slate-500')}>
            {editForm.enabled ? '启用' : '已解绑'}
          </span>
        </div>
      </div>

      <div className="space-y-4 p-5">
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="mb-3 flex items-center justify-between gap-3">
            <div>
              <div className="text-sm font-black text-slate-900">使用状态</div>
              <div className="mt-0.5 text-xs font-medium text-slate-400">关闭后注册和养号不再使用</div>
            </div>
            <button
              onClick={() => update('enabled', !editForm.enabled)}
              className={cn(
                'relative h-7 w-12 rounded-full transition',
                editForm.enabled ? 'bg-emerald-500' : 'bg-slate-300',
              )}
              title={editForm.enabled ? '启用' : '已解绑'}
            >
              <span className={cn('absolute top-1 h-5 w-5 rounded-full bg-white shadow transition', editForm.enabled ? 'left-6' : 'left-1')} />
            </button>
          </div>
          {!editForm.enabled && (
            <Field
              label="解绑原因"
              value={editForm.disabled_reason}
              onChange={(value) => update('disabled_reason', value)}
              placeholder="例如：手动解绑，暂不参与注册和养号"
            />
          )}
        </div>

        {slot.conflict_reasons.length > 0 && (
          <Notice type="error" text={slot.conflict_reasons.join('；')} />
        )}

        {!slot.can_update && (
          <Notice type="warning" text="这是旧停用记录或运行态补充记录，只用于排查，不会直接改写正式绑定。" />
        )}

        <div className="grid gap-3">
          <Field label="IP 订单号" value={editForm.order_id} onChange={(value) => update('order_id', value)} placeholder="订单号" />
          <Field label="云机名称" value={editForm.device_name} onChange={(value) => update('device_name', value)} placeholder="云机名称" />
          <Field label="设备 IP" value={editForm.device_ip} onChange={(value) => update('device_ip', value)} placeholder="192.168.2.xxx" />
          <Field label="接口地址" value={editForm.host_api_url} onChange={(value) => update('host_api_url', value)} placeholder="http://192.168.2.xxx:8000" />
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="mb-3 text-sm font-black text-slate-900">端口和索引</div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="本机坑位" value={editForm.local_index} onChange={(value) => update('local_index', value)} />
            <Field label="API 端口" value={editForm.api_port} onChange={(value) => update('api_port', value)} />
            <Field label="ADB 端口" value={editForm.adb_port} onChange={(value) => update('adb_port', value)} />
            <Field label="接口版本" value={editForm.api_version} onChange={(value) => update('api_version', value)} />
          </div>
          <label className="mt-3 flex items-center gap-2 text-xs font-bold text-slate-600">
            <input
              type="checkbox"
              checked={editForm.ensure_running}
              onChange={(event) => update('ensure_running', event.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-blue-600"
            />
            需要运行态
          </label>
        </div>

        <Field label="内部名称" value={editForm.name} onChange={(value) => update('name', value)} placeholder="slot-xx-live" />

        <button
          onClick={onSave}
          disabled={saving || !slot.can_update}
          className="flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 text-sm font-black text-white transition hover:bg-blue-700 disabled:opacity-60"
        >
          {saving ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
          保存绑定
        </button>
      </div>
    </div>
  );
}

function DeviceDiscoveryPanel({
  form,
  setForm,
  suggestionOrders,
  setSuggestionOrders,
  setPreview,
  preview,
  previewing,
  discovering,
  saving,
  discovery,
  suggestions,
  missingOrders,
  canCreate,
  onDiscover,
  onPreview,
  onCreate,
}: {
  form: typeof emptyDeviceForm;
  setForm: React.Dispatch<React.SetStateAction<typeof emptyDeviceForm>>;
  suggestionOrders: Record<string, string>;
  setSuggestionOrders: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  setPreview: React.Dispatch<React.SetStateAction<any | null>>;
  preview: any | null;
  previewing: boolean;
  discovering: boolean;
  saving: boolean;
  discovery: any | null;
  suggestions: SlotBinding[];
  missingOrders: number;
  canCreate: boolean;
  onDiscover: () => void;
  onPreview: () => void;
  onCreate: () => void;
}) {
  const scannedHosts = Array.isArray(discovery?.hosts) ? discovery.hosts : [];
  const updateSuggestionOrder = (row: SlotBinding, value: string) => {
    setSuggestionOrders((prev) => ({ ...prev, [suggestionKey(row)]: value }));
    setPreview(null);
  };

  return (
    <div className="h-full min-h-0 overflow-auto bg-white custom-scrollbar">
      <div className="sticky top-0 z-10 border-b border-slate-200 bg-white px-5 py-4">
        <div className="flex items-center gap-2 text-[11px] font-black uppercase tracking-widest text-blue-600">
          <Plus className="h-4 w-4" />
          新设备
        </div>
        <h2 className="mt-1 text-base font-black text-slate-950">扫描和保存</h2>
      </div>

      <div className="space-y-4 p-5">
        <Field
          label="额外设备 IP"
          value={form.extra_hosts}
          onChange={(value) => {
            setForm((prev) => ({ ...prev, extra_hosts: value }));
            setPreview(null);
          }}
          placeholder="可不填；多个 IP 用逗号分隔"
          multiline
        />
        <button
          onClick={onDiscover}
          disabled={discovering}
          className="flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 text-sm font-black text-white transition hover:bg-slate-800 disabled:opacity-60"
        >
          {discovering ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
          扫描
        </button>

        <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
          <div className="text-xs font-black text-slate-500">扫描结果</div>
          <div className="mt-2 text-2xl font-black text-slate-950">{suggestions.length}</div>
          <div className="mt-1 text-xs font-medium text-slate-400">个未管理坑位</div>
          {scannedHosts.length > 0 && (
            <div className="mt-3 space-y-1">
              {scannedHosts.map((host: any) => (
                <div key={`${host.host_ip}-${host.host_api_url}`} className={cn('truncate text-[11px] font-bold', host.ok ? 'text-emerald-600' : 'text-rose-600')}>
                  {host.host_ip} · {host.ok ? `${host.count} 台` : '不可达'}
                </div>
              ))}
            </div>
          )}
        </div>

        {missingOrders > 0 && <Notice type="warning" text={`还有 ${missingOrders} 个坑位未填订单号`} />}

        {suggestions.length > 0 ? (
          <div className="space-y-2">
            {suggestions.map((row) => (
              <div key={suggestionKey(row)} className="rounded-lg border border-slate-200 bg-white p-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-black text-slate-900">#{row.slot} · 本机 {row.local_index}</div>
                    <div className="mt-0.5 truncate text-xs text-slate-400">{row.host_ip || row.device_ip} · {row.device_name}</div>
                  </div>
                </div>
                <input
                  value={suggestionOrders[suggestionKey(row)] ?? String(row.order_id || '')}
                  onChange={(event) => updateSuggestionOrder(row, event.target.value)}
                  placeholder="IP 订单"
                  className="mt-3 h-9 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 font-mono text-sm font-bold text-slate-700 outline-none focus:border-blue-500 focus:bg-white"
                />
              </div>
            ))}
          </div>
        ) : (
          <div className="flex min-h-[220px] flex-col items-center justify-center rounded-lg border border-dashed border-slate-200 bg-slate-50 px-8 text-center text-sm font-medium text-slate-400">
            <DatabaseBackup className="mb-3 h-8 w-8" />
            暂无新坑位
          </div>
        )}

        <div className="grid grid-cols-2 gap-2">
          <button
            onClick={onPreview}
            disabled={previewing || suggestions.length === 0}
            className="flex h-10 items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-sm font-black text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
          >
            {previewing ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Eye className="h-4 w-4" />}
            检查
          </button>
          <button
            onClick={onCreate}
            disabled={!canCreate || saving}
            className="flex h-10 items-center justify-center gap-2 rounded-lg bg-blue-600 px-3 text-sm font-black text-white transition hover:bg-blue-700 disabled:opacity-50"
          >
            {saving ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            保存
          </button>
        </div>

        {preview && (
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
            <div className="mb-3 flex items-center gap-2 text-sm font-black text-slate-900">
              {preview.validation?.ok ? <CheckCircle2 className="h-4 w-4 text-emerald-600" /> : <AlertTriangle className="h-4 w-4 text-rose-600" />}
              {preview.validation?.ok ? '检查通过' : '检查未通过'}
            </div>
            {preview.validation?.errors?.length > 0 && <Notice type="error" text={preview.validation.errors.join('；')} />}
            <div className="mt-3 space-y-2">
              {(preview.bindings || []).map((row: SlotBinding) => (
                <div key={row.slot} className="grid grid-cols-[48px_1fr_100px] gap-2 rounded-lg bg-white px-3 py-2 text-xs font-bold text-slate-600">
                  <span className="text-slate-950">#{row.slot}</span>
                  <span className="truncate">{row.device_name}</span>
                  <span className="truncate font-mono">{row.order_id || '未填'}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function Field({
  label,
  value,
  onChange,
  placeholder = '',
  multiline = false,
}: {
  label: string;
  value: string | number;
  onChange: (value: string) => void;
  placeholder?: string;
  multiline?: boolean;
}) {
  return (
    <label className="block">
      <span className="text-xs font-black text-slate-500">{label}</span>
      {multiline ? (
        <textarea
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder={placeholder}
          rows={3}
          className="mt-1 w-full resize-none rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 outline-none transition focus:border-blue-500"
        />
      ) : (
        <input
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder={placeholder}
          className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700 outline-none transition focus:border-blue-500"
        />
      )}
    </label>
  );
}
