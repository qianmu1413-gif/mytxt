import { useEffect, useMemo, useState } from 'react';
import { Activity, AlertTriangle, MonitorPlay, Smartphone, UserPlus, Send, MessageSquare, Sparkles, CheckCircle2, Clock } from 'lucide-react';
import { cn } from '../lib/utils';
import { Link } from 'react-router-dom';
import { motion } from 'motion/react';
import { fetchStatisticsOverview } from '../data/statistics.js';
import { normalizeApiErrorMessage, syncSlotRuntimeTopology } from '../data/controlCenter.js';

const QUICK_LINKS = [
  { name: '设备风控', path: '/streaming', icon: MonitorPlay, color: 'text-blue-600', bg: 'bg-blue-500/10', border: 'hover:border-blue-500/30' },
  { name: '私信回复', path: '/messages', icon: MessageSquare, color: 'text-emerald-600', bg: 'bg-emerald-500/10', border: 'hover:border-emerald-500/30' },
  { name: '智能创作', path: '/editor', icon: Sparkles, color: 'text-purple-600', bg: 'bg-purple-500/10', border: 'hover:border-purple-500/30' },
  { name: '批量注册', path: '/register', icon: UserPlus, color: 'text-sky-600', bg: 'bg-sky-500/10', border: 'hover:border-sky-500/30' },
  { name: '批量发布', path: '/publish', icon: Send, color: 'text-violet-600', bg: 'bg-violet-500/10', border: 'hover:border-violet-500/30' },
];

const containerVariants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: { staggerChildren: 0.05 }
  }
};

const itemVariants = {
  hidden: { opacity: 0, y: 15 },
  visible: { opacity: 1, y: 0, transition: { type: 'spring', stiffness: 300, damping: 24 } }
};

const numberText = (value: any) => Number(value || 0).toLocaleString();

const alertTypeClass = (level: string) => {
  if (level === 'critical') return 'bg-rose-500 shadow-[0_0_8px_rgba(244,63,94,0.8)]';
  if (level === 'warning') return 'bg-amber-500 shadow-[0_0_8px_rgba(245,158,11,0.8)]';
  return 'bg-blue-500 shadow-[0_0_8px_rgba(59,130,246,0.65)]';
};

export default function DashboardDelivery() {
  const [overview, setOverview] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [scanningClouds, setScanningClouds] = useState(false);
  const [message, setMessage] = useState('');

  const loadOverview = async ({ preserveMessage = false } = {}) => {
    setLoading(true);
    const result = await fetchStatisticsOverview();
    setOverview(result.data);
    if (!preserveMessage || result.source === 'error') {
      setMessage(result.source === 'error' ? result.message || '统计数据加载失败' : '');
    }
    setLoading(false);
  };

  useEffect(() => {
    loadOverview();
  }, []);

  const scanCloudMachines = async () => {
    setScanningClouds(true);
    setMessage('');
    try {
      const result = await syncSlotRuntimeTopology();
      const slotCount = Number(result?.slot_count || 0);
      const runningSlotCount = Number(result?.running_slot_count || 0);
      const updatedCloudCount = Number(result?.updated_cloud_instance_count || 0);
      const createdCloudCount = Number(result?.created_cloud_instance_count || 0);
      setMessage(result?.message || `扫描完成：${slotCount} 个坑位，${runningSlotCount} 个运行中坑位`);
      if (updatedCloudCount || createdCloudCount) {
        setMessage(`扫描完成：${slotCount} 个坑位，${runningSlotCount} 个运行中坑位，更新 ${updatedCloudCount} 个云机，新建 ${createdCloudCount} 个云机`);
      }
      await loadOverview({ preserveMessage: true });
    } catch (error: any) {
      setMessage(normalizeApiErrorMessage(error, '扫描云机失败'));
    } finally {
      setScanningClouds(false);
    }
  };

  const metrics = overview?.metrics || {};
  const taskTrend = overview?.trends?.tasks || { days: [], success: [], failed: [] };
  const maxTrend = Math.max(1, ...[...(taskTrend.success || []), ...(taskTrend.failed || [])].map((value) => Number(value || 0)));

  const metricCards = useMemo(() => ([
    {
      title: '在营账号',
      value: numberText(metrics.active_accounts),
      total: `/ ${numberText(metrics.total_accounts)}`,
      trend: `${Number(metrics.active_rate || 0)}% 活跃`,
      status: 'success',
      icon: Smartphone,
    },
    {
      title: '活跃设备',
      value: numberText(Number(metrics.online_devices || 0) + Number(metrics.busy_devices || 0)),
      total: `/ ${numberText(metrics.total_devices)}`,
      trend: `${Number(metrics.online_rate || 0)}% 在线`,
      status: 'success',
      icon: Activity,
    },
    {
      title: '运行任务',
      value: numberText(metrics.task_running),
      total: metrics.task_queued ? `/ ${numberText(metrics.task_queued)} 排队` : '',
      trend: `${numberText(metrics.task_total)} 总任务`,
      status: 'neutral',
      icon: MonitorPlay,
    },
    {
      title: '高风险账号',
      value: numberText(metrics.high_risk_accounts),
      total: '',
      trend: `${Number(metrics.high_risk_rate || 0)}% 风险率`,
      status: Number(metrics.high_risk_accounts || 0) > 0 ? 'danger' : 'success',
      icon: AlertTriangle,
    },
  ]), [metrics]);

  const alerts = Array.isArray(overview?.alerts) ? overview.alerts : [];
  const activities = Array.isArray(overview?.activity_feed) ? overview.activity_feed : [];
  const hasTrendData = (taskTrend.success || []).some(Boolean) || (taskTrend.failed || []).some(Boolean);

  return (
    <motion.div
      className="max-w-7xl mx-auto space-y-6 pb-12"
      variants={containerVariants}
      initial="hidden"
      animate="visible"
    >
      {message && (
        <motion.div variants={itemVariants} className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-800">
          {message}
        </motion.div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {metricCards.map((metric, idx) => (
          <motion.div variants={itemVariants} key={idx} className="bg-white rounded-xl border border-slate-200 p-5 flex flex-col relative overflow-hidden group hover:border-slate-300 transition-colors">
            <div className="absolute top-0 right-0 w-32 h-32 bg-gradient-to-br from-blue-500/5 to-transparent rounded-bl-full pointer-events-none"></div>
            <div className="flex justify-between items-start mb-4 relative z-10">
              <div className="p-2.5 rounded-xl bg-white text-slate-600 border border-slate-200 group-hover:text-slate-800 transition-colors">
                <metric.icon className="w-5 h-5" />
              </div>
              <span className={cn(
                "text-[11px] font-bold px-2 py-1 rounded-md border",
                metric.status === 'success' && "bg-emerald-500/10 text-emerald-600 border-emerald-500/20",
                metric.status === 'danger' && "bg-rose-500/10 text-rose-600 border-rose-500/20",
                metric.status === 'neutral' && "bg-slate-50 text-slate-600 border-slate-200"
              )}>
                {loading ? '加载中' : metric.trend}
              </span>
            </div>
            <div className="relative z-10">
              <h3 className="text-slate-500 text-xs font-medium mb-1 uppercase tracking-wider">{metric.title}</h3>
              <div className="flex items-baseline">
                <span className="text-3xl font-bold text-slate-900 tracking-tight">{loading ? '--' : metric.value}</span>
                {metric.total && <span className="ml-1 text-slate-500 text-sm font-medium">{metric.total}</span>}
              </div>
            </div>
          </motion.div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          <motion.div variants={itemVariants} className="bg-white rounded-xl border border-slate-200 p-6">
            <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-sm font-bold text-slate-900 uppercase tracking-wide">核心快捷入口</h2>
                <p className="mt-1 text-xs text-slate-500">新增或删除云机后，先扫描一次再进注册页。</p>
              </div>
              <button
                type="button"
                onClick={scanCloudMachines}
                disabled={scanningClouds}
                className="inline-flex h-9 shrink-0 items-center justify-center gap-2 rounded-lg border border-blue-200 bg-blue-50 px-3 text-xs font-bold text-blue-700 transition hover:bg-blue-100 disabled:cursor-not-allowed disabled:opacity-60"
              >
                <MonitorPlay className={cn('h-4 w-4', scanningClouds && 'animate-pulse')} />
                {scanningClouds ? '扫描中' : '扫描云机'}
              </button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-4">
              {QUICK_LINKS.map((link, idx) => (
                <Link key={idx} to={link.path} className={cn("flex flex-col items-center justify-center p-4 rounded-xl border border-slate-200 bg-white/50 hover:bg-white transition-all group", link.border)}>
                  <div className={cn("w-12 h-12 rounded-full flex items-center justify-center mb-3 transition-transform group-hover:scale-110", link.bg, link.color)}>
                    <link.icon className="w-5 h-5" />
                  </div>
                  <span className="text-xs font-medium text-slate-600 group-hover:text-slate-800">{link.name}</span>
                </Link>
              ))}
            </div>
          </motion.div>

          <motion.div variants={itemVariants} className="bg-white rounded-xl border border-slate-200 p-6 min-h-[300px] flex flex-col relative overflow-hidden group">
            <div className="absolute top-0 inset-x-0 h-px bg-gradient-to-r from-transparent via-blue-500/20 to-transparent"></div>
            <div className="flex items-center justify-between mb-8 relative z-10">
              <div>
                <h2 className="text-sm font-bold text-slate-900 uppercase tracking-wide">任务趋势</h2>
                <p className="mt-1 text-xs text-slate-400">来自任务中心最近记录，空白表示暂无完成/失败计数。</p>
              </div>
              <button onClick={loadOverview} className="text-xs bg-white border-slate-200 border rounded-lg px-3 py-2 text-slate-700 hover:bg-slate-50 focus:ring-1 focus:ring-blue-500 outline-none">
                刷新
              </button>
            </div>
            <div className="flex-1 flex items-end relative z-10">
              <div className="absolute inset-0 flex flex-col justify-between text-xs text-slate-400 pb-6 pointer-events-none">
                <div className="border-b border-slate-200 w-full flex-1 border-dashed"></div>
                <div className="border-b border-slate-200 w-full flex-1 border-dashed"></div>
                <div className="border-b border-slate-200 w-full flex-1 border-dashed"></div>
                <div className="w-full flex-1"></div>
              </div>

              {hasTrendData ? (
                <div className="w-full flex items-end justify-between px-2 h-40 space-x-2 relative z-20">
                  {(taskTrend.days || []).map((day: string, i: number) => {
                    const success = Number(taskTrend.success?.[i] || 0);
                    const failed = Number(taskTrend.failed?.[i] || 0);
                    const total = success + failed;
                    return (
                      <motion.div
                        initial={{ height: 0 }}
                        animate={{ height: `${Math.max(8, (total / maxTrend) * 100)}%` }}
                        transition={{ duration: 0.8, delay: i * 0.05, ease: 'easeOut' }}
                        key={day}
                        className="w-full relative h-full flex flex-col justify-end group/bar"
                      >
                        <div className="absolute -top-12 left-1/2 -translate-x-1/2 bg-white text-slate-800 border border-slate-300 text-[10px] py-1 px-2 rounded opacity-0 group-hover/bar:opacity-100 transition-opacity whitespace-nowrap shadow-xl z-30">
                          成功 {success} / 失败 {failed}
                        </div>
                        <div className="bg-blue-500/20 hover:bg-blue-500/40 w-full rounded-sm transition-colors border-t border-blue-400 group-hover/bar:border-blue-500 shadow-[0_0_15px_rgba(59,130,246,0)] group-hover/bar:shadow-[0_0_15px_rgba(59,130,246,0.3)] h-full relative overflow-hidden">
                          <div className="absolute bottom-0 inset-x-0 bg-gradient-to-t from-blue-600/30 to-transparent" style={{ height: `${success || total ? Math.max(12, (success / Math.max(total, 1)) * 100) : 0}%` }}></div>
                          {!!failed && <div className="absolute top-0 inset-x-0 bg-rose-500/35" style={{ height: `${Math.max(12, (failed / Math.max(total, 1)) * 100)}%` }}></div>}
                        </div>
                      </motion.div>
                    );
                  })}
                </div>
              ) : (
                <div className="relative z-20 flex h-40 w-full items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-slate-50 text-sm text-slate-400">
                  暂无任务趋势数据
                </div>
              )}
            </div>
            <div className="w-full flex justify-between px-2 pt-4 text-[10px] uppercase tracking-wider text-slate-500 mt-2 border-t border-slate-200">
              {(taskTrend.days || []).length ? taskTrend.days.map((day: string) => <span key={day}>{day}</span>) : <span>等待任务数据写入后生成趋势</span>}
            </div>
          </motion.div>
        </div>

        <div className="space-y-6">
          <motion.div variants={itemVariants} className="bg-white rounded-xl border border-slate-200 p-6 flex flex-col h-[610px]">
            <h2 className="text-sm font-bold text-slate-900 mb-5 flex items-center uppercase tracking-wide">
              <span className={cn("w-2 h-2 rounded-full mr-2 animate-pulse", alerts.some((item: any) => item.level === 'critical') ? "bg-rose-500 shadow-[0_0_8px_rgba(244,63,94,0.6)]" : "bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.6)]")}></span>
              今日优先事项
            </h2>

            <div className="space-y-3 mb-8">
              {alerts.length ? alerts.map((item: any, i: number) => (
                <div key={item.id || i} className="flex p-4 bg-white/50 border border-slate-200 hover:bg-slate-50 rounded-xl transition-colors group">
                  <div className={cn("w-1.5 h-1.5 rounded-full mt-2 mr-4 flex-shrink-0", alertTypeClass(item.level))} />
                  <div>
                    <h4 className="text-sm font-medium text-slate-800 group-hover:text-blue-600 transition-colors">{item.title}</h4>
                    <p className="text-xs text-slate-500 mt-1.5 line-clamp-1">{item.description || '暂无补充说明'}</p>
                    <p className="text-[10px] text-slate-400 mt-3 font-mono">{item.time || '--'}</p>
                  </div>
                </div>
              )) : (
                <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-6 text-center text-sm text-slate-400">
                  暂无需要优先处理的事项
                </div>
              )}
            </div>

            <h2 className="text-sm font-bold text-slate-900 mb-4 mt-auto uppercase tracking-wide">系统操作记录</h2>
            <div className="space-y-0 relative before:absolute before:inset-0 before:ml-[19px] before:-translate-x-px md:before:mx-auto md:before:translate-x-0 before:h-full before:w-0.5 before:bg-gradient-to-b before:from-transparent before:via-slate-200 before:to-transparent flex-1 overflow-auto custom-scrollbar pr-2">
              {activities.length ? activities.map((log: any, i: number) => (
                <div key={log.id || i} className="relative flex items-center justify-between md:justify-normal md:odd:flex-row-reverse group py-3">
                  <div className="flex items-center justify-center w-3 h-3 rounded-full bg-white border-2 border-slate-300 group-hover:border-blue-500 z-10 mx-3 shrink-0 transition-colors shadow-[0_0_0_4px_#ffffff]"></div>
                  <div className="w-[calc(100%-2.5rem)] md:w-[calc(50%-1.5rem)] p-3 rounded-lg bg-white border border-slate-200 group-hover:border-slate-300 transition-colors">
                    <div className="flex items-center justify-between mb-1 gap-2">
                      <span className="font-medium text-xs text-slate-800 line-clamp-1">{log.title}</span>
                      {log.type === 'success' ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" /> : <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />}
                    </div>
                    <div className="text-[11px] text-slate-500">{log.meta || '--'}</div>
                  </div>
                </div>
              )) : (
                <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-6 text-center text-sm text-slate-400">
                  暂无系统操作记录
                </div>
              )}
            </div>
          </motion.div>
        </div>
      </div>
    </motion.div>
  );
}
