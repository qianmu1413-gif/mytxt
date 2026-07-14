import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Search,
  RefreshCw,
  Heart,
  MessageCircle,
  MoreHorizontal,
  ChevronLeft,
  X,
  Images,
  Bookmark,
  Flame,
  ExternalLink,
  SlidersHorizontal,
  QrCode,
} from 'lucide-react';
import {
  fetchContentStudioBootstrap,
  fetchProjectHotspots,
  fetchXhsHotspotRuntimeConfig,
  harvestProjectHotspots,
  openXhsLoginBrowser,
  saveXhsHotspotRuntimeConfig,
  testXhsHotspotRuntimeConfig,
  warmXhsImageCache,
} from '../data/extraApis.js';
import { buildBrandAvatar } from '../lib/brand';
import { cn } from '../lib/utils';
import { normalizeApiErrorMessage, toAssetUrl, toXhsImageProxyUrl } from '../data/http.js';

const NOTE_PLACEHOLDER =
  'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="720" height="960" viewBox="0 0 720 960"><rect width="720" height="960" rx="32" fill="%23f8fafc"/><circle cx="360" cy="340" r="92" fill="%23e2e8f0"/><rect x="170" y="500" width="380" height="24" rx="12" fill="%23cbd5e1"/><rect x="220" y="548" width="280" height="20" rx="10" fill="%23e2e8f0"/></svg>';

const INDUSTRY_TABS = ['房地产', '眼镜', '国学', '西玄', '中药', '其他行业'];
const HOTSPOT_LOAD_LIMIT = 1000;
const ACTIVE_LIBRARY_PROJECT_KEY = 'reference-library-active-project-id';
const DEFAULT_HARVEST_KEYWORDS = '小红书旅游小团\n云南小团\n云南旅游纯玩团';
const DEFAULT_RUNTIME_FORM = {
  proxyEnabled: true,
  proxyUrl: '',
  proxyType: 'socks5h',
  proxyHost: '',
  proxyPort: '',
  proxyUsername: '',
  proxyPassword: '',
  apiBaseUrl: 'https://webapi.rednote.com',
  chromeProfile: 'Profile 35',
  searchStrategy: 'api',
  autoProbeCookie: true,
  workerTimeoutSeconds: 900,
};

const parseProjectId = (value: any) => {
  const raw = Array.isArray(value) ? value[0] : value;
  const numeric = Number(raw);
  return Number.isInteger(numeric) && numeric > 0 ? String(numeric) : '';
};

const readQueryProjectId = () => {
  if (typeof window === 'undefined') return '';
  const query = new URLSearchParams(window.location.search);
  return parseProjectId(query.get('project_id') || query.get('projectId'));
};

const readStoredProjectId = () => {
  if (typeof window === 'undefined') return '';
  try {
    return parseProjectId(window.localStorage.getItem(ACTIVE_LIBRARY_PROJECT_KEY));
  } catch {
    return '';
  }
};

const persistProjectId = (projectId: any) => {
  if (typeof window === 'undefined') return;
  try {
    const normalized = parseProjectId(projectId);
    if (normalized) {
      window.localStorage.setItem(ACTIVE_LIBRARY_PROJECT_KEY, normalized);
    } else {
      window.localStorage.removeItem(ACTIVE_LIBRARY_PROJECT_KEY);
    }
  } catch {
    // Local storage can be unavailable in restricted browser contexts.
  }
};

const parseProxyUrl = (value: any) => {
  const text = String(value || '').trim();
  if (!text) return null;
  try {
    const parsed = new URL(text.includes('://') ? text : `socks5://${text}`);
    if (!parsed.hostname || !parsed.port) return null;
    const scheme = parsed.protocol.replace(':', '');
    return {
      proxyType: scheme === 'socks5' ? 'socks5h' : scheme || 'socks5h',
      proxyHost: parsed.hostname,
      proxyPort: parsed.port,
      proxyUsername: decodeURIComponent(parsed.username || ''),
      proxyPassword: decodeURIComponent(parsed.password || ''),
    };
  } catch {
    return null;
  }
};

const syncProjectQuery = (projectId: any) => {
  if (typeof window === 'undefined') return;
  const normalized = parseProjectId(projectId);
  const url = new URL(window.location.href);
  url.searchParams.delete('projectId');
  if (normalized) {
    url.searchParams.set('project_id', normalized);
  } else {
    url.searchParams.delete('project_id');
  }
  window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
};

const formatCount = (value: any) => {
  const count = Number(value || 0);
  if (!Number.isFinite(count)) return '0';
  if (count >= 10000) return `${(count / 10000).toFixed(count >= 100000 ? 0 : 1)}万`;
  return String(count);
};

const normalizeTag = (value: any) =>
  String(value || '')
    .replace(/^#+|#+$/g, '')
    .replace(/\[[^\]]+\]/g, '')
    .trim();

const extractTextTags = (value: any) => {
  const text = String(value || '');
  const tags: string[] = [];
  const addTag = (raw: any) => {
    const tag = normalizeTag(raw);
    if (tag && !tags.includes(tag)) tags.push(tag);
  };

  for (const match of text.matchAll(/#([^#\n\r]+?)(?:\[[^\]]+\])?#/g)) {
    addTag(match[1]);
  }
  for (const match of text.matchAll(/(^|\s)#([^\s#，。,.!！？；;:：]+)/g)) {
    addTag(match[2]);
  }
  return tags;
};

const getNoteTags = (item: any) => {
  const raw = item.tags || item.topic_tags || item.source_meta?.tags || [];
  const tags: string[] = [];
  const addTag = (rawTag: any) => {
    const tag = normalizeTag(rawTag);
    if (tag && !tags.includes(tag)) tags.push(tag);
  };

  if (Array.isArray(raw)) {
    raw.forEach(addTag);
  } else {
    String(raw || '')
      .split(/[,\s，、]+/)
      .forEach(addTag);
  }

  [
    item.body_text,
    item.desc,
    item.source_meta?.body_text,
    item.source_meta?.desc,
  ].forEach((text) => {
    extractTextTags(text).forEach(addTag);
  });

  return tags;
};

const cleanNoteBody = (value: any) =>
  String(value || '')
    .replace(/#([^#\n\r]+?)(?:\[[^\]]+\])?#/g, ' ')
    .replace(/(^|\s)#[^\s#，。,.!！？；;:：]+/g, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();

const splitNoteBodyParagraphs = (value: any) => {
  const text = cleanNoteBody(value);
  if (!text) return [];
  const explicitLines = text.split(/\n+/).map((line) => line.trim()).filter(Boolean);
  if (explicitLines.length > 1) return explicitLines;

  return text
    .replace(/\s+([✅💡📍📸💬✨🌿🌳🐘🌆🏆👇🧡💍-])/g, '\n$1')
    .replace(/\s+(Day\d+[：:])/gi, '\n$1')
    .replace(/\s+((?:\d+|[A-Z])[\u3001、\.．][^，。；;：:]{2,24}[：:])/g, '\n$1')
    .replace(/([。！？!?])\s+(?=[\u4e00-\u9fffA-Za-z0-9💡📍📸💬✨🌿🌳🐘🌆🏆👇🧡💍])/g, '$1\n')
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean)
    .reduce<string[]>((paragraphs, line) => {
      const previous = paragraphs[paragraphs.length - 1];
      const isBullet = /^[✅💡📍📸💬✨🌿🌳🐘🌆🏆👇🧡💍-]|^(?:Day\d+|(?:\d+|[A-Z])[\u3001、\.．])/i.test(line);
      if (!previous || isBullet || previous.length > 80 || line.length > 80) {
        paragraphs.push(line);
      } else {
        paragraphs[paragraphs.length - 1] = `${previous} ${line}`;
      }
      return paragraphs;
    }, []);
};

const resolveImageUrl = (value: any) => toXhsImageProxyUrl(toAssetUrl(value)) || '';

const extractProxySourceUrl = (value: any) => {
  const text = String(value || '').trim();
  if (!text || text.startsWith('data:')) return '';
  try {
    const parsed = new URL(text, window.location.origin);
    if (parsed.pathname.endsWith('/api/v1/xhs-hotspots/image-proxy')) {
      return parsed.searchParams.get('url') || '';
    }
  } catch {
    return '';
  }
  return '';
};

const warmProxyImages = (urls: any[], limit = 24) => {
  const sourceUrls = urls.map(extractProxySourceUrl).filter(Boolean);
  const deduped = Array.from(new Set(sourceUrls)).slice(0, limit);
  if (!deduped.length) return;
  void warmXhsImageCache(deduped).catch(() => undefined);
};

const handleImageFallback = (event: any, fallback: string) => {
  const target = event?.currentTarget;
  if (target && target.src !== fallback) target.src = fallback;
};

const resolveImages = (item: any) => {
  const rawImages = [
    item.cover_image_url,
    item.cover_url,
    item.image_url,
    item.source_meta?.cover_image_url,
    ...(Array.isArray(item.image_urls) ? item.image_urls : []),
  ];
  const images: string[] = [];
  rawImages.forEach((raw) => {
    const url = resolveImageUrl(raw);
    if (url && !images.includes(url)) images.push(url);
  });
  return images.length ? images : [NOTE_PLACEHOLDER];
};

const resolveXhsSourceUrl = (item: any) => {
  const url = String(
    item?.source_url ||
      item?.sourceUrl ||
      item?.raw?.source_url ||
      item?.raw?.sourceUrl ||
      item?.source_meta?.source_url ||
      ''
  ).trim();
  return /^https?:\/\//i.test(url) ? url : '';
};

const normalizeComment = (comment: any, index: number) => ({
  id: comment.id || `comment-${index}`,
  name: comment.user_name || comment.nickname || '热评用户',
  avatar:
    toXhsImageProxyUrl(comment.user_avatar_url || comment.avatar_url) ||
    buildBrandAvatar(comment.user_name || comment.nickname || '评'),
  content: String(comment.content || '').trim(),
  likeCount: Number(comment.like_count || 0),
  time: comment.time || '',
  subCommentCount: Number(comment.sub_comment_count || 0),
});

const normalizeCommentTime = (value: any) => {
  const text = String(value || '').trim()
  if (!text) return ''
  const num = Number(text)
  if (Number.isFinite(num) && num > 1000000000000) {
    const date = new Date(num)
    if (!Number.isNaN(date.getTime())) {
      return `${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')} ${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
    }
  }
  return text
}

const normalizeNoteTime = (value: any) => {
  const text = String(value || '').trim()
  if (!text) return '最近'
  const num = Number(text)
  if (Number.isFinite(num) && num > 1000000000000) {
    const date = new Date(num)
    if (!Number.isNaN(date.getTime())) {
      return `${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')} ${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
    }
  }
  return text
}

export default function ReferenceLibrary() {
  const [searchQuery, setSearchQuery] = useState('');
  const [projectId, setProjectId] = useState(() => readQueryProjectId() || readStoredProjectId());
  const [projects, setProjects] = useState<any[]>([]);
  const [activeNote, setActiveNote] = useState<any | null>(null);
  const [activeImageIndex, setActiveImageIndex] = useState(0);
  const [imageDirection, setImageDirection] = useState(0);
  const [dragOffset, setDragOffset] = useState(0);
  const [isImageDragging, setIsImageDragging] = useState(false);
  const dragStartRef = useRef<{ x: number; time: number; pointerId?: number; moved: boolean } | null>(null);
  const wheelLockRef = useRef(0);
  const [hotspots, setHotspots] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [harvesting, setHarvesting] = useState(false);
  const [error, setError] = useState('');
  const [harvestKeywords, setHarvestKeywords] = useState(DEFAULT_HARVEST_KEYWORDS);
  const [harvestLimit, setHarvestLimit] = useState(80);
  const [harvestSort, setHarvestSort] = useState(2);
  const [harvestTime, setHarvestTime] = useState(0);
  const [harvestDetail, setHarvestDetail] = useState(true);
  const [harvestAccounts, setHarvestAccounts] = useState<any[]>([]);
  const [selectedAccountKeys, setSelectedAccountKeys] = useState<string[]>([]);
  const [lastHarvestSummary, setLastHarvestSummary] = useState<any | null>(null);
  const [runtimeForm, setRuntimeForm] = useState(DEFAULT_RUNTIME_FORM);
  const [runtimeConfigOpen, setRuntimeConfigOpen] = useState(false);
  const [runtimeStatus, setRuntimeStatus] = useState<any | null>(null);
  const [runtimeSaving, setRuntimeSaving] = useState(false);
  const [runtimeTesting, setRuntimeTesting] = useState(false);
  const [openingLogin, setOpeningLogin] = useState(false);
  const [loginAccountIndex, setLoginAccountIndex] = useState(2);
  const harvestSavedCount = Number(lastHarvestSummary?.saved_count || lastHarvestSummary?.deduped_note_count || 0);
  const harvestWarning = lastHarvestSummary?.errors?.length
    ? `部分关键词未抓到，已先保存 ${harvestSavedCount} 条：${lastHarvestSummary.errors[0]}`
    : '';

  const visibleNotes = useMemo(() => {
    return (hotspots || [])
      .map((item: any, index: number) => {
        const images = resolveImages(item);
        return {
          id: item.id || index,
          title: item.title || item.note_title || '未命名热点',
          author: item.author_name || item.nickname || '未知作者',
          avatar:
            toXhsImageProxyUrl(toAssetUrl(item.source_meta?.author_avatar_url || item.author_avatar_url || item.avatar_url)) ||
            buildBrandAvatar(item.author_name || item.nickname || '热'),
          images,
          image: images[0],
          sourceUrl: resolveXhsSourceUrl(item),
          likes: Number(
            item.like_count ||
              item.liked_count ||
              item.engagement?.liked_count ||
              item.engagement?.likedCount ||
              0
          ),
          comments: Number(item.comment_count || item.engagement?.comment_count || 0),
          collects: Number(item.collect_count || item.engagement?.collected_count || 0),
          body: cleanNoteBody(item.body_text || item.desc || item.source_meta?.body_text || item.source_meta?.desc),
          sourceLabel: item.source_label || item.source_meta?.query || item.source_meta?.source_label || '小红书热点',
          tags: getNoteTags(item),
          location: item.ip_location || item.location || item.source_meta?.ip_location || '',
          publishedAt: item.published_at || item.source_meta?.publish_time || '',
          raw: item,
        };
      })
      .filter((item) => {
        const keyword = searchQuery.trim();
        const matchesKeyword =
          !keyword ||
          item.title.includes(keyword) ||
          item.author.includes(keyword) ||
          item.body.includes(keyword) ||
          item.tags.some((tag: string) => tag.includes(keyword));
        return matchesKeyword;
      })
      .sort((left, right) => {
        const commentDelta = Number(right.comments || 0) - Number(left.comments || 0);
        if (commentDelta) return commentDelta;
        const completenessDelta = Number(Boolean(right.body)) - Number(Boolean(left.body));
        if (completenessDelta) return completenessDelta;
        const collectDelta = Number(right.collects || 0) - Number(left.collects || 0);
        if (collectDelta) return collectDelta;
        return Number(right.likes || 0) - Number(left.likes || 0);
      });
  }, [hotspots, searchQuery]);

  const activeProject = useMemo(
    () => projects.find((item: any) => String(item.id) === String(projectId)) || null,
    [projectId, projects]
  );
  const industryTabs = useMemo(
    () => INDUSTRY_TABS.map((name) => ({
      name,
      project: projects.find((item: any) => item.name === name),
    })),
    [projects]
  );

  const applyRuntimeConfig = (config: any) => {
    const hotspot = config?.hotspot || {};
    setRuntimeForm((previous) => ({
      ...previous,
      proxyUrl: '',
      proxyEnabled: hotspot.proxy_enabled !== false,
      proxyType: hotspot.proxy_type || previous.proxyType || 'socks5h',
      proxyHost: hotspot.proxy_host || '',
      proxyPort: hotspot.proxy_port ? String(hotspot.proxy_port) : '',
      proxyUsername: hotspot.proxy_username || '',
      proxyPassword: '',
      apiBaseUrl: hotspot.api_base_url || previous.apiBaseUrl,
      chromeProfile: hotspot.chrome_profile || previous.chromeProfile,
      searchStrategy: 'api',
      autoProbeCookie: hotspot.auto_probe_cookie !== false,
      workerTimeoutSeconds: Number(hotspot.worker_timeout_seconds || previous.workerTimeoutSeconds || 900),
    }));
    setRuntimeStatus({
      proxyConfigured: Boolean(hotspot.proxy_enabled !== false && (hotspot.proxy_host || hotspot.proxy_url_masked)),
      proxyMasked: hotspot.proxy_url_masked || '',
      proxyPasswordSet: Boolean(hotspot.proxy_password_set),
      saved: true,
    });
  };

  const loadRuntimeConfig = async () => {
    try {
      const response = await fetchXhsHotspotRuntimeConfig();
      applyRuntimeConfig(response?.data || response || {});
    } catch {
      setRuntimeStatus((previous: any) => previous || { saved: false, message: '采集配置暂时读取失败' });
    }
  };

  const selectProject = (nextProjectId: any) => {
    const normalized = parseProjectId(nextProjectId);
    setProjectId(normalized);
    persistProjectId(normalized);
    syncProjectQuery(normalized);
    setHotspots([]);
    setError('');
    setActiveNote(null);
    setActiveImageIndex(0);
  };

  const resolveDefaultProjectId = (items: any[]) => {
    const availableIds = new Set(items.map((item: any) => String(item.id)));
    const queryProjectId = readQueryProjectId();
    if (queryProjectId && availableIds.has(String(queryProjectId))) return queryProjectId;

    const industryItems = items.filter((item: any) => INDUSTRY_TABS.includes(String(item.name || '')));
    const activeIndustry = [projectId, readStoredProjectId()]
      .filter(Boolean)
      .find((candidate) => industryItems.some((item: any) => String(item.id) === String(candidate)));
    if (activeIndustry) return activeIndustry;

    const bestIndustryProject = [...industryItems]
      .filter((item: any) => Number(item.stats?.reference_count || 0) > 0 || Number(item.stats?.hotspot_count || 0) > 0)
      .sort((left: any, right: any) => {
        const referenceDelta = Number(right.stats?.reference_count || 0) - Number(left.stats?.reference_count || 0);
        if (referenceDelta) return referenceDelta;
        const hotspotDelta = Number(right.stats?.hotspot_count || 0) - Number(left.stats?.hotspot_count || 0);
        if (hotspotDelta) return hotspotDelta;
        return Number(right.id || 0) - Number(left.id || 0);
      })[0];
    if (bestIndustryProject) return String(bestIndustryProject.id);
    if (industryItems[0]) return String(industryItems[0].id);

    const existing = [projectId, readStoredProjectId()].filter(Boolean).find((candidate) => availableIds.has(String(candidate)));
    if (existing) return existing;

    const bestProject = [...items]
      .filter((item: any) => Number(item.stats?.reference_count || 0) > 0 || Number(item.stats?.hotspot_count || 0) > 0)
      .sort((left: any, right: any) => {
        const referenceDelta = Number(right.stats?.reference_count || 0) - Number(left.stats?.reference_count || 0);
        if (referenceDelta) return referenceDelta;
        const hotspotDelta = Number(right.stats?.hotspot_count || 0) - Number(left.stats?.hotspot_count || 0);
        if (hotspotDelta) return hotspotDelta;
        return Number(right.id || 0) - Number(left.id || 0);
      })[0];
    return bestProject ? String(bestProject.id) : (items[0] ? String(items[0].id) : '');
  };

  const loadProjects = async () => {
    try {
      const response = await fetchContentStudioBootstrap();
      const items = response?.data?.projects || response?.projects || [];
      setProjects(items);
      if (items.length) {
        const resolvedProjectId = resolveDefaultProjectId(items);
        if (resolvedProjectId && String(resolvedProjectId) !== String(projectId)) {
          selectProject(resolvedProjectId);
        } else if (resolvedProjectId) {
          persistProjectId(resolvedProjectId);
          syncProjectQuery(resolvedProjectId);
        }
      }
    } catch {
      setProjects([]);
    }
  };

  const loadReal = async (targetProjectId = projectId) => {
    if (!targetProjectId) return;
    setLoading(true);
    setError('');
    try {
      const response = await fetchProjectHotspots(targetProjectId, { limit: HOTSPOT_LOAD_LIMIT, include_references: true });
      const data = response?.data || response || {};
      const accounts = data.harvest_accounts || [];
      setHotspots(data.items || []);
      setHarvestAccounts(accounts);
      setSelectedAccountKeys((prev) => prev.length ? prev.filter((key) => accounts.some((item: any) => item.key === key)) : accounts.map((item: any) => item.key).slice(0, 1));
      const usedNumbers = accounts
        .map((item: any) => String(item.key || '').match(/^local-account-(\d+)$/)?.[1])
        .map((value: any) => Number(value || 0))
        .filter((value: number) => Number.isFinite(value) && value > 0);
      setLoginAccountIndex(Math.max(1, ...usedNumbers) + 1);
    } catch (caught: any) {
      setError(caught?.response?.data?.detail || '对标素材加载失败，已保留当前显示内容');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadProjects();
    void loadRuntimeConfig();
  }, []);

  useEffect(() => {
    if (projectId) void loadReal(projectId);
  }, [projectId]);

  const runHarvest = async () => {
    if (!projectId) {
      setError('请先选择一个内容项目');
      return;
    }
    const keywords = harvestKeywords
      .split(/\n+/)
      .map((item) => item.trim())
      .filter(Boolean);
    if (!keywords.length) {
      setError('请先输入要搜索的赛道关键词');
      return;
    }
    setHarvesting(true);
    setLoading(true);
    setError('');
    setLastHarvestSummary(null);
    try {
      const response = await harvestProjectHotspots({
        project_id: Number(projectId),
        keywords,
        channels: [],
        keyword_limit: Number(harvestLimit || 80),
        channel_limit: 1,
        sort_type_choice: Number(harvestSort || 2),
        note_time: Number(harvestTime || 0),
        force_detail: Boolean(harvestDetail),
        search_strategy: 'api',
        account_keys: selectedAccountKeys,
      });
      const summary = response?.data?.summary || response?.summary || {};
      setLastHarvestSummary(summary);
      await loadReal(projectId);
      void loadProjects();
    } catch (caught: any) {
      setError(normalizeApiErrorMessage(caught, '爆款采集失败'));
    } finally {
      setHarvesting(false);
      setLoading(false);
    }
  };

  const toggleHarvestAccount = (key: string) => {
    setSelectedAccountKeys((prev) => {
      if (prev.includes(key)) return prev.filter((item) => item !== key);
      return [...prev, key];
    });
  };

  const updateRuntimeField = (field: string, value: any) => {
    setRuntimeForm((previous) => ({ ...previous, [field]: value }));
  };

  const updateProxyUrl = (value: string) => {
    const parsed = parseProxyUrl(value);
    setRuntimeForm((previous) => ({
      ...previous,
      proxyUrl: value,
      ...(parsed || {}),
      proxyEnabled: value.trim() ? true : previous.proxyEnabled,
    }));
  };

  const buildRuntimeConfigPayload = () => ({
    hotspot: {
      proxy_enabled: Boolean(runtimeForm.proxyEnabled),
      proxy_url: runtimeForm.proxyUrl.trim(),
      proxy_type: runtimeForm.proxyType || 'socks5h',
      proxy_host: runtimeForm.proxyHost.trim(),
      proxy_port: Number(runtimeForm.proxyPort || 0),
      proxy_username: runtimeForm.proxyUsername.trim(),
      proxy_password: runtimeForm.proxyPassword,
      api_base_url: runtimeForm.apiBaseUrl.trim(),
      chrome_profile: runtimeForm.chromeProfile.trim(),
      search_strategy: 'api',
      auto_probe_cookie: Boolean(runtimeForm.autoProbeCookie),
      worker_timeout_seconds: Number(runtimeForm.workerTimeoutSeconds || 900),
    },
  });

  const saveRuntimeConfig = async ({ testAfter = false } = {}) => {
    setRuntimeSaving(true);
    setError('');
    try {
      const payload = buildRuntimeConfigPayload();
      const response = await saveXhsHotspotRuntimeConfig(payload);
      applyRuntimeConfig(response?.data || response || {});
      setRuntimeStatus((previous: any) => ({ ...(previous || {}), message: '采集配置已保存' }));
      await loadReal(projectId);
      if (testAfter) await testRuntimeConfig();
    } catch (caught: any) {
      setError(caught?.response?.data?.detail || '采集配置保存失败');
    } finally {
      setRuntimeSaving(false);
    }
  };

  const testRuntimeConfig = async () => {
    setRuntimeTesting(true);
    setError('');
    try {
      const response = await testXhsHotspotRuntimeConfig();
      const data = response?.data || response || {};
      setRuntimeStatus(data);
      if (!data.success && data.message) setError(data.message);
    } catch (caught: any) {
      setError(caught?.response?.data?.detail || '代理测试失败');
    } finally {
      setRuntimeTesting(false);
    }
  };

  const openLoginBrowser = async () => {
    setOpeningLogin(true);
    setError('');
    try {
      const saved = await saveXhsHotspotRuntimeConfig(buildRuntimeConfigPayload());
      applyRuntimeConfig(saved?.data || saved || {});
      const response = await openXhsLoginBrowser({
        account_index: Number(loginAccountIndex || 1),
        target_url: 'https://www.rednote.com/explore',
      });
      const data = response?.data || response || {};
      setRuntimeStatus((previous: any) => ({
        ...(previous || {}),
        message: `${data.account_name || '扫码账号'} 登录窗口已打开，后台已给这个窗口套好代理，扫码后点“刷新账号”。`,
        success: true,
      }));
    } catch (caught: any) {
      setError(normalizeApiErrorMessage(caught, '打开登录窗口失败'));
    } finally {
      setOpeningLogin(false);
    }
  };

  useEffect(() => {
    const warmUrls = visibleNotes.flatMap((note) => [note.image, note.avatar]);
    warmProxyImages(warmUrls, 48);
  }, [visibleNotes]);

  const openNote = (note: any) => {
    setActiveNote(note);
    setActiveImageIndex(0);
    setImageDirection(0);
    setDragOffset(0);
    setIsImageDragging(false);
    warmProxyImages(note.images || [], 16);
  };

  const showImage = (nextIndex: number, direction = 0) => {
    if (!activeImages.length) return;
    const clampedIndex = Math.min(Math.max(nextIndex, 0), activeImages.length - 1);
    if (clampedIndex === activeImageIndex) return;
    setDragOffset(0);
    setIsImageDragging(false);
    setImageDirection(direction);
    setActiveImageIndex(clampedIndex);
  };

  const handlePointerDown = (event: any) => {
    if (activeImages.length <= 1 || event.button > 0) return;
    dragStartRef.current = {
      x: Number(event.clientX || 0),
      time: Date.now(),
      pointerId: event.pointerId,
      moved: false,
    };
    setIsImageDragging(true);
    setDragOffset(0);
    event.currentTarget?.setPointerCapture?.(event.pointerId);
  };

  const handlePointerMove = (event: any) => {
    if (activeImages.length <= 1 || !dragStartRef.current) return;
    const distance = Number(event.clientX || 0) - dragStartRef.current.x;
    if (Math.abs(distance) > 4) dragStartRef.current.moved = true;
    const atFirst = activeImageIndex === 0 && distance > 0;
    const atLast = activeImageIndex === activeImages.length - 1 && distance < 0;
    setDragOffset((atFirst || atLast) ? distance * 0.28 : distance);
  };

  const handlePointerUp = (event: any) => {
    if (activeImages.length <= 1 || !dragStartRef.current) return;
    const dragStart = dragStartRef.current;
    const distance = Number(event.clientX || 0) - dragStart.x;
    const elapsedSeconds = Math.max((Date.now() - dragStart.time) / 1000, 0.05);
    const velocity = distance / elapsedSeconds;
    dragStartRef.current = null;
    event.currentTarget?.releasePointerCapture?.(dragStart.pointerId);
    setIsImageDragging(false);
    setDragOffset(0);
    if (distance < -42 || velocity < -520) showImage(activeImageIndex + 1, 1);
    if (distance > 42 || velocity > 520) showImage(activeImageIndex - 1, -1);
  };

  const handlePointerCancel = () => {
    dragStartRef.current = null;
    setIsImageDragging(false);
    setDragOffset(0);
  };

  const handleImageWheel = (event: any) => {
    if (activeImages.length <= 1) return;
    const horizontalDelta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : 0;
    if (Math.abs(horizontalDelta) < 18) return;
    event.preventDefault?.();
    const now = Date.now();
    if (now - wheelLockRef.current < 420) return;
    wheelLockRef.current = now;
    showImage(activeImageIndex + (horizontalDelta > 0 ? 1 : -1), horizontalDelta > 0 ? 1 : -1);
  };

  const handleImageKeyDown = (event: any) => {
    if (activeImages.length <= 1) return;
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      showImage(activeImageIndex - 1, -1);
    }
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      showImage(activeImageIndex + 1, 1);
    }
  };

  const detailComments = useMemo(() => {
    const preview =
      activeNote?.raw?.comment_preview ||
      activeNote?.raw?.source_meta?.comment_preview ||
      activeNote?.raw?.raw_payload?.comment_preview ||
      activeNote?.raw?.raw_payload?.source_meta?.comment_preview ||
      [];
    return preview.length
      ? preview
          .slice(0, 8)
          .map(normalizeComment)
          .filter((item: any) => item.content)
      : [];
  }, [activeNote]);

  const activeImages = useMemo(() => activeNote?.images || [], [activeNote]);
  const activeImage = activeImages[Math.min(activeImageIndex, Math.max(activeImages.length - 1, 0))] || activeNote?.image || NOTE_PLACEHOLDER;
  const activeBodyParagraphs = useMemo(
    () => splitNoteBodyParagraphs(activeNote?.body || activeNote?.raw?.body_text || ''),
    [activeNote]
  );
  const activeTags = useMemo(() => (activeNote?.tags || []).slice(0, 14), [activeNote]);

  useEffect(() => {
    if (!activeNote) return;
    warmProxyImages([activeImage, activeImages[activeImageIndex + 1], activeImages[activeImageIndex - 1]], 3);
  }, [activeImage, activeImageIndex, activeImages, activeNote]);

  return (
    <div className="flex h-screen min-h-0 flex-col bg-white text-[#333]">
        <header className="flex h-[72px] shrink-0 items-center border-b border-[#f2f2f2] bg-white px-6">
          <div className="relative mx-auto w-full max-w-[520px]">
            <input
              type="text"
              placeholder="搜索小红书"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="h-10 w-full rounded-full border border-transparent bg-[#f5f5f5] pl-11 pr-11 text-[14px] font-medium text-[#333] outline-none transition placeholder:text-[#aaa] focus:border-[#ffccd4] focus:bg-white focus:shadow-[0_0_0_3px_rgba(255,36,66,0.08)]"
            />
            <Search className="absolute left-4 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-[#999]" strokeWidth={2} />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="absolute right-3 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full text-[#999] transition hover:bg-[#eeeeee] hover:text-[#333]"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
          <div className="ml-6 flex shrink-0 items-center gap-3">
            <select
              value={projectId}
              onChange={(e) => selectProject(e.target.value)}
              className="h-9 max-w-[220px] rounded-full border border-[#eeeeee] bg-white px-3 text-[13px] font-medium text-[#555] outline-none transition hover:border-[#dddddd]"
            >
              {!projects.length && <option value="">选择项目</option>}
              {projects.map((project: any) => (
                <option key={project.id} value={String(project.id)}>
                  {project.name} · 对标 {project.stats?.reference_count || 0} · 热点 {project.stats?.hotspot_count || 0}
                </option>
              ))}
            </select>
            <button
              onClick={() => void loadReal(projectId)}
              className="flex h-9 w-9 items-center justify-center rounded-full border border-[#eeeeee] bg-white text-[#555] transition hover:border-[#dddddd] hover:bg-[#fafafa]"
              title="刷新"
            >
              <RefreshCw className={cn('h-4 w-4', loading && 'animate-spin')} />
            </button>
          </div>
        </header>

        <div className="shrink-0 px-8 pt-5">
          <div className="flex w-full items-center gap-7 overflow-x-auto no-scrollbar">
            {industryTabs.map(({ name, project }) => {
              const active = project && String(project.id) === String(projectId);
              const count = Number(project?.stats?.reference_count || 0);
              return (
                <button
                  key={name}
                  type="button"
                  disabled={!project}
                  onClick={() => project && selectProject(project.id)}
                  className={cn(
                    'relative flex h-9 shrink-0 items-center gap-1 px-1 text-[16px] font-semibold transition disabled:cursor-not-allowed disabled:text-[#bbb]',
                    active ? 'text-[#333]' : 'text-[#777] hover:text-[#333]'
                  )}
                >
                  <span>{name}</span>
                  <span className="text-[11px] font-bold text-[#aaa]">{count}</span>
                  {active && <span className="absolute bottom-[-2px] left-1/2 h-[3px] w-5 -translate-x-1/2 rounded-full bg-[#ff2442]" />}
                </button>
              );
            })}
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto custom-scrollbar">
          <div className="w-full px-8 pb-12 pt-5">
          <section className="mb-5 rounded-[16px] border border-[#f0f0f0] bg-[#fffafa] p-4 shadow-[0_8px_24px_rgba(255,36,66,0.04)]">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="min-w-[260px] flex-1">
                <div className="flex items-center gap-2 text-[15px] font-bold text-[#333]">
                  <Flame className="h-4 w-4 text-[#ff2442]" />
                  找爆款笔记
                </div>
                <div className="mt-1 text-[12px] font-medium text-[#888]">按赛道关键词批量搜索，优先返回点赞、收藏、评论高且内容完整的笔记。</div>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-[12px] text-[#777]">
                <button
                  type="button"
                  onClick={() => setRuntimeConfigOpen((value) => !value)}
                  className="inline-flex items-center gap-1 rounded-full border border-[#eeeeee] bg-white px-3 py-1 font-semibold text-[#555] transition hover:border-[#ffccd4] hover:text-[#ff2442]"
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  采集代理
                </button>
                <span className="rounded-full bg-white px-3 py-1">可用账号 {harvestAccounts.filter((item: any) => Number(item.cookie_name_count || 0) >= 6).length || 0}/{harvestAccounts.length || 0}</span>
                {runtimeStatus?.proxyMasked && (
                  <span className="rounded-full bg-white px-3 py-1">代理 {runtimeStatus.proxyMasked}</span>
                )}
                {lastHarvestSummary && (
                  <span className="rounded-full bg-white px-3 py-1">
                    新增 {lastHarvestSummary.created_count || 0} · 更新 {lastHarvestSummary.updated_count || 0} · 去重后 {lastHarvestSummary.deduped_note_count || lastHarvestSummary.saved_count || 0}
                  </span>
                )}
              </div>
            </div>

            {runtimeConfigOpen && (
              <div className="mt-4 rounded-[14px] border border-[#eeeeee] bg-white p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-[14px] font-bold text-[#333]">小红书采集配置</div>
                    <div className="mt-1 text-[12px] font-medium text-[#888]">
                      保存后搜索、详情补全、图片代理都会用这条链路。
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {runtimeStatus?.public_ip && (
                      <span className="rounded-full bg-[#f7f7f7] px-3 py-1 text-[12px] font-semibold text-[#555]">出口 {runtimeStatus.public_ip}</span>
                    )}
                    {runtimeStatus?.rednote_status && (
                      <span className="rounded-full bg-[#f7f7f7] px-3 py-1 text-[12px] font-semibold text-[#555]">Rednote {runtimeStatus.rednote_status}</span>
                    )}
                    <button
                      type="button"
                      onClick={() => void testRuntimeConfig()}
                      disabled={runtimeTesting}
                      className="rounded-full border border-[#eeeeee] px-3 py-1 text-[12px] font-bold text-[#555] transition hover:border-[#dddddd] disabled:opacity-60"
                    >
                      {runtimeTesting ? '测试中' : '测试代理'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void saveRuntimeConfig()}
                      disabled={runtimeSaving}
                      className="rounded-full bg-[#333] px-3 py-1 text-[12px] font-bold text-white transition hover:bg-[#111] disabled:opacity-60"
                    >
                      {runtimeSaving ? '保存中' : '保存配置'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void saveRuntimeConfig({ testAfter: true })}
                      disabled={runtimeSaving || runtimeTesting}
                      className="rounded-full bg-[#ff2442] px-3 py-1 text-[12px] font-bold text-white transition hover:bg-[#f0183a] disabled:opacity-60"
                    >
                      保存并测试
                    </button>
                  </div>
                </div>

                <div className="mt-4 grid gap-2 md:grid-cols-2 xl:grid-cols-4">
                  <label className="rounded-[12px] border border-[#eeeeee] bg-[#fafafa] px-3 py-2 md:col-span-2 xl:col-span-4">
                    <span className="block text-[11px] font-semibold text-[#999]">代理链接</span>
                    <input
                      value={runtimeForm.proxyUrl}
                      onChange={(event) => updateProxyUrl(event.target.value)}
                      className="mt-1 w-full bg-transparent text-[14px] font-bold text-[#333] outline-none"
                      placeholder="socks5://用户名:密码@地址:端口"
                    />
                  </label>
                  <label className="flex items-center gap-2 rounded-[12px] border border-[#eeeeee] bg-[#fafafa] px-3 py-2 text-[13px] font-bold text-[#333]">
                    <input
                      type="checkbox"
                      checked={runtimeForm.proxyEnabled}
                      onChange={(event) => updateRuntimeField('proxyEnabled', event.target.checked)}
                      className="h-4 w-4 accent-[#ff2442]"
                    />
                    使用代理采集
                  </label>
                  <label className="rounded-[12px] border border-[#eeeeee] bg-[#fafafa] px-3 py-2">
                    <span className="block text-[11px] font-semibold text-[#999]">代理类型</span>
                    <select
                      value={runtimeForm.proxyType}
                      onChange={(event) => updateRuntimeField('proxyType', event.target.value)}
                      className="mt-1 w-full bg-transparent text-[14px] font-bold text-[#333] outline-none"
                    >
                      <option value="socks5h">SOCKS5</option>
                      <option value="http">HTTP</option>
                      <option value="https">HTTPS</option>
                    </select>
                  </label>
                  <label className="rounded-[12px] border border-[#eeeeee] bg-[#fafafa] px-3 py-2">
                    <span className="block text-[11px] font-semibold text-[#999]">地址</span>
                    <input
                      value={runtimeForm.proxyHost}
                      onChange={(event) => updateRuntimeField('proxyHost', event.target.value)}
                      className="mt-1 w-full bg-transparent text-[14px] font-bold text-[#333] outline-none"
                      placeholder="43.155.218.15"
                    />
                  </label>
                  <label className="rounded-[12px] border border-[#eeeeee] bg-[#fafafa] px-3 py-2">
                    <span className="block text-[11px] font-semibold text-[#999]">端口</span>
                    <input
                      value={runtimeForm.proxyPort}
                      onChange={(event) => updateRuntimeField('proxyPort', event.target.value.replace(/\D/g, '').slice(0, 5))}
                      className="mt-1 w-full bg-transparent text-[14px] font-bold text-[#333] outline-none"
                      placeholder="443"
                    />
                  </label>
                  <label className="rounded-[12px] border border-[#eeeeee] bg-[#fafafa] px-3 py-2">
                    <span className="block text-[11px] font-semibold text-[#999]">用户名</span>
                    <input
                      value={runtimeForm.proxyUsername}
                      onChange={(event) => updateRuntimeField('proxyUsername', event.target.value)}
                      className="mt-1 w-full bg-transparent text-[14px] font-bold text-[#333] outline-none"
                      placeholder="sk5"
                    />
                  </label>
                  <label className="rounded-[12px] border border-[#eeeeee] bg-[#fafafa] px-3 py-2">
                    <span className="block text-[11px] font-semibold text-[#999]">密码</span>
                    <input
                      type="password"
                      value={runtimeForm.proxyPassword}
                      onChange={(event) => updateRuntimeField('proxyPassword', event.target.value)}
                      className="mt-1 w-full bg-transparent text-[14px] font-bold text-[#333] outline-none"
                      placeholder={runtimeStatus?.proxyPasswordSet ? '已保存，不填则沿用' : '代理密码'}
                    />
                  </label>
                  <label className="rounded-[12px] border border-[#eeeeee] bg-[#fafafa] px-3 py-2">
                    <span className="block text-[11px] font-semibold text-[#999]">搜索接口</span>
                    <input
                      value={runtimeForm.apiBaseUrl}
                      onChange={(event) => updateRuntimeField('apiBaseUrl', event.target.value)}
                      className="mt-1 w-full bg-transparent text-[14px] font-bold text-[#333] outline-none"
                    />
                  </label>
                  <label className="rounded-[12px] border border-[#eeeeee] bg-[#fafafa] px-3 py-2">
                    <span className="block text-[11px] font-semibold text-[#999]">Chrome 账号</span>
                    <input
                      value={runtimeForm.chromeProfile}
                      onChange={(event) => updateRuntimeField('chromeProfile', event.target.value)}
                      className="mt-1 w-full bg-transparent text-[14px] font-bold text-[#333] outline-none"
                      placeholder="Profile 35"
                    />
                  </label>
                  <label className="rounded-[12px] border border-[#eeeeee] bg-[#fafafa] px-3 py-2">
                    <span className="block text-[11px] font-semibold text-[#999]">搜索链路</span>
                    <input
                      value="Spider_XHS API"
                      readOnly
                      className="mt-1 w-full bg-transparent text-[14px] font-bold text-[#333] outline-none"
                    />
                  </label>
                  <label className="rounded-[12px] border border-[#eeeeee] bg-[#fafafa] px-3 py-2">
                    <span className="block text-[11px] font-semibold text-[#999]">超时时间</span>
                    <input
                      type="number"
                      min={30}
                      max={1800}
                      value={runtimeForm.workerTimeoutSeconds}
                      onChange={(event) => updateRuntimeField('workerTimeoutSeconds', Math.max(30, Math.min(1800, Number(event.target.value || 900))))}
                      className="mt-1 w-full bg-transparent text-[14px] font-bold text-[#333] outline-none"
                    />
                  </label>
                </div>

                <div className="mt-4 rounded-[14px] border border-[#f1f1f1] bg-[#fafafa] p-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="text-[13px] font-bold text-[#333]">扫码账号登录</div>
                      <div className="mt-1 text-[12px] font-medium text-[#888]">
                        点开前会先保存代理；独立 Chrome 由后台套代理，登录后会自动变成采集账号。
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="flex items-center gap-2 rounded-full border border-[#eeeeee] bg-white px-3 py-1 text-[12px] font-semibold text-[#555]">
                        账号
                        <input
                          type="number"
                          min={1}
                          max={50}
                          value={loginAccountIndex}
                          onChange={(event) => setLoginAccountIndex(Math.max(1, Math.min(50, Number(event.target.value || 1))))}
                          className="w-12 bg-transparent text-center font-bold outline-none"
                        />
                      </label>
                      <button
                        type="button"
                        onClick={() => void openLoginBrowser()}
                        disabled={openingLogin || runtimeSaving}
                        className="inline-flex items-center gap-1.5 rounded-full bg-[#ff2442] px-3 py-1 text-[12px] font-bold text-white transition hover:bg-[#f0183a] disabled:opacity-60"
                      >
                        {openingLogin ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <QrCode className="h-3.5 w-3.5" />}
                        打开扫码
                      </button>
                      <button
                        type="button"
                        onClick={() => void loadReal(projectId)}
                        className="rounded-full border border-[#eeeeee] bg-white px-3 py-1 text-[12px] font-bold text-[#555] transition hover:border-[#dddddd]"
                      >
                        刷新账号
                      </button>
                    </div>
                  </div>
                </div>
                {runtimeStatus?.message && (
                  <div className={cn('mt-3 text-[12px] font-semibold', runtimeStatus.success === false ? 'text-[#ff2442]' : 'text-[#16a34a]')}>
                    {runtimeStatus.message}
                  </div>
                )}
              </div>
            )}

            <div className="mt-4 grid gap-3 lg:grid-cols-[minmax(280px,1.4fr)_minmax(280px,1fr)_auto]">
              <textarea
                value={harvestKeywords}
                onChange={(event) => setHarvestKeywords(event.target.value)}
                className="min-h-[104px] rounded-[12px] border border-[#eeeeee] bg-white px-3 py-2.5 text-[13px] leading-6 text-[#333] outline-none transition placeholder:text-[#aaa] focus:border-[#ffccd4] focus:shadow-[0_0_0_3px_rgba(255,36,66,0.08)]"
                placeholder="每行一个赛道关键词，例如：小红书旅游小团"
              />

              <div className="grid gap-2 sm:grid-cols-2">
                <label className="rounded-[12px] border border-[#eeeeee] bg-white px-3 py-2">
                  <span className="block text-[11px] font-semibold text-[#999]">单词条数量</span>
                  <input
                    type="number"
                    min={10}
                    max={100}
                    value={harvestLimit}
                    onChange={(event) => setHarvestLimit(Math.max(10, Math.min(100, Number(event.target.value || 80))))}
                    className="mt-1 w-full bg-transparent text-[14px] font-bold text-[#333] outline-none"
                  />
                </label>
                <label className="rounded-[12px] border border-[#eeeeee] bg-white px-3 py-2">
                  <span className="block text-[11px] font-semibold text-[#999]">排序</span>
                  <select
                    value={harvestSort}
                    onChange={(event) => setHarvestSort(Number(event.target.value))}
                    className="mt-1 w-full bg-transparent text-[14px] font-bold text-[#333] outline-none"
                  >
                    <option value={2}>最多点赞</option>
                    <option value={3}>最多评论</option>
                    <option value={4}>最多收藏</option>
                    <option value={0}>综合排序</option>
                    <option value={1}>最新发布</option>
                  </select>
                </label>
                <label className="rounded-[12px] border border-[#eeeeee] bg-white px-3 py-2">
                  <span className="block text-[11px] font-semibold text-[#999]">时间范围</span>
                  <select
                    value={harvestTime}
                    onChange={(event) => setHarvestTime(Number(event.target.value))}
                    className="mt-1 w-full bg-transparent text-[14px] font-bold text-[#333] outline-none"
                  >
                    <option value={0}>不限</option>
                    <option value={1}>一天内</option>
                    <option value={2}>一周内</option>
                    <option value={3}>半年内</option>
                  </select>
                </label>
                <label className="flex items-center gap-2 rounded-[12px] border border-[#eeeeee] bg-white px-3 py-2 text-[13px] font-bold text-[#333]">
                  <input
                    type="checkbox"
                    checked={harvestDetail}
                    onChange={(event) => setHarvestDetail(event.target.checked)}
                    className="h-4 w-4 accent-[#ff2442]"
                  />
                  补正文/图片/热评
                </label>
              </div>

              <button
                onClick={() => void runHarvest()}
                disabled={harvesting || !projectId}
                className="inline-flex min-h-[104px] min-w-[128px] items-center justify-center gap-2 rounded-[14px] bg-[#ff2442] px-5 text-[14px] font-bold text-white transition hover:bg-[#f0183a] disabled:cursor-not-allowed disabled:bg-[#f5a1ad]"
              >
                {harvesting ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
                {harvesting ? '搜索中' : '找爆款'}
              </button>
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 text-[12px] font-bold text-[#777]">
                <SlidersHorizontal className="h-3.5 w-3.5" />
                采集账号
              </span>
              {harvestAccounts.length ? harvestAccounts.map((account: any) => (
                <button
                  key={account.key}
                  type="button"
                  onClick={() => toggleHarvestAccount(account.key)}
                  className={cn(
                    'rounded-full border px-3 py-1 text-[12px] font-semibold transition',
                    selectedAccountKeys.includes(account.key)
                      ? 'border-[#ffccd4] bg-white text-[#ff2442]'
                      : 'border-[#eeeeee] bg-white text-[#777] hover:border-[#dddddd]'
                  )}
                  title={account.cookie_preview || account.key}
                >
                  {account.name || account.key}
                  {account.proxy_configured ? ' · 代理' : ''}
                  {Number(account.cookie_name_count || 0) < 6 ? ' · 待扫码' : ''}
                </button>
              )) : (
                <span className="rounded-full border border-[#eeeeee] bg-white px-3 py-1 text-[12px] font-semibold text-[#777]">当前默认登录态</span>
              )}
              {harvestWarning ? (
                <span className="text-[12px] font-medium text-[#b7791f]">{harvestWarning}</span>
              ) : null}
            </div>
          </section>

          {activeProject && (
            <div className="mb-4 flex flex-wrap items-center gap-2 text-[12px] font-medium text-[#777]">
              <span className="rounded-full bg-[#f7f7f7] px-3 py-1 text-[#333]">当前项目：{activeProject.name || '未命名项目'}</span>
              <span className="rounded-full bg-[#f7f7f7] px-3 py-1">对标 {activeProject.stats?.reference_count || 0}</span>
              <span className="rounded-full bg-[#f7f7f7] px-3 py-1">热点 {activeProject.stats?.hotspot_count || 0}</span>
            </div>
          )}
          {error && (
            <div className="mb-4 rounded-xl bg-[#fff1f3] px-4 py-3 text-sm font-medium text-[#ff2442]">
              {error}
            </div>
          )}

          <div className="grid grid-cols-[repeat(auto-fill,minmax(210px,1fr))] items-start gap-x-4 gap-y-5">
            {visibleNotes.map((note) => (
              <button
                type="button"
                key={note.id}
                onClick={() => openNote(note)}
                className="group w-full overflow-hidden rounded-[12px] bg-white text-left transition hover:-translate-y-0.5"
              >
                <div className="relative overflow-hidden rounded-[12px] bg-[#f7f7f7]">
	                  <img
	                    src={note.image}
	                    alt={note.title}
		                    className="w-full object-cover transition duration-300 group-hover:scale-[1.018]"
		                    loading="lazy"
		                    decoding="async"
		                    onError={(event) => handleImageFallback(event, NOTE_PLACEHOLDER)}
		                  />
                  {note.images.length > 1 && (
                    <div className="absolute right-2 top-2 flex h-7 items-center gap-1 rounded-full bg-black/35 px-2 text-[11px] font-semibold text-white backdrop-blur">
                      <Images className="h-3.5 w-3.5" />
                      {note.images.length}
                    </div>
                  )}
                </div>
                <div className="px-0.5 pb-1 pt-2.5">
                  <h3 className="line-clamp-2 text-[14px] font-semibold leading-[1.45] text-[#333]">{note.title}</h3>
                  <div className="mt-2.5 flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-1.5">
		                      <img src={note.avatar} alt={note.author} className="h-5 w-5 shrink-0 rounded-full object-cover" loading="lazy" decoding="async" onError={(event) => handleImageFallback(event, buildBrandAvatar(note.author || '热'))} />
                      <span className="truncate text-[12px] font-medium text-[#666]">{note.author}</span>
                    </div>
                    <span className="inline-flex shrink-0 items-center gap-1 text-[#666]">
                      <Heart className="h-4 w-4" strokeWidth={1.8} />
                      <span className="text-[12px] font-medium">{formatCount(note.likes)}</span>
                    </span>
                  </div>
                </div>
              </button>
            ))}
          </div>

          {!visibleNotes.length && (
            <div className="mx-auto mt-24 flex max-w-[360px] flex-col items-center text-center">
              <div className="flex h-16 w-16 items-center justify-center rounded-full bg-[#f7f7f7] text-[#bbb]">
                <Search className="h-7 w-7" />
              </div>
              <div className="mt-4 text-[15px] font-semibold text-[#333]">暂时没有相关笔记</div>
              <div className="mt-2 text-[13px] leading-6 text-[#999]">换个关键词或频道看看，也可以刷新当前项目的对标素材。</div>
            </div>
          )}
        </div>
        </div>

      <AnimatePresence>
        {activeNote && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/20 px-7 py-6"
            onClick={() => setActiveNote(null)}
          >
            <motion.div
              onClick={(event) => event.stopPropagation()}
              initial={{ opacity: 0, scale: 0.98, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.98, y: 12 }}
              transition={{ duration: 0.18, ease: 'easeOut' }}
              className="relative flex h-[calc(100vh-48px)] w-[88vw] max-w-[1060px] min-w-[880px] overflow-hidden rounded-[16px] bg-white shadow-[0_20px_60px_rgba(0,0,0,0.18)]"
            >
              <button
                onClick={() => setActiveNote(null)}
                className="absolute right-4 top-4 z-10 flex h-9 w-9 items-center justify-center rounded-full bg-black/35 text-white transition hover:bg-black/50 lg:-right-12 lg:top-0"
                title="关闭"
              >
                <X className="h-5 w-5" />
              </button>

              <div className="relative flex min-w-0 flex-[0.56] bg-[#080808] p-0">
                <div className="flex h-full w-full gap-0">
                  {activeImages.length > 1 && (
                    <div className="hidden w-[58px] shrink-0 flex-col gap-2 overflow-y-auto bg-black/15 px-2 py-4 lg:flex custom-scrollbar">
                      {activeImages.map((image: string, index: number) => (
                        <button
                          key={`${image}-${index}`}
                          onClick={() => showImage(index, index > activeImageIndex ? 1 : -1)}
                          className={cn(
                            'aspect-[3/4] overflow-hidden rounded-md border bg-black/30 transition',
                            index === activeImageIndex ? 'border-white opacity-100' : 'border-white/10 opacity-55 hover:opacity-90'
                          )}
	                        >
		                          <img
		                            src={image}
		                            alt={`${activeNote.title}-${index + 1}`}
		                            className="h-full w-full object-cover"
		                            loading={Math.abs(index - activeImageIndex) <= 2 ? 'eager' : 'lazy'}
		                            decoding="async"
		                            onError={(event) => handleImageFallback(event, NOTE_PLACEHOLDER)}
		                          />
	                        </button>
	                      ))}
                    </div>
                  )}
                  <motion.div
                    className={cn(
                      'relative flex min-w-0 flex-1 items-center justify-center overflow-hidden select-none outline-none',
                      activeImages.length > 1 ? 'cursor-grab active:cursor-grabbing' : ''
                    )}
                    tabIndex={activeImages.length > 1 ? 0 : -1}
                    onPointerDown={handlePointerDown}
                    onPointerMove={handlePointerMove}
                    onPointerUp={handlePointerUp}
                    onPointerCancel={handlePointerCancel}
                    onWheel={handleImageWheel}
                    onKeyDown={handleImageKeyDown}
                    whileTap={activeImages.length > 1 ? { scale: 0.995 } : undefined}
                    style={{ touchAction: 'pan-y', WebkitUserSelect: 'none' }}
                  >
                    <AnimatePresence initial={false} mode="popLayout" custom={imageDirection}>
		                      <motion.img
		                        key={`${activeImage}-${activeImageIndex}`}
		                        src={activeImage}
		                        alt={activeNote.title}
                        custom={imageDirection}
                        initial={{ opacity: 0, x: imageDirection >= 0 ? 42 : -42, scale: 0.985 }}
                        animate={{ opacity: 1, x: dragOffset, scale: isImageDragging ? 0.992 : 1 }}
                        exit={{ opacity: 0, x: imageDirection >= 0 ? -42 : 42, scale: 0.985 }}
	                        transition={isImageDragging ? { duration: 0 } : { type: 'spring', stiffness: 360, damping: 34, mass: 0.86 }}
	                        className="absolute max-h-full max-w-full object-contain"
		                        draggable={false}
		                        loading="eager"
		                        decoding="async"
		                        onError={(event) => handleImageFallback(event, NOTE_PLACEHOLDER)}
		                      />
                    </AnimatePresence>
                  </motion.div>
                </div>
                {activeImages.length > 1 && (
                  <div className="absolute bottom-4 left-1/2 -translate-x-1/2 rounded-full bg-black/45 px-3 py-1 text-[12px] font-semibold text-white">
                    {activeImageIndex + 1}/{activeImages.length}
                  </div>
                )}
              </div>

              <div className="flex min-w-0 flex-[0.44] flex-col bg-white">
                <div className="flex h-[72px] items-center justify-between border-b border-[#f3f3f3] px-6">
                  <div className="flex min-w-0 items-center gap-2">
                    <button onClick={() => setActiveNote(null)} className="flex h-8 w-8 items-center justify-center rounded-full text-[#333] transition hover:bg-[#f6f6f6] lg:hidden">
                      <ChevronLeft className="h-6 w-6" strokeWidth={1.8} />
                    </button>
	                    <img src={activeNote.avatar} alt={activeNote.author} className="h-10 w-10 rounded-full border border-[#f1f1f1] object-cover" loading="eager" decoding="async" onError={(event) => handleImageFallback(event, buildBrandAvatar(activeNote.author || '热'))} />
                    <div className="min-w-0">
                      <div className="truncate text-[14px] font-semibold text-[#333]">{activeNote.author}</div>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-3">
                    {activeNote.sourceUrl && (
                      <a
                        href={activeNote.sourceUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-full bg-[#ff2442] px-4 py-2 text-[14px] font-semibold text-white transition hover:bg-[#f0183a]"
                        title="打开小红书原笔记"
                      >
                        <ExternalLink className="h-4 w-4" />
                        原笔记
                      </a>
                    )}
                    <button className="flex h-8 w-8 items-center justify-center rounded-full transition hover:bg-[#f6f6f6]" title="更多">
                      <MoreHorizontal className="h-5 w-5 text-[#333]" />
                    </button>
                  </div>
                  </div>

                <div className="flex-1 overflow-y-auto custom-scrollbar">
                  <div className="px-6 py-5">
                    <div className="text-[16px] font-semibold leading-[1.45] text-[#333]">{activeNote.title}</div>
                    <div className="mt-3 space-y-2.5 text-[14px] leading-[1.72] text-[#333]">
                      {activeBodyParagraphs.length ? activeBodyParagraphs.map((paragraph, index) => (
                        <p key={`${activeNote.id}-paragraph-${index}`} className="break-words">
                          {paragraph}
                        </p>
                      )) : activeTags.length ? null : <p className="text-[#999]">暂无正文内容</p>}
                    </div>

                    {activeTags.length > 0 && (
                      <div className="mt-4 flex flex-wrap gap-x-2 gap-y-1.5">
                        {activeTags.map((tag: string) => (
                          <button
                            key={tag}
                            type="button"
                            className="max-w-full truncate text-[14px] font-medium leading-6 text-[#13306d] transition hover:text-[#ff2442]"
                            title={`#${tag}`}
                          >
                            #{tag}
                          </button>
                        ))}
                      </div>
                    )}

                    <div className="mt-4 flex items-center justify-between text-[12px] font-medium text-[#999]">
                      <span>
                      {normalizeNoteTime(activeNote.publishedAt)} · {activeNote.location || '未知'}
                      </span>
                      {activeNote.sourceUrl ? (
                        <a
                          href={activeNote.sourceUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex max-w-[220px] items-center gap-1 truncate rounded-full bg-[#f7f7f7] px-2.5 py-1 text-[#666] transition hover:bg-[#fff1f3] hover:text-[#ff2442]"
                          title={activeNote.sourceUrl}
                        >
                          <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                          <span className="truncate">小红书链接</span>
                        </a>
                      ) : (
                        <MoreHorizontal className="h-4 w-4" />
                      )}
                    </div>

                    <div className="mb-6 mt-5 h-px w-full bg-[#f1f1f1]"></div>
                    <div className="mb-6 flex items-center justify-center gap-2 text-[#bbb]">
                      <div className="h-px flex-1 bg-[#f3f3f3]" />
                      <span className="text-[13px] font-medium">共 {formatCount(activeNote.comments || detailComments.length)} 条评论</span>
                      <div className="h-px flex-1 bg-[#f3f3f3]" />
                    </div>
                    <div className="space-y-6 pb-4">
                      {detailComments.map((comment: any) => (
                        <div key={comment.id} className="flex gap-3">
	                          <img src={comment.avatar} alt={comment.name} className="h-9 w-9 shrink-0 rounded-full object-cover" loading="lazy" decoding="async" onError={(event) => handleImageFallback(event, buildBrandAvatar(comment.name || '评'))} />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 text-[12px] text-[#999]">
                              <span className="font-medium text-[#666]">{comment.name}</span>
                              <span>{normalizeCommentTime(comment.time) || ''}</span>
                            </div>
                            <div className="mt-1.5 text-[14px] leading-7 text-[#333]">{comment.content}</div>
                            <div className="mt-1 flex items-center gap-3 text-[12px] font-medium text-[#999]">
                              <span>赞 {formatCount(comment.likeCount || 0)}</span>
                              {comment.subCommentCount > 0 && <span>回复 {formatCount(comment.subCommentCount)}</span>}
                            </div>
                          </div>
                        </div>
                      ))}
                      {!detailComments.length && <div className="text-[13px] text-[#999]">暂无真实热评。</div>}
                    </div>
                  </div>
                </div>

                <div className="border-t border-[#f1f1f1] bg-white px-5 py-3">
                  <div className="flex items-center justify-between gap-4">
                  <div className="flex h-10 min-w-[154px] flex-1 items-center rounded-full bg-[#f5f5f5] px-4 text-[13px] font-medium text-[#999]">
                      说点什么...
                  </div>
                  <div className="flex items-center gap-4 text-[#333]">
                    <div className="flex items-center gap-1">
                      <Heart className="h-[22px] w-[22px]" />
                      <span className="text-[13px] font-medium">{formatCount(activeNote.likes || 0)}</span>
                    </div>
                    <div className="flex items-center gap-1">
                      <Bookmark className="h-[22px] w-[22px]" />
                      <span className="text-[13px] font-medium">{formatCount(activeNote.collects || 0)}</span>
                    </div>
                    <div className="flex items-center gap-1">
                      <MessageCircle className="h-[22px] w-[22px]" />
                      <span className="text-[13px] font-medium">{formatCount(activeNote.comments || detailComments.length)}</span>
                    </div>
                  </div>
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
