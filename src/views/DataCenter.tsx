import React, { useEffect, useMemo, useState } from 'react';
import { BarChart3, TrendingUp, Users, Eye, Heart, MessageCircle, Download, Target, Activity, Flame } from 'lucide-react';
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, BarChart, Bar, Legend, PieChart, Pie, Cell } from 'recharts';
import { cn } from '../lib/utils';
import { fetchStatisticsOverview, buildFallbackOverview } from '../data/statistics.js';

export default function DataCenter() {
  const [timeRange, setTimeRange] = useState('7d');
  const [overview, setOverview] = useState(buildFallbackOverview());
  const [overviewSource, setOverviewSource] = useState('api');

  useEffect(() => {
    fetchStatisticsOverview().then((result) => {
      setOverview(result.data || buildFallbackOverview());
      setOverviewSource(result.source || 'api');
    });
  }, []);

  const performanceData = useMemo(() => {
    const days = overview.trends?.tasks?.days || overview.trends?.online?.days || [];
    const views = overview.trends?.online?.values || [];
    const newFans = overview.trends?.tasks?.success || [];
    if (!days.length) return [];
    return days.map((name: string, index: number) => ({ name, views: views[index] || 0, likes: Math.round((views[index] || 0) * 0.6), newFans: newFans[index] || 0 }));
  }, [overview]);

  const groupPerformanceData = useMemo(() => (overview.group_summary || []).map((item: any) => ({ name: item.group_name, pv: item.total || 0, fans: item.online || 0 })), [overview]);
  const accountHealthData = useMemo(() => (overview.risk_rows || []).map((item: any, index: number) => ({ name: item.label, value: item.value, color: ['#10b981', '#f59e0b', '#ef4444'][index] || '#94a3b8' })), [overview]);
  const metrics = overview.metrics || {};

  const HIGHLIGHTS = [
    { label: '在线设备', value: `${metrics.online_devices || 0}`, trend: 'up', icon: Users, color: 'text-blue-600', bg: 'bg-blue-50' },
    { label: '总账号', value: `${metrics.total_accounts || 0}`, trend: 'up', icon: Eye, color: 'text-purple-600', bg: 'bg-purple-50' },
    { label: '高风险账号', value: `${metrics.high_risk_accounts || 0}`, trend: 'down', icon: Heart, color: 'text-pink-600', bg: 'bg-pink-50' },
    { label: '存活率 (实时)', value: `${metrics.active_rate || 0}%`, trend: 'up', icon: Activity, color: 'text-emerald-600', bg: 'bg-emerald-50' },
  ];

  return (
    <div className="bg-slate-50 min-h-full space-y-6">
      <div className="flex items-center justify-between"><div className="flex items-center gap-2"><BarChart3 className="w-5 h-5 text-slate-800" /><h1 className="text-xl font-bold text-slate-900 tracking-tight">矩阵数据中心</h1></div><div className="flex gap-3"><select value={timeRange} onChange={(e) => setTimeRange(e.target.value)} className="bg-white border border-slate-200 text-sm font-bold text-slate-700 rounded-lg px-4 py-2 focus:outline-none focus:ring-1 focus:ring-blue-500 shadow-sm"><option value="today">今日实时</option><option value="yesterday">昨日</option><option value="7d">最近 7 天</option><option value="30d">最近 30 天</option></select><button className="flex items-center gap-2 bg-slate-800 hover:bg-slate-700 text-white font-bold text-sm px-4 py-2 rounded-lg transition-colors shadow-sm"><Download className="w-4 h-4" /> 导出分析报告</button></div></div>
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">{HIGHLIGHTS.map((item, idx) => (<div key={idx} className="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm flex flex-col relative overflow-hidden group"><div className={cn('absolute -right-4 -top-4 w-24 h-24 rounded-full opacity-20 transition-transform group-hover:scale-150 blur-2xl', item.bg)}></div><div className="flex justify-between items-start z-10"><div><div className="text-[12px] font-bold text-slate-500 uppercase tracking-widest mb-1.5">{item.label}</div><div className="text-3xl font-bold text-slate-900 leading-none tracking-tight">{item.value}</div></div><div className={cn('w-10 h-10 rounded-xl flex items-center justify-center shrink-0 shadow-sm', item.bg)}><item.icon className={cn('w-5 h-5', item.color)} /></div></div><div className="mt-4 flex items-center gap-1.5 z-10 text-[12px] font-bold"><span className="text-emerald-500 flex items-center bg-emerald-50 px-1.5 py-0.5 border border-emerald-100 rounded"><TrendingUp className="w-3.5 h-3.5 mr-1" /> 数据源：{overviewSource}</span></div></div>))}</div>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 shadow-sm p-6 flex flex-col"><div className="flex items-center justify-between mb-6"><h3 className="text-[15px] font-bold text-slate-800 flex items-center gap-2"><Activity className="w-4 h-4 text-blue-600" /> 增长与曝光趋势</h3><div className="flex gap-2"><span className="flex items-center text-[10px] uppercase font-bold tracking-widest text-slate-500"><span className="w-2 h-2 rounded-full bg-blue-500 mr-1.5"></span>在线率</span><span className="flex items-center text-[10px] uppercase font-bold tracking-widest text-slate-500"><span className="w-2 h-2 rounded-full bg-emerald-500 mr-1.5"></span>成功数</span></div></div><div className="flex-1 min-h-[300px]"><ResponsiveContainer width="100%" height="100%"><AreaChart data={performanceData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}><defs><linearGradient id="colorViews" x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor="#3b82f6" stopOpacity={0.3}/><stop offset="95%" stopColor="#3b82f6" stopOpacity={0}/></linearGradient><linearGradient id="colorFans" x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor="#10b981" stopOpacity={0.3}/><stop offset="95%" stopColor="#10b981" stopOpacity={0}/></linearGradient></defs><XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: '#94a3b8' }} dy={10} /><YAxis axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: '#94a3b8' }} dx={-10} /><CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" /><Tooltip contentStyle={{ borderRadius: '12px', border: 'none', boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.1), 0 8px 10px -6px rgba(0, 0, 0, 0.1)', fontWeight: 'bold', fontSize: '13px' }} /><Area type="monotone" dataKey="views" stroke="#3b82f6" strokeWidth={3} fillOpacity={1} fill="url(#colorViews)" /><Area type="monotone" dataKey="newFans" stroke="#10b981" strokeWidth={3} fillOpacity={1} fill="url(#colorFans)" /></AreaChart></ResponsiveContainer></div></div>
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 flex flex-col"><div className="flex items-center justify-between mb-4"><h3 className="text-[15px] font-bold text-slate-800 flex items-center gap-2"><Target className="w-4 h-4 text-rose-500" /> 账号矩阵健康度</h3></div><div className="flex-1 min-h-[220px] flex items-center justify-center relative"><ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={accountHealthData} innerRadius={65} outerRadius={90} paddingAngle={5} dataKey="value" stroke="none">{accountHealthData.map((entry: any, index: number) => (<Cell key={`cell-${index}`} fill={entry.color} />))}</Pie><Tooltip contentStyle={{ borderRadius: '8px', border: 'none', boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)' }} /></PieChart></ResponsiveContainer><div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none text-center"><span className="text-3xl font-bold text-slate-800 mt-2">{metrics.total_accounts || 0}</span><span className="text-[10px] font-bold tracking-widest text-slate-400 uppercase">总号档</span></div></div></div>
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 pb-10"><div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 flex flex-col"><div className="flex items-center justify-between mb-6"><h3 className="text-[15px] font-bold text-slate-800 flex items-center gap-2"><Flame className="w-4 h-4 text-orange-500" /> 分组矩阵产出贡献</h3></div><div className="flex-1 min-h-[250px]"><ResponsiveContainer width="100%" height="100%"><BarChart data={groupPerformanceData} layout="vertical" margin={{ top: 0, right: 0, left: 10, bottom: 0 }}><CartesianGrid strokeDasharray="3 3" horizontal={true} vertical={false} stroke="#e2e8f0" /><XAxis type="number" axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: '#94a3b8' }} /><YAxis dataKey="name" type="category" axisLine={false} tickLine={false} tick={{ fontSize: 12, fill: '#334155', fontWeight: 'bold' }} width={80} /><Tooltip cursor={{fill: '#f1f5f9'}} contentStyle={{ borderRadius: '8px', border: 'none', boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)' }} /><Legend wrapperStyle={{ fontSize: '11px', paddingTop: '10px' }} /><Bar dataKey="pv" name="曝光贡献 (W)" fill="#818cf8" radius={[0, 4, 4, 0]} barSize={12} /><Bar dataKey="fans" name="涨粉贡献" fill="#34d399" radius={[0, 4, 4, 0]} barSize={12} /></BarChart></ResponsiveContainer></div></div><div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6"><h3 className="text-[15px] font-bold text-slate-800 flex items-center gap-2 mb-6"><MessageCircle className="w-4 h-4 text-indigo-500" /> 近期高频热门标签</h3><div className="flex flex-wrap gap-3 mb-6">{(overview.alerts || []).length ? overview.alerts.map((item: any, idx: number) => <span key={idx} className="px-3 py-1.5 bg-rose-50 text-rose-600 border border-rose-100 rounded-lg text-sm font-bold shadow-sm">{item.title}</span>) : <span className="text-sm text-slate-400">暂无热点摘要</span>}</div></div></div>
    </div>
  );
}
