import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { motion, AnimatePresence } from 'motion/react';
import {
  LayoutDashboard, Users, MessageSquare, MonitorPlay, UserPlus, Send,
  HeartHandshake, Server, Wallet, CheckSquare, BarChart3, Bell,
  RefreshCw, Maximize, CheckCircle2, Flame, Sparkles, LineChart, Archive, HardDrive,
  Settings2, SlidersHorizontal, Palette
} from 'lucide-react';
import { cn } from '../lib/utils';
import { http } from '../data/http.js';
import { BRAND_ICON_URL, BRAND_NAME } from '../lib/brand';

const MAIN_NAV = [
  { name: '总览', path: '/', icon: LayoutDashboard },
  { name: '私信', path: '/messages', icon: MessageSquare },
  { name: '投屏', path: '/streaming', icon: MonitorPlay },
  { name: '注册', path: '/register', icon: UserPlus },
  { name: '发布', path: '/publish', icon: Send },
  { name: '养号', path: '/nurture', icon: HeartHandshake },
];

const SECONDARY_NAV = [
  { name: '创作画布', path: '/canvas', icon: Palette },
  { name: '智能创作', path: '/editor', icon: Sparkles },
  { name: '发布追踪', path: '/tracking', icon: LineChart },
  { name: '对标图库', path: '/library', icon: Flame },
  { name: '账号资产', path: '/assets', icon: Wallet },
  { name: '养号设置', path: '/nurture-settings', icon: SlidersHorizontal },
  { name: '设备坑位', path: '/device-slots', icon: HardDrive },
  { name: '备份恢复', path: '/backups', icon: Archive },
  { name: '任务执行', path: '/tasks', icon: CheckSquare },
  { name: '数据中心', path: '/data', icon: BarChart3 },
  { name: '系统设置', path: '/settings', icon: Settings2 },
];

export default function Layout() {
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [apiStatus, setApiStatus] = useState<'checking' | 'online' | 'offline'>('checking');
  const location = useLocation();

  const checkApiStatus = async () => {
    setApiStatus('checking');
    try {
      await http.get('/health', { timeout: 5000 });
      setApiStatus('online');
    } catch {
      setApiStatus('offline');
    }
  };

  useEffect(() => {
    checkApiStatus();
    const timer = window.setInterval(checkApiStatus, 30000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const syncFullscreenState = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };

    syncFullscreenState();
    document.addEventListener('fullscreenchange', syncFullscreenState);
    return () => document.removeEventListener('fullscreenchange', syncFullscreenState);
  }, []);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else if (document.exitFullscreen) {
        await document.exitFullscreen();
      }
    } catch {
      // Ignore browser fullscreen permission/runtime errors and keep the UI state event-driven.
    }
  };

  const getPageTitle = () => {
    const route = [...MAIN_NAV, ...SECONDARY_NAV].find(r => r.path === location.pathname);
    return route ? route.name : BRAND_NAME;
  };
  const compactPage = location.pathname === '/register' || location.pathname === '/publish' || location.pathname === '/nurture';
  const workspacePage = location.pathname === '/streaming' || location.pathname === '/canvas';
  const fixedViewportPage = workspacePage || location.pathname === '/publish' || location.pathname === '/nurture';

  return (
    <div className="flex h-screen w-full overflow-hidden bg-slate-50 font-sans text-slate-900 selection:bg-blue-500/30">
      <div className="group/nav fixed left-0 top-0 z-50 h-screen w-4">
      <aside className={cn(
        'group/sidebar relative z-[52] flex h-full w-60 -translate-x-full flex-col border-r border-slate-200 bg-white/96 shadow-[18px_0_42px_rgba(15,23,42,0.12)] backdrop-blur-xl transition-transform duration-200 ease-out group-hover/nav:translate-x-0 focus-within:translate-x-0'
      )}>
        <div className="h-16 flex items-center px-5 border-b border-slate-200 font-bold text-[17px] tracking-wider text-slate-900">
          <div className="w-7 h-7 rounded-md overflow-hidden mr-2 relative shadow-[0_0_15px_rgba(37,99,235,0.18)] border border-slate-200/60">
            <img src={BRAND_ICON_URL} alt={BRAND_NAME} className="w-full h-full object-cover" />
          </div>
          {BRAND_NAME}
        </div>

        <div className="flex-1 overflow-y-auto py-5 custom-scrollbar">
          <div className="px-5 mb-2.5 text-[10px] font-bold text-slate-400 uppercase tracking-widest">核心操作</div>
          <nav className="space-y-1 px-3 mb-6">
            {MAIN_NAV.map((item) => (
              <NavLink
                key={item.path}
                to={item.path}
                className={({ isActive }) =>
                  cn(
                    "flex items-center px-3 py-2 rounded-lg text-sm transition-all group relative overflow-hidden",
                    isActive 
                      ? "text-blue-600 font-medium bg-blue-50/50" 
                      : "text-slate-600 hover:text-slate-800 hover:bg-slate-50"
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    {isActive && (
                      <motion.div 
                        layoutId="active-nav"
                        className="absolute inset-0 border-l-2 border-blue-500 bg-gradient-to-r from-blue-500/10 to-transparent rounded-lg"
                        initial={false}
                        transition={{ type: "spring", stiffness: 300, damping: 30 }}
                      />
                    )}
                    <item.icon className={cn("w-4 h-4 mr-2.5 flex-shrink-0 relative z-10", isActive ? "text-blue-600" : "opacity-70 group-hover:opacity-100")} />
                    <span className="relative z-10">{item.name}</span>
                  </>
                )}
              </NavLink>
            ))}
          </nav>

          <div className="px-5 mb-2.5 text-[10px] font-bold text-slate-400 uppercase tracking-widest">资源支撑</div>
          <nav className="space-y-1 px-3">
            {SECONDARY_NAV.map((item) => (
              <NavLink
                key={item.path}
                to={item.path}
                className={({ isActive }) =>
                  cn(
                    "flex items-center px-3 py-2 rounded-lg text-sm transition-all group relative overflow-hidden",
                    isActive 
                      ? "text-blue-600 font-medium bg-blue-50/50" 
                      : "text-slate-600 hover:text-slate-800 hover:bg-slate-50"
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    {isActive && (
                      <motion.div 
                        layoutId="active-nav"
                        className="absolute inset-0 border-l-2 border-blue-500 bg-gradient-to-r from-blue-500/10 to-transparent rounded-lg"
                        initial={false}
                        transition={{ type: "spring", stiffness: 300, damping: 30 }}
                      />
                    )}
                    <item.icon className={cn("w-4 h-4 mr-2.5 flex-shrink-0 relative z-10", isActive ? "text-blue-600" : "opacity-70 group-hover:opacity-100")} />
                    <span className="relative z-10">{item.name}</span>
                  </>
                )}
              </NavLink>
            ))}
          </nav>
        </div>
        
        {/* User / Org Bottom */}
        <div className="p-3 border-t border-slate-200 bg-slate-50">
          <div className="flex items-center p-2 rounded-lg hover:bg-white transition-colors cursor-pointer border border-transparent hover:border-slate-200 group shadow-sm hover:shadow">
            <img src={BRAND_ICON_URL} alt={BRAND_NAME} className="w-7 h-7 rounded-full object-cover mr-2.5 shadow-inner border border-slate-200" />
            <div className="flex-1 min-w-0">
              <div className="text-slate-800 font-medium text-xs truncate group-hover:text-blue-600 transition-colors">{BRAND_NAME}</div>
              <div className="text-slate-400 text-[10px] truncate tracking-[0.28em]">统一控制台</div>
            </div>
          </div>
        </div>
        <div className={cn(
          'absolute right-[-18px] top-1/2 h-16 w-[18px] -translate-y-1/2 items-center justify-center rounded-r-full bg-white/95 text-slate-300 shadow-[8px_0_22px_rgba(15,23,42,0.08)] transition group-hover/sidebar:text-blue-500',
          'flex'
        )}>
          <span className="h-9 w-1 rounded-full bg-current" />
        </div>
      </aside>
      </div>

      {/* Main Content */}
      <main className="flex-1 flex flex-col min-w-0 overflow-hidden bg-slate-50 relative">
        {/* Decorative background glow */}
        <div className="absolute top-0 left-1/4 w-[500px] h-[500px] bg-blue-500/5 rounded-full blur-[100px] pointer-events-none"></div>

        {/* Top Header */}
        <header className={cn(
          "bg-white/80 backdrop-blur-md border-b border-slate-200 flex items-center justify-between flex-shrink-0 z-10 w-full relative",
          compactPage || workspacePage ? "h-10 px-4" : "h-14 px-6",
        )}>
          <div className="flex items-center">
            <h1 className="text-sm font-bold text-slate-800 flex items-center uppercase tracking-wider">
              {getPageTitle()}
            </h1>
          </div>

          <div className="flex items-center space-x-2 text-slate-500">
             <div
              className={cn(
                 "hidden lg:flex items-center text-[10px] uppercase tracking-widest rounded-md border font-bold shadow-sm",
                 compactPage || workspacePage ? "px-2 py-0.5" : "px-2.5 py-1",
                 apiStatus === 'online' && "bg-emerald-50 text-emerald-600 border-emerald-100",
                 apiStatus === 'offline' && "bg-rose-50 text-rose-600 border-rose-100",
                 apiStatus === 'checking' && "bg-slate-50 text-slate-500 border-slate-200"
               )}
             >
              <CheckCircle2 className={cn("w-3 h-3 mr-1", apiStatus === 'checking' && "animate-pulse")} />
              {apiStatus === 'online' ? 'API 在线' : apiStatus === 'offline' ? 'API 未连接' : 'API 检查中'}
            </div>
            
            <button onClick={checkApiStatus} className={cn("flex items-center justify-center rounded-md border border-transparent hover:border-slate-200 hover:bg-slate-50 hover:text-slate-700 transition-all focus:outline-none", compactPage || workspacePage ? "h-7 w-7 p-1.5" : "h-8 w-8 p-2")} title="刷新接口状态">
              <RefreshCw className={cn("w-3.5 h-3.5", apiStatus === 'checking' && "animate-spin")} />
            </button>
            <button className={cn("flex items-center justify-center rounded-md border border-transparent hover:border-slate-200 hover:bg-slate-50 hover:text-slate-700 transition-all relative focus:outline-none", compactPage || workspacePage ? "h-7 w-7 p-1.5" : "h-8 w-8 p-2")} title="通知聚合暂未接入">
              <Bell className="w-3.5 h-3.5" />
            </button>
            <button onClick={toggleFullscreen} className={cn("flex items-center justify-center rounded-md border border-transparent hover:border-slate-200 hover:bg-slate-50 hover:text-slate-700 transition-all focus:outline-none", compactPage || workspacePage ? "h-7 w-7 p-1.5" : "h-8 w-8 p-2")} title={isFullscreen ? '退出全屏' : '进入全屏'}>
              <Maximize className="w-3.5 h-3.5" />
            </button>
          </div>
        </header>

        {/* Page Content */}
        <div className={cn(
          "flex-1 relative custom-scrollbar z-10",
          fixedViewportPage ? 'overflow-hidden' : 'overflow-auto',
          location.pathname === '/messages' || workspacePage ? 'p-0' : location.pathname === '/publish' || location.pathname === '/nurture' ? 'p-2' : compactPage ? 'p-3' : 'p-6',
        )}>
          <AnimatePresence mode="wait">
            <motion.div
              key={location.pathname}
              initial={{ opacity: 0, scale: 0.98, filter: 'blur(4px)' }}
              animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }}
              exit={{ opacity: 0, scale: 1.02, filter: 'blur(4px)' }}
              transition={{ duration: 0.2, ease: 'easeOut' }}
              className="h-full"
            >
              <Outlet />
            </motion.div>
          </AnimatePresence>
        </div>
      </main>
    </div>
  );
}
