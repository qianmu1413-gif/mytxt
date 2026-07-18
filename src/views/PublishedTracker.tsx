import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Search, Heart, Filter, PlayCircle, X, Link as LinkIcon, AlertTriangle, LayoutDashboard, RefreshCw, MessageCircle, Bookmark, CheckCircle2, Clock3, Plus, UserRound, Tags, Sparkles } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import {
  createManualPublishTrackingRecord,
  fetchAccountOpsBatches,
  fetchDirectPublishRecords,
  previewManualPublishTrackingRecord,
  updateManualPublishTrackingRecord,
} from '../data/controlCenter.js';
import { normalizeApiErrorMessage, toAssetUrl, toXhsImageProxyUrl } from '../data/http.js';
import { buildBrandAvatar } from '../lib/brand';
import { cn } from '../lib/utils';

const NOTE_PLACEHOLDER =
  'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="420" height="560" viewBox="0 0 420 560"><rect width="420" height="560" fill="%23f1f5f9"/><text x="50%25" y="50%25" dominant-baseline="middle" text-anchor="middle" fill="%2394a3b8" font-family="Arial" font-size="22">暂无封面</text></svg>';

const getMetricValue = (source: any, keys: string[]) => {
  for (const key of keys) {
    const value = source?.[key];
    if (value !== undefined && value !== null && value !== '') return Number(value) || 0;
  }
  return 0;
};

const getStatusMeta = (status: string) => {
  const normalized = String(status || '').toLowerCase();
  if (normalized === 'published') return { label: '已发布', tone: 'success', icon: CheckCircle2 };
  if (normalized === 'failed') return { label: '异常', tone: 'warning', icon: AlertTriangle };
  if (normalized === 'publishing') return { label: '发布中', tone: 'running', icon: Clock3 };
  if (normalized === 'tracking') return { label: '追踪中', tone: 'tracking', icon: UserRound };
  return { label: '待发布', tone: 'normal', icon: Clock3 };
};

const uniqueValues = (values: any[]) => Array.from(new Set(values.filter(Boolean)));

const splitTextLines = (value: any) => (
  String(value || '')
    .split(/[\n,，;；]+/)
    .map((item) => item.trim())
    .filter(Boolean)
);

const CATEGORY_OPTIONS = ['旅游小团', '账号对标', '种草带货', '本地生活', '常规追踪'];

const looksLikeLink = (value: string) => /https?:\/\/|xhslink\.|xiaohongshu\.|rednote\./i.test(String(value || ''));

const suggestCategory = (value: string) => {
  const text = String(value || '').toLowerCase();
  if (/旅游|旅行|云南|新疆|西藏|纯玩|小团|跟团|攻略|行程/.test(text)) return '旅游小团';
  if (/博主|达人|主页|profile|author|user/.test(text)) return '账号对标';
  if (/好物|测评|开箱|同款|避雷|清单|推荐/.test(text)) return '种草带货';
  if (/探店|餐厅|美食|咖啡|民宿|酒店|周末|团购/.test(text)) return '本地生活';
  return '常规追踪';
};

const getTrackKind = (payload: any, sourceProjectId: string) => {
  const type = String(payload?.tracking_type || '').trim();
  if (type === 'author') return { label: '博主追踪', tone: 'violet' };
  if (type === 'note') return { label: '对标笔记', tone: 'blue' };
  if (sourceProjectId === 'history-import') return { label: '历史发布', tone: 'slate' };
  if (sourceProjectId === 'manual-track') return { label: '手动追踪', tone: 'blue' };
  return { label: '我的发布', tone: 'emerald' };
};

export default function PublishedTracker() {
  const [searchQuery, setSearchQuery] = useState('');
  const [activeNote, setActiveNote] = useState<any | null>(null);
  const [records, setRecords] = useState<any[]>([]);
  const [batches, setBatches] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [trackType, setTrackType] = useState<'note' | 'author'>('note');
  const [trackTarget, setTrackTarget] = useState('');
  const [trackCategory, setTrackCategory] = useState(CATEGORY_OPTIONS[0]);
  const [trackNote, setTrackNote] = useState('');
  const [trackTitle, setTrackTitle] = useState('');
  const [trackAiCommentsText, setTrackAiCommentsText] = useState('');
  const [trackPreview, setTrackPreview] = useState<any | null>(null);
  const [previewingTrack, setPreviewingTrack] = useState(false);
  const [savingTrack, setSavingTrack] = useState(false);
  const [editingTitle, setEditingTitle] = useState('');
  const [editingNote, setEditingNote] = useState('');
  const [editingCategory, setEditingCategory] = useState('');
  const [editingCommentsText, setEditingCommentsText] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [summary, setSummary] = useState<any | null>(null);

  const handleImageFallback = useCallback((event: React.SyntheticEvent<HTMLImageElement>, fallback: string) => {
    const target = event.currentTarget;
    if (target.src !== fallback) target.src = fallback;
  }, []);

  const loadReal = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const recordResponse = await fetchDirectPublishRecords({ limit: 200, syncRunning: false, syncBatches: false });
      setRecords(recordResponse?.data || []);
      setSummary(recordResponse?.summary || recordResponse?.pagination || null);
      fetchAccountOpsBatches()
        .then((batchResponse: any) => setBatches(batchResponse?.data || []))
        .catch(() => setBatches([]));
    } catch (caught) {
      setError(normalizeApiErrorMessage(caught, '发布追踪加载失败'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadReal();
    const timer = window.setInterval(loadReal, 30000);
    return () => window.clearInterval(timer);
  }, [loadReal]);

  useEffect(() => {
    const suggestion = suggestCategory(trackTarget);
    if (suggestion && (trackCategory === '常规追踪' || !trackCategory)) setTrackCategory(suggestion);
  }, [trackTarget]);

  const cards = useMemo(() => {
    const source = records.map((item: any, index: number) => {
        const snapshot = item.note_snapshot || {};
        const payload = item.payload || {};
        const engagement = snapshot.engagement || item.engagement || {};
        const payloadImages = Array.isArray(payload.image_paths) ? payload.image_paths : [];
        const apiImages = Array.isArray(item.image_urls) ? item.image_urls : [];
        const snapshotImages = Array.isArray(snapshot.image_urls) ? snapshot.image_urls : [];
        const imageUrls = uniqueValues([...apiImages, ...snapshotImages, ...payloadImages]);
        const comments = uniqueValues([
          ...(Array.isArray(snapshot.comment_preview) ? snapshot.comment_preview : []),
          ...(Array.isArray(item.comment_preview) ? item.comment_preview : []),
          ...(Array.isArray(payload.comment_preview) ? payload.comment_preview : []),
        ]);
        const aiComments = uniqueValues([
          ...(Array.isArray(payload.ai_comments) ? payload.ai_comments : []),
          ...(Array.isArray(item.ai_comments) ? item.ai_comments : []),
        ]).map((comment: any) => String(comment || '').trim()).filter(Boolean);
        const rawStatus = item.status || 'queued';
        const statusMeta = getStatusMeta(rawStatus);
        const StatusIcon = statusMeta.icon;
        const cover = item.cover_image_url || snapshot.cover_image_url || payload.cover_image || imageUrls[0] || item.cover_url || item.note_cover;
        const displayTitle = snapshot.title || item.title || payload.title || item.client_note_id || '未命名记录';
        const sourceProjectId = item.source_project_id || '';
        const trackKind = getTrackKind(payload, sourceProjectId);
        const category = payload.tracking_category || item.source_project_name?.replace(/^手动追踪\s*·\s*/, '') || snapshot.tags?.[0] || '常规追踪';
        const isManualTrack = sourceProjectId === 'manual-track';
        const authorAvatar = snapshot.author_avatar_url || payload.author_avatar_url || '';
        const displayAccount = isManualTrack
          ? (snapshot.author_name || item.account_name || '手动追踪')
          : (item.account_name || snapshot.author_name || '发布账号');
        const avatarSource = isManualTrack
          ? authorAvatar
          : (item.account_avatar_url || payload.account_avatar_url || authorAvatar);
        return {
          snapshot: item.note_snapshot || {},
          id: item.client_note_id || index,
          title: displayTitle,
          account: displayAccount,
          avatar: toXhsImageProxyUrl(toAssetUrl(avatarSource)) || buildBrandAvatar(displayAccount || displayTitle || '发布'),
          publishTime: item.updated_at || item.created_at || '--',
          cover: toXhsImageProxyUrl(toAssetUrl(cover)) || NOTE_PLACEHOLDER,
          images: imageUrls.map((url: string) => toXhsImageProxyUrl(toAssetUrl(url))).filter(Boolean),
          metrics: {
            likes: getMetricValue(engagement, ['liked_count', 'likedCount', 'likes']),
            favorites: getMetricValue(engagement, ['collected_count', 'collectedCount', 'collect_count']),
            comments: getMetricValue(engagement, ['comment_count', 'commentCount', 'comments']),
            linkClicks: 0,
          },
          rawStatus,
          statusMeta,
          StatusIcon,
          attachedLink: item.note_link || item.published_link || '暂无链接',
          sourceProjectId,
          trackKind,
          trackType: payload.tracking_type || 'publish',
          trackTarget: payload.tracking_target || item.note_link || '',
          category,
          operatorNote: payload.operator_note || '',
          noteBody: snapshot.body_text || item.note_body || item.body_text || payload.note_body || '',
          comments,
          aiComments,
          commentSource: payload.comment_source || {},
          fetchError: snapshot.fetch_error || payload.note_snapshot_error || '',
          isVideo: false,
        };
      });
    return source.filter((item: any) => {
      const keyword = searchQuery.trim();
      return !keyword || item.title.includes(keyword) || item.account.includes(keyword) || item.category.includes(keyword) || item.trackTarget.includes(keyword);
    });
  }, [records, searchQuery]);

  const getRecordBody = (note: any) => String(note.noteBody || '').trim()

  const manualCount = useMemo(() => cards.filter((item: any) => item.sourceProjectId === 'manual-track').length, [cards]);
  const authorTrackCount = useMemo(() => cards.filter((item: any) => item.trackType === 'author').length, [cards]);

  useEffect(() => {
    if (!activeNote) return;
    setEditingTitle(activeNote.title || '');
    setEditingNote(activeNote.operatorNote || '');
    setEditingCategory(activeNote.category || CATEGORY_OPTIONS[0]);
    setEditingCommentsText((activeNote.aiComments || []).join('\n'));
  }, [activeNote]);

  const resetTrackDraft = () => {
    setTrackTarget('');
    setTrackNote('');
    setTrackTitle('');
    setTrackAiCommentsText('');
    setTrackPreview(null);
  };

  const previewManualTrack = async () => {
    const target = trackTarget.trim();
    if (!target) {
      setError('请先填写小红书链接或博主名称');
      return null;
    }
    const finalType = looksLikeLink(target) ? 'note' : trackType;
    setPreviewingTrack(true);
    setError('');
    setNotice('');
    try {
      const response = await previewManualPublishTrackingRecord({
        target_type: finalType,
        target,
        category: trackCategory || suggestCategory(target),
        note: trackNote,
        max_comments: 3,
      });
      const preview = response?.data || null;
      setTrackPreview(preview);
      setTrackTitle(preview?.title || '');
      setTrackCategory(preview?.category || trackCategory || suggestCategory(target));
      setTrackAiCommentsText((preview?.ai_comments || []).join('\n'));
      setNotice(response?.message || '已提取笔记信息');
      return preview;
    } catch (caught) {
      setTrackPreview(null);
      setError(normalizeApiErrorMessage(caught, '提取失败'));
      return null;
    } finally {
      setPreviewingTrack(false);
    }
  };

  const submitManualTrack = async () => {
    const target = trackTarget.trim();
    if (!target) {
      setError('请先填写小红书链接或博主名称');
      return;
    }
    const finalType = looksLikeLink(target) ? 'note' : trackType;
    const preview = trackPreview || await previewManualTrack();
    if (!preview && finalType === 'note') return;
    setSavingTrack(true);
    setError('');
    setNotice('');
    try {
      const finalCategory = preview?.category || trackCategory || suggestCategory(target);
      const response = await createManualPublishTrackingRecord({
        target_type: finalType,
        target,
        category: finalCategory,
        note: trackNote,
        title: trackTitle || preview?.title,
        ai_comments: splitTextLines(trackAiCommentsText || (preview?.ai_comments || []).join('\n')),
        note_snapshot: preview?.snapshot,
      });
      setNotice(response?.message || '已加入发布追踪');
      resetTrackDraft();
      await loadReal();
    } catch (caught) {
      setError(normalizeApiErrorMessage(caught, '添加追踪失败'));
    } finally {
      setSavingTrack(false);
    }
  };

  const saveActiveManualTrack = async () => {
    if (!activeNote?.id || activeNote.sourceProjectId !== 'manual-track') return;
    setSavingEdit(true);
    setError('');
    setNotice('');
    try {
      const response = await updateManualPublishTrackingRecord(activeNote.id, {
        title: editingTitle,
        note: editingNote,
        category: editingCategory,
        ai_comments: splitTextLines(editingCommentsText),
      });
      setNotice(response?.message || '追踪内容已保存');
      const nextRecord = response?.data;
      if (nextRecord) {
        setRecords((prev) => prev.map((record) => (record.client_note_id === activeNote.id ? nextRecord : record)));
        const nextPayload = nextRecord.payload || {};
        const nextSnapshot = nextRecord.note_snapshot || {};
        setActiveNote((prev: any) => prev ? {
          ...prev,
          title: nextSnapshot.title || nextRecord.title || nextPayload.title || editingTitle,
          category: nextPayload.tracking_category || editingCategory,
          operatorNote: nextPayload.operator_note || editingNote,
          aiComments: Array.isArray(nextPayload.ai_comments) ? nextPayload.ai_comments : splitTextLines(editingCommentsText),
        } : prev);
      } else {
        await loadReal();
      }
    } catch (caught) {
      setError(normalizeApiErrorMessage(caught, '保存评论语失败'));
    } finally {
      setSavingEdit(false);
    }
  };

  const previewSnapshot = trackPreview?.snapshot || {};
  const previewCover = toXhsImageProxyUrl(toAssetUrl(previewSnapshot.cover_image_url || previewSnapshot.image_urls?.[0])) || NOTE_PLACEHOLDER;
  const previewBody = String(previewSnapshot.body_text || '').trim();
  const canSaveTrack = Boolean(trackTarget.trim()) && !savingTrack && !previewingTrack;

  return (
    <div className="h-full flex flex-col pt-4 relative bg-slate-50/30">
      <div className="flex-shrink-0 bg-white/95 backdrop-blur-2xl rounded-2xl border border-slate-200/70 shadow-[0_8px_30px_rgb(0,0,0,0.04)] mx-auto w-full max-w-7xl relative z-20 overflow-hidden">
        <div className="grid lg:grid-cols-[0.95fr_1.05fr] divide-y lg:divide-y-0 lg:divide-x divide-slate-100">
          <div className="p-4 space-y-4">
            <div className="flex flex-wrap items-center gap-5 text-sm">
              <div className="flex flex-col"><span className="text-slate-400 text-[11px] font-bold uppercase tracking-wider mb-0.5 flex items-center gap-1.5"><LayoutDashboard className="w-3.5 h-3.5"/>追踪对象</span><span className="text-2xl font-black text-slate-800 tracking-tight">{summary?.total || cards.length}</span></div>
              <div className="flex flex-col pl-5 border-l border-slate-100"><span className="text-slate-400 text-[11px] font-bold uppercase tracking-wider mb-0.5 flex items-center gap-1.5"><Heart className="w-3.5 h-3.5"/>发布批次</span><span className="text-2xl font-black text-rose-500 tracking-tight">{batches.length}</span></div>
              <div className="flex flex-col pl-5 border-l border-slate-100"><span className="text-slate-400 text-[11px] font-bold uppercase tracking-wider mb-0.5 flex items-center gap-1.5"><LinkIcon className="w-3.5 h-3.5"/>已回传链接</span><span className="text-2xl font-black text-emerald-500 tracking-tight">{cards.filter((item: any) => item.attachedLink && item.attachedLink !== '暂无链接').length}</span></div>
              <div className="flex flex-col pl-5 border-l border-slate-100"><span className="text-slate-400 text-[11px] font-bold uppercase tracking-wider mb-0.5 flex items-center gap-1.5"><UserRound className="w-3.5 h-3.5"/>博主</span><span className="text-2xl font-black text-violet-500 tracking-tight">{authorTrackCount}</span></div>
            </div>
            <div className="flex items-center gap-3">
              <div className="relative flex-1 group"><input type="text" placeholder="搜索标题、账号、分类、链接..." value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} className="relative w-full bg-slate-50/80 border-0 rounded-xl py-2.5 pl-10 pr-4 text-[13px] text-slate-800 focus:outline-none focus:ring-1 focus:ring-indigo-500/30 focus:bg-white transition-all font-medium placeholder:text-slate-400" /><Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 z-10" /></div>
              <button onClick={loadReal} className="flex items-center px-3 py-2.5 rounded-xl border border-slate-200 bg-white text-sm font-bold text-slate-600 hover:bg-slate-50 transition-colors"><RefreshCw className={cn('w-4 h-4 mr-1.5', loading && 'animate-spin')} />刷新</button>
            </div>
            {(notice || error) && (
              <div className={cn('rounded-xl px-3 py-2 text-[12px] font-bold', error ? 'bg-rose-50 text-rose-700 border border-rose-100' : 'bg-emerald-50 text-emerald-700 border border-emerald-100')}>
                {error || notice}
              </div>
            )}
          </div>

          <div className="p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-[13px] font-black text-slate-900 flex items-center gap-2"><Sparkles className="w-4 h-4 text-indigo-500" />对标笔记提取</div>
                <div className="text-[12px] text-slate-500 mt-1">粘贴链接后先提取，确认标题和评论语，再加入发布跟踪。</div>
              </div>
              <div className="flex rounded-xl bg-slate-100 p-1">
                <button onClick={() => setTrackType('note')} className={cn('h-8 px-3 rounded-lg text-[12px] font-black flex items-center gap-1.5 transition-all', trackType === 'note' ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-500 hover:text-slate-800')}><LinkIcon className="w-3.5 h-3.5" />笔记链接</button>
                <button onClick={() => setTrackType('author')} className={cn('h-8 px-3 rounded-lg text-[12px] font-black flex items-center gap-1.5 transition-all', trackType === 'author' ? 'bg-white text-violet-700 shadow-sm' : 'text-slate-500 hover:text-slate-800')}><UserRound className="w-3.5 h-3.5" />博主</button>
              </div>
            </div>
            <div className="grid md:grid-cols-[1fr_150px_auto_auto] gap-2">
              <input
                value={trackTarget}
                onChange={(event) => {
                  setTrackTarget(event.target.value);
                  setTrackPreview(null);
                  setTrackTitle('');
                  setTrackAiCommentsText('');
                }}
                placeholder={trackType === 'note' ? '粘贴小红书 / Rednote / xhslink 笔记链接' : '输入博主名称或主页链接'}
                className="min-w-0 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-[13px] font-medium text-slate-800 outline-none transition-all placeholder:text-slate-400 focus:border-indigo-300 focus:bg-white focus:ring-3 focus:ring-indigo-100"
              />
              <select value={trackCategory} onChange={(event) => setTrackCategory(event.target.value)} className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-[13px] font-bold text-slate-700 outline-none focus:border-indigo-300 focus:ring-3 focus:ring-indigo-100">
                {CATEGORY_OPTIONS.map((item) => <option key={item} value={item}>{item}</option>)}
              </select>
              <button onClick={previewManualTrack} disabled={!trackTarget.trim() || previewingTrack || savingTrack} className="h-10 px-4 rounded-xl border border-blue-200 bg-blue-50 text-blue-700 text-[13px] font-black flex items-center justify-center gap-1.5 hover:bg-blue-100 disabled:bg-slate-100 disabled:text-slate-400 disabled:border-slate-200 disabled:cursor-not-allowed transition-colors">
                <RefreshCw className={cn('w-4 h-4', previewingTrack && 'animate-spin')} />
                {previewingTrack ? '提取中' : '提取'}
              </button>
              <button onClick={submitManualTrack} disabled={!canSaveTrack} className="h-10 px-4 rounded-xl bg-slate-900 text-white text-[13px] font-black flex items-center justify-center gap-1.5 hover:bg-slate-800 disabled:bg-slate-300 disabled:cursor-not-allowed transition-colors"><Plus className="w-4 h-4" />{savingTrack ? '加入中' : '加入追踪'}</button>
            </div>
            <input value={trackNote} onChange={(event) => setTrackNote(event.target.value)} placeholder="可选备注：例如竞品账号、云南小团赛道、需要重点看评论..." className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-[12px] font-medium text-slate-600 outline-none placeholder:text-slate-400 focus:border-indigo-300 focus:ring-3 focus:ring-indigo-100" />
            {trackPreview && (
              <div className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 md:grid-cols-[96px_minmax(0,1fr)]">
                <img src={previewCover} alt={trackTitle || '对标笔记'} className="h-28 w-full rounded-lg object-cover bg-slate-100 md:h-full" onError={(event) => handleImageFallback(event, NOTE_PLACEHOLDER)} />
                <div className="min-w-0 space-y-2">
                  <div className="flex flex-wrap items-center gap-2 text-[10px] font-black text-slate-500">
                    <span className="rounded bg-blue-50 px-2 py-1 text-blue-700">{trackPreview.category || trackCategory}</span>
                    <span>{previewSnapshot.author_name || '未识别作者'}</span>
                    <span>{previewSnapshot.fetch_status === 'fetched' ? '已提取' : '已保存链接'}</span>
                  </div>
                  <input
                    value={trackTitle}
                    onChange={(event) => setTrackTitle(event.target.value)}
                    placeholder="笔记标题"
                    className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-[13px] font-black text-slate-900 outline-none focus:border-blue-300 focus:ring-2 focus:ring-blue-100"
                  />
                  <div className="line-clamp-2 text-[11px] font-semibold leading-5 text-slate-500">{previewBody || trackNote || '暂未提取到正文，仍可先保存链接和评论语。'}</div>
                  <textarea
                    value={trackAiCommentsText}
                    onChange={(event) => setTrackAiCommentsText(event.target.value)}
                    placeholder="AI 生成的评论语，可每行一条修改"
                    className="h-20 w-full resize-none rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-[12px] font-semibold leading-5 text-slate-700 outline-none placeholder:text-slate-400 focus:border-blue-300 focus:ring-2 focus:ring-blue-100"
                  />
                </div>
              </div>
            )}
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
              <span className="flex items-center gap-1 font-bold text-slate-600"><Tags className="w-3.5 h-3.5" />建议分类</span>
              {CATEGORY_OPTIONS.map((item) => (
                <button key={item} onClick={() => setTrackCategory(item)} className={cn('px-2.5 py-1 rounded-full border transition-colors', trackCategory === item ? 'border-indigo-200 bg-indigo-50 text-indigo-700 font-bold' : 'border-slate-200 bg-white hover:border-slate-300')}>{item}</button>
              ))}
              <span className="ml-auto font-bold text-slate-400">手动 {manualCount}</span>
            </div>
          </div>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto pt-6 px-4 pb-12 custom-scrollbar relative z-10">
        <div className="max-w-7xl mx-auto columns-2 sm:columns-3 lg:columns-4 xl:columns-5 gap-5 space-y-5">
          {cards.map((note: any) => (
            <motion.div key={note.id} onClick={() => setActiveNote(note)} initial={{ opacity: 0, y: 15 }} animate={{ opacity: 1, y: 0 }} whileHover={{ y: -4 }} transition={{ duration: 0.2 }} className="break-inside-avoid rounded-[20px] overflow-hidden bg-white shadow-[0_2px_10px_rgba(0,0,0,0.03)] hover:shadow-[0_20px_40px_rgba(0,0,0,0.08)] transition-all duration-300 cursor-pointer border border-slate-100 group flex flex-col">
              <div className="relative overflow-hidden"><img src={note.cover} alt={note.title} className="w-full object-cover aspect-[3/4] sm:aspect-auto group-hover:scale-105 transition-transform duration-700 ease-out bg-slate-100" loading="lazy" onError={(event) => handleImageFallback(event, NOTE_PLACEHOLDER)} />{note.isVideo && (<div className="absolute top-3 right-3 w-8 h-8 bg-black/30 backdrop-blur-md rounded-full flex items-center justify-center text-white border border-white/20 shadow-lg"><PlayCircle className="w-4 h-4" /></div>)}<div className={cn('absolute top-3 left-3 px-2.5 py-1 text-white text-[10px] font-black tracking-wide rounded-md shadow-lg flex items-center gap-1', note.statusMeta.tone === 'success' ? 'bg-emerald-500' : note.statusMeta.tone === 'warning' ? 'bg-amber-500' : note.statusMeta.tone === 'running' ? 'bg-blue-500' : note.statusMeta.tone === 'tracking' ? 'bg-violet-500' : 'bg-slate-500')}><note.StatusIcon className="w-3 h-3" /> {note.statusMeta.label}</div><div className={cn('absolute top-3 right-3 px-2.5 py-1 text-[10px] font-black rounded-md shadow-lg border backdrop-blur', note.trackKind.tone === 'emerald' ? 'bg-emerald-50/95 text-emerald-700 border-emerald-100' : note.trackKind.tone === 'violet' ? 'bg-violet-50/95 text-violet-700 border-violet-100' : note.trackKind.tone === 'blue' ? 'bg-blue-50/95 text-blue-700 border-blue-100' : 'bg-white/95 text-slate-600 border-slate-100')}>{note.trackKind.label}</div></div>
              <div className="p-4 flex flex-col flex-1 bg-white relative z-10">
                <div className="mb-2 flex items-center gap-2 text-[10px] font-black text-slate-400">
                  <span className="rounded-full bg-slate-100 px-2 py-0.5">{note.category}</span>
                </div>
                <h3 className="text-[14px] font-bold text-slate-800 leading-[1.5] mb-3 line-clamp-2 group-hover:text-indigo-600 transition-colors">{note.title}</h3>
                <div className="text-[11px] text-slate-400 leading-5 line-clamp-2 mb-3">{getRecordBody(note) || note.operatorNote || '发布成功后会自动回传链接和正文摘要。'}</div>
                <div className="grid grid-cols-3 gap-2 text-[11px] text-slate-500 mb-3">
                  <span className="flex items-center gap-1"><Heart className="w-3.5 h-3.5 text-rose-500" />{note.metrics.likes}</span>
                  <span className="flex items-center gap-1"><Bookmark className="w-3.5 h-3.5 text-amber-500" />{note.metrics.favorites}</span>
                  <span className="flex items-center gap-1"><MessageCircle className="w-3.5 h-3.5 text-blue-500" />{note.metrics.comments}</span>
                </div>
                {note.aiComments?.length > 0 && (
                  <div className="mb-3 rounded-xl border border-blue-100 bg-blue-50/70 px-2.5 py-2 text-[11px] font-bold leading-5 text-blue-700 line-clamp-2">
                    {note.aiComments[0]}
                  </div>
                )}
                {note.attachedLink !== '暂无链接' && <div className="text-[11px] text-blue-600 truncate mb-3 flex items-center gap-1"><LinkIcon className="w-3.5 h-3.5 shrink-0" />{note.attachedLink}</div>}
                <div className="flex items-center gap-2 mb-4 mt-auto bg-slate-50/80 p-2 rounded-xl border border-slate-100/80 group-hover:bg-slate-100/50 transition-colors"><img src={note.avatar} className="w-5 h-5 rounded-full object-cover ring-1 ring-white shadow-sm" alt="avatar" onError={(event) => handleImageFallback(event, buildBrandAvatar(note.account || '发布'))} /><span className="text-[11px] font-bold text-slate-600 truncate flex-1">{note.account}</span><span className="text-[10px] text-slate-400 font-mono font-medium tracking-tighter shrink-0">{note.publishTime}</span></div>
              </div>
            </motion.div>
          ))}
          {!cards.length && (
            <div className="col-span-full rounded-3xl border border-dashed border-slate-200 bg-white p-12 text-center text-slate-400">
              暂无真实发布记录。启动批量发布或同步记录后，这里会自动展示回传结果。
            </div>
          )}
        </div>
      </div>

      <AnimatePresence>
        {activeNote && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4" onClick={() => setActiveNote(null)}>
            <motion.div onClick={(e) => e.stopPropagation()} initial={{ scale: 0.95, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.95, opacity: 0 }} className="w-full max-w-4xl bg-white rounded-3xl overflow-hidden shadow-2xl border border-slate-200">
              <div className="p-6 border-b border-slate-100 flex items-center justify-between"><div><h3 className="text-xl font-bold text-slate-900">{activeNote.title}</h3><p className="text-sm text-slate-500 mt-1">{activeNote.account} · {activeNote.publishTime}</p></div><button onClick={() => setActiveNote(null)} className="w-10 h-10 rounded-full bg-slate-100 flex items-center justify-center"><X className="w-5 h-5" /></button></div>
              <div className="p-6 grid md:grid-cols-[1.05fr_0.95fr] gap-6">
                <div className="rounded-2xl overflow-hidden border border-slate-200 bg-slate-50">
                  <img src={activeNote.cover} className="w-full rounded-2xl object-cover" alt="note" onError={(event) => handleImageFallback(event, NOTE_PLACEHOLDER)} />
                </div>
                <div className="space-y-4">
                  <div className="rounded-2xl border border-slate-200 p-4">
                    <div className="text-xs text-slate-500 mb-2">追踪状态</div>
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="text-sm font-bold text-slate-800">{activeNote.statusMeta?.label || '--'}</div>
                      <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-black text-slate-600">{activeNote.trackKind?.label || '我的发布'}</span>
                      <span className="rounded-full bg-indigo-50 px-2.5 py-1 text-[11px] font-black text-indigo-700">{activeNote.category || '常规追踪'}</span>
                    </div>
                    {activeNote.fetchError && <div className="text-xs text-amber-600 mt-2">{activeNote.fetchError}</div>}
                  </div>
                  {(activeNote.trackTarget || activeNote.operatorNote) && (
                    <div className="rounded-2xl border border-slate-200 p-4">
                      <div className="text-xs text-slate-500 mb-2">追踪对象</div>
                      <div className="text-sm font-bold text-slate-800 break-words">{activeNote.trackTarget || activeNote.account}</div>
                      {activeNote.operatorNote && <div className="text-xs text-slate-500 mt-2 leading-5">{activeNote.operatorNote}</div>}
                    </div>
                  )}
                  {activeNote.sourceProjectId === 'manual-track' && (
                    <div className="rounded-2xl border border-blue-100 bg-blue-50/50 p-4">
                      <div className="mb-3 flex items-center justify-between gap-2">
                        <div>
                          <div className="text-xs font-black text-blue-700">标题和评论语</div>
                          <div className="mt-0.5 text-[11px] font-semibold text-slate-500">这里修改后会保存在发布跟踪记录里</div>
                        </div>
                        <button
                          type="button"
                          onClick={saveActiveManualTrack}
                          disabled={savingEdit}
                          className="h-8 rounded-lg bg-slate-900 px-3 text-[12px] font-black text-white transition hover:bg-slate-800 disabled:bg-slate-300"
                        >
                          {savingEdit ? '保存中' : '保存'}
                        </button>
                      </div>
                      <div className="space-y-2">
                        <input
                          value={editingTitle}
                          onChange={(event) => setEditingTitle(event.target.value)}
                          className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-black text-slate-900 outline-none focus:border-blue-300 focus:ring-2 focus:ring-blue-100"
                          placeholder="标题"
                        />
                        <div className="grid grid-cols-[1fr_132px] gap-2">
                          <input
                            value={editingNote}
                            onChange={(event) => setEditingNote(event.target.value)}
                            className="min-w-0 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 outline-none focus:border-blue-300 focus:ring-2 focus:ring-blue-100"
                            placeholder="备注"
                          />
                          <select
                            value={editingCategory}
                            onChange={(event) => setEditingCategory(event.target.value)}
                            className="rounded-xl border border-slate-200 bg-white px-2 py-2 text-xs font-black text-slate-700 outline-none focus:border-blue-300 focus:ring-2 focus:ring-blue-100"
                          >
                            {CATEGORY_OPTIONS.map((item) => <option key={item} value={item}>{item}</option>)}
                          </select>
                        </div>
                        <textarea
                          value={editingCommentsText}
                          onChange={(event) => setEditingCommentsText(event.target.value)}
                          className="h-24 w-full resize-none rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold leading-6 text-slate-700 outline-none placeholder:text-slate-400 focus:border-blue-300 focus:ring-2 focus:ring-blue-100"
                          placeholder="每行一条评论语"
                        />
                      </div>
                    </div>
                  )}
                  {activeNote.sourceProjectId !== 'manual-track' && activeNote.aiComments?.length > 0 && (
                    <div className="rounded-2xl border border-blue-100 bg-blue-50/50 p-4">
                      <div className="text-xs font-black text-blue-700 mb-2">AI 评论语</div>
                      <div className="space-y-2">
                        {activeNote.aiComments.map((comment: string, index: number) => (
                          <div key={`${comment}-${index}`} className="rounded-xl bg-white px-3 py-2 text-sm font-semibold leading-6 text-slate-700">{comment}</div>
                        ))}
                      </div>
                    </div>
                  )}
                  <div className="rounded-2xl border border-slate-200 p-4">
                    <div className="text-xs text-slate-500 mb-2">正文摘要</div>
                    <div className="text-sm text-slate-700 leading-7">{getRecordBody(activeNote) || '暂无正文'}</div>
                  </div>
                  {activeNote.images?.length > 1 && (
                    <div className="rounded-2xl border border-slate-200 p-4">
                      <div className="text-xs text-slate-500 mb-2">笔记图片</div>
                      <div className="grid grid-cols-4 gap-2">
                        {activeNote.images.slice(0, 8).map((url: string, index: number) => (
                          <img key={`${url}-${index}`} src={url} className="aspect-square rounded-xl object-cover bg-slate-100" alt={`note-${index + 1}`} onError={(event) => handleImageFallback(event, NOTE_PLACEHOLDER)} />
                        ))}
                      </div>
                    </div>
                  )}
                  <div className="rounded-2xl border border-slate-200 p-4">
                    <div className="text-xs text-slate-500 mb-2">原始链接</div>
                    <a href={activeNote.attachedLink || '#'} target="_blank" rel="noreferrer" className="block text-sm font-bold text-blue-600 truncate">
                      {activeNote.attachedLink || '暂无链接'}
                    </a>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="rounded-2xl border border-slate-200 p-4">
                      <div className="text-xs text-slate-500">状态</div>
                      <div className="font-bold text-slate-900 mt-2">{activeNote.rawStatus || '--'}</div>
                    </div>
                    <div className="rounded-2xl border border-slate-200 p-4">
                      <div className="text-xs text-slate-500">账号</div>
                      <div className="font-bold text-slate-900 mt-2 truncate">{activeNote.account}</div>
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-3">
                    <div className="rounded-2xl border border-slate-200 p-4">
                      <div className="text-xs text-slate-500">点赞</div>
                      <div className="font-bold text-slate-900 mt-2">{activeNote.metrics?.likes || 0}</div>
                    </div>
                    <div className="rounded-2xl border border-slate-200 p-4">
                      <div className="text-xs text-slate-500">收藏</div>
                      <div className="font-bold text-slate-900 mt-2">{activeNote.metrics?.favorites || 0}</div>
                    </div>
                    <div className="rounded-2xl border border-slate-200 p-4">
                      <div className="text-xs text-slate-500">评论</div>
                      <div className="font-bold text-slate-900 mt-2">{activeNote.metrics?.comments || 0}</div>
                    </div>
                  </div>
                  <div className="rounded-2xl border border-slate-200 p-4">
                    <div className="text-xs text-slate-500 mb-2">热评</div>
                    {activeNote.comments?.length ? (
                      <div className="space-y-3">
                        {activeNote.comments.slice(0, 3).map((comment: any, index: number) => (
                          <div key={comment.id || index} className="text-sm text-slate-700 leading-6">
                            <span className="font-bold text-slate-900">{comment.user_name || '用户'}</span>
                            <span className="text-slate-500">：{comment.content}</span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="text-sm text-slate-400">暂无热评</div>
                    )}
                  </div>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
