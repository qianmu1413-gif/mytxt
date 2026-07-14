import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  Database,
  Download,
  History,
  LoaderCircle,
  MapPin,
  Network,
  RefreshCw,
  RotateCcw,
  Search,
  Smartphone,
  UserRound,
} from 'lucide-react';
import { cn } from '../lib/utils';
import { buildBrandAvatar } from '../lib/brand';
import {
  createXhsAppRestoreJob,
  fetchAccountInventory,
  fetchAccountOverview,
  fetchSlotTopology,
  fetchXhsAppPackages,
  fetchXhsAppRestoreJobs,
  formatDateTime,
  normalizeApiErrorMessage,
} from '../data/controlCenter.js';
import { toAssetUrl } from '../data/http.js';

const LOCAL_XHS_PACKAGE_JOB_ID = 'local_xhs_packages';

type PackageFilter = 'all' | 'restorable' | 'restored' | 'missing_manifest';

type SlotOption = {
  key: string;
  id: number | null;
  slotIndex: number;
  localIndex: number;
  label: string;
  subtitle: string;
  cloudName: string;
  hostIp: string;
  runtimeIp: string;
  proxyIp: string;
  proxyRegion: string;
  status: string;
  isRunning: boolean;
};

type XhsPackageAsset = {
  id: string;
  packageId: string;
  jobId: string;
  artifactName: string;
  displayArtifactName: string;
  account: any | null;
  accountId: number | null;
  accountName: string;
  accountIdentity: string;
  accountAvatarUrl: string;
  phone: string;
  status: string;
  backupAt: string;
  registerAt: string;
  ipAddress: string;
  ipRegion: string;
  sourceCloudName: string;
  sourceSlotIndex: number | null;
  sourceRoot: string;
  sizeBytes: number;
  downloadUrl: string;
  hasManifest: boolean;
  strictCloneReady: boolean;
  strictCloneSummary: string;
  restoreReady: boolean;
  restoreCount: number;
  warnings: string[];
};

const emptyRestoreForm = {
  target_slot_key: '',
  target_index: 1,
  target_cloud_name: '',
};

const statusLabelMap: Record<string, string> = {
  queued: '排队中',
  running: '执行中',
  completed: '已完成',
  completed_with_errors: '部分完成',
  completed_with_warnings: '已完成(告警)',
  failed: '失败',
  interrupted: '中断',
  success: '可用',
  active: '正常',
  pending: '待完善',
  banned: '异常',
  offline: '离线',
};

const statusToneMap: Record<string, string> = {
  queued: 'border-slate-200 bg-slate-100 text-slate-600',
  running: 'border-amber-200 bg-amber-50 text-amber-700',
  completed: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  completed_with_errors: 'border-amber-200 bg-amber-50 text-amber-700',
  completed_with_warnings: 'border-amber-200 bg-amber-50 text-amber-700',
  failed: 'border-rose-200 bg-rose-50 text-rose-700',
  interrupted: 'border-rose-200 bg-rose-50 text-rose-700',
  success: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  active: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  pending: 'border-amber-200 bg-amber-50 text-amber-700',
  banned: 'border-rose-200 bg-rose-50 text-rose-700',
  offline: 'border-slate-200 bg-slate-100 text-slate-600',
};

const cleanText = (value: any) => String(value ?? '').trim();

const normalizeKey = (value: any) => cleanText(value).toLowerCase();

const isBlank = (value: any) => {
  if (value === undefined || value === null) return true;
  if (typeof value === 'string') return value.trim() === '';
  if (Array.isArray(value)) return value.length === 0;
  return false;
};

const toNumberOrNull = (value: any) => {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : null;
};

const toDownloadUrl = (path: string) => {
  const text = cleanText(path);
  return text ? toAssetUrl(text) : '';
};

const fileNameFromPath = (value: any) => {
  const text = cleanText(value).replaceAll('\\', '/');
  return text.split('/').filter(Boolean).pop() || text;
};

const compactPathLabel = (value: any) => {
  const parts = cleanText(value).replaceAll('\\', '/').split('/').filter(Boolean);
  if (!parts.length) return '';
  return parts.slice(-2).join('/');
};

const formatSize = (bytes: number) => {
  if (!bytes) return '--';
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(2)} GB`;
  if (bytes >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
};

const formatShortTime = (value: string) => (value ? formatDateTime(value, 'MM-DD HH:mm') : '--');

const formatDate = (value: string) => (value ? formatDateTime(value, 'YYYY-MM-DD') : '未记录');

const pickAccountName = (account: any = {}) => (
  cleanText(account.current_name)
  || cleanText(account.display_name)
  || cleanText(account.nickname)
  || cleanText(account.account_display)
  || cleanText(account.phone)
  || cleanText(account.xhs_user_id)
  || (account.id ? `账号 ${account.id}` : '')
  || '未命名账号'
);

const buildAccountKey = (account: any = {}) => {
  if (account.id !== undefined && account.id !== null && account.id !== '') return `id:${account.id}`;
  const identity = cleanText(account.xhs_user_id || account.phone || account.current_name || account.display_name || account.nickname);
  if (identity) return `identity:${normalizeKey(identity)}`;
  const cloudName = cleanText(account.current_cloud_name || account.bound_device_name);
  if (cloudName) return `cloud:${normalizeKey(cloudName)}`;
  return `account:${Math.random().toString(36).slice(2)}`;
};

const mergeAccounts = (overviewAccounts: any[], inventoryAccounts: any[]) => {
  const merged = new Map<string, any>();
  [...overviewAccounts, ...inventoryAccounts].forEach((account) => {
    const key = buildAccountKey(account);
    const existing = merged.get(key);
    if (!existing) {
      merged.set(key, { ...account });
      return;
    }
    const next = { ...existing };
    Object.entries(account).forEach(([field, value]) => {
      if (isBlank(next[field]) && !isBlank(value)) {
        next[field] = value;
      }
    });
    merged.set(key, next);
  });
  return [...merged.values()];
};

const inferSlotIndex = (...values: any[]) => {
  for (const value of values) {
    const text = cleanText(value);
    if (!text) continue;
    const direct = toNumberOrNull(text);
    if (direct) return direct;
    const match = text.match(/(?:slot|坑位)[-_ ]?(\d+)/i);
    if (match) return toNumberOrNull(match[1]);
  }
  return null;
};

const ownerFromSnapshot = (snapshot: any = {}) => {
  const owner = snapshot?.owner_profile || {};
  return {
    name: cleanText(owner.owner_name),
    redId: cleanText(owner.owner_red_id),
    userId: cleanText(owner.owner_user_id),
    avatarUrl: cleanText(owner.owner_avatar_url || owner.owner_avatar_local_path),
  };
};

const buildSlotOptions = (slots: any[]): SlotOption[] => {
  return (slots || [])
    .map((slot: any) => {
      const slotIndex = toNumberOrNull(slot.target_index || slot.index_num) || 0;
      const localIndex = toNumberOrNull(slot.local_index || slot.index_num) || slotIndex;
      const activeCloud = slot.active_cloud || {};
      const activeDevice = slot.active_device || {};
      const hostIp = cleanText(slot.host_ip);
      const key = cleanText(slot.slot_code) || `${hostIp || 'host'}:${localIndex}:${slot.id || slotIndex}`;
      const cloudName = cleanText(activeCloud.cloud_name);
      return {
        key,
        id: toNumberOrNull(slot.id),
        slotIndex,
        localIndex,
        label: `坑位 ${slotIndex || localIndex}`,
        subtitle: [
          hostIp,
          localIndex && localIndex !== slotIndex ? `本机 ${localIndex}` : '',
          cloudName || '空坑位',
        ].filter(Boolean).join(' · '),
        cloudName,
        hostIp,
        runtimeIp: cleanText(activeCloud.runtime_ip),
        proxyIp: cleanText(activeDevice.proxy_ip),
        proxyRegion: cleanText(activeDevice.proxy_region),
        status: cleanText(activeCloud.status || slot.last_sync_status || 'unknown').toLowerCase(),
        isRunning: Boolean(activeCloud.is_running),
      };
    })
    .filter((slot) => slot.slotIndex > 0)
    .sort((left, right) => left.slotIndex - right.slotIndex);
};

const addIndexValue = (index: Map<string, any>, value: any, account: any) => {
  const key = normalizeKey(value);
  if (key && !index.has(key)) index.set(key, account);
};

const buildAccountIndex = (accounts: any[]) => {
  const byIdentity = new Map<string, any>();
  const byCloud = new Map<string, any>();
  accounts.forEach((account) => {
    [
      account.xhs_user_id,
      account.phone,
      account.current_name,
      account.nickname,
      account.display_name,
      ...(Array.isArray(account.name_history) ? account.name_history : []),
    ].forEach((value) => addIndexValue(byIdentity, value, account));
    [
      account.current_cloud_name,
      account.current_device_name,
      account.bound_device_name,
    ].forEach((value) => addIndexValue(byCloud, value, account));
  });
  return { byIdentity, byCloud };
};

const findAccountForPackage = (item: any, accountIndex: ReturnType<typeof buildAccountIndex>) => {
  const owner = ownerFromSnapshot(item.source_xhs_snapshot);
  const candidates = [
    item.account_red_id,
    item.account_user_id,
    item.account_display,
    item.account_name,
    owner.redId,
    owner.userId,
    owner.name,
  ].map(normalizeKey).filter(Boolean);
  for (const candidate of candidates) {
    const account = accountIndex.byIdentity.get(candidate);
    if (account) return account;
  }
  return accountIndex.byCloud.get(normalizeKey(item.cloud_name)) || null;
};

const buildRestoreCounter = (xhsRestoreJobs: any[]) => {
  const counter = new Map<string, Set<string>>();
  const addKey = (key: string, jobKey: string) => {
    if (!key || key === '::') return;
    const bucket = counter.get(key) || new Set<string>();
    bucket.add(jobKey);
    counter.set(key, bucket);
  };
  xhsRestoreJobs.forEach((job: any, index: number) => {
    const jobKey = cleanText(job.job_id) || `restore:${index}`;
    const sourceJobId = cleanText(job.source_job_id || LOCAL_XHS_PACKAGE_JOB_ID);
    const artifactName = cleanText(job.source_artifact_name);
    const archiveName = fileNameFromPath(job.source_archive_path);
    addKey(`${sourceJobId}::${artifactName}`, jobKey);
    addKey(`${LOCAL_XHS_PACKAGE_JOB_ID}::${artifactName}`, jobKey);
    addKey(`${LOCAL_XHS_PACKAGE_JOB_ID}::${archiveName}`, jobKey);
  });
  return counter;
};

const buildPackageAssets = (
  packages: any[],
  accounts: any[],
  xhsRestoreJobs: any[],
): XhsPackageAsset[] => {
  const accountIndex = buildAccountIndex(accounts);
  const restoreCounter = buildRestoreCounter(xhsRestoreJobs);
  return (packages || []).map((item: any, index: number) => {
    const owner = ownerFromSnapshot(item.source_xhs_snapshot);
    const account = findAccountForPackage(item, accountIndex);
    const packageId = cleanText(item.package_id || item.artifact_name);
    const displayArtifactName = cleanText(item.display_artifact_name) || fileNameFromPath(item.artifact_local_path) || cleanText(item.artifact_name);
    const keyByPackage = `${LOCAL_XHS_PACKAGE_JOB_ID}::${packageId}`;
    const keyByName = `${LOCAL_XHS_PACKAGE_JOB_ID}::${displayArtifactName}`;
    const restoreJobIds = new Set<string>();
    [keyByPackage, keyByName].forEach((key) => {
      restoreCounter.get(key)?.forEach((jobKey) => restoreJobIds.add(jobKey));
    });
    const status = cleanText(item.status || 'success').toLowerCase();
    const backupAt = cleanText(item.backup_at || item.finished_at || item.started_at);
    const accountName = cleanText(
      account?.current_name
      || account?.display_name
      || account?.nickname
      || item.account_name
      || owner.name
      || item.account_display,
    ) || '未识别账号';
    const accountIdentity = cleanText(account?.xhs_user_id || item.account_red_id || item.account_user_id || owner.redId || owner.userId || account?.phone);
    const avatar = cleanText(account?.avatar_url || account?.avatar_local_path || owner.avatarUrl);
    const hasManifest = Boolean(item.has_manifest);
    const strictCloneReady = Boolean(item.strict_clone_ready);
    return {
      id: packageId || `${displayArtifactName}:${index}`,
      packageId,
      jobId: LOCAL_XHS_PACKAGE_JOB_ID,
      artifactName: packageId,
      displayArtifactName,
      account,
      accountId: toNumberOrNull(account?.id),
      accountName,
      accountIdentity,
      accountAvatarUrl: avatar,
      phone: cleanText(account?.phone),
      status,
      backupAt,
      registerAt: cleanText(account?.register_date || account?.created_at),
      ipAddress: cleanText(account?.current_ip || account?.current_runtime_ip || item.source_proxy_ip || item.source_host_ip),
      ipRegion: cleanText(account?.proxy_region || account?.current_host_ip),
      sourceCloudName: cleanText(item.cloud_name),
      sourceSlotIndex: toNumberOrNull(account?.current_slot_index) || inferSlotIndex(item.cloud_name, displayArtifactName, item.source_root),
      sourceRoot: cleanText(item.source_root),
      sizeBytes: Number(item.archive_size_bytes || 0),
      downloadUrl: toDownloadUrl(item.download_url),
      hasManifest,
      strictCloneReady,
      strictCloneSummary: cleanText(item.strict_clone_summary),
      restoreReady: status === 'success' && hasManifest && strictCloneReady,
      restoreCount: restoreJobIds.size,
      warnings: Array.isArray(item.warnings) ? item.warnings : [],
    };
  }).sort((left, right) => {
    const leftTime = new Date(left.registerAt || left.backupAt || 0).getTime() || 0;
    const rightTime = new Date(right.registerAt || right.backupAt || 0).getTime() || 0;
    if (leftTime !== rightTime) return rightTime - leftTime;
    return left.accountName.localeCompare(right.accountName, 'zh-CN');
  });
};

export default function BackupCenter() {
  const [slots, setSlots] = useState<any[]>([]);
  const [accounts, setAccounts] = useState<any[]>([]);
  const [packages, setPackages] = useState<any[]>([]);
  const [xhsRestoreJobs, setXhsRestoreJobs] = useState<any[]>([]);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<PackageFilter>('all');
  const [loadingContext, setLoadingContext] = useState(false);
  const [loadingPackages, setLoadingPackages] = useState(false);
  const [submittingAction, setSubmittingAction] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [restoreDialogOpen, setRestoreDialogOpen] = useState(false);
  const [selectedAsset, setSelectedAsset] = useState<XhsPackageAsset | null>(null);
  const [restoreForm, setRestoreForm] = useState({ ...emptyRestoreForm });

  const loadContext = async () => {
    setLoadingContext(true);
    try {
      const [slotResult, accountOverviewResult, accountInventoryResult] = await Promise.all([
        fetchSlotTopology({ syncBefore: false }),
        fetchAccountOverview({ limit: 5000, includeHidden: true }),
        fetchAccountInventory({ limit: 5000, includeHidden: true }),
      ]);
      const overviewAccounts = accountOverviewResult.data?.accounts || [];
      const inventoryAccounts = accountInventoryResult.items || [];
      setSlots(slotResult.items || []);
      setAccounts(mergeAccounts(overviewAccounts, inventoryAccounts));
      const firstError = [slotResult, accountOverviewResult, accountInventoryResult].find((item: any) => item.source === 'error');
      if (firstError) {
        setFeedback({ type: 'error', text: firstError.message || '基础数据加载失败，当前会用已返回的数据继续展示' });
      }
    } finally {
      setLoadingContext(false);
    }
  };

  const loadPackages = async () => {
    setLoadingPackages(true);
    try {
      const [packageResult, restoreResult] = await Promise.all([
        fetchXhsAppPackages({ limit: 5000 }),
        fetchXhsAppRestoreJobs({ limit: 5000 }),
      ]);
      setPackages(packageResult.items || []);
      setXhsRestoreJobs(restoreResult.items || []);
      const firstError = [packageResult, restoreResult].find((item: any) => item.source === 'error');
      if (firstError) {
        setFeedback({ type: 'error', text: firstError.message || '小红书数据包加载失败' });
      }
    } finally {
      setLoadingPackages(false);
    }
  };

  useEffect(() => {
    void loadContext();
    void loadPackages();
  }, []);

  const slotOptions = useMemo(() => buildSlotOptions(slots), [slots]);
  const packageAssets = useMemo(
    () => buildPackageAssets(packages, accounts, xhsRestoreJobs),
    [accounts, packages, xhsRestoreJobs],
  );

  const filteredAssets = useMemo(() => {
    const keyword = search.trim().toLowerCase();
    return packageAssets.filter((asset) => {
      const filterMatched = (
        filter === 'all'
        || (filter === 'restorable' && asset.restoreReady)
        || (filter === 'restored' && asset.restoreCount > 0)
        || (filter === 'missing_manifest' && !asset.restoreReady)
      );
      const searchMatched = !keyword || [
        asset.accountName,
        asset.accountIdentity,
        asset.phone,
        asset.ipAddress,
        asset.ipRegion,
        asset.displayArtifactName,
        asset.sourceCloudName,
        asset.sourceRoot,
      ].join(' ').toLowerCase().includes(keyword);
      return filterMatched && searchMatched;
    });
  }, [filter, packageAssets, search]);

  const summary = useMemo(() => {
    const accountKeys = new Set(packageAssets.map((asset) => asset.accountIdentity || asset.accountName).filter(Boolean));
    return {
      packages: packageAssets.length,
      visible: filteredAssets.length,
      accounts: accountKeys.size,
      restorable: packageAssets.filter((asset) => asset.restoreReady).length,
      restored: packageAssets.filter((asset) => asset.restoreCount > 0).length,
      restoreJobs: xhsRestoreJobs.length,
    };
  }, [filteredAssets.length, packageAssets, xhsRestoreJobs.length]);

  const applyTargetSlot = (slotKey: string) => {
    const slot = slotOptions.find((item) => item.key === slotKey);
    setRestoreForm((prev) => ({
      ...prev,
      target_slot_key: slot?.key || '',
      target_index: slot?.slotIndex || prev.target_index || 1,
      target_cloud_name: slot?.cloudName || '',
    }));
  };

  const openRestoreDialog = (asset: XhsPackageAsset) => {
    const defaultSlot = slotOptions.find((slot) => slot.slotIndex === asset.sourceSlotIndex && slot.cloudName)
      || slotOptions.find((slot) => slot.cloudName)
      || null;
    setSelectedAsset(asset);
    setRestoreForm({
      ...emptyRestoreForm,
      target_slot_key: defaultSlot?.key || '',
      target_index: defaultSlot?.slotIndex || asset.sourceSlotIndex || 1,
      target_cloud_name: defaultSlot?.cloudName || '',
    });
    setRestoreDialogOpen(true);
  };

  const submitRestore = async () => {
    if (!selectedAsset) return;
    const targetSlot = slotOptions.find((slot) => slot.key === restoreForm.target_slot_key) || null;
    const targetCloudName = cleanText(restoreForm.target_cloud_name || targetSlot?.cloudName);
    setSubmittingAction('restore');
    setFeedback(null);
    try {
      if (!selectedAsset.restoreReady) {
        throw new Error(selectedAsset.strictCloneSummary || '这个小红书数据包缺少严格恢复清单，不能直接创建恢复任务。');
      }
      if (!targetCloudName) {
        throw new Error('请选择当前已有云机的目标坑位。');
      }
      await createXhsAppRestoreJob({
        source_job_id: selectedAsset.jobId,
        artifact_name: selectedAsset.artifactName,
        target_cloud_name: targetCloudName,
        target_slot_index: Number(restoreForm.target_index),
        target_slot_id: targetSlot?.id || undefined,
        target_slot_key: targetSlot?.key || restoreForm.target_slot_key,
        target_slot_label: targetSlot?.label || '',
        label: `xhs-package-restore-${Date.now()}`,
      });
      setRestoreDialogOpen(false);
      setSelectedAsset(null);
      await loadPackages();
      setFeedback({ type: 'success', text: '小红书数据恢复任务已创建' });
    } catch (error: any) {
      setFeedback({ type: 'error', text: normalizeApiErrorMessage(error, '创建小红书数据恢复任务失败') });
    } finally {
      setSubmittingAction('');
    }
  };

  return (
    <div className="space-y-3 pb-8">
      <div className="rounded-lg border border-slate-200 bg-white px-4 py-3 shadow-sm">
        <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-black text-slate-900">小红书数据包恢复</h1>
              <span className="rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-black text-emerald-700">只恢复小红书数据</span>
            </div>
            <div className="mt-1 text-xs font-medium text-slate-500">
              本地小红书数据包 · 指定坑位恢复 · 原代理不可用时按固定链路换同市可用 IP
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <MiniStat label="数据包" value={summary.packages} />
            <MiniStat label="当前筛选" value={summary.visible} />
            <MiniStat label="账号" value={summary.accounts} />
            <MiniStat label="可恢复" value={summary.restorable} />
            <MiniStat label="已恢复包" value={summary.restored} />
            <MiniStat label="恢复任务" value={summary.restoreJobs} />
          </div>
        </div>
      </div>

      {feedback && (
        <div className={cn(
          'rounded-lg border px-4 py-2.5 text-sm font-bold',
          feedback.type === 'success'
            ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
            : 'border-rose-200 bg-rose-50 text-rose-700',
        )}>
          {feedback.text}
        </div>
      )}

      <div className="rounded-lg border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-col gap-2 border-b border-slate-200 px-4 py-3 xl:flex-row xl:items-center xl:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-[320px] max-w-full">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="搜索账号 / 小红书号 / IP / 坑位"
                className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50 pl-9 pr-3 text-sm font-medium text-slate-700 outline-none focus:border-emerald-500 focus:bg-white"
              />
            </div>
            <SegmentedFilter value={filter} onChange={setFilter} />
          </div>
          <button
            onClick={() => {
              void loadContext();
              void loadPackages();
            }}
            className="inline-flex h-9 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-sm font-bold text-slate-700"
          >
            <RefreshCw className={cn('h-4 w-4', (loadingContext || loadingPackages) && 'animate-spin')} />
            刷新
          </button>
        </div>

        <div className="overflow-hidden">
          <table className="w-full table-fixed text-left">
            <colgroup>
              <col className="w-[31%]" />
              <col className="w-[25%]" />
              <col className="w-[17%]" />
              <col className="w-[10%]" />
              <col className="w-[17%]" />
            </colgroup>
            <thead className="sticky top-0 z-10 border-b border-slate-200 bg-slate-50 text-[11px] font-black text-slate-500">
              <tr>
                <th className="px-3 py-2.5">账号</th>
                <th className="px-3 py-2.5">IP / 注册</th>
                <th className="px-3 py-2.5">来源坑位</th>
                <th className="px-3 py-2.5">次数</th>
                <th className="px-3 py-2.5 text-right">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredAssets.map((asset) => (
                <React.Fragment key={asset.id}>
                  <PackageRestoreRow asset={asset} onRestore={openRestoreDialog} />
                </React.Fragment>
              ))}
              {!filteredAssets.length && (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-sm font-medium text-slate-400">
                    没有匹配的小红书数据包
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <RestoreDialog
        open={restoreDialogOpen}
        asset={selectedAsset}
        slotOptions={slotOptions}
        restoreForm={restoreForm}
        onSlotChange={applyTargetSlot}
        onClose={() => setRestoreDialogOpen(false)}
        onSubmit={submitRestore}
        loading={submittingAction === 'restore'}
      />
    </div>
  );
}

function MiniStat({ label, value }: { label: string; value: number }) {
  return (
    <div className="inline-flex h-8 items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5">
      <span className="font-bold text-slate-500">{label}</span>
      <span className="font-black text-slate-900">{value}</span>
    </div>
  );
}

function SegmentedFilter({ value, onChange }: { value: PackageFilter; onChange: (value: PackageFilter) => void }) {
  const items: Array<[PackageFilter, string]> = [
    ['all', '全部'],
    ['restorable', '可恢复'],
    ['restored', '已恢复'],
    ['missing_manifest', '不可直接恢复'],
  ];
  return (
    <div className="inline-flex h-9 rounded-lg border border-slate-200 bg-slate-50 p-1">
      {items.map(([itemValue, label]) => (
        <button
          key={itemValue}
          onClick={() => onChange(itemValue)}
          className={cn(
            'rounded-md px-3 text-xs font-black',
            value === itemValue ? 'bg-white text-emerald-700 shadow-sm' : 'text-slate-500',
          )}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

function StatusPill({ status, label }: { status: string; label?: string }) {
  const normalized = cleanText(status || 'pending').toLowerCase();
  return (
    <span className={cn(
      'inline-flex items-center rounded-md border px-1.5 py-0.5 text-[10px] font-black',
      statusToneMap[normalized] || 'border-slate-200 bg-slate-100 text-slate-600',
    )}>
      {label || statusLabelMap[normalized] || normalized || '--'}
    </span>
  );
}

function AccountAvatar({ src, name }: { src: string; name: string }) {
  const fallback = buildBrandAvatar(name.slice(0, 2) || '账号');
  return (
    <img
      src={toAssetUrl(src) || fallback}
      alt=""
      referrerPolicy="no-referrer"
      className="h-10 w-10 shrink-0 rounded-full border border-slate-200 bg-slate-100 object-cover"
      onError={(event) => {
        event.currentTarget.src = fallback;
      }}
    />
  );
}

function PackageRestoreRow({ asset, onRestore }: { asset: XhsPackageAsset; onRestore: (asset: XhsPackageAsset) => void }) {
  return (
    <tr className={cn('hover:bg-slate-50', asset.restoreReady ? 'bg-white' : 'bg-slate-50/40')}>
      <td className="px-3 py-2.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <AccountAvatar src={asset.accountAvatarUrl} name={asset.accountName} />
          <div className="min-w-0">
            <div className="flex min-w-0 flex-wrap items-center gap-1.5">
              <span className="min-w-0 max-w-full truncate text-sm font-black text-slate-900">{asset.accountName}</span>
              <StatusPill status={asset.status} />
              {!asset.hasManifest && <StatusPill status="failed" label="缺清单" />}
              {asset.hasManifest && !asset.strictCloneReady && <StatusPill status="failed" label="字段缺失" />}
            </div>
            <div className="mt-0.5 truncate text-xs font-medium text-slate-500">
              {asset.accountIdentity || '未记录小红书号'}
              {asset.phone ? ` · ${asset.phone}` : ''}
            </div>
          </div>
        </div>
      </td>

      <td className="px-3 py-2.5">
        <div className="min-w-0 space-y-1">
          <div className="flex min-w-0 items-center gap-1.5 text-xs font-medium text-slate-500">
            <Network className="h-3.5 w-3.5 text-slate-400" />
            <span className="min-w-0 truncate font-mono text-slate-700">{asset.ipAddress || '未记录 IP'}</span>
          </div>
          <div className="flex min-w-0 items-center gap-1.5 text-xs font-medium text-slate-500">
            <CalendarDays className="h-3.5 w-3.5 text-slate-400" />
            <span className="shrink-0">注册 {formatDate(asset.registerAt)}</span>
            {asset.ipRegion && (
              <>
                <MapPin className="ml-1 h-3.5 w-3.5 text-slate-400" />
                <span className="min-w-0 truncate">{asset.ipRegion}</span>
              </>
            )}
          </div>
        </div>
      </td>

      <td className="px-3 py-2.5">
        <div className="min-w-0 space-y-1 text-xs font-medium text-slate-500">
          <div className="flex min-w-0 items-center gap-1.5 font-black text-slate-800">
            <Smartphone className="h-3.5 w-3.5 text-slate-400" />
            <span className="min-w-0 truncate">{asset.sourceSlotIndex ? `坑位 ${asset.sourceSlotIndex}` : '未记录坑位'}</span>
          </div>
          <div className="truncate">{asset.sourceCloudName || compactPathLabel(asset.sourceRoot) || '--'}</div>
          <div className="flex min-w-0 items-center gap-1.5 text-[11px]">
            <span className="shrink-0">{formatShortTime(asset.backupAt)}</span>
            <span className="min-w-0 truncate">{formatSize(asset.sizeBytes)}</span>
          </div>
        </div>
      </td>

      <td className="px-3 py-2.5">
        <div className="flex items-center gap-2">
          <History className="h-4 w-4 text-slate-400" />
          <div>
            <div className="text-base font-black text-slate-900">{asset.restoreCount}</div>
            <div className="text-xs font-medium text-slate-500">次</div>
          </div>
        </div>
      </td>

      <td className="px-3 py-2.5">
        <div className="flex min-w-0 flex-wrap justify-end gap-1.5">
          <AssetDownloadLink asset={asset} />
          <button
            onClick={() => onRestore(asset)}
            disabled={!asset.restoreReady}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-emerald-600 px-2.5 text-xs font-black text-white disabled:bg-slate-200 disabled:text-slate-400"
            title={asset.restoreReady ? '恢复到指定坑位' : (asset.strictCloneSummary || '缺少严格恢复清单')}
          >
            <RotateCcw className="h-3.5 w-3.5" />
            恢复
          </button>
        </div>
      </td>
    </tr>
  );
}

function AssetDownloadLink({ asset }: { asset: XhsPackageAsset }) {
  if (!asset.downloadUrl) {
    return (
      <button disabled className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-100 px-2.5 text-xs font-bold text-slate-400">
        <Download className="h-3.5 w-3.5" />
        下载
      </button>
    );
  }
  return (
    <a href={asset.downloadUrl} target="_blank" rel="noreferrer" className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-bold text-slate-700">
      <Download className="h-3.5 w-3.5" />
      下载
    </a>
  );
}

function RestoreDialog({
  open,
  asset,
  slotOptions,
  restoreForm,
  onSlotChange,
  onClose,
  onSubmit,
  loading,
}: {
  open: boolean;
  asset: XhsPackageAsset | null;
  slotOptions: SlotOption[];
  restoreForm: typeof emptyRestoreForm;
  onSlotChange: (slotKey: string) => void;
  onClose: () => void;
  onSubmit: () => void;
  loading: boolean;
}) {
  if (!open || !asset) return null;
  const selectedSlot = slotOptions.find((slot) => slot.key === restoreForm.target_slot_key) || null;
  const targetMissing = !selectedSlot?.cloudName;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/30 px-4 backdrop-blur-sm">
      <div className="max-h-[92vh] w-full max-w-2xl overflow-auto rounded-lg border border-slate-200 bg-white shadow-2xl">
        <div className="border-b border-slate-200 px-5 py-4">
          <div className="flex items-start justify-between gap-4">
            <div className="flex min-w-0 items-center gap-3">
              <AccountAvatar src={asset.accountAvatarUrl} name={asset.accountName} />
              <div className="min-w-0">
                <h3 className="text-lg font-black text-slate-900">小红书数据恢复到指定坑位</h3>
                <p className="mt-1 truncate text-sm font-medium text-slate-500">
                  {asset.accountName} · 已恢复 {asset.restoreCount} 次
                </p>
              </div>
            </div>
            <StatusPill status={asset.status} />
          </div>
        </div>

        <div className="space-y-4 px-5 py-5">
          <div className="grid gap-3 sm:grid-cols-2">
            <InfoBlock icon={UserRound} label="账号" value={asset.accountName} subValue={asset.accountIdentity || '未记录小红书号'} />
            <InfoBlock icon={Network} label="IP 地址" value={asset.ipAddress || '未记录'} subValue={asset.ipRegion || '未标记地区'} />
            <InfoBlock
              icon={Database}
              label="备份信息"
              value={asset.backupAt ? formatDateTime(asset.backupAt, 'YYYY-MM-DD HH:mm') : '--'}
              subValue={`${formatSize(asset.sizeBytes)} · ${asset.restoreReady ? '可直接恢复' : asset.hasManifest ? '字段缺失' : '缺恢复清单'}`}
            />
            <InfoBlock icon={Smartphone} label="来源坑位" value={asset.sourceSlotIndex ? `坑位 ${asset.sourceSlotIndex}` : '未记录'} subValue={asset.sourceCloudName || '--'} />
          </div>

          <label className="block">
            <div className="mb-1 text-sm font-black text-slate-700">目标坑位</div>
            <select
              value={restoreForm.target_slot_key}
              onChange={(event) => onSlotChange(event.target.value)}
              className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm font-bold text-slate-700 outline-none focus:border-emerald-500"
            >
              <option value="">选择坑位</option>
              {slotOptions.map((slot) => (
                <option key={slot.key} value={slot.key}>
                  {slot.label} · {slot.cloudName || '空坑位'} · {slot.hostIp || '--'}
                </option>
              ))}
            </select>
            {targetMissing && (
              <div className="mt-2 flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-700">
                <AlertTriangle className="h-3.5 w-3.5" />
                请选择当前已有云机的坑位
              </div>
            )}
          </label>

          <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3">
            <div className="text-xs font-black text-slate-500">目标云机</div>
            <div className="mt-1 text-sm font-black text-slate-900">{selectedSlot?.cloudName || '未选择'}</div>
            <div className="mt-1 text-xs font-medium text-slate-500">
              {selectedSlot?.subtitle || '请选择目标坑位'}
              {selectedSlot?.proxyIp ? ` · ${selectedSlot.proxyIp}` : ''}
            </div>
          </div>
        </div>

        <div className="flex justify-end gap-3 border-t border-slate-200 px-5 py-4">
          <button onClick={onClose} className="h-9 rounded-lg border border-slate-200 px-4 text-sm font-bold text-slate-700">
            取消
          </button>
          <button
            onClick={onSubmit}
            disabled={loading || !asset.restoreReady || targetMissing}
            className="inline-flex h-9 items-center gap-2 rounded-lg bg-emerald-600 px-4 text-sm font-black text-white disabled:bg-slate-200 disabled:text-slate-400"
          >
            {loading ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
            创建数据恢复任务
          </button>
        </div>
      </div>
    </div>
  );
}

function InfoBlock({ icon: Icon, label, value, subValue }: { icon: any; label: string; value: string; subValue: string }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-3">
      <div className="flex items-center gap-2 text-xs font-black text-slate-500">
        <Icon className="h-3.5 w-3.5" />
        {label}
      </div>
      <div className="mt-1 truncate text-sm font-black text-slate-900">{value || '--'}</div>
      <div className="mt-1 truncate text-xs font-medium text-slate-500">{subValue || '--'}</div>
    </div>
  );
}
