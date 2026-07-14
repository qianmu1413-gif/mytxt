import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Pause,
  RefreshCw,
  Search,
  AlertCircle,
  CheckCircle2,
  Clock,
  Terminal,
  Server,
  Cpu,
  LoaderCircle,
  Radio,
  Activity,
  Ban,
} from 'lucide-react';
import { cn } from '../lib/utils';
import { motion } from 'motion/react';
import {
  cancelTask,
  fetchTaskCenter,
  fetchTaskDetail,
  formatDateTime,
  normalizeApiErrorMessage,
} from '../data/controlCenter.js';
import { createWebSocketUrl } from '../data/http.js';

const DETAIL_REFRESH_INTERVAL = 12000;
const CANCELABLE_TASK_STATUSES = new Set(['running', 'pending', 'queued']);

const STATUS_OPTIONS = [
  { value: 'all', label: '所有状态' },
  { value: 'running', label: '运行中' },
  { value: 'completed', label: '已完成' },
  { value: 'failed', label: '异常/失败' },
  { value: 'cancelled', label: '已取消' },
];

const statusTone = (status: string) => {
  if (status === 'running') return 'text-blue-600 bg-blue-50 border-blue-200';
  if (status === 'completed' || status === 'success') return 'text-emerald-600 bg-emerald-50 border-emerald-200';
  if (status === 'failed') return 'text-rose-600 bg-rose-50 border-rose-200';
  if (status === 'cancelled') return 'text-slate-500 bg-slate-100 border-slate-200';
  return 'text-amber-600 bg-amber-50 border-amber-200';
};

const safeArray = (value: any) => (Array.isArray(value) ? value : []);

const buildCancelConfirmMessage = (task: any) => [
  '确认停止这个任务？',
  `任务：${task?.task_name || task?.summary || '未命名任务'}`,
  `任务ID：${task?.task_key || '--'}`,
  `类型：${task?.category || task?.task_type || '--'}`,
  `状态：${task?.status || '--'}`,
  '停止后可能中断正在运行的云机、注册、发布或养号流程。',
].join('\n');

const normalizeLogEntries = (task: any) => {
  const detailRows = safeArray(task?.detail_rows);
  if (detailRows.length) {
    return detailRows
      .filter((row) => row?.message)
      .slice()
      .sort((a, b) => new Date(b.updated_at || b.completed_at || b.started_at || 0).getTime() - new Date(a.updated_at || a.completed_at || a.started_at || 0).getTime())
      .map((row, index) => ({
        id: `${task.task_key}-detail-${row.device_id || index}-${row.updated_at || row.started_at || index}`,
        timestamp: row.updated_at || row.completed_at || row.started_at || task.updated_at || task.created_at,
        text: row.message,
        tone: row.status === 'failed' ? 'error' : row.status === 'cancelled' ? 'muted' : row.status === 'success' || row.status === 'completed' ? 'success' : 'info',
        badge: row.device_name || `设备 ${row.device_id || '--'}`,
      }));
  }

  return safeArray(task?.logs).map((message: any, index: number) => ({
    id: `${task.task_key}-log-${index}`,
    timestamp: task.updated_at || task.completed_at || task.started_at || task.created_at,
    text: String(message || '').trim(),
    tone: task.status === 'failed' ? 'error' : task.status === 'completed' ? 'success' : 'info',
    badge: task.source === 'batch' ? '批次摘要' : '任务摘要',
  })).filter((item) => item.text);
};

export default function TaskCenter() {
  const [tasks, setTasks] = useState<any[]>([]);
  const [metrics, setMetrics] = useState<any>({ total: 0, running: 0, queued: 0, failed: 0, completed: 0 });
  const [activeTask, setActiveTask] = useState<any | null>(null);
  const [searchKeyword, setSearchKeyword] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [listLoading, setListLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [refreshingList, setRefreshingList] = useState(false);
  const [refreshingDetail, setRefreshingDetail] = useState(false);
  const [submittingCancel, setSubmittingCancel] = useState(false);
  const [listError, setListError] = useState('');
  const [detailError, setDetailError] = useState('');
  const [detailInfo, setDetailInfo] = useState('');
  const [logFeed, setLogFeed] = useState<any[]>([]);
  const [wsState, setWsState] = useState<'idle' | 'connected' | 'fallback'>('idle');
  const detailRefreshTimerRef = useRef<number | null>(null);
  const progressSocketRef = useRef<WebSocket | null>(null);
  const logSocketRef = useRef<WebSocket | null>(null);
  const activeTaskKeyRef = useRef('');
  const detailRequestSeqRef = useRef(0);
  const realtimeSessionRef = useRef(0);

  const isCurrentTask = (taskKey: string) => Boolean(taskKey) && activeTaskKeyRef.current === taskKey;

  const isCurrentRealtimeSession = (taskKey: string, sessionId: number) => (
    isCurrentTask(taskKey) && realtimeSessionRef.current === sessionId
  );

  const syncTaskIntoList = (detailTask: any) => {
    setTasks((prev) => {
      const found = prev.some((item) => item.task_key === detailTask.task_key);
      if (!found) return [detailTask, ...prev];
      return prev.map((item) => (item.task_key === detailTask.task_key ? { ...item, ...detailTask } : item));
    });
  };

  const loadList = async ({ silent = false } = {}) => {
    if (silent) setRefreshingList(true);
    else setListLoading(true);

    const result = await fetchTaskCenter();
    if (result.source === 'error') {
      setListError(result.message || '任务列表加载失败');
      setTasks([]);
      setMetrics(result.metrics || { total: 0, running: 0, queued: 0, failed: 0, completed: 0 });
    } else {
      setListError('');
      setTasks(result.items || []);
      setMetrics(result.metrics || { total: 0, running: 0, queued: 0, failed: 0, completed: 0 });
      setActiveTask((prev) => {
        if (prev) {
          return result.items?.find((item: any) => item.task_key === prev.task_key) || prev;
        }
        return result.items?.[0] || null;
      });
    }

    setListLoading(false);
    setRefreshingList(false);
  };

  const stopDetailFallbackPolling = () => {
    if (detailRefreshTimerRef.current) {
      window.clearInterval(detailRefreshTimerRef.current);
      detailRefreshTimerRef.current = null;
    }
  };

  const closeSockets = () => {
    const progressSocket = progressSocketRef.current;
    const logSocket = logSocketRef.current;
    progressSocketRef.current = null;
    logSocketRef.current = null;
    [progressSocket, logSocket].forEach((socket) => {
      if (!socket) return;
      socket.onopen = null;
      socket.onmessage = null;
      socket.onerror = null;
      socket.onclose = null;
      if (socket.readyState < WebSocket.CLOSING) socket.close();
    });
  };

  const startFallbackPolling = (taskKey: string, sessionId: number) => {
    if (!isCurrentRealtimeSession(taskKey, sessionId)) return;
    stopDetailFallbackPolling();
    detailRefreshTimerRef.current = window.setInterval(() => {
      if (!isCurrentRealtimeSession(taskKey, sessionId)) {
        stopDetailFallbackPolling();
        return;
      }
      void loadDetail(taskKey, { silent: true, preferFallbackState: true });
    }, DETAIL_REFRESH_INTERVAL);
    setWsState('fallback');
  };

  const loadDetail = async (taskKey: string, options: { silent?: boolean; preferFallbackState?: boolean } = {}) => {
    if (!isCurrentTask(taskKey)) return;
    const requestSeq = ++detailRequestSeqRef.current;
    const { silent = false, preferFallbackState = false } = options;
    if (!silent) setDetailLoading(true);
    else setRefreshingDetail(true);

    try {
      const detail = await fetchTaskDetail(taskKey);
      if (!isCurrentTask(taskKey) || requestSeq !== detailRequestSeqRef.current) return;
      setActiveTask(detail);
      syncTaskIntoList(detail);
      setLogFeed(normalizeLogEntries(detail));
      setDetailError('');
      if (preferFallbackState) {
        setDetailInfo('实时推送不可用，已自动回退为定时刷新');
      } else {
        setDetailInfo('');
      }
    } catch (error) {
      if (!isCurrentTask(taskKey) || requestSeq !== detailRequestSeqRef.current) return;
      setDetailError(normalizeApiErrorMessage(error, '任务详情加载失败'));
    } finally {
      if (isCurrentTask(taskKey) && requestSeq === detailRequestSeqRef.current) {
        setDetailLoading(false);
        setRefreshingDetail(false);
      }
    }
  };

  const connectTaskRealtime = (task: any) => {
    const taskKey = String(task?.task_key || '');
    if (!taskKey) return;

    const sessionId = realtimeSessionRef.current + 1;
    realtimeSessionRef.current = sessionId;
    closeSockets();
    stopDetailFallbackPolling();
    setWsState('idle');
    setDetailInfo('');

    try {
      const progressSocket = new WebSocket(createWebSocketUrl(`/api/v1/ws/tasks/${taskKey}`));
      const logSocket = new WebSocket(createWebSocketUrl(`/api/v1/ws/logs?task_id=${encodeURIComponent(taskKey)}`));

      progressSocketRef.current = progressSocket;
      logSocketRef.current = logSocket;

      let connectedCount = 0;
      const handleConnected = () => {
        if (!isCurrentRealtimeSession(taskKey, sessionId)) return;
        connectedCount += 1;
        if (connectedCount >= 1) {
          setWsState('connected');
          setDetailInfo('已连接实时进度与日志推送');
        }
      };

      progressSocket.onopen = () => {
        handleConnected();
        progressSocket.send(JSON.stringify({ type: 'ping' }));
      };
      logSocket.onopen = () => {
        handleConnected();
        logSocket.send(JSON.stringify({ type: 'ping' }));
      };

      progressSocket.onmessage = (event) => {
        if (!isCurrentRealtimeSession(taskKey, sessionId)) return;
        try {
          const payload = JSON.parse(event.data);
          if (payload?.type === 'progress_update') {
            void loadDetail(taskKey, { silent: true });
          }
        } catch {
          // Ignore malformed pushes and keep the latest stable UI.
        }
      };

      logSocket.onmessage = (event) => {
        if (!isCurrentRealtimeSession(taskKey, sessionId)) return;
        try {
          const payload = JSON.parse(event.data);
          if (payload?.type === 'log' && payload?.data) {
            setLogFeed((prev) => {
              const incoming = {
                id: `${taskKey}-socket-${payload.data.timestamp || Date.now()}-${prev.length}`,
                timestamp: payload.data.timestamp || new Date().toISOString(),
                text: payload.data.message || payload.data.detail || '收到新的任务日志',
                tone: payload.data.level === 'error' ? 'error' : payload.data.level === 'success' ? 'success' : 'info',
                badge: payload.data.device_name || payload.data.source || '实时日志',
              };
              return [incoming, ...prev].slice(0, 50);
            });
          }
        } catch {
          // Ignore malformed pushes and keep the latest stable UI.
        }
      };

      const handleFailure = () => {
        if (!isCurrentRealtimeSession(taskKey, sessionId)) return;
        closeSockets();
        startFallbackPolling(taskKey, sessionId);
      };

      progressSocket.onerror = handleFailure;
      logSocket.onerror = handleFailure;
      progressSocket.onclose = () => {
        handleFailure();
      };
      logSocket.onclose = () => {
        handleFailure();
      };
    } catch {
      startFallbackPolling(taskKey, sessionId);
    }
  };

  useEffect(() => {
    void loadList();
    return () => {
      realtimeSessionRef.current += 1;
      stopDetailFallbackPolling();
      closeSockets();
    };
  }, []);

  useEffect(() => {
    if (!activeTask?.task_key) return;
    const taskKey = String(activeTask.task_key || '');
    activeTaskKeyRef.current = taskKey;
    void loadDetail(taskKey);
    connectTaskRealtime({ ...activeTask, task_key: taskKey });

    return () => {
      realtimeSessionRef.current += 1;
      stopDetailFallbackPolling();
      closeSockets();
    };
  }, [activeTask?.task_key]);

  const filteredTasks = useMemo(() => {
    return tasks.filter((item) => {
      const matchStatus = statusFilter === 'all' ? true : item.status === statusFilter;
      const keyword = searchKeyword.trim().toLowerCase();
      const matchKeyword = !keyword || JSON.stringify(item).toLowerCase().includes(keyword);
      return matchStatus && matchKeyword;
    });
  }, [tasks, searchKeyword, statusFilter]);

  const handleSelectTask = async (task: any) => {
    if (!task?.task_key || task.task_key === activeTaskKeyRef.current) return;
    activeTaskKeyRef.current = String(task.task_key);
    detailRequestSeqRef.current += 1;
    setDetailError('');
    setDetailInfo('');
    setLogFeed(normalizeLogEntries(task));
    setActiveTask(task);
  };

  const handleCancelTask = async () => {
    if (submittingCancel || !activeTask?.cancel_supported) return;
    if (!CANCELABLE_TASK_STATUSES.has(activeTask.status)) return;
    if (!window.confirm(buildCancelConfirmMessage(activeTask))) return;

    const taskKey = String(activeTask.task_key || '');
    setSubmittingCancel(true);
    try {
      const result = await cancelTask(activeTask);
      setDetailInfo(result?.message || '已提交停止请求');
      await loadList({ silent: true });
      if (isCurrentTask(taskKey)) {
        await loadDetail(taskKey, { silent: true });
      }
    } catch (error) {
      setDetailError(normalizeApiErrorMessage(error, '停止任务失败'));
    } finally {
      setSubmittingCancel(false);
    }
  };

  const taskSummaryCards = [
    { label: '运行中', value: metrics.running || 0, tone: 'text-blue-600 bg-blue-50 border-blue-100', icon: Activity },
    { label: '待执行', value: metrics.queued || 0, tone: 'text-amber-600 bg-amber-50 border-amber-100', icon: Clock },
    { label: '已完成', value: metrics.completed || 0, tone: 'text-emerald-600 bg-emerald-50 border-emerald-100', icon: CheckCircle2 },
    { label: '失败/异常', value: metrics.failed || 0, tone: 'text-rose-600 bg-rose-50 border-rose-100', icon: AlertCircle },
  ];

  const summaryRows = safeArray(activeTask?.detail_rows);
  const summaryEmpty = !activeTask?.summary && !summaryRows.length;
  const logEmpty = !logFeed.length;

  return (
    <div className="bg-slate-50 min-h-full">
      <div className="grid grid-cols-1 gap-4 mb-4 lg:grid-cols-4">
        {taskSummaryCards.map((card) => (
          <motion.div
            key={card.label}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
          >
            <div className="flex items-center justify-between">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-widest text-slate-400">{card.label}</div>
                <div className="mt-2 text-3xl font-black text-slate-900">{card.value}</div>
              </div>
              <div className={cn('flex h-12 w-12 items-center justify-center rounded-2xl border', card.tone)}>
                <card.icon className="h-5 w-5" />
              </div>
            </div>
          </motion.div>
        ))}
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 h-[calc(100vh-13rem)] flex overflow-hidden shadow-sm relative">
        <div className="w-[400px] border-r border-slate-200 flex flex-col bg-white z-10 shrink-0">
          <div className="p-4 border-b border-slate-200 shrink-0 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-[15px] font-bold text-slate-800">集群任务监控队列</h2>
              <button
                onClick={() => void loadList({ silent: true })}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-600 hover:bg-slate-50"
              >
                <RefreshCw className={cn('h-3.5 w-3.5', refreshingList && 'animate-spin')} />
                刷新
              </button>
            </div>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchKeyword}
                  onChange={(e) => setSearchKeyword(e.target.value)}
                  placeholder="搜索任务ID/名称..."
                  className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-1 focus:ring-blue-500"
                />
              </div>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="border border-slate-200 bg-slate-50 rounded-xl px-3 text-sm text-slate-600 focus:outline-none focus:ring-1 focus:ring-blue-500"
              >
                {STATUS_OPTIONS.map((item) => (
                  <option key={item.value} value={item.value}>{item.label}</option>
                ))}
              </select>
            </div>
            {listError && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{listError}</div>
            )}
          </div>

          <div className="flex-1 overflow-y-auto custom-scrollbar p-3 space-y-2">
            {listLoading ? (
              <div className="flex h-full items-center justify-center text-slate-400">
                <LoaderCircle className="mr-2 h-4 w-4 animate-spin" />
                正在加载任务列表
              </div>
            ) : filteredTasks.length ? filteredTasks.map((task) => (
              <button
                key={task.task_key || task.id}
                onClick={() => void handleSelectTask(task)}
                className={cn(
                  'w-full text-left p-3 rounded-2xl border border-slate-200 cursor-pointer transition-all hover:border-blue-300 relative overflow-hidden group bg-white',
                  activeTask?.task_key === task.task_key ? 'bg-blue-50/50 border-blue-400 shadow-sm' : 'hover:bg-slate-50'
                )}
              >
                {activeTask?.task_key === task.task_key && <div className="absolute left-0 top-0 bottom-0 w-1 bg-blue-500"></div>}
                <div className="flex justify-between items-start mb-2 gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-[10px] font-mono bg-slate-100 text-slate-500 px-1.5 py-0.5 rounded border border-slate-200 truncate">{task.task_key || '--'}</span>
                    <span className="text-[11px] font-bold text-slate-700 bg-white border border-slate-200 px-1.5 py-0.5 rounded">{task.category || task.task_type || '--'}</span>
                  </div>
                  <span className={cn('shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold', statusTone(task.status))}>
                    {task.status || '--'}
                  </span>
                </div>
                <h3 className="text-[13px] font-bold text-slate-800 leading-tight mb-2 truncate">{task.task_name || task.summary || '未命名任务'}</h3>
                <div className="flex items-center justify-between text-[11px] text-slate-500">
                  <span>{task.creator || '系统任务'}</span>
                  <span>{formatDateTime(task.updated_at || task.created_at)}</span>
                </div>
              </button>
            )) : (
              <div className="flex h-full items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-slate-50 text-sm text-slate-400">
                当前筛选条件下暂无任务
              </div>
            )}
          </div>
        </div>

        <div className="flex-1 bg-slate-50 flex flex-col overflow-hidden relative">
          {activeTask ? (
            <>
              <div className="px-8 py-6 bg-white border-b border-slate-200 shrink-0">
                <div className="flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="text-[13px] font-mono font-bold text-blue-600 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded-md">{activeTask.task_key || '--'}</span>
                      <span className="text-[13px] font-bold text-slate-600 px-2 py-0.5 rounded-md border border-slate-200 bg-white">{activeTask.category || activeTask.task_type || '--'}</span>
                      <span className={cn('rounded-full border px-2.5 py-1 text-[11px] font-bold', statusTone(activeTask.status))}>
                        {activeTask.status || '--'}
                      </span>
                    </div>
                    <h1 className="text-2xl font-black text-slate-900">{activeTask.task_name || activeTask.summary || '未命名任务'}</h1>
                    <div className="flex flex-wrap gap-2 text-sm text-slate-500">
                      <span className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1">创建于 {formatDateTime(activeTask.created_at, 'MM-DD HH:mm:ss')}</span>
                      <span className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1">最近更新 {formatDateTime(activeTask.updated_at || activeTask.created_at, 'MM-DD HH:mm:ss')}</span>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      onClick={() => void loadDetail(activeTask.task_key, { silent: true })}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50"
                    >
                      <RefreshCw className={cn('h-4 w-4', refreshingDetail && 'animate-spin')} />
                      刷新详情
                    </button>
                    {activeTask.cancel_supported ? (
                      <button
                        onClick={handleCancelTask}
                        disabled={submittingCancel || !CANCELABLE_TASK_STATUSES.has(activeTask.status)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2 text-sm font-bold text-rose-600 hover:bg-rose-100 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {submittingCancel ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Pause className="h-4 w-4" />}
                        停止任务
                      </button>
                    ) : (
                      <button
                        disabled
                        title={activeTask.cancel_reason || '当前任务未接入统一停止能力'}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-100 px-4 py-2 text-sm font-bold text-slate-400 cursor-not-allowed"
                      >
                        <Ban className="h-4 w-4" />
                        不支持停止
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-2 xl:grid-cols-4 gap-4 mt-8">
                  <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4">
                    <div className="text-[11px] font-bold text-slate-500 uppercase tracking-widest mb-1">执行状态</div>
                    <div className="text-[18px] font-black text-slate-900">{activeTask.status || '--'}</div>
                  </div>
                  <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4">
                    <div className="text-[11px] font-bold text-slate-500 uppercase tracking-widest mb-1">进度</div>
                    <div className="text-[18px] font-black text-slate-900">{Math.round(Number(activeTask.progress || 0))}%</div>
                  </div>
                  <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4">
                    <div className="text-[11px] font-bold text-slate-500 uppercase tracking-widest mb-1">目标范围</div>
                    <div className="text-[18px] font-black text-slate-900">{activeTask.target_count || 0}</div>
                  </div>
                  <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4">
                    <div className="text-[11px] font-bold text-slate-500 uppercase tracking-widest mb-1">执行方</div>
                    <div className="text-[18px] font-black text-slate-900">{activeTask.creator || '系统'}</div>
                  </div>
                </div>

                <div className="mt-5 flex flex-wrap gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1 text-[12px] font-bold text-slate-600">
                    <Server className="h-3.5 w-3.5 text-slate-400" />
                    {activeTask.target_group || '未指定分组'}
                  </span>
                  <span className={cn(
                    'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[12px] font-bold',
                    wsState === 'connected' ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-amber-200 bg-amber-50 text-amber-700'
                  )}>
                    <Radio className={cn('h-3.5 w-3.5', wsState === 'connected' && 'animate-pulse')} />
                    {wsState === 'connected' ? '实时推送已连接' : '已回退为定时刷新'}
                  </span>
                </div>

                {(detailError || detailInfo) && (
                  <div className={cn(
                    'mt-5 rounded-2xl border px-4 py-3 text-sm font-medium',
                    detailError ? 'border-rose-200 bg-rose-50 text-rose-700' : 'border-blue-200 bg-blue-50 text-blue-700'
                  )}>
                    {detailError || detailInfo}
                  </div>
                )}
              </div>

              <div className="flex-1 overflow-hidden p-6">
                <div className="grid h-full grid-cols-1 gap-6 xl:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)]">
                  <div className="min-h-0 overflow-y-auto rounded-[1.75rem] border border-slate-200 bg-white p-5 shadow-sm custom-scrollbar">
                    <div className="mb-4 flex items-center justify-between">
                      <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wide">任务摘要</h3>
                      {detailLoading && (
                        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-500">
                          <LoaderCircle className="h-3.5 w-3.5 animate-spin" />
                          加载中
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                      <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                        <div className="text-[11px] font-bold uppercase tracking-widest text-slate-400">任务摘要</div>
                        <div className="mt-2 text-[15px] font-bold leading-relaxed text-slate-800">{activeTask.summary || '暂无摘要'}</div>
                      </div>
                      <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                        <div className="text-[11px] font-bold uppercase tracking-widest text-slate-400">统计结果</div>
                        <div className="mt-3 grid grid-cols-3 gap-3 text-center">
                          <div className="rounded-xl bg-white p-3 border border-slate-200">
                            <div className="text-[11px] font-bold text-slate-400 uppercase tracking-widest">成功</div>
                            <div className="mt-1 text-xl font-black text-emerald-600">{activeTask.success_count || 0}</div>
                          </div>
                          <div className="rounded-xl bg-white p-3 border border-slate-200">
                            <div className="text-[11px] font-bold text-slate-400 uppercase tracking-widest">运行</div>
                            <div className="mt-1 text-xl font-black text-blue-600">{activeTask.running_count || 0}</div>
                          </div>
                          <div className="rounded-xl bg-white p-3 border border-slate-200">
                            <div className="text-[11px] font-bold text-slate-400 uppercase tracking-widest">失败</div>
                            <div className="mt-1 text-xl font-black text-rose-600">{activeTask.failed_count || 0}</div>
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="mt-5 rounded-2xl border border-slate-200 bg-white overflow-hidden">
                      <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
                        <div className="text-[12px] font-bold uppercase tracking-widest text-slate-400">设备/子任务进度</div>
                        <div className="text-[12px] font-medium text-slate-500">{summaryRows.length ? `共 ${summaryRows.length} 条` : '暂无明细'}</div>
                      </div>
                      {summaryRows.length ? (
                        <div className="divide-y divide-slate-100">
                          {summaryRows.map((row: any, index: number) => (
                            <div key={`${row.device_id || index}-${row.updated_at || row.started_at || index}`} className="px-4 py-4">
                              <div className="flex items-center justify-between gap-3">
                                <div>
                                  <div className="text-sm font-bold text-slate-800">{row.device_name || `设备 ${row.device_id || '--'}`}</div>
                                  <div className="mt-1 text-[12px] text-slate-500">{row.message || '等待新的进度回传'}</div>
                                </div>
                                <span className={cn('shrink-0 rounded-full border px-2 py-1 text-[10px] font-bold', statusTone(row.status || 'pending'))}>
                                  {(row.status || 'pending').toUpperCase()}
                                </span>
                              </div>
                              <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100">
                                <div className="h-full rounded-full bg-blue-600" style={{ width: `${Math.max(0, Math.min(100, Number(row.progress || 0)))}%` }}></div>
                              </div>
                              <div className="mt-2 flex items-center justify-between text-[11px] text-slate-400">
                                <span>{Math.round(Number(row.progress || 0))}%</span>
                                <span>{formatDateTime(row.updated_at || row.completed_at || row.started_at, 'MM-DD HH:mm:ss')}</span>
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="flex min-h-[180px] items-center justify-center bg-slate-50 text-sm text-slate-400">
                          {summaryEmpty ? '当前任务暂无摘要明细' : '等待更多进度明细回传'}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="min-h-0 overflow-hidden rounded-[1.75rem] border border-slate-800 bg-[#0f172a] shadow-[0_20px_60px_rgba(15,23,42,0.28)] flex flex-col">
                    <div className="flex items-center justify-between border-b border-white/10 px-5 py-4 shrink-0">
                      <div>
                        <h3 className="text-sm font-bold text-white flex items-center gap-2">
                          <Terminal className="h-4 w-4 text-emerald-400" />
                          实时日志
                        </h3>
                        <p className="mt-1 text-[12px] text-slate-400">这里只展示真实日志与进度消息，不再用摘要冒充日志。</p>
                      </div>
                      <div className="text-[10px] font-bold tracking-[0.2em] text-slate-400 uppercase">
                        {wsState === 'connected' ? 'Live' : 'Polling'}
                      </div>
                    </div>

                    <div className="flex-1 overflow-y-auto custom-scrollbar px-5 py-4 space-y-3">
                      {logEmpty ? (
                        <div className="flex h-full min-h-[260px] items-center justify-center text-center text-sm text-slate-500">
                          暂无实时日志
                        </div>
                      ) : (
                        logFeed.map((entry) => (
                          <div key={entry.id} className="rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3">
                            <div className="flex items-center justify-between gap-3">
                              <span className={cn(
                                'inline-flex items-center rounded-full px-2.5 py-1 text-[10px] font-bold tracking-widest uppercase',
                                entry.tone === 'error' && 'bg-rose-500/15 text-rose-300',
                                entry.tone === 'success' && 'bg-emerald-500/15 text-emerald-300',
                                entry.tone === 'muted' && 'bg-slate-500/15 text-slate-300',
                                entry.tone === 'info' && 'bg-blue-500/15 text-blue-300'
                              )}>
                                {entry.badge || '日志'}
                              </span>
                              <span className="text-[11px] text-slate-500">{formatDateTime(entry.timestamp, 'MM-DD HH:mm:ss')}</span>
                            </div>
                            <div className="mt-2 text-[13px] leading-6 text-slate-200">{entry.text}</div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </>
          ) : (
            <div className="flex-1 flex items-center justify-center text-slate-400">
              {listLoading ? '正在加载任务...' : '暂无可查看任务'}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
