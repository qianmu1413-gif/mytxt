import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Folder, Search, Plus, Filter, Smartphone, AlertCircle,
  Download, Trash2, CheckSquare, Square, AlertTriangle,
  Clock, HardDrive, Network, MapPin, X, ChevronRight, ChevronLeft,
  RefreshCw, Save, Heart, Link as LinkIcon, LayoutGrid, ExternalLink,
  ShieldCheck, PlayCircle, Tag, CalendarDays, Activity, Bookmark,
  MessageCircle, UserPlus, Send
} from 'lucide-react';
import { cn } from '../lib/utils';
import { motion, AnimatePresence } from 'motion/react';
import {
  fetchAccountOverview,
  fetchAccountOperationHistory,
  fetchAccountRuntimeHistory,
  fetchAccountPublishedNotesRecovery,
  formatDateTime,
  updateAccountTags,
} from '../data/controlCenter.js';
import { toAssetUrl } from '../data/http.js';
import { buildBrandAvatar } from '../lib/brand';
import {
  accountMatchesCustomTagGroup,
  accountMatchesRegistrationGroup,
  buildCustomTagGroups,
  buildRegistrationTimeGroups,
  normalizeAccountTags,
  type AccountClassificationMode,
} from '../lib/accountClassification';

const pickAccountName = (account: any) => {
  return String(account.current_name || account.display_name || account.nickname || account.phone || account.xhs_user_id || `账号 ${account.id || ''}`).trim()
}

const EMPTY_COVER =
  'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="420" height="560" viewBox="0 0 420 560"><rect width="420" height="560" fill="%23f8fafc"/><rect x="48" y="72" width="324" height="416" rx="28" fill="%23e2e8f0"/><text x="50%25" y="50%25" dominant-baseline="middle" text-anchor="middle" fill="%2394a3b8" font-family="Arial" font-size="24">暂无封面</text></svg>';

const operationMeta: Record<string, { label: string; icon: any; tone: string }> = {
  like: { label: '点赞', icon: Heart, tone: 'bg-rose-50 text-rose-600' },
  collect: { label: '收藏', icon: Bookmark, tone: 'bg-amber-50 text-amber-600' },
  comment: { label: '评论', icon: MessageCircle, tone: 'bg-blue-50 text-blue-600' },
  follow: { label: '关注', icon: UserPlus, tone: 'bg-violet-50 text-violet-600' },
  browse: { label: '浏览', icon: Activity, tone: 'bg-slate-100 text-slate-600' },
  publish: { label: '发布', icon: Send, tone: 'bg-emerald-50 text-emerald-600' },
};

function statusLabel(account: any) {
  if (account.risk_level === 'high') return '风控限流';
  if ((account.status || '').toLowerCase() === 'active') return '正常';
  return '异常';
}

function groupKey(account: any) {
  if (account.risk_level === 'high') return 'banned';
  if (account.is_running) return 'running';
  if (account.profile_synced_at) return 'ready';
  return 'all';
}

export default function AccountAssets() {
  const navigate = useNavigate();
  const [groupMode, setGroupMode] = useState<AccountClassificationMode>('status');
  const [activeGroup, setActiveGroup] = useState('status:all');
  const [selectedAccounts, setSelectedAccounts] = useState<string[]>([]);
  const [customCategoryInput, setCustomCategoryInput] = useState('');
  const [categoryMessage, setCategoryMessage] = useState('');
  const [categorySaving, setCategorySaving] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [pageSize, setPageSize] = useState(20);
  const [currentPage, setCurrentPage] = useState(1);
  const [detailAccount, setDetailAccount] = useState<any | null>(null);
  const [detailTab, setDetailTab] = useState<'activity' | 'notes' | 'links' | 'env'>('activity');
  const [overview, setOverview] = useState<any>({ summary: {}, accounts: [] });
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [runtimeHistory, setRuntimeHistory] = useState<any[]>([]);
  const [publishedRecovery, setPublishedRecovery] = useState<any | null>(null);
  const [operationHistory, setOperationHistory] = useState<any>({ summary: {}, timeline: [] });
  const [detailLoading, setDetailLoading] = useState(false);

  const loadAccounts = async () => {
    setLoading(true);
    setLoadError('');
    try {
      const response = await fetchAccountOverview({ limit: 2000 });
      setOverview(response?.data || { summary: {}, accounts: [] });
      if (response?.source === 'error') setLoadError(response.message || '账号数据加载失败');
    } catch (error) {
      setLoadError('账号数据加载失败，请稍后重试');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAccounts();
  }, []);

  useEffect(() => {
    if (!detailAccount) return;
    setDetailLoading(true);
    setRuntimeHistory([]);
    setPublishedRecovery(null);
    setOperationHistory({ summary: {}, timeline: [] });
    Promise.all([
      fetchAccountRuntimeHistory(detailAccount.id),
      fetchAccountPublishedNotesRecovery(detailAccount.id),
      fetchAccountOperationHistory(detailAccount.id),
    ]).then(([history, recovery, operations]) => {
      setRuntimeHistory(history?.bindings || []);
      setPublishedRecovery(recovery || null);
      setOperationHistory(operations || { summary: {}, timeline: [] });
    }).catch(() => {
      setRuntimeHistory([]);
      setPublishedRecovery({ notes: [], links: [], error: true });
      setOperationHistory({ summary: {}, timeline: [], error: true });
    }).finally(() => setDetailLoading(false));
  }, [detailAccount]);

  const accounts = useMemo(() => {
    return (overview.accounts || []).map((item: any) => ({
      id: String(item.id),
      name: pickAccountName(item),
      avatar: toAssetUrl(item.avatar_url) || buildBrandAvatar(pickAccountName(item).slice(0, 2) || '账号'),
      platform: '小红书',
      group: item.current_slot_name || '未分组',
      status: statusLabel(item),
      followers: Number(item.followers_count || 0),
      notesCount: Number(item.notes_count || 0),
      slot: `${item.current_slot_name || '未分配'} / ${item.current_cloud_name || '未绑定云机'}`,
      currentIp: item.current_ip || item.current_runtime_ip || '未分配',
      ipLocation: item.proxy_region || item.current_host_ip || '未知',
      registeredAt: item.register_date || item.created_at || '',
      registeredLabel: item.register_date || item.created_at ? formatDateTime(item.register_date || item.created_at, 'YYYY-MM-DD') : '未记录',
      lastActive: item.last_active_at || item.last_login || '--',
      lastActiveLabel: formatDateTime(item.last_active_at || item.last_login),
      backupTime: item.profile_synced_at || '--',
      backupTimeLabel: formatDateTime(item.profile_synced_at),
      restoreTime: item.last_login || '--',
      restoreTimeLabel: formatDateTime(item.last_login),
      historicalIps: Array.isArray(item.ip_history) ? item.ip_history : [],
      historicalNames: Array.isArray(item.name_history) ? item.name_history : [],
      tags: normalizeAccountTags(item.tags),
      raw: item,
    }));
  }, [overview]);

  const statusGroupStats = useMemo(() => {
    const all = accounts.length;
    const running = accounts.filter((item) => item.raw?.is_running).length;
    const ready = accounts.filter((item) => item.raw?.profile_synced_at).length;
    const risk = accounts.filter((item) => item.raw?.risk_level === 'high').length;
    return [
      { id: 'status:all', name: '全部小红书账号', count: all },
      { id: 'status:running', name: '运行中账号', count: running },
      { id: 'status:ready', name: '资料就绪账号', count: ready },
      { id: 'status:banned', name: '异常/风控隔离', count: risk, alert: true },
    ];
  }, [accounts]);

  const registrationGroupStats = useMemo(() => [
    { id: 'registered:all', name: '全部注册日期', count: accounts.length },
    ...buildRegistrationTimeGroups(accounts).map((group) => ({
      ...group,
      id: `registered:${group.id}`,
    })),
  ], [accounts]);

  const customGroupStats = useMemo(() => [
    { id: 'custom:all', name: '全部自定义分类', count: accounts.length },
    ...buildCustomTagGroups(accounts).map((group) => ({
      ...group,
      id: `custom:${group.id}`,
    })),
  ], [accounts]);

  const groupStats = groupMode === 'registered'
    ? registrationGroupStats
    : groupMode === 'custom'
      ? customGroupStats
      : statusGroupStats;

  const filteredData = useMemo(() => {
    return accounts.filter((acc) => {
      const [mode, ...rest] = activeGroup.split(':');
      const groupId = rest.join(':') || 'all';
      const matchGroup = mode === 'registered'
        ? accountMatchesRegistrationGroup(acc, groupId)
        : mode === 'custom'
          ? accountMatchesCustomTagGroup(acc, groupId)
          : groupId === 'all' ? true : groupKey(acc.raw) === groupId;
      const keyword = searchQuery.trim();
      const matchKeyword = !keyword
        || acc.name.includes(keyword)
        || acc.id.includes(keyword)
        || String(acc.raw?.xhs_user_id || '').includes(keyword)
        || String(acc.raw?.phone || '').includes(keyword)
        || acc.slot.includes(keyword)
        || acc.tags.some((tag: string) => tag.includes(keyword));
      return matchGroup && matchKeyword;
    });
  }, [accounts, activeGroup, searchQuery]);

  const totalPages = Math.max(1, Math.ceil(filteredData.length / pageSize));
  const pageData = filteredData.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  const toggleSelect = (id: string, e?: React.MouseEvent) => {
    e?.stopPropagation();
    setSelectedAccounts((prev) => prev.includes(id) ? prev.filter((aid) => aid !== id) : [...prev, id]);
  };

  const toggleSelectAll = () => {
    const pageIds = pageData.map((a) => a.id);
    const allSelected = pageIds.length > 0 && pageIds.every((id) => selectedAccounts.includes(id));
    if (allSelected) setSelectedAccounts((prev) => prev.filter((id) => !pageIds.includes(id)));
    else setSelectedAccounts((prev) => [...new Set([...prev, ...pageIds])]);
  };

  const switchGroupMode = (mode: AccountClassificationMode) => {
    setGroupMode(mode);
    setActiveGroup(`${mode}:all`);
    setCurrentPage(1);
  };

  const selectedAccountRows = useMemo(
    () => accounts.filter((account) => selectedAccounts.includes(account.id)),
    [accounts, selectedAccounts],
  );

  const activeCustomTag = groupMode === 'custom' && activeGroup.startsWith('custom:')
    ? activeGroup.replace(/^custom:/, '')
    : '';

  const applyCustomCategoryToSelected = async () => {
    const tag = customCategoryInput.trim();
    if (!tag) {
      setCategoryMessage('请先输入分类名称');
      return;
    }
    if (!selectedAccountRows.length) {
      setCategoryMessage('请先勾选要加入分类的账号');
      return;
    }
    setCategorySaving(true);
    setCategoryMessage('');
    try {
      await Promise.all(selectedAccountRows.map((account) => (
        updateAccountTags(account.id, normalizeAccountTags([...(account.tags || []), tag]))
      )));
      setGroupMode('custom');
      setActiveGroup(`custom:${tag}`);
      setSelectedAccounts([]);
      setCustomCategoryInput('');
      setCategoryMessage(`已把 ${selectedAccountRows.length} 个账号加入「${tag}」`);
      await loadAccounts();
    } catch (error) {
      setCategoryMessage('分类保存失败，请稍后重试');
    } finally {
      setCategorySaving(false);
    }
  };

  const removeSelectedFromActiveCategory = async () => {
    if (!activeCustomTag || activeCustomTag === 'all') {
      setCategoryMessage('请先打开一个自定义分类');
      return;
    }
    if (!selectedAccountRows.length) {
      setCategoryMessage('请先勾选要移出的账号');
      return;
    }
    setCategorySaving(true);
    setCategoryMessage('');
    try {
      await Promise.all(selectedAccountRows.map((account) => (
        updateAccountTags(account.id, normalizeAccountTags(account.tags).filter((tag) => tag !== activeCustomTag))
      )));
      setSelectedAccounts([]);
      setCategoryMessage(`已从「${activeCustomTag}」移出 ${selectedAccountRows.length} 个账号`);
      await loadAccounts();
    } catch (error) {
      setCategoryMessage('移出分类失败，请稍后重试');
    } finally {
      setCategorySaving(false);
    }
  };

  const detailNotes = useMemo(() => {
    const recoveryNotes = Array.isArray(publishedRecovery?.notes) ? publishedRecovery.notes : [];
    if (recoveryNotes.length) {
      return recoveryNotes.map((item: any, idx: number) => ({
        id: item.id || idx,
        title: item.title || item.note_title || '已发布笔记',
        cover: toAssetUrl(item.cover_url || item.cover) || EMPTY_COVER,
        likes: Number(item.like_count || item.likes || 0),
      }));
    }
    return [];
  }, [publishedRecovery, detailAccount]);


  const topCards = useMemo(() => {
    return accounts.slice(0, 6).map((acc) => ({
      id: acc.id,
      name: acc.name,
      avatar: acc.avatar,
      cloud: acc.raw?.current_cloud_name || acc.raw?.bound_device_name || '未绑定云机',
      backup: acc.backupTime || '--',
      updated: formatDateTime(acc.raw?.profile_synced_at || acc.raw?.last_login),
      running: Boolean(acc.raw?.is_running),
    }))
  }, [accounts])

  const detailLinks = useMemo(() => {
    if (publishedRecovery?.links?.length) return publishedRecovery.links;
    return [];
  }, [publishedRecovery]);

  return (
    <div className="bg-white rounded-2xl border border-slate-200 h-[calc(100vh-8rem)] flex overflow-hidden shadow-sm relative">
      <div className="w-64 border-r border-slate-200 bg-slate-50 flex flex-col flex-shrink-0 relative z-10 transition-all duration-300">
        <div className="h-16 px-5 border-b border-slate-200 flex items-center justify-between bg-white shrink-0">
          <h2 className="text-[15px] font-bold text-slate-800">账号矩阵编组</h2>
          <button
            onClick={() => switchGroupMode('custom')}
            className="w-7 h-7 rounded-md bg-white border border-slate-200 flex items-center justify-center text-slate-600 hover:text-blue-600 hover:border-blue-300 shadow-sm transition-colors"
            title="自定义分类"
          >
            <Plus className="w-4 h-4" />
          </button>
        </div>

        <div className="border-b border-slate-200 bg-white p-3">
          <div className="grid grid-cols-3 gap-1 rounded-lg border border-slate-200 bg-slate-50 p-1">
            {[
              { id: 'status', label: '状态', icon: Folder },
              { id: 'registered', label: '注册', icon: CalendarDays },
              { id: 'custom', label: '自定义', icon: Tag },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => switchGroupMode(item.id as AccountClassificationMode)}
                  className={cn(
                    'flex h-8 items-center justify-center gap-1 rounded-md text-[11px] font-black transition',
                    groupMode === item.id ? 'bg-blue-600 text-white shadow-sm' : 'text-slate-500 hover:bg-white hover:text-blue-700',
                  )}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {item.label}
                </button>
              );
            })}
          </div>

          {groupMode === 'custom' && (
            <div className="mt-2 rounded-lg border border-blue-100 bg-blue-50/60 p-2">
              <div className="text-[11px] font-bold leading-4 text-blue-800">给选中账号加入全局分类</div>
              <div className="mt-1.5 flex gap-1.5">
                <input
                  value={customCategoryInput}
                  onChange={(event) => setCustomCategoryInput(event.target.value)}
                  placeholder="如 6月注册 / 江苏号"
                  className="min-w-0 flex-1 rounded-md border border-blue-100 bg-white px-2 text-[11px] font-bold text-slate-700 outline-none focus:border-blue-400"
                />
                <button
                  type="button"
                  onClick={applyCustomCategoryToSelected}
                  disabled={categorySaving}
                  className="h-7 rounded-md bg-blue-600 px-2 text-[11px] font-black text-white disabled:opacity-50"
                >
                  保存
                </button>
              </div>
              {activeCustomTag && activeCustomTag !== 'all' && (
                <button
                  type="button"
                  onClick={removeSelectedFromActiveCategory}
                  disabled={categorySaving}
                  className="mt-1.5 h-7 w-full rounded-md border border-blue-100 bg-white text-[11px] font-black text-blue-700 disabled:opacity-50"
                >
                  将选中账号移出当前分类
                </button>
              )}
              {categoryMessage && <div className="mt-1.5 break-words text-[10px] font-bold leading-4 text-blue-700">{categoryMessage}</div>}
            </div>
          )}
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-1.5 custom-scrollbar">
          {groupStats.map((group) => (
            <div
              key={group.id}
              onClick={() => { setActiveGroup(group.id); setCurrentPage(1); }}
              className={cn(
                'flex items-center justify-between px-3 py-2.5 rounded-lg cursor-pointer transition-all border',
                activeGroup === group.id ? 'bg-white border-blue-500 shadow-sm text-blue-700 font-bold' : 'bg-transparent border-transparent text-slate-600 hover:bg-slate-200/50 hover:text-slate-800 font-medium'
              )}
            >
              <div className="flex items-center gap-2.5">
                <Folder className={cn('w-4 h-4', activeGroup === group.id ? 'text-blue-500' : 'text-slate-400')} fill={activeGroup === group.id ? 'currentColor' : 'none'} opacity={activeGroup === group.id ? 0.2 : 1} />
                <span className="text-[13px]">{group.name}</span>
              </div>
              <div className="flex items-center gap-2">
                {group.alert && <span className="w-2 h-2 rounded-full bg-rose-500"></span>}
                <span className={cn('text-[11px] px-1.5 rounded-md', activeGroup === group.id ? 'bg-blue-100 text-blue-700' : 'bg-slate-200 text-slate-500')}>{group.count}</span>
              </div>
            </div>
          ))}
          {groupMode === 'custom' && customGroupStats.length <= 1 && (
            <div className="rounded-lg border border-dashed border-slate-200 bg-white px-3 py-4 text-center text-[12px] font-bold leading-5 text-slate-400">
              先勾选账号，再输入分类名称保存
            </div>
          )}
        </div>

        <div className="p-4 bg-white border-t border-slate-200 m-3 rounded-xl shadow-sm">
          <div className="flex justify-between items-end mb-2">
            <div className="text-[12px] font-bold text-slate-700">云端存储限额 (用于号档备份)</div>
            <div className="text-[10px] text-slate-500">请到备份中心查看真实容量</div>
          </div>
          <div className="w-full bg-slate-100 h-1.5 rounded-full overflow-hidden">
            <div className="bg-slate-300 h-full rounded-full" style={{ width: '0%' }}></div>
          </div>
        </div>

        <div className="px-4 pb-3">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {accounts.slice(0, 3).map((acc) => (
              <div key={acc.id} className="bg-white border border-slate-200 rounded-2xl p-3 shadow-sm flex items-center gap-3">
                <img src={acc.avatar} className="w-12 h-12 rounded-full object-cover border border-slate-200" alt={acc.name} />
                <div className="min-w-0 flex-1">
                  <div className="text-[14px] font-bold text-slate-900 truncate">{acc.name}</div>
                  <div className="text-[11px] text-slate-500 truncate">{acc.slot}</div>
                  <div className="text-[11px] text-slate-500 truncate mt-1">备份包：{acc.backupTime}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="flex-1 flex flex-col bg-white min-w-0 relative z-0">
        <div className="h-16 px-6 border-b border-slate-200 flex items-center justify-between bg-white shrink-0">
          <div className="flex items-center gap-3">
            <div className="relative w-72">
              <input
                type="text"
                placeholder="搜索小红书账号、UID、坑位号..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full bg-slate-50 border border-slate-200 rounded-lg py-2 pl-9 pr-4 text-[13px] focus:outline-none focus:ring-1 focus:ring-blue-500 focus:bg-white transition-colors placeholder:text-slate-400"
              />
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            </div>
            <button onClick={loadAccounts} className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-slate-600 hover:bg-slate-100 transition-colors text-[13px] font-medium flex items-center gap-2">
              <RefreshCw className="w-4 h-4" /> 刷新
            </button>
            <button disabled title="当前页面已按左侧分组和关键词筛选，更多状态条件待后端补充" className="px-3 py-2 bg-slate-100 border border-slate-200 rounded-lg text-slate-400 cursor-not-allowed transition-colors text-[13px] font-medium flex items-center gap-2">
              <Filter className="w-4 h-4" /> 状态筛选
            </button>
          </div>
          <div className="flex items-center gap-3">
            <button disabled title="后端暂未提供账号资产导出接口" className="px-4 py-2 bg-slate-100 text-slate-400 rounded-lg text-[13px] font-bold shadow-sm transition-colors flex items-center gap-2 cursor-not-allowed border border-slate-200">
              <Download className="w-4 h-4" /> 导出归档
            </button>
            <button disabled title="批量上号请先走批量注册/备份流程，当前页仅展示真实账号资产" className="px-4 py-2 bg-blue-50 text-blue-300 border border-blue-100 rounded-lg text-[13px] font-bold shadow-sm transition-colors flex items-center gap-2 cursor-not-allowed">
              <Smartphone className="w-4 h-4" /> 批量上号录入
            </button>
          </div>
        </div>

        <div className="px-6 py-4 bg-slate-50 border-b border-slate-200/60">
          <div className="grid grid-cols-2 xl:grid-cols-6 gap-3">
            {topCards.map((card) => (
              <div key={card.id} className="bg-white rounded-2xl border border-slate-200 shadow-sm p-3 flex items-center gap-3">
                <img src={card.avatar} alt={card.name} className="w-10 h-10 rounded-full border border-slate-200 object-cover" />
                <div className="min-w-0 flex-1">
                  <div className="text-[13px] font-bold text-slate-900 truncate">{card.name}</div>
                  <div className="text-[11px] text-slate-500 truncate">{card.cloud}</div>
                  <div className="text-[11px] text-slate-500 truncate mt-0.5">备份包：{card.backup}</div>
                </div>
                <div className="text-right shrink-0">
                  <div className={cn('text-[11px] px-2 py-0.5 rounded-full border font-bold', card.running ? 'bg-emerald-50 text-emerald-600 border-emerald-200' : 'bg-slate-100 text-slate-500 border-slate-200')}>{card.running ? '运行中' : '离线'}</div>
                  <div className="text-[10px] text-slate-400 mt-2">{card.updated}</div>
                </div>
              </div>
            ))}
          </div>
        </div>

                {selectedAccounts.length > 0 && (
          <div className="bg-blue-50 border-b border-blue-100 px-6 py-2.5 flex items-center justify-between shrink-0 animation-fade-in">
            <div className="flex items-center gap-3">
              <span className="text-[13px] text-blue-800 font-bold bg-blue-100 px-2 py-0.5 rounded-md border border-blue-200">已选 {selectedAccounts.length} 项</span>
              <div className="h-4 w-px bg-blue-200"></div>
              <button disabled title="后端暂未提供账号级批量换网接口" className="text-[12px] font-medium text-slate-400 flex items-center gap-1.5 px-2 py-1 rounded cursor-not-allowed"><Network className="w-3.5 h-3.5" /> 切换IP/网络</button>
              <button onClick={() => navigate('/backups')} className="text-[12px] font-medium text-slate-700 hover:text-blue-700 flex items-center gap-1.5 px-2 py-1 rounded hover:bg-blue-100/50 transition-colors"><Save className="w-3.5 h-3.5" /> 去备份中心</button>
              <button onClick={() => navigate('/backups')} className="text-[12px] font-medium text-slate-700 hover:text-blue-700 flex items-center gap-1.5 px-2 py-1 rounded hover:bg-blue-100/50 transition-colors"><RefreshCw className="w-3.5 h-3.5" /> 去恢复中心</button>
            </div>
            <div className="flex items-center gap-2">
              <button disabled title="后端暂未提供批量下号接口" className="text-[12px] font-medium text-slate-400 flex items-center gap-1.5 px-2 py-1 rounded cursor-not-allowed"><Trash2 className="w-3.5 h-3.5" /> 批量下号</button>
            </div>
          </div>
        )}

        <div className="flex-1 overflow-auto custom-scrollbar relative">
          {loadError && <div className="m-6 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-800">{loadError}</div>}
          <table className="w-full text-left border-collapse min-w-[1000px]">
            <thead className="bg-slate-50 sticky top-0 z-10 border-b border-slate-200">
              <tr>
                <th className="py-3 px-6 w-12">
                  <button onClick={toggleSelectAll} className="text-slate-400 hover:text-blue-600 mt-1">
                    {pageData.length > 0 && pageData.every((a) => selectedAccounts.includes(a.id)) ? <CheckSquare className="w-[18px] h-[18px] text-blue-600" /> : <Square className="w-[18px] h-[18px]" />}
                  </button>
                </th>
                <th className="py-3 px-4 text-[12px] font-bold text-slate-500 uppercase tracking-widest w-[250px]">账号信息</th>
                <th className="py-3 px-4 text-[12px] font-bold text-slate-500 uppercase tracking-widest text-center w-[100px]">状态</th>
                <th className="py-3 px-4 text-[12px] font-bold text-slate-500 uppercase tracking-widest">坑位与环境 (IP)</th>
                <th className="py-3 px-4 text-[12px] font-bold text-slate-500 uppercase tracking-widest">号档资产与备份</th>
                <th className="py-3 px-6 text-[12px] font-bold text-slate-500 uppercase tracking-widest text-right w-[100px]">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {pageData.map((acc) => {
                const isSelected = selectedAccounts.includes(acc.id);
                const isFocused = detailAccount?.id === acc.id;
                return (
                  <tr key={acc.id} onClick={() => { setDetailAccount(acc); setDetailTab('notes'); }} className={cn('group cursor-pointer transition-colors', isSelected ? 'bg-blue-50/40' : 'hover:bg-slate-50', isFocused ? 'bg-blue-50/80 border-l-2 border-l-blue-500' : 'border-l-2 border-l-transparent')}>
                    <td className="py-4 px-6 border-l-inherit" onClick={(e) => toggleSelect(acc.id, e)}>
                      <button className="text-slate-300 group-hover:text-slate-400">{isSelected ? <CheckSquare className="w-[18px] h-[18px] text-blue-600" /> : <Square className="w-[18px] h-[18px]" />}</button>
                    </td>
                    <td className="py-4 px-4">
                      <div className="flex items-center gap-3">
                        <img src={acc.avatar} alt="" className="w-10 h-10 rounded-full bg-slate-100 border-2 border-slate-200 object-cover" />
                        <div>
                          <div className="font-bold text-[14px] text-slate-800 flex items-center gap-2">
                            {acc.name}
                            {acc.historicalNames.length > 0 && <span className="px-1.5 py-0.5 rounded bg-slate-100 text-[9px] text-slate-500 border border-slate-200">更名</span>}
                          </div>
                          <div className="text-[11px] text-slate-400 font-mono mt-0.5">UID: {acc.raw?.xhs_user_id || acc.id}</div>
                          <div className="mt-1 flex flex-wrap items-center gap-1">
                            <span className="inline-flex rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-500">注册 {acc.registeredLabel}</span>
                            {acc.tags.slice(0, 2).map((tag: string) => (
                              <span key={tag} className="inline-flex rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-black text-blue-700">{tag}</span>
                            ))}
                            {acc.tags.length > 2 && (
                              <span className="inline-flex rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-black text-slate-500">+{acc.tags.length - 2}</span>
                            )}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="py-4 px-4 text-center">
                      {acc.status === '正常' ? (
                        <span className="inline-flex items-center gap-1.5 px-2 py-1.5 rounded-md bg-emerald-50 text-emerald-600 text-[11px] font-bold border border-emerald-100 shadow-sm"><span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span> 正常</span>
                      ) : acc.status === '风控限流' ? (
                        <span className="inline-flex items-center gap-1.5 px-2 py-1.5 rounded-md bg-amber-50 text-amber-600 text-[11px] font-bold border border-amber-100 shadow-sm"><AlertTriangle className="w-3.5 h-3.5" /> 风控限流</span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 px-2 py-1.5 rounded-md bg-rose-50 text-rose-600 text-[11px] font-bold border border-rose-100 shadow-sm"><AlertCircle className="w-3.5 h-3.5" /> 异常封禁</span>
                      )}
                    </td>
                    <td className="py-4 px-4">
                      <div className="flex flex-col gap-1.5">
                        <div className="flex items-center gap-2"><span className="text-[12px] font-mono font-bold text-slate-700 bg-slate-100 px-2 py-0.5 rounded shadow-sm border border-slate-200 flex items-center gap-1.5"><HardDrive className="w-3 h-3 text-slate-400" />{acc.slot}</span><span className="text-[10px] text-slate-400 flex items-center gap-1"><Clock className="w-3 h-3" /> {acc.lastActiveLabel}</span></div>
                        <div className="flex items-center gap-2"><span className="text-[12px] font-mono text-blue-600 flex items-center gap-1"><Network className="w-3 h-3" /> {acc.currentIp}</span><span className="text-[10px] bg-slate-100 text-slate-500 px-1.5 rounded flex items-center gap-0.5"><MapPin className="w-2.5 h-2.5" /> {acc.ipLocation}</span></div>
                      </div>
                    </td>
                    <td className="py-4 px-4">
                      <div className="flex items-center justify-between w-[300px]">
                        <div className="flex flex-col">
                          <div className="text-[12px] font-medium text-slate-600 flex items-center gap-1.5"><Save className="w-3.5 h-3.5 text-slate-400" /><span className="text-slate-400 font-mono">备份:</span><span className="text-slate-700">{acc.backupTimeLabel}</span></div>
                          <div className="text-[11px] text-slate-500 flex items-center gap-1.5 mt-1"><RefreshCw className="w-3 h-3 text-slate-400" /><span className="text-slate-400 font-mono">恢复:</span>{acc.restoreTimeLabel}</div>
                        </div>
                        <div className="flex items-center gap-3 border-l border-slate-200 pl-3">
                          <div className="text-center"><div className="text-[13px] font-bold text-slate-700 leading-tight">{acc.followers.toLocaleString()}</div><div className="text-[9px] text-slate-400 uppercase tracking-widest mt-0.5">粉丝</div></div>
                          <div className="text-center"><div className="text-[13px] font-bold text-slate-700 leading-tight">{acc.notesCount}</div><div className="text-[9px] text-slate-400 uppercase tracking-widest mt-0.5">笔记</div></div>
                        </div>
                      </div>
                    </td>
                    <td className="py-4 px-6 text-right">
                      <div className="flex justify-end items-center gap-2" onClick={(e) => { e.stopPropagation(); setDetailAccount(acc); }}>
                        <button className="p-1.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded transition-colors border border-transparent hover:border-blue-100" title="详情"><ChevronRight className="w-5 h-5" /></button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {!loading && pageData.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-20 text-center text-sm text-slate-400">
                    暂无真实账号资产。完成账号同步、注册或备份后会自动出现在这里。
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="h-14 border-t border-slate-200 bg-white flex items-center justify-between px-6 shrink-0 z-10 relative">
          <div className="text-[12px] text-slate-500 font-medium">正在显示 {filteredData.length === 0 ? 0 : ((currentPage - 1) * pageSize) + 1} - {Math.min(currentPage * pageSize, filteredData.length)} 项，共 <span className="font-bold text-slate-800">{filteredData.length}</span> 个账号</div>
          <div className="flex items-center gap-2">
            <select className="text-[12px] border border-slate-200 rounded-md py-1 px-2 focus:outline-none focus:ring-1 focus:ring-blue-500 bg-slate-50 font-mono" value={pageSize} onChange={(e) => { setPageSize(Number(e.target.value)); setCurrentPage(1); }}>
              <option value={20}>20 / 页</option>
              <option value={50}>50 / 页</option>
              <option value={100}>100 / 页</option>
            </select>
            <div className="h-4 w-px bg-slate-200 mx-1"></div>
            <button onClick={() => setCurrentPage((p) => Math.max(1, p - 1))} disabled={currentPage === 1} className="p-1 rounded bg-slate-100 text-slate-600 disabled:opacity-50 hover:bg-slate-200 transition-colors"><ChevronLeft className="w-4 h-4" /></button>
            <span className="text-[12px] font-mono text-slate-600 px-2 min-w-[3rem] text-center">{currentPage} / {Math.max(1, totalPages)}</span>
            <button onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))} disabled={currentPage >= totalPages} className="p-1 rounded bg-slate-100 text-slate-600 disabled:opacity-50 hover:bg-slate-200 transition-colors"><ChevronRight className="w-4 h-4" /></button>
          </div>
        </div>
      </div>

      <AnimatePresence>
        {detailAccount && (
          <>
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 bg-slate-900/20 backdrop-blur-sm z-40" onClick={() => setDetailAccount(null)} />
            <motion.div initial={{ x: '100%', opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: '100%', opacity: 0 }} transition={{ type: 'spring', damping: 25, stiffness: 200 }} className="fixed top-0 right-0 bottom-0 w-full md:w-[760px] bg-white border-l border-slate-200 shadow-2xl z-50 flex flex-col">
              <div className="h-16 px-6 border-b border-slate-200 flex items-center justify-between bg-white shrink-0 relative z-20">
                <h3 className="text-[16px] font-bold text-slate-800 flex items-center gap-2">系统托管档案</h3>
                <button onClick={() => setDetailAccount(null)} className="p-2 rounded-full hover:bg-slate-100 text-slate-500 transition-colors"><X className="w-5 h-5" /></button>
              </div>

              <div className="shrink-0 bg-white relative">
                 <div className="h-40 bg-slate-200 relative overflow-hidden">
                    <img src={detailAccount.avatar} className="w-full h-full object-cover" alt="Cover" />
                    <div className="absolute inset-0 bg-black/10"></div>
                 </div>
                 <div className="px-8 pb-5">
                    <div className="flex items-start gap-6 relative -mt-10">
                       <img src={detailAccount.avatar} className="w-[100px] h-[100px] rounded-full border-4 border-white shadow-sm bg-slate-100 object-cover z-10" alt="Avatar"/>
                       <div className="flex-1 mt-12">
                         <div className="flex justify-between items-start">
                           <div>
                             <h2 className="text-2xl font-bold text-slate-900 mb-1">{detailAccount.name}</h2>
                             <div className="text-[12px] font-mono text-slate-500 flex items-center gap-2 mb-2">
                                小红书号: {detailAccount.raw?.xhs_user_id || detailAccount.id}
                                <span className={cn('px-1.5 py-0.5 rounded text-[10px] font-bold border', detailAccount.status === '正常' ? 'bg-emerald-50 text-emerald-600 border-emerald-200' : 'bg-rose-50 text-rose-600 border-rose-200')}>{detailAccount.status}</span>
                             </div>
                             <div className="text-[13px] text-slate-700 flex flex-col gap-2 mb-4">
                                <div className="flex flex-wrap gap-2"><span className="bg-slate-100/80 text-slate-600 px-2 py-0.5 rounded-full text-[11px] flex items-center gap-1"><MapPin className="w-3 h-3"/> IP属地: {detailAccount.ipLocation}</span><span className="bg-slate-100/80 text-slate-600 px-2.5 py-0.5 rounded-full text-[11px]">{detailAccount.raw?.status || 'active'}</span><span className="bg-slate-100/80 text-slate-600 px-2.5 py-0.5 rounded-full text-[11px]">注册 {detailAccount.registeredLabel}</span>{detailAccount.tags.map((tag: string) => <span key={tag} className="bg-blue-50 text-blue-700 px-2.5 py-0.5 rounded-full text-[11px] font-bold">{tag}</span>)}</div>
                                <p className="opacity-80">当前坑位：{detailAccount.slot}</p>
                             </div>
                           </div>
                           <div className="flex gap-2"><button disabled title="请在投屏页对在线云机执行资料更新" className="px-5 py-2 border border-slate-200 rounded-full text-[13px] font-bold text-slate-400 bg-slate-50 cursor-not-allowed">编辑资料</button><button disabled title="后端暂未提供账号资产取消托管接口" className="px-5 py-2 bg-slate-100 rounded-full text-[13px] font-bold text-slate-400 cursor-not-allowed shadow-sm">取消托管</button></div>
                         </div>
                         <div className="flex items-center gap-8 mt-2"><div className="flex items-baseline gap-1.5"><div className="text-[17px] font-extrabold text-slate-900">128</div><div className="text-[13px] text-slate-500 font-medium">关注</div></div><div className="flex items-baseline gap-1.5"><div className="text-[17px] font-extrabold text-slate-900">{detailAccount.followers.toLocaleString()}</div><div className="text-[13px] text-slate-500 font-medium">粉丝</div></div><div className="flex items-baseline gap-1.5"><div className="text-[17px] font-extrabold text-slate-900">{detailAccount.notesCount}</div><div className="text-[13px] text-slate-500 font-medium">笔记</div></div></div>
                       </div>
                    </div>
                 </div>
              </div>

              <div className="px-8 border-b border-slate-200 flex gap-6 shrink-0 bg-white">
                 <button onClick={() => setDetailTab('activity')} className={cn('pb-3 text-[14px] font-bold border-b-2 transition-colors flex items-center gap-1.5', detailTab === 'activity' ? 'border-blue-600 text-slate-900' : 'border-transparent text-slate-500 hover:text-slate-700')}><Activity className="w-4 h-4" /> 操作记录 {operationHistory?.timeline?.length > 0 && `(${operationHistory.timeline.length})`}</button>
                 <button onClick={() => setDetailTab('notes')} className={cn('pb-3 text-[14px] font-bold border-b-2 transition-colors flex items-center gap-1.5', detailTab === 'notes' ? 'border-blue-600 text-slate-900' : 'border-transparent text-slate-500 hover:text-slate-700')}><LayoutGrid className="w-4 h-4" /> 笔记 {detailNotes.length > 0 && `(${detailNotes.length})`}</button>
                 <button onClick={() => setDetailTab('links')} className={cn('pb-3 text-[14px] font-bold border-b-2 transition-colors flex items-center gap-1.5', detailTab === 'links' ? 'border-blue-600 text-slate-900' : 'border-transparent text-slate-500 hover:text-slate-700')}><LinkIcon className="w-4 h-4" /> 绑定的资产</button>
                 <button onClick={() => setDetailTab('env')} className={cn('pb-3 text-[14px] font-bold border-b-2 transition-colors flex items-center gap-1.5', detailTab === 'env' ? 'border-blue-600 text-slate-900' : 'border-transparent text-slate-500 hover:text-slate-700')}><ShieldCheck className="w-4 h-4" /> 设备及网络环境</button>
              </div>

              <div className="flex-1 overflow-y-auto custom-scrollbar bg-slate-50 p-6 relative">
                 {detailTab === 'activity' && (
                   detailLoading ? (
                     <div className="flex h-64 items-center justify-center text-sm text-slate-400">正在汇总账号操作记录...</div>
                   ) : (
                     <div className="mx-auto max-w-4xl space-y-5 pb-8">
                       <div className="grid grid-cols-3 gap-px overflow-hidden rounded-xl border border-slate-200 bg-slate-200 sm:grid-cols-6">
                         {[
                           ['like', '点赞'], ['collect', '收藏'], ['comment', '评论'],
                           ['follow', '关注'], ['publish', '发布'], ['operated_notes', '已操作笔记'],
                         ].map(([key, label]) => (
                           <div key={key} className="bg-white px-4 py-3">
                             <div className="text-[11px] font-bold text-slate-400">{label}</div>
                             <div className="mt-1 text-xl font-black text-slate-900">{Number(operationHistory?.summary?.[key] || 0)}</div>
                           </div>
                         ))}
                       </div>
                       <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                         <div className="border-b border-slate-100 px-5 py-3">
                           <div className="text-sm font-black text-slate-900">历史动作</div>
                           <div className="mt-0.5 text-[11px] text-slate-500">点赞成功即视为该账号已操作过这条笔记，后续养号默认直接跳过。</div>
                         </div>
                         {Array.isArray(operationHistory?.timeline) && operationHistory.timeline.length ? (
                           <div className="divide-y divide-slate-100">
                             {operationHistory.timeline.map((item: any, index: number) => {
                               const meta = operationMeta[item.action_type] || operationMeta.browse;
                               const Icon = meta.icon;
                               return (
                                 <div key={`${item.kind || 'action'}-${item.id || index}`} className="flex items-start gap-3 px-5 py-4">
                                   <div className={cn('mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg', meta.tone)}><Icon className="h-4 w-4" /></div>
                                   <div className="min-w-0 flex-1">
                                     <div className="flex flex-wrap items-center gap-2">
                                       <span className="text-xs font-black text-slate-900">{meta.label}</span>
                                       {item.note_author && <span className="text-[11px] text-slate-400">{item.note_author}</span>}
                                       <span className="ml-auto text-[11px] text-slate-400">{formatDateTime(item.occurred_at)}</span>
                                     </div>
                                     <div className="mt-1 text-[13px] font-bold leading-5 text-slate-700">{item.note_title || item.note_id || '未记录标题的笔记'}</div>
                                     {item.content && <div className="mt-1 rounded-md bg-blue-50 px-2.5 py-1.5 text-[12px] font-semibold text-blue-800">评论：{item.content}</div>}
                                     <div className="mt-1.5 flex items-center gap-3 text-[10px] text-slate-400">
                                       {item.batch_id && <span className="font-mono">{item.batch_id}</span>}
                                       {item.note_url && <a href={item.note_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-bold text-blue-600 hover:text-blue-700">打开笔记 <ExternalLink className="h-3 w-3" /></a>}
                                     </div>
                                   </div>
                                 </div>
                               );
                             })}
                           </div>
                         ) : (
                           <div className="px-5 py-14 text-center text-sm text-slate-400">暂无已回传的互动或发布记录</div>
                         )}
                       </div>
                     </div>
                   )
                 )}

                 {detailTab === 'notes' && (
                   detailLoading ? (
                     <div className="flex h-64 items-center justify-center text-sm text-slate-400">正在读取真实笔记资产...</div>
                   ) : detailNotes.length ? (
                     <div className="columns-2 gap-4 space-y-4 pb-8 max-w-5xl mx-auto">
                     {detailNotes.map((note: any, idx: number) => (
                        <div key={note.id} className="break-inside-avoid bg-white rounded-2xl overflow-hidden shadow-[0_2px_15px_rgba(0,0,0,0.03)] hover:shadow-xl hover:-translate-y-1 transition-all duration-300 border border-slate-100/50 cursor-pointer group flex flex-col">
                           <div className="relative overflow-hidden bg-slate-100"><img src={note.cover} alt={note.title} className="w-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.03]" loading="lazy" />{idx % 4 === 0 && (<div className="absolute top-3 right-3 w-7 h-7 bg-black/40 backdrop-blur-md rounded-full flex items-center justify-center text-white border border-white/20"><PlayCircle className="w-4 h-4" /></div>)}</div>
                           <div className="p-4 flex flex-col flex-1"><h4 className="text-[14px] font-bold text-slate-800 leading-snug line-clamp-2 mb-3 group-hover:text-indigo-600 transition-colors">{note.title}</h4><div className="flex items-center justify-between mt-auto"><div className="flex items-center gap-2"><img src={detailAccount.avatar} className="w-[18px] h-[18px] rounded-full object-cover border border-slate-200/50 shadow-sm" alt="author" /><span className="text-[11px] text-slate-500 truncate max-w-[80px] font-medium">{detailAccount.name}</span></div><div className="flex items-center gap-1.5 text-[12px] text-slate-500 font-bold group-hover:text-rose-500 transition-colors"><Heart className="w-3.5 h-3.5 group-hover:fill-rose-500 transition-all" /> {note.likes}</div></div></div>
                        </div>
                     ))}
                   </div>
                   ) : (
                     <div className="flex h-64 items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-white text-center text-sm text-slate-400">
                       暂无可恢复的真实发布笔记。完成发布回传或备份扫描后，这里会展示真实资产。
                     </div>
                   )
                 )}

                 {detailTab === 'links' && (
                   <div className="space-y-4 max-w-2xl mx-auto">
                     <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 flex items-start gap-3"><AlertCircle className="w-5 h-5 text-blue-600 shrink-0 mt-0.5" /><div><h4 className="text-[13px] font-bold text-blue-900 mb-1">绑定资产只展示真实回传</h4><p className="text-[12px] text-blue-700 leading-relaxed">当前后端没有返回外链时，此处保持空态，不生成占位链接或点击数。</p></div></div>
                     <div className="grid gap-3">
                       {detailLinks.map((link: any, idx: number) => (
                         <div key={idx} className="bg-white border border-slate-200 rounded-xl p-4 flex items-center justify-between shadow-sm hover:border-slate-300 transition-colors"><div className="flex items-center gap-3"><div className="w-10 h-10 rounded-lg bg-slate-50 border border-slate-100 flex items-center justify-center text-slate-400"><LinkIcon className="w-5 h-5" /></div><div><h4 className="font-bold text-[14px] text-slate-800">{link.title}</h4><div className="text-[12px] text-slate-500 font-mono mt-0.5 flex items-center gap-1">{link.url} <ExternalLink className="w-3 h-3" /></div></div></div><div className="text-right"><div className="text-xl font-bold text-slate-800">{link.clicks || 0}</div><div className="text-[10px] uppercase text-slate-400 mt-0.5">累计点击</div></div></div>
                       ))}
                       {detailLinks.length === 0 && (
                         <div className="rounded-2xl border border-dashed border-slate-200 bg-white p-10 text-center text-sm text-slate-400">
                           暂无真实绑定资产
                         </div>
                       )}
                     </div>
                   </div>
                 )}

                 {detailTab === 'env' && (
                   <div className="space-y-6 max-w-2xl mx-auto">
                     <div className="grid grid-cols-2 gap-4">
                        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm"><div className="text-[11px] uppercase tracking-widest text-slate-500 font-bold mb-2">物理环境坑位 (设备ID)</div><div className="font-mono text-sm text-slate-800 font-bold flex items-center gap-2"><HardDrive className="w-5 h-5 text-blue-500 shrink-0" /> {detailAccount.slot}</div></div>
                        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm"><div className="text-[11px] uppercase tracking-widest text-slate-500 font-bold mb-2">账号运行评级</div><div className="font-mono text-sm font-bold flex items-center gap-2"><span className={cn('w-3 h-3 rounded-full shadow-inner', detailAccount.status === '正常' ? 'bg-emerald-500' : detailAccount.status === '风控限流' ? 'bg-amber-500' : 'bg-rose-500')}></span><span className={detailAccount.status === '正常' ? 'text-emerald-700' : detailAccount.status === '风控限流' ? 'text-amber-700' : 'text-rose-700'}>{detailAccount.status}</span></div></div>
                     </div>
                     <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-sm p-5"><h4 className="text-[13px] font-bold text-slate-800 mb-4 flex items-center gap-2"><Network className="w-4 h-4 text-slate-500" /> 网络与IP指纹</h4><div className="mb-4 flex items-start justify-between p-4 rounded-xl border border-emerald-200 bg-emerald-50"><div className="flex flex-col gap-1.5"><div className="flex items-center gap-2 text-emerald-800 text-[15px] font-mono font-bold"><span className="w-2.5 h-2.5 bg-emerald-500 rounded-full animate-pulse shadow-[0_0_8px_#10b981]"></span>{detailAccount.currentIp}</div><div className="text-[12px] text-emerald-600 font-medium ml-4.5">最近活跃: {detailAccount.lastActiveLabel}</div></div><div className="text-[12px] text-emerald-700 font-bold bg-emerald-100 border border-emerald-200 px-2.5 py-1 rounded-md">{detailAccount.ipLocation}</div></div><div className="text-[12px] text-slate-500 font-bold uppercase tracking-wider mb-2">历史运行环境</div><div className="space-y-2">{runtimeHistory.length ? runtimeHistory.map((row: any, idx: number) => (<div key={idx} className="flex items-center gap-2 p-2.5 rounded-lg border border-slate-100 bg-slate-50 text-slate-600 text-[13px] font-mono"><Clock className="w-3.5 h-3.5 text-slate-400" />{row.slot_name || row.cloud_name || row.device_name || '历史记录'} · {formatDateTime(row.started_at)}</div>)) : <div className="text-sm text-slate-400">暂无历史运行记录</div>}</div></div>
                   </div>
                 )}
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  );
}
