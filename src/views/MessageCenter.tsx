import { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import { Search, RefreshCw, Send, Copy, Image as ImageIcon, Settings, Plus, X, Command, Edit2, CheckCircle2, ChevronRight, Hash, AlertCircle } from 'lucide-react';
import { cn } from '../lib/utils';
import { motion, AnimatePresence } from 'motion/react';
import { createWebSocketUrl, toAssetUrl, toXhsImageProxyUrl } from '../data/http.js';
import { buildBrandAvatar } from '../lib/brand';
import {
  fetchInboxConversationMessages,
  fetchInboxSeatDetail,
  fetchInboxWorkbench,
  formatMessageRelative,
  formatMessageTime,
  getConversationName,
  getConversationPreview,
  getSeatName,
  getSeatStatus,
  getSeatStatusLabel,
  normalizeText,
  triggerNotificationSync,
} from '../data/inboxWorkbench.js';

const listVariants = { hidden: { opacity: 0 }, visible: { opacity: 1, transition: { staggerChildren: 0.05 } } };
const itemVariants = { hidden: { opacity: 0, y: 10 }, visible: { opacity: 1, y: 0 } };
const REALTIME_REFRESH_DEBOUNCE_MS = 700;
const REALTIME_FALLBACK_INTERVAL_MS = 5000;
const REALTIME_RECONNECT_DELAY_MS = 2500;
const REALTIME_HEARTBEAT_INTERVAL_MS = 15000;
const AUTO_SYNC_INTERVAL_MS = 15000;

const resolveAvatarUrl = (value: any, fallbackLabel: string) => (
  toXhsImageProxyUrl(toAssetUrl(value)) || buildBrandAvatar(fallbackLabel || '账号')
);

const resolveSeatStatus = (seat: any) => {
  return getSeatStatus(seat);
};

export default function MessageCenter() {
  const [workbench, setWorkbench] = useState<any>({ summary: {}, latest_sync: null, seats: [] });
  const [seatDetail, setSeatDetail] = useState<any>({ seat: null, queue_counts: {}, conversations: [] });
  const [conversationDetail, setConversationDetail] = useState<any>({ seat: null, conversation: null, messages: [] });
  const [activeAccount, setActiveAccount] = useState<number | null>(null);
  const [activeSession, setActiveSession] = useState<number | null>(null);
  const [accountScope, setAccountScope] = useState<'online' | 'messages' | 'actionable' | 'all'>('online');
  const [quickReplies, setQuickReplies] = useState([
    '亲随时有货的哦~',
    '我们承诺24小时内发货',
    '默认发圆通，急单补差顺丰',
    '请提供一下您的具体身高体重，这边给您推荐尺码~',
    '感谢您的喜欢，关注我们可以领取专属优惠券哦！'
  ]);
  const [isManageModalOpen, setIsManageModalOpen] = useState(false);
  const [newQuickReply, setNewQuickReply] = useState('');
  const [editIndex, setEditIndex] = useState<number | null>(null);
  const [editValue, setEditValue] = useState('');
  const [inputText, setInputText] = useState('');
  const [searchKeyword, setSearchKeyword] = useState('');
  const [notice, setNotice] = useState('');
  const chatContainerRef = useRef<HTMLDivElement>(null);
  const activeAccountRef = useRef<number | null>(null);
  const activeSessionRef = useRef<number | null>(null);
  const searchKeywordRef = useRef('');
  const realtimeRefreshTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const syncInFlightRef = useRef(false);
  const lastSyncAtRef = useRef(0);

  const accounts = useMemo(() => (workbench.seats || []).map((seat: any) => ({
    id: seat.account_id,
    name: getSeatName(seat),
    xhs: seat.xhs_user_id || '',
    avatar: resolveAvatarUrl(seat.avatar_url || seat.avatar_local_path, getSeatName(seat).slice(0, 2)),
    unread: seat.unread_real_count || 0,
    conversationCount: seat.real_conversation_count || 0,
    realConversationCount: seat.real_conversation_count || 0,
    notificationConversationCount: seat.notification_conversation_count || 0,
    deviceId: seat.runtime?.device_id || null,
    status: resolveSeatStatus(seat),
    statusLabel: getSeatStatusLabel(seat),
    scopeLabel: seat.seat_scope_label || (resolveSeatStatus(seat) === 'online' ? '在线可处理' : '离线快照'),
    actionRequired: Boolean(seat.action_required),
  })), [workbench]);

  const onlineAccounts = useMemo(() => accounts.filter((item) => item.status === 'online'), [accounts]);
  const messageAccounts = useMemo(() => accounts.filter((item) => item.realConversationCount > 0), [accounts]);
  const actionableAccounts = useMemo(() => accounts.filter((item) => item.actionRequired), [accounts]);
  const activeAccountInfo = useMemo(() => accounts.find((item) => item.id === activeAccount) || null, [accounts, activeAccount]);

  const accountStats = useMemo(() => ({
    messages: messageAccounts.length,
    online: onlineAccounts.length,
    actionable: actionableAccounts.length,
  }), [messageAccounts, onlineAccounts, actionableAccounts]);

  const visibleAccounts = useMemo(() => {
    if (accountScope === 'online') return onlineAccounts;
    if (accountScope === 'messages') return messageAccounts;
    if (accountScope === 'actionable') return actionableAccounts;
    return accounts;
  }, [accountScope, accounts, messageAccounts, onlineAccounts, actionableAccounts]);

  const sessions = useMemo(() => (seatDetail.conversations || []).map((conversation: any) => ({
    id: conversation.id,
    user: getConversationName(conversation),
    avatar: resolveAvatarUrl(conversation.peer_avatar_url || conversation.peer_avatar_local_path, getConversationName(conversation).slice(0, 2)),
    preview: getConversationPreview(conversation),
    time: formatMessageTime(conversation.last_message_at || conversation.updated_at),
    unread: (conversation.unread_count || 0) > 0,
    type: conversation.source === 'notification' ? 'notice' : 'real'
  })), [seatDetail]);
  const activeSessionInfo = useMemo(() => (
    sessions.find((session) => session.id === activeSession) || null
  ), [sessions, activeSession]);

  useEffect(() => {
    activeAccountRef.current = activeAccount;
  }, [activeAccount]);

  useEffect(() => {
    activeSessionRef.current = activeSession;
  }, [activeSession]);

  useEffect(() => {
    searchKeywordRef.current = searchKeyword;
  }, [searchKeyword]);

  const loadWorkbench = useCallback(async (search = searchKeywordRef.current) => {
    const payload = await fetchInboxWorkbench({
      includeOffline: true,
      includeNotificationSeats: true,
      search: String(search || '').trim() || undefined,
    });
    setWorkbench(payload);
    return payload;
  }, []);

  const resetConversationState = useCallback((seat = null) => {
    setConversationDetail({ seat, conversation: null, messages: [] });
  }, []);

  const loadSeatDetail = useCallback(async (accountId: number | null, preferredSessionId: number | null = activeSessionRef.current) => {
    if (accountId == null) {
      setSeatDetail({ seat: null, queue_counts: {}, conversations: [] });
      setActiveSession(null);
      resetConversationState(null);
      activeSessionRef.current = null;
      return { payload: null, nextSessionId: null };
    }

    const payload = await fetchInboxSeatDetail(accountId);
    const conversations = Array.isArray(payload?.conversations) ? payload.conversations : [];
    const preservedSession = preferredSessionId != null
      ? conversations.find((conversation: any) => Number(conversation.id) === Number(preferredSessionId))
      : null;
    const nextSessionId = preservedSession?.id || conversations[0]?.id || null;

    setSeatDetail(payload);
    setActiveSession(nextSessionId);
    activeSessionRef.current = nextSessionId;

    if (!nextSessionId) {
      resetConversationState(payload?.seat || null);
    }

    return { payload, nextSessionId };
  }, [resetConversationState]);

  const refreshVisibleInbox = useCallback(async () => {
    const workbenchPayload = await loadWorkbench(searchKeywordRef.current);

    const accountId = activeAccountRef.current;
    if (accountId == null) {
      return workbenchPayload;
    }

    const { payload, nextSessionId } = await loadSeatDetail(accountId, activeSessionRef.current);
    if (!nextSessionId) {
      resetConversationState(payload?.seat || null);
      return workbenchPayload;
    }

    const conversationPayload = await fetchInboxConversationMessages(nextSessionId);
    setConversationDetail(conversationPayload);
    return workbenchPayload;
  }, [loadSeatDetail, loadWorkbench, resetConversationState]);

  const syncThenRefreshInbox = useCallback(async (force = false, deviceId: number | string | null = null) => {
    await refreshVisibleInbox();

    if (!force) {
      return;
    }

    const messageSyncNow = Date.now();
    if (syncInFlightRef.current || messageSyncNow - lastSyncAtRef.current < AUTO_SYNC_INTERVAL_MS) {
      return;
    }

    syncInFlightRef.current = true;
    lastSyncAtRef.current = messageSyncNow;
    try {
      await triggerNotificationSync({ deviceId: deviceId || undefined });
    } catch {
      // If the live pull has a transient issue, still show the newest local inbox snapshot.
    } finally {
      syncInFlightRef.current = false;
      await refreshVisibleInbox();
    }
  }, [refreshVisibleInbox]);

  const scheduleRealtimeRefresh = useCallback(() => {
    if (realtimeRefreshTimerRef.current) {
      clearTimeout(realtimeRefreshTimerRef.current);
    }
    realtimeRefreshTimerRef.current = setTimeout(() => {
      realtimeRefreshTimerRef.current = null;
      void syncThenRefreshInbox();
    }, REALTIME_REFRESH_DEBOUNCE_MS);
  }, [syncThenRefreshInbox]);

  useEffect(() => { void refreshVisibleInbox(); }, [refreshVisibleInbox]);
  useEffect(() => {
    let socket: WebSocket | null = null;
    let heartbeatTimer: ReturnType<typeof setInterval> | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let fallbackTimer: ReturnType<typeof setInterval> | null = null;
    let stopped = false;

    const clearHeartbeat = () => {
      if (heartbeatTimer) {
        clearInterval(heartbeatTimer);
        heartbeatTimer = null;
      }
    };

    const sendPing = () => {
      if (socket?.readyState === WebSocket.OPEN) {
        socket.send(JSON.stringify({ type: 'ping' }));
      }
    };

    const connect = () => {
      if (stopped) return;

      try {
        socket = new WebSocket(createWebSocketUrl('/api/v1/ws/messages'));

        socket.onopen = () => {
          sendPing();
          clearHeartbeat();
          heartbeatTimer = setInterval(sendPing, REALTIME_HEARTBEAT_INTERVAL_MS);
          scheduleRealtimeRefresh();
        };

        socket.onmessage = (event) => {
          try {
            const payload = JSON.parse(event.data);
            if (payload?.type === 'messages_update' || payload?.type === 'connected') {
              scheduleRealtimeRefresh();
            }
          } catch {
            // Keep the current stable UI if a transient push payload is malformed.
          }
        };

        socket.onerror = () => {
          socket?.close();
        };

        socket.onclose = () => {
          clearHeartbeat();
          if (!stopped) {
            reconnectTimer = setTimeout(connect, REALTIME_RECONNECT_DELAY_MS);
          }
        };
      } catch {
        reconnectTimer = setTimeout(connect, REALTIME_RECONNECT_DELAY_MS);
      }
    };

    connect();
    fallbackTimer = setInterval(() => {
      scheduleRealtimeRefresh();
    }, REALTIME_FALLBACK_INTERVAL_MS);

    return () => {
      stopped = true;
      clearHeartbeat();
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (fallbackTimer) clearInterval(fallbackTimer);
      if (realtimeRefreshTimerRef.current) {
        clearTimeout(realtimeRefreshTimerRef.current);
        realtimeRefreshTimerRef.current = null;
      }
      if (socket && socket.readyState < WebSocket.CLOSING) {
        socket.close();
      }
    };
  }, [scheduleRealtimeRefresh]);
  useEffect(() => {
    if (!visibleAccounts.length) {
      if (activeAccount !== null) setActiveAccount(null);
      return;
    }
    const activeVisibleAccount = visibleAccounts.find((item) => item.id === activeAccount);
    const preferredAccount = visibleAccounts.find((item) => item.status === 'online' && item.actionRequired)
      || visibleAccounts.find((item) => item.status === 'online')
      || visibleAccounts.find((item) => item.conversationCount > 0)
      || visibleAccounts[0];
    if (!activeVisibleAccount && preferredAccount) {
      setActiveAccount(preferredAccount.id);
    }
  }, [activeAccount, visibleAccounts]);
  useEffect(() => { if (chatContainerRef.current) chatContainerRef.current.scrollTop = chatContainerRef.current.scrollHeight; }, [activeSession, conversationDetail]);
  useEffect(() => {
    if (activeAccount == null) {
      setSeatDetail({ seat: null, queue_counts: {}, conversations: [] });
      setActiveSession(null);
      resetConversationState(null);
      return;
    }
    void loadSeatDetail(activeAccount, activeSessionRef.current);
  }, [activeAccount, loadSeatDetail, resetConversationState]);
  useEffect(() => {
    if (!activeSession) {
      resetConversationState(seatDetail.seat);
      return;
    }
    fetchInboxConversationMessages(activeSession).then((payload) => setConversationDetail(payload));
  }, [activeSession, seatDetail.seat, resetConversationState]);

  const addQuickReply = () => { if (newQuickReply.trim()) { setQuickReplies([...quickReplies, newQuickReply.trim()]); setNewQuickReply(''); } };
  const removeQuickReply = (index: number) => setQuickReplies(quickReplies.filter((_, i) => i !== index));
  const saveEditQuickReply = () => { if (editIndex !== null && editValue.trim()) { const next = [...quickReplies]; next[editIndex] = editValue.trim(); setQuickReplies(next); setEditIndex(null); setEditValue(''); } };
  const copyCustomerId = async () => {
    const customerId = conversationDetail.conversation?.peer_user_id;
    if (!customerId) {
      setNotice('当前会话没有可复制的客户 ID');
      return;
    }
    await navigator.clipboard?.writeText(String(customerId));
    setNotice('客户 ID 已复制');
  };
  const handleUnavailable = (message: string) => setNotice(message);
  const handleManualRefresh = () => {
    setNotice('正在同步小红书私信...');
    void syncThenRefreshInbox(true, activeAccountInfo?.deviceId || null)
      .then(() => setNotice('私信已刷新'))
      .catch(() => setNotice('私信刷新失败，请稍后再试'));
  };
  const detailTitle = conversationDetail.conversation
    ? getConversationName(conversationDetail.conversation)
    : (activeSessionInfo?.user || (activeAccountInfo ? `${activeAccountInfo.name} 暂无会话` : '请选择会话'));
  const detailSubtitle = conversationDetail.conversation
    ? `ID: ${conversationDetail.conversation?.peer_user_id || '--'}`
    : (activeSessionInfo ? `会话 ${activeSessionInfo.id}` : (activeAccountInfo ? `${activeAccountInfo.statusLabel} · ${activeAccountInfo.conversationCount || 0} 条私信` : 'ID: --'));

  return (
    <div className="bg-slate-50 h-full p-2 lg:p-4 flex flex-col">
      <div className="bg-white rounded-2xl border border-slate-200/60 flex-1 flex overflow-hidden shadow-sm ring-1 ring-black/5">
        <div className="w-[280px] border-r border-slate-200/70 flex flex-col bg-slate-50/50 flex-shrink-0 z-20">
          <div className="px-5 py-4 flex items-center justify-between border-b border-slate-200/70 bg-white"><h2 className="text-[13px] font-bold text-slate-800 uppercase tracking-widest flex items-center gap-2"><Hash className="w-4 h-4 text-blue-600" /> 席位账号</h2><button onClick={handleManualRefresh} className="text-slate-400 hover:text-blue-600 transition-colors p-1 hover:bg-blue-50 rounded-md" title="同步并刷新私信"><RefreshCw className="w-4 h-4" /></button></div>
          <div className="p-3 bg-white"><div className="relative group"><Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400 group-focus-within:text-blue-500 transition-colors" /><input type="text" value={searchKeyword} onChange={(e) => setSearchKeyword(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') loadWorkbench(); }} placeholder="搜索账号或备注名..." className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200/70 rounded-xl text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-blue-500/50 focus:ring-2 focus:ring-blue-500/20 focus:bg-white transition-all shadow-sm" /></div></div>
          <motion.div variants={listVariants} initial="hidden" animate="visible" className="flex-1 overflow-y-auto custom-scrollbar p-2 space-y-1">
            <div className="px-3 pb-2 flex gap-1">
              {[
                { key: 'online', label: `在线 ${accountStats.online}` },
                { key: 'messages', label: `有私信 ${accountStats.messages}` },
                { key: 'actionable', label: `待处理 ${accountStats.actionable}` },
                { key: 'all', label: `全部 ${accounts.length}` },
              ].map((item) => (
                <button
                  key={item.key}
                  onClick={() => setAccountScope(item.key as any)}
                  className={cn(
                    'flex-1 rounded-lg border px-1.5 py-1.5 text-[10px] font-bold transition-all',
                    accountScope === item.key
                      ? 'border-blue-200 bg-blue-50 text-blue-700 shadow-sm'
                      : 'border-slate-200 bg-white text-slate-500 hover:text-slate-800'
                  )}
                >
                  {item.label}
                </button>
              ))}
            </div>
            {visibleAccounts.map(acc => (
              <motion.button variants={itemVariants} key={acc.id} onClick={() => setActiveAccount(acc.id)} className={cn('w-full text-left p-2.5 rounded-xl flex items-center transition-all relative overflow-hidden group', activeAccount === acc.id ? 'bg-white shadow-[0_2px_10px_-4px_rgba(0,0,0,0.1)] border border-slate-200/80' : 'hover:bg-white/60 border border-transparent')}>
                {activeAccount === acc.id && <motion.div layoutId="activeAccountIndicator" className="absolute left-0 top-1/2 -translate-y-1/2 h-8 w-1 bg-blue-500 rounded-r-full" />}
                <div className="w-10 h-10 rounded-[10px] bg-slate-100 mr-3 flex-shrink-0 relative border border-slate-200/60 shadow-sm overflow-hidden">
                  <img src={acc.avatar} alt={acc.name} className="h-full w-full object-cover" referrerPolicy="no-referrer" />
                  <span className={cn('absolute -bottom-1 -right-1 w-3 h-3 rounded-full border-2 border-white shadow-sm', acc.status === 'online' ? 'bg-emerald-500' : 'bg-slate-400')}></span>
                </div>
                <div className="flex-1 min-w-0 pr-1"><div className="flex justify-between items-center mb-0.5"><span className={cn('text-sm font-bold truncate', activeAccount === acc.id ? 'text-slate-900' : 'text-slate-700 group-hover:text-slate-900')}>{acc.name}</span>{acc.unread > 0 ? <span className="bg-rose-500 text-white text-[10px] font-bold px-2 py-0.5 rounded-full shadow-sm">{acc.unread}</span> : acc.conversationCount > 0 ? <span className="bg-slate-100 text-slate-500 text-[10px] font-bold px-2 py-0.5 rounded-full">{acc.conversationCount}</span> : null}</div><div className="text-[11px] text-slate-500 font-medium truncate">{acc.statusLabel} · {acc.conversationCount ? `${acc.conversationCount} 条私信` : '暂无私信'} · {acc.xhs ? `@${acc.xhs}` : acc.scopeLabel}</div></div>
              </motion.button>
            ))}
            {!visibleAccounts.length && <div className="px-4 py-10 text-center text-xs font-bold text-slate-400">当前没有符合筛选的账号</div>}
          </motion.div>
        </div>

        <div className="w-[320px] border-r border-slate-200/70 flex flex-col bg-white flex-shrink-0 z-10">
          <div className="p-3 border-b border-slate-200/70"><div className="flex items-center text-sm bg-slate-100/50 p-1 rounded-xl border border-slate-200/50"><button className="flex-1 bg-white shadow-sm py-1.5 rounded-lg font-bold text-slate-800 text-xs transition-colors">全部私信</button><button className="flex-1 text-slate-500 hover:text-slate-800 font-medium py-1.5 rounded-lg text-xs transition-colors">通知归档</button></div></div>
          <div className="flex-1 overflow-y-auto p-2 custom-scrollbar space-y-1">
            {sessions.length ? sessions.map((session) => (
              <motion.button key={session.id} variants={itemVariants} initial="hidden" animate="visible" onClick={() => setActiveSession(session.id)} className={cn('w-full text-left p-3 rounded-xl transition-all border relative overflow-hidden', activeSession === session.id ? 'bg-slate-50 border-blue-200 shadow-sm' : 'border-transparent hover:bg-slate-50')}>
                <div className="flex items-center gap-3"><img src={session.avatar} alt={session.user} className={cn('w-10 h-10 rounded-full object-cover shrink-0', session.type === 'notice' ? 'ring-2 ring-amber-100' : 'ring-1 ring-slate-200')} referrerPolicy="no-referrer" /><div className="flex-1 min-w-0"><div className="flex items-center justify-between gap-2"><div className="font-bold text-sm text-slate-800 truncate">{session.user}</div><div className="text-[10px] text-slate-400 font-mono shrink-0">{session.time}</div></div><div className="mt-1 text-xs text-slate-500 truncate">{session.preview}</div></div></div>
              </motion.button>
            )) : <div className="h-full flex flex-col items-center justify-center px-6 text-center"><div className="text-sm font-bold text-slate-500">这个账号当前没有私信</div><p className="mt-2 text-xs leading-5 text-slate-400">{activeAccountInfo?.status === 'online' ? '在线状态已确认，但这个账号还没有同步到会话。左侧“有私信”会显示已有记录。' : '这个账号下面暂无可查看的会话记录。'}</p></div>}
          </div>
        </div>

        <div className="flex-1 flex flex-col bg-slate-50/20">
          <div className="px-6 py-4 border-b border-slate-200/70 bg-white flex items-center justify-between z-10"><div><h3 className="text-[15px] font-bold text-slate-900 truncate">{detailTitle}</h3><div className="flex items-center gap-2 text-[12px] text-slate-500 font-medium"><span>{detailSubtitle}</span><ChevronRight className="w-3 h-3 opacity-50" /><span>最近活跃 {formatMessageRelative(conversationDetail.conversation?.last_message_at || conversationDetail.conversation?.updated_at)}</span></div></div><div className="flex space-x-3"><button onClick={copyCustomerId} className="text-[13px] flex items-center px-4 py-2 bg-white border border-slate-200 shadow-sm rounded-xl hover:border-slate-300 font-bold text-slate-700 transition-all hover:bg-slate-50"><Copy className="w-4 h-4 mr-2 text-slate-400" /> 复制客户ID</button><button disabled title="后端暂未提供会话置顶接口" className="text-[13px] flex items-center px-4 py-2 bg-slate-100 text-slate-400 border border-slate-200 shadow-sm rounded-xl font-bold cursor-not-allowed">设为置顶</button></div></div>
          {notice && <div className="mx-6 mt-4 rounded-xl border border-blue-100 bg-blue-50 px-4 py-2 text-[12px] font-bold text-blue-700 flex items-center gap-2"><AlertCircle className="w-4 h-4" />{notice}</div>}
          <div ref={chatContainerRef} className="flex-1 overflow-y-auto px-6 py-8 space-y-6 custom-scrollbar z-0">
            {(conversationDetail.messages || []).length ? (conversationDetail.messages || []).map((message: any, index: number) => (<motion.div key={message.id || message.message_key || index} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.05 * index }} className={cn('flex items-end max-w-2xl', !message.is_incoming && 'ml-auto justify-end')}><div className={cn('p-4 rounded-2xl text-[15px] leading-relaxed shadow-sm relative overflow-hidden', message.is_incoming ? 'bg-white border border-slate-200/80 rounded-bl-sm text-slate-800' : 'bg-blue-600 text-white rounded-br-sm')}>{normalizeText(message.content_text) || '暂无可展示正文'}</div></motion.div>)) : <div className="h-full flex flex-col items-center justify-center px-8 text-center"><div className="text-sm font-bold text-slate-500">当前会话没有消息正文</div><p className="mt-2 max-w-sm text-xs leading-5 text-slate-400">{activeSessionInfo ? '这里已经有会话记录，但数据库没有保存到聊天正文；需要重新同步该账号的私信详情后才会出现对话内容。' : '先从中间选择一个会话。'}</p></div>}
          </div>
          <div className="bg-white border-t border-slate-200/60 p-4 z-20 flex-shrink-0 flex flex-col shadow-[0_-10px_20px_-10px_rgba(0,0,0,0.02)]">
            <div className="flex items-center mb-3"><div className="flex-1 flex gap-2 overflow-x-auto no-scrollbar pt-1 pb-2 pr-4 relative mask-image-fade-right">{quickReplies.map((reply, index) => (<button key={index} onClick={() => setInputText((prev) => prev ? `${prev} ${reply}` : reply)} className="whitespace-nowrap text-[13px] bg-slate-50 text-slate-700 font-medium border border-slate-200/80 px-3.5 py-1.5 rounded-full hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 transition-all shadow-sm active:scale-95">{reply.length > 15 ? reply.substring(0, 15) + '...' : reply}</button>))}</div><div className="pl-3 border-l border-slate-200 flex-shrink-0"><button onClick={() => setIsManageModalOpen(true)} className="flex items-center gap-1.5 text-[12px] font-bold text-slate-500 hover:text-slate-800 hover:bg-slate-100 px-3 py-1.5 rounded-lg transition-colors"><Settings className="w-3.5 h-3.5" /> 管理话术</button></div></div>
            <div className="w-full bg-slate-50/50 border border-slate-200/80 rounded-2xl p-1 flex shadow-inner focus-within:ring-2 focus-within:ring-blue-500/20 focus-within:border-blue-500/50 focus-within:bg-white transition-all"><textarea className="flex-1 bg-transparent p-3 outline-none resize-none text-[15px] text-slate-800 placeholder:text-slate-400" rows={3} value={inputText} onChange={(e) => setInputText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); handleUnavailable('回复发送接口尚未接入，当前输入仅作为本地草稿保留'); } }} placeholder="输入回复草稿，发送接口接入前不会自动下发..."></textarea><div className="flex flex-col justify-end p-2 gap-2"><button onClick={() => handleUnavailable('图片发送接口尚未接入，暂不支持上传附件')} className="text-slate-400 hover:text-blue-600 p-2 rounded-xl hover:bg-blue-50 transition-colors"><ImageIcon className="w-5 h-5" /></button><button onClick={() => handleUnavailable('回复发送接口尚未接入，当前不会伪造发送成功')} disabled={!inputText.trim()} className="bg-slate-200 text-slate-400 p-2.5 rounded-xl disabled:bg-slate-200 disabled:text-slate-400 shadow-lg transition-all cursor-not-allowed"><Send className="w-4 h-4 ml-0.5" /></button></div></div>
            <div className="flex items-center justify-between mt-3 px-2"><div className="flex items-center text-[11px] font-bold text-amber-600"><span className="w-2 h-2 bg-amber-500 rounded-full mr-2 shadow-[0_0_8px_rgba(245,158,11,0.45)]"></span>当前私信为只读模式，回复入口等待后端发送接口</div><div className="text-[11px] font-mono text-slate-400 flex items-center font-medium"><Command className="w-3 h-3 mr-1" /> 回车换行，Cmd+Enter 提示状态</div></div>
          </div>
        </div>
      </div>

      <AnimatePresence>
        {isManageModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6"><motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm" onClick={() => setIsManageModalOpen(false)} /><motion.div initial={{ opacity: 0, scale: 0.95, y: 10 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.95, y: 10 }} className="bg-white rounded-3xl shadow-2xl w-full max-w-2xl border border-slate-200/60 overflow-hidden flex flex-col max-h-[85vh] relative z-10"><div className="px-6 py-5 border-b border-slate-100 flex items-center justify-between bg-white relative"><h2 className="text-[17px] font-bold text-slate-800">管理快捷回复 (话术库)</h2><button onClick={() => setIsManageModalOpen(false)} className="w-8 h-8 flex items-center justify-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition-colors"><X className="w-5 h-5" /></button></div><div className="flex-1 overflow-y-auto p-6 bg-slate-50/50 custom-scrollbar relative"><div className="mb-8"><div className="text-[12px] font-bold text-slate-500 uppercase tracking-wider mb-3">新增话术</div><div className="flex shadow-sm rounded-xl overflow-hidden ring-1 ring-slate-200 focus-within:ring-2 focus-within:ring-blue-500 transition-all bg-white p-1"><input type="text" value={newQuickReply} onChange={(e) => setNewQuickReply(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && addQuickReply()} placeholder="输入新快捷回复内容..." className="flex-1 bg-transparent px-4 py-2.5 outline-none text-sm font-medium text-slate-800 placeholder:text-slate-400" /><button onClick={addQuickReply} disabled={!newQuickReply.trim()} className="flex items-center gap-1.5 px-4 py-2 bg-blue-600 text-white font-bold text-[13px] rounded-lg hover:bg-blue-500 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"><Plus className="w-4 h-4" /> 添加</button></div></div><div><div className="flex items-center justify-between mb-3 text-[12px] font-bold text-slate-500 uppercase tracking-wider"><span>我的快捷回复列表</span><span>共 {quickReplies.length} 条</span></div><div className="space-y-3">{quickReplies.map((reply, index) => (<div key={index} className="group bg-white border border-slate-200/80 rounded-2xl p-4 shadow-sm hover:border-blue-300 hover:shadow-md transition-all">{editIndex === index ? (<div className="flex flex-col gap-3"><textarea value={editValue} onChange={(e) => setEditValue(e.target.value)} className="w-full text-sm font-medium text-slate-800 p-3 bg-slate-50 border border-blue-200 rounded-xl focus:outline-none focus:ring-1 focus:ring-blue-500 resize-none custom-scrollbar" rows={2} /><div className="flex justify-end gap-2"><button onClick={() => setEditIndex(null)} className="px-4 py-1.5 text-[12px] font-bold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors">取消</button><button onClick={saveEditQuickReply} className="flex items-center gap-1.5 px-4 py-1.5 text-[12px] font-bold text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors"><CheckCircle2 className="w-3.5 h-3.5" /> 保存</button></div></div>) : (<div className="flex justify-between items-start gap-4"><p className="text-[14px] text-slate-700 leading-relaxed font-medium">{reply}</p><div className="flex shrink-0 opacity-0 group-hover:opacity-100 transition-opacity gap-1.5"><button onClick={() => { setEditIndex(index); setEditValue(reply); }} className="p-2 text-blue-600 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors" aria-label="编辑"><Edit2 className="w-4 h-4" /></button><button onClick={() => removeQuickReply(index)} className="p-2 text-rose-600 bg-rose-50 hover:bg-rose-100 rounded-lg transition-colors" aria-label="删除"><X className="w-4 h-4" /></button></div></div>)}</div>))}{quickReplies.length === 0 && <div className="text-center py-12 text-slate-400 font-medium">暂无快捷回复话术，请在上方添加</div>}</div></div></div></motion.div></div>
        )}
      </AnimatePresence>
    </div>
  );
}
