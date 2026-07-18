import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Bookmark,
  CheckCircle2,
  Copy,
  ExternalLink,
  Eye,
  FileText,
  Flame,
  Hash,
  Heart,
  ImageIcon,
  Layers,
  Lightbulb,
  LoaderCircle,
  MessageCircle,
  MoveRight,
  PenTool,
  Plus,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Star,
  Target,
  Users,
  Wand2,
  X,
} from 'lucide-react';
import { cn } from '../lib/utils';
import {
  createContentProject,
  fetchContentProjectWorkspace,
  fetchContentStudioBootstrap,
  generateContentBrief,
  generateContentDrafts
} from '../data/contentStudio.js';
import { normalizeApiErrorMessage, toAssetUrl, toXhsImageProxyUrl } from '../data/http.js';
import { buildBrandAvatar } from '../lib/brand';

const toTextLines = (value: string) => {
  return value.split(/\n|,|，|、/).map((item) => item.trim()).filter(Boolean);
};

const uniqText = (items: string[]) => Array.from(new Set(items.map((item) => item.trim()).filter(Boolean)));

const emptyProjectForm = {
  name: '新内容项目',
  track: '小红书图文',
  target_audience: '内容运营团队',
  goal: '提升点击与收藏'
};

const defaultStrategyForm = {
  searchKeywords: '小红书旅游小团\n云南旅游避坑\n云南纯玩团',
  audience: '准备做小红书获客的内容运营团队',
  painPoint: '不知道该找什么对标，也不知道一篇笔记为什么值得点开和收藏',
  scene: '要在发布前快速判断选题、封面、标题和正文是不是同一件事',
  clickPromise: '用 3 分钟把对标拆成能直接生成草稿的创作简报',
  coverHook: '别再直接让 AI 写正文，先把对标拆明白',
  structure: '痛点开场 / 对标证据 / 步骤清单 / 低门槛行动',
  ctaStyle: '收藏',
  evidenceStyle: '经验',
  mustAvoidText: '空泛种草、照搬对标、标题党、无封面承诺'
};

const inputClass =
  'w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-[13px] font-semibold text-slate-800 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-500/10 placeholder:text-slate-400';

const textareaClass =
  'w-full resize-none rounded-lg border border-slate-200 bg-white px-3 py-2 text-[13px] font-semibold leading-5 text-slate-800 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-500/10 placeholder:text-slate-400';

const getPayload = (response: any) => response?.data || response || {};

const asArray = (value: any) => (Array.isArray(value) ? value : []);

const asList = (value: any) => {
  if (Array.isArray(value)) return value;
  if (!value) return [];
  if (typeof value === 'string') {
    const text = value.trim();
    if (!text) return [];
    try {
      const parsed = JSON.parse(text);
      if (Array.isArray(parsed)) return parsed;
    } catch {
      return toTextLines(text);
    }
    return toTextLines(text);
  }
  if (Array.isArray(value.items)) return value.items;
  if (Array.isArray(value.results)) return value.results;
  return [];
};

const normalizeTopics = (value: any) => {
  if (Array.isArray(value)) return uniqText(value.map((item) => String(item || '')));
  return toTextLines(String(value || '').replace(/#/g, '\n'));
};

const normalizeWorkspace = (data: any = {}) => ({
  ...data,
  references: asList(data.references),
  analyses: asList(data.analyses),
  personas: asList(data.personas),
  briefs: asList(data.briefs),
  drafts: asList(data.drafts),
  playbooks: asList(data.playbooks),
  dispatches: asList(data.dispatches),
  cover_analyses: asList(data.cover_analyses),
});

const formatMetricCount = (value: any) => {
  const count = Number(value || 0);
  if (!Number.isFinite(count)) return '0';
  if (count >= 10000) return `${(count / 10000).toFixed(count >= 100000 ? 0 : 1)}w`;
  if (count >= 1000) return `${(count / 1000).toFixed(count >= 10000 ? 0 : 1)}k`;
  return String(count);
};

const snippet = (value: any, limit = 92) => {
  const text = String(value || '').replace(/\s+/g, ' ').trim();
  if (!text) return '';
  return text.length > limit ? `${text.slice(0, limit)}...` : text;
};

const getEngagement = (item: any) => {
  const engagement = item?.engagement || {};
  const likes = Number(engagement.liked_count || engagement.likedCount || item?.liked_count || item?.like_count || 0);
  const collects = Number(engagement.collected_count || engagement.collectedCount || item?.collected_count || item?.collect_count || 0);
  const comments = Number(engagement.comment_count || engagement.commentCount || item?.comment_count || 0);
  return {
    likes: Number.isFinite(likes) ? likes : 0,
    collects: Number.isFinite(collects) ? collects : 0,
    comments: Number.isFinite(comments) ? comments : 0,
  };
};

const referenceAvatar = (item: any) =>
  toXhsImageProxyUrl(toAssetUrl(item?.author_avatar_url || item?.source_meta?.author_avatar_url)) ||
  buildBrandAvatar(item?.author_name || '对标');

const referenceImages = (item: any) => {
  const urls = [item?.cover_image_url, ...asList(item?.image_urls)]
    .map((url) => toXhsImageProxyUrl(toAssetUrl(url)))
    .filter(Boolean);
  return Array.from(new Set(urls));
};

const getReferenceTags = (item: any) => {
  const tags: string[] = [];
  const addTag = (raw: any) => {
    const tag = String(raw || '').replace(/^#+/, '').trim();
    if (tag && !tags.includes(tag)) tags.push(tag);
  };

  asList(item?.tags).forEach(addTag);
  asList(item?.topic_tags).forEach(addTag);
  asList(item?.source_meta?.tags).forEach(addTag);
  String(item?.body_text || item?.source_meta?.body_text || '')
    .match(/#[^\s#，。,.!！？；;:：]+/g)
    ?.forEach(addTag);
  return tags.slice(0, 8);
};

const referenceComments = (item: any) => {
  return asList(item?.comment_preview || item?.source_meta?.comment_preview)
    .slice(0, 4)
    .map((comment: any, index: number) => ({
      id: comment.id || `${item?.id || 'reference'}-${index}`,
      name: comment.user_name || comment.nickname || '热评用户',
      avatar:
        toXhsImageProxyUrl(toAssetUrl(comment.user_avatar_url || comment.avatar_url)) ||
        buildBrandAvatar(comment.user_name || comment.nickname || '评'),
      content: String(comment.content || '').trim(),
      likeCount: Number(comment.like_count || 0),
    }))
    .filter((comment: any) => comment.content);
};

const referenceSourceUrl = (item: any) => {
  const url = String(item?.source_url || item?.sourceUrl || item?.raw_payload?.source_url || item?.source_meta?.source_url || '').trim();
  return /^https?:\/\//i.test(url) ? url : '';
};

const referenceScore = (item: any) => {
  const metrics = getEngagement(item);
  return metrics.likes + metrics.collects * 1.6 + metrics.comments * 2.2;
};

const referenceHasKeyword = (item: any, keywords: string[]) => {
  if (!keywords.length) return false;
  const haystack = [
    item?.title,
    item?.body_text,
    item?.author_name,
    ...getReferenceTags(item),
  ].join(' ').toLowerCase();
  return keywords.some((keyword) => haystack.includes(keyword.toLowerCase()));
};

const getReferenceReason = (item: any, keywords: string[]) => {
  const metrics = getEngagement(item);
  const reasons = [];
  if (metrics.collects >= metrics.likes * 0.35 && metrics.collects > 0) reasons.push('收藏强');
  if (metrics.comments > 0) reasons.push('评论有需求');
  if (referenceHasKeyword(item, keywords)) reasons.push('命中搜索词');
  if (referenceImages(item).length) reasons.push('封面可拆');
  return reasons.length ? reasons : ['可做结构参考'];
};

const inferTitleHook = (title: string) => {
  if (!title) return '标题缺失，优先补搜索词和明确结果';
  if (/\d/.test(title)) return '用数字降低理解成本';
  if (/[?？]/.test(title)) return '用问题触发好奇';
  if (/避坑|别|不要|后悔|真相|建议|教程|清单|攻略/.test(title)) return '直接承诺痛点解决';
  return '标题有主题，需要补更明确的点击承诺';
};

const inferCommentDemand = (comments: any[]) => {
  if (!comments.length) return '暂无热评，先从标题、收藏和正文结构判断需求';
  const first = comments[0]?.content || '';
  if (/怎么买|价格|多少|链接|地址|求|哪里|怎么/.test(first)) return '评论里有明确行动问题';
  if (/收藏|有用|学到|谢谢|需要/.test(first)) return '评论反馈偏实用收藏';
  return '评论可提炼用户原话和二级选题';
};

const pickExistingIds = (ids: number[], items: any[]) => {
  const available = new Set(items.map((item: any) => Number(item.id)).filter(Boolean));
  return ids.filter((id) => available.has(Number(id)));
};

const pickExistingId = (id: number | null, items: any[]) => {
  if (!id) return null;
  return items.some((item: any) => Number(item.id) === Number(id)) ? id : null;
};

export default function SmartEditor() {
  const [projects, setProjects] = useState<any[]>([]);
  const [activeProjectId, setActiveProjectId] = useState<number | null>(null);
  const [workspace, setWorkspace] = useState<any>({
    project: null,
    references: [],
    analyses: [],
    personas: [],
    briefs: [],
    drafts: [],
    playbooks: [],
    dispatches: [],
    dispatch_summary: {},
    cover_analyses: []
  });
  const [loadingBootstrap, setLoadingBootstrap] = useState(true);
  const [loadingWorkspace, setLoadingWorkspace] = useState(false);
  const [creatingProject, setCreatingProject] = useState(false);
  const [generatingBrief, setGeneratingBrief] = useState(false);
  const [generatingDrafts, setGeneratingDrafts] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [projectForm, setProjectForm] = useState(emptyProjectForm);
  const [strategyForm, setStrategyForm] = useState(defaultStrategyForm);
  const [referenceFilter, setReferenceFilter] = useState('recommended');
  const [selectedReferenceIds, setSelectedReferenceIds] = useState<number[]>([]);
  const [selectedPersonaId, setSelectedPersonaId] = useState<number | null>(null);
  const [selectedBriefId, setSelectedBriefId] = useState<number | null>(null);
  const [selectedDraftId, setSelectedDraftId] = useState<number | null>(null);
  const [projectDrawerOpen, setProjectDrawerOpen] = useState(false);
  const [briefForm, setBriefForm] = useState({
    name: '',
    topic: '',
    goal: '',
    audience: '',
    contentType: '清单',
    tone: '',
    innovationStrategy: '',
    ctaStyle: '收藏',
    evidenceStyle: '经验',
    lengthTarget: 300,
    mustIncludeText: '',
    mustAvoidText: ''
  });
  const [draftForm, setDraftForm] = useState({
    variantCount: 3,
    wordLimit: 300,
    strictMode: true
  });
  const workspaceRequestRef = useRef(0);

  const activeProject = useMemo(() => {
    return projects.find((item) => Number(item.id) === Number(activeProjectId)) || workspace.project;
  }, [projects, activeProjectId, workspace.project]);

  const activeBrief = useMemo(() => {
    const briefs = asArray(workspace.briefs);
    return briefs.find((item: any) => Number(item.id) === Number(selectedBriefId)) || briefs[0] || null;
  }, [workspace.briefs, selectedBriefId]);

  const selectedDraft = useMemo(() => {
    const drafts = asArray(workspace.drafts);
    return drafts.find((item: any) => Number(item.id) === Number(selectedDraftId)) || drafts[0] || null;
  }, [workspace.drafts, selectedDraftId]);

  const strategyKeywords = useMemo(() => toTextLines(strategyForm.searchKeywords), [strategyForm.searchKeywords]);

  const rankedReferences = useMemo(() => {
    return [...asArray(workspace.references)].sort((a: any, b: any) => referenceScore(b) - referenceScore(a));
  }, [workspace.references]);

  const autoReferenceIds = useMemo(() => {
    return rankedReferences.slice(0, 3).map((item: any) => Number(item.id)).filter(Boolean);
  }, [rankedReferences]);

  const visibleReferences = useMemo(() => {
    const references = rankedReferences;
    if (referenceFilter === 'selected') {
      return references.filter((item: any) => selectedReferenceIds.includes(Number(item.id)));
    }
    if (referenceFilter === 'keyword') {
      return references.filter((item: any) => referenceHasKeyword(item, strategyKeywords));
    }
    if (referenceFilter === 'comment') {
      return references.filter((item: any) => getEngagement(item).comments > 0 || referenceComments(item).length > 0);
    }
    if (referenceFilter === 'collect') {
      return references.filter((item: any) => getEngagement(item).collects > 0);
    }
    return references.slice(0, 12);
  }, [rankedReferences, referenceFilter, selectedReferenceIds, strategyKeywords]);

  const activeReference = useMemo(() => {
    const references = asArray(workspace.references);
    return references.find((item: any) => selectedReferenceIds.includes(Number(item.id))) || visibleReferences[0] || references[0] || null;
  }, [workspace.references, selectedReferenceIds, visibleReferences]);

  const activeReferenceImages = useMemo(() => referenceImages(activeReference), [activeReference]);
  const activeReferenceComments = useMemo(() => referenceComments(activeReference), [activeReference]);
  const activeReferenceEngagement = useMemo(() => getEngagement(activeReference), [activeReference]);
  const activeReferenceSourceUrl = useMemo(() => referenceSourceUrl(activeReference), [activeReference]);
  const activeReferenceTags = useMemo(() => getReferenceTags(activeReference), [activeReference]);

  const strategyReadyItems = useMemo(() => [
    { label: '搜索词', ready: strategyKeywords.length > 0 },
    { label: '人群', ready: Boolean(strategyForm.audience.trim()) },
    { label: '痛点', ready: Boolean(strategyForm.painPoint.trim()) },
    { label: '点击承诺', ready: Boolean(strategyForm.clickPromise.trim()) },
    { label: '对标', ready: selectedReferenceIds.length > 0 || autoReferenceIds.length > 0 },
  ], [autoReferenceIds.length, selectedReferenceIds.length, strategyForm.audience, strategyForm.clickPromise, strategyForm.painPoint, strategyKeywords.length]);

  const readyCount = strategyReadyItems.filter((item) => item.ready).length;

  const promiseChecks = useMemo(() => {
    const primaryKeyword = strategyKeywords[0] || '';
    const draftTitle = String(selectedDraft?.title || '');
    const draftBody = String(selectedDraft?.body_text || '');
    const opening = draftBody.slice(0, 120);
    const topics = normalizeTopics(selectedDraft?.topics);
    return [
      {
        label: '主搜索词',
        ready: Boolean(primaryKeyword),
        detail: primaryKeyword || '先确定要抢的搜索入口',
      },
      {
        label: '标题覆盖',
        ready: Boolean(primaryKeyword && draftTitle.includes(primaryKeyword)),
        detail: draftTitle ? (primaryKeyword && draftTitle.includes(primaryKeyword) ? '标题已覆盖主词' : '标题未覆盖主词') : '生成后检查标题',
      },
      {
        label: '封面承诺',
        ready: Boolean(strategyForm.coverHook.trim()),
        detail: strategyForm.coverHook.trim() || '补一句首图第一眼文案',
      },
      {
        label: '正文兑现',
        ready: Boolean(opening && (strategyForm.clickPromise ? draftBody.includes(strategyForm.clickPromise.slice(0, 8)) : draftBody.length > 160)),
        detail: draftBody ? '检查开头是否兑现点击承诺' : '生成后检查正文开头',
      },
      {
        label: '收藏理由',
        ready: /收藏|清单|步骤|避坑|模板|方法|攻略/.test(draftBody),
        detail: draftBody ? '正文需给出可收藏的清单/步骤/模板' : '生成后检查收藏价值',
      },
      {
        label: '话题闭环',
        ready: Boolean(primaryKeyword && topics.some((topic) => topic.includes(primaryKeyword.replace(/^小红书/, '')) || primaryKeyword.includes(topic))),
        detail: topics.length ? topics.slice(0, 3).join(' / ') : '生成后检查话题',
      },
    ];
  }, [selectedDraft, strategyForm.clickPromise, strategyForm.coverHook, strategyKeywords]);

  const promiseReadyCount = promiseChecks.filter((item) => item.ready).length;

  const draftReadiness = useMemo(() => {
    const bodyText = String(selectedDraft?.body_text || '');
    const hasCta = /收藏|评论|私信|关注|留言|领取|咨询/.test(bodyText);
    const topics = normalizeTopics(selectedDraft?.topics);
    return [
      { label: '标题', ready: Boolean(selectedDraft?.title) },
      { label: '正文', ready: bodyText.length >= 120 },
      { label: '话题', ready: Boolean(topics.length) },
      { label: '封面', ready: Boolean(selectedDraft?.cover_image_url) },
      { label: '行动', ready: hasCta },
    ];
  }, [selectedDraft]);

  const references = asArray(workspace.references);
  const briefs = asArray(workspace.briefs);
  const drafts = asArray(workspace.drafts);
  const personas = asArray(workspace.personas);
  const dispatches = asArray(workspace.dispatches);

  const loadWorkspace = async (projectId?: number, preferred?: { referenceIds?: number[]; briefId?: number | null; draftId?: number | null }) => {
    const targetId = projectId ?? activeProjectId;
    if (!targetId) {
      setWorkspace({
        project: null,
        references: [],
        analyses: [],
        personas: [],
        briefs: [],
        drafts: [],
        playbooks: [],
        dispatches: [],
        dispatch_summary: {},
        cover_analyses: []
      });
      return;
    }
    const requestId = workspaceRequestRef.current + 1;
    workspaceRequestRef.current = requestId;
    setLoadingWorkspace(true);
    try {
      const response = await fetchContentProjectWorkspace(targetId);
      if (requestId !== workspaceRequestRef.current) return;
      const data = normalizeWorkspace(getPayload(response));
      const nextPersonas = data.personas;
      const nextBriefs = data.briefs;
      const nextDrafts = data.drafts;
      setWorkspace(data);
      setSelectedReferenceIds((prev) => {
        const intended = preferred?.referenceIds ?? prev;
        return pickExistingIds(intended, data.references);
      });
      setSelectedPersonaId((prev) => pickExistingId(prev, nextPersonas) || nextPersonas[0]?.id || null);
      setSelectedBriefId((prev) => pickExistingId(preferred?.briefId || prev, nextBriefs) || nextBriefs[0]?.id || null);
      setSelectedDraftId((prev) => pickExistingId(preferred?.draftId || prev, nextDrafts) || nextDrafts[0]?.id || null);
    } catch (caught) {
      if (requestId !== workspaceRequestRef.current) return;
      setError(normalizeApiErrorMessage(caught, '项目工作台加载失败'));
    } finally {
      if (requestId === workspaceRequestRef.current) setLoadingWorkspace(false);
    }
  };

  const loadBootstrap = async () => {
    setLoadingBootstrap(true);
    setError('');
    try {
      const response = await fetchContentStudioBootstrap();
      const data = getPayload(response);
      const nextProjects = asList(data.projects);
      setProjects(nextProjects);
      const firstProject = nextProjects.length ? nextProjects[0] : null;
      const firstId = firstProject ? Number(firstProject.id) : null;
      setActiveProjectId((prev) => prev || firstId);
    } catch (caught) {
      setError(normalizeApiErrorMessage(caught, '内容工作台加载失败'));
    } finally {
      setLoadingBootstrap(false);
    }
  };

  useEffect(() => {
    loadBootstrap();
  }, []);

  useEffect(() => {
    if (activeProjectId) {
      loadWorkspace(activeProjectId);
    }
  }, [activeProjectId]);

  const handleCreateProject = async () => {
    setCreatingProject(true);
    setError('');
    setNotice('');
    try {
      const response = await createContentProject({
        name: projectForm.name.trim() || '新内容项目',
        platform: 'xiaohongshu',
        track: projectForm.track.trim() || undefined,
        target_audience: projectForm.target_audience.trim() || undefined,
        goal: projectForm.goal.trim() || undefined,
        brand_config: {},
        strategy_config: {}
      });
      const project = getPayload(response);
      setNotice('内容项目已创建');
      await loadBootstrap();
      setActiveProjectId(Number(project.id));
      setProjectDrawerOpen(false);
    } catch (caught) {
      setError(normalizeApiErrorMessage(caught, '新建项目失败'));
    } finally {
      setCreatingProject(false);
    }
  };

  const handleApplyStrategy = () => {
    setError('');
    const keywords = toTextLines(strategyForm.searchKeywords);
    const primaryKeyword = keywords[0] || activeProject?.track || '小红书笔记';
    const referenceIds = selectedReferenceIds.length ? selectedReferenceIds : autoReferenceIds;

    setSelectedReferenceIds(referenceIds);
    setBriefForm((prev) => ({
      ...prev,
      name: prev.name || `${primaryKeyword}创作简报`,
      topic: prev.topic || primaryKeyword,
      goal: strategyForm.clickPromise || activeProject?.goal || prev.goal,
      audience: strategyForm.audience || activeProject?.target_audience || prev.audience,
      ctaStyle: strategyForm.ctaStyle || prev.ctaStyle,
      evidenceStyle: strategyForm.evidenceStyle || prev.evidenceStyle,
      innovationStrategy:
        prev.innovationStrategy ||
        [
          `搜索词：${keywords.join(' / ') || primaryKeyword}`,
          `用户痛点：${strategyForm.painPoint}`,
          `使用场景：${strategyForm.scene}`,
          `封面钩子：${strategyForm.coverHook}`,
          `内容结构：${strategyForm.structure}`,
        ].filter(Boolean).join('\n'),
      mustIncludeText: prev.mustIncludeText || keywords.join('\n'),
      mustAvoidText: prev.mustAvoidText || strategyForm.mustAvoidText,
    }));
    setNotice(referenceIds.length ? `已套用策略，并选中 ${referenceIds.length} 篇对标` : '已套用策略，请补充对标素材');
  };

  const handleGenerateBrief = async () => {
    setError('');
    setNotice('');
    if (!activeProjectId) {
      setNotice('请先选择内容项目');
      return;
    }
    const referenceIds = selectedReferenceIds.length ? selectedReferenceIds : autoReferenceIds;

    setSelectedReferenceIds(referenceIds);
    setGeneratingBrief(true);
    try {
      const keywords = toTextLines(strategyForm.searchKeywords);
      const primaryKeyword = keywords[0] || activeProject?.track || '小红书笔记';
      const response = await generateContentBrief({
        project_id: activeProjectId,
        reference_ids: referenceIds,
        persona_id: selectedPersonaId || undefined,
        name: briefForm.name.trim() || `${primaryKeyword}创作简报`,
        topic: briefForm.topic.trim() || primaryKeyword,
        goal: briefForm.goal.trim() || strategyForm.clickPromise || activeProject?.goal || undefined,
        audience: briefForm.audience.trim() || strategyForm.audience || activeProject?.target_audience || undefined,
        content_type: briefForm.contentType,
        tone: briefForm.tone.trim() || undefined,
        innovation_strategy:
          briefForm.innovationStrategy.trim() ||
          [
            `搜索词：${keywords.join(' / ') || primaryKeyword}`,
            `用户痛点：${strategyForm.painPoint}`,
            `使用场景：${strategyForm.scene}`,
            `点击承诺：${strategyForm.clickPromise}`,
            `封面钩子：${strategyForm.coverHook}`,
            `内容结构：${strategyForm.structure}`,
          ].filter(Boolean).join('\n'),
        must_include: uniqText([...keywords, ...toTextLines(briefForm.mustIncludeText)]),
        must_avoid: toTextLines(briefForm.mustAvoidText || strategyForm.mustAvoidText),
        cta_style: briefForm.ctaStyle || strategyForm.ctaStyle,
        evidence_style: briefForm.evidenceStyle || strategyForm.evidenceStyle,
        length_target: Number(briefForm.lengthTarget || 300)
      });
      const brief = getPayload(response);
      setNotice(referenceIds.length ? '对标简报已生成' : '策略版简报已生成，建议后续补对标增强');
      setSelectedBriefId(Number(brief.id));
      await loadWorkspace(activeProjectId, { referenceIds, briefId: Number(brief.id) || null });
    } catch (caught) {
      setNotice('');
      setError(normalizeApiErrorMessage(caught, '生成简报失败'));
    } finally {
      setGeneratingBrief(false);
    }
  };

  const handleGenerateDrafts = async () => {
    setError('');
    setNotice('');
    if (!activeProjectId || !selectedBriefId) {
      setNotice('请先生成或选择一份简报');
      return;
    }
    setGeneratingDrafts(true);
    try {
      const response = await generateContentDrafts({
        project_id: activeProjectId,
        creative_brief_id: selectedBriefId,
        persona_id: selectedPersonaId || undefined,
        variant_count: Number(draftForm.variantCount || 3),
        word_limit: Number(draftForm.wordLimit || 300),
        strict_mode: Boolean(draftForm.strictMode)
      });
      const payload = getPayload(response);
      const generatedDrafts = asArray(payload.drafts || payload.items || payload.results);
      const preferredDraftId = Number(generatedDrafts[0]?.id || payload.id || 0) || null;
      setNotice('草稿已生成');
      await loadWorkspace(activeProjectId, {
        referenceIds: selectedReferenceIds,
        briefId: selectedBriefId,
        draftId: preferredDraftId,
      });
    } catch (caught) {
      setNotice('');
      setError(normalizeApiErrorMessage(caught, '生成草稿失败'));
    } finally {
      setGeneratingDrafts(false);
    }
  };

  const toggleReferenceSelection = (referenceId: number) => {
    setSelectedReferenceIds((prev) =>
      prev.includes(referenceId) ? prev.filter((id) => id !== referenceId) : [...prev, referenceId]
    );
  };

  const copyDraftToClipboard = async () => {
    if (!selectedDraft) return;
    const topics = normalizeTopics(selectedDraft.topics);
    const text = [selectedDraft.title, selectedDraft.body_text, topics.map((topic: string) => `#${topic}`).join(' ')].filter(Boolean).join('\n\n');
    try {
      await navigator.clipboard.writeText(text);
      setError('');
      setNotice('草稿内容已复制');
    } catch {
      setError('');
      setNotice('当前浏览器不允许复制，请手动选择正文');
    }
  };

  const referenceFilters = [
    { id: 'recommended', label: '推荐对标', count: Math.min(rankedReferences.length, 12) },
    { id: 'selected', label: '已选', count: selectedReferenceIds.length },
    { id: 'keyword', label: '命中搜索词', count: rankedReferences.filter((item: any) => referenceHasKeyword(item, strategyKeywords)).length },
    { id: 'comment', label: '评论有需求', count: rankedReferences.filter((item: any) => getEngagement(item).comments > 0 || referenceComments(item).length > 0).length },
    { id: 'collect', label: '收藏强', count: rankedReferences.filter((item: any) => getEngagement(item).collects > 0).length },
  ];

  const selectedDraftTopics = normalizeTopics(selectedDraft?.topics);

  const nextAction = (() => {
    if (!activeProjectId) {
      return { label: '新建内容项目', hint: '先建立一个赛道空间', action: () => setProjectDrawerOpen(true), href: '' };
    }
    if (readyCount < 4) {
      return { label: '补齐笔记策略', hint: '至少确认搜索词、人群、痛点和点击承诺', action: undefined, href: '' };
    }
    if (!selectedBriefId) {
      return {
        label: references.length ? '生成对标简报' : '生成策略版简报',
        hint: references.length ? '会使用已选或推荐对标增强结构' : '没有对标也可以先生成，后续再增强',
        action: handleGenerateBrief,
        href: '',
      };
    }
    if (!selectedDraft) {
      return { label: '生成草稿版本', hint: '建议一次生成 2-3 版做取舍', action: handleGenerateDrafts, href: '' };
    }
    return { label: '去发布页准备', hint: '带着草稿进入账号和发布流程', action: undefined, href: `/publish?draft_id=${selectedDraft.id}` };
  })();

  return (
    <div className="flex h-full min-h-0 flex-col bg-slate-50">
      <div className="flex shrink-0 flex-col gap-3 border-b border-slate-200 bg-white px-4 py-3 lg:px-5">
        {(notice || error) && (
          <div className={cn(
            'flex items-center gap-2 rounded-lg border px-3 py-2 text-[13px] font-bold',
            error ? 'border-rose-200 bg-rose-50 text-rose-700' : 'border-blue-200 bg-blue-50 text-blue-700'
          )}>
            {error ? <AlertCircle className="h-4 w-4" /> : <CheckCircle2 className="h-4 w-4" />}
            <span>{error || notice}</span>
          </div>
        )}

        <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-md border border-blue-100 bg-blue-50 px-2 py-1 text-[11px] font-black text-blue-700">
                <PenTool className="h-3.5 w-3.5" />
                智能创作工作台
              </span>
              <span className="text-xs font-semibold text-slate-400">
                策略 {readyCount}/5 · 对标 {references.length} · 简报 {briefs.length} · 草稿 {drafts.length}
              </span>
            </div>
            <div className="mt-1 flex flex-wrap items-baseline gap-2">
              <h1 className="truncate text-xl font-black text-slate-900">{activeProject?.name || '内容项目'}</h1>
              <span className="text-sm font-semibold text-slate-500">{activeProject?.track || '小红书图文'}</span>
            </div>
          </div>

          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <div className="flex min-w-[240px] items-center gap-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
              <div className="min-w-0">
                <div className="text-[11px] font-black text-slate-500">下一步</div>
                <div className="truncate text-xs font-semibold text-slate-500">{nextAction.hint}</div>
              </div>
              {nextAction.href ? (
                <a href={nextAction.href} className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg bg-blue-600 px-2.5 text-xs font-black text-white hover:bg-blue-700">
                  {nextAction.label}
                  <MoveRight className="h-3.5 w-3.5" />
                </a>
              ) : (
                <button
                  onClick={nextAction.action}
                  disabled={!nextAction.action}
                  className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg bg-blue-600 px-2.5 text-xs font-black text-white hover:bg-blue-700 disabled:bg-slate-300"
                >
                  {nextAction.label}
                  <MoveRight className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
            <select
              value={activeProjectId || ''}
              onChange={(event) => setActiveProjectId(Number(event.target.value) || null)}
              className="h-9 min-w-[180px] rounded-lg border border-slate-200 bg-white px-3 text-[13px] font-bold text-slate-700 outline-none focus:border-blue-500"
            >
              {projects.map((project) => (
                <option key={project.id} value={project.id}>{project.name}</option>
              ))}
            </select>
            <button
              onClick={() => setProjectDrawerOpen(true)}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-[13px] font-bold text-slate-700 transition hover:bg-slate-50"
            >
              <Plus className="h-4 w-4" />
              新建
            </button>
            <button
              onClick={() => loadWorkspace(activeProjectId || undefined)}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-[13px] font-bold text-slate-700 transition hover:bg-slate-50"
            >
              <RefreshCw className={cn('h-4 w-4', loadingWorkspace && 'animate-spin')} />
              刷新
            </button>
          </div>
        </div>
      </div>

      <main className="grid min-h-0 flex-1 gap-4 overflow-auto p-4 custom-scrollbar xl:grid-cols-[340px_minmax(420px,1fr)_360px] xl:overflow-hidden">
        <section className="flex min-h-0 flex-col rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="shrink-0 border-b border-slate-200 px-4 py-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="text-sm font-black text-slate-900">1. 笔记策略</div>
                <div className="mt-0.5 text-xs font-semibold text-slate-500">先定搜索入口、点击理由和交付目标</div>
              </div>
              <div className="rounded-lg bg-slate-100 px-2 py-1 text-xs font-black text-slate-600">{readyCount}/5</div>
            </div>
          </div>

          <div className="min-h-0 flex-1 space-y-4 overflow-auto p-4 custom-scrollbar">
            <div className="grid grid-cols-5 gap-1.5">
              {strategyReadyItems.map((item) => (
                <div
                  key={item.label}
                  className={cn(
                    'flex h-14 flex-col items-center justify-center rounded-lg border text-[10px] font-black',
                    item.ready ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-slate-200 bg-slate-50 text-slate-400'
                  )}
                >
                  <CheckCircle2 className="mb-1 h-3.5 w-3.5" />
                  {item.label}
                </div>
              ))}
            </div>

            <label className="block space-y-1.5">
              <span className="flex items-center gap-1.5 text-xs font-black text-slate-600">
                <Search className="h-3.5 w-3.5" />
                搜索词
              </span>
              <textarea
                value={strategyForm.searchKeywords}
                onChange={(event) => setStrategyForm((prev) => ({ ...prev, searchKeywords: event.target.value }))}
                className={cn(textareaClass, 'h-20')}
                placeholder="一行一个关键词"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="flex items-center gap-1.5 text-xs font-black text-slate-600">
                <Users className="h-3.5 w-3.5" />
                目标人群
              </span>
              <input
                value={strategyForm.audience}
                onChange={(event) => setStrategyForm((prev) => ({ ...prev, audience: event.target.value }))}
                className={inputClass}
              />
            </label>

            <label className="block space-y-1.5">
              <span className="flex items-center gap-1.5 text-xs font-black text-slate-600">
                <Target className="h-3.5 w-3.5" />
                用户痛点
              </span>
              <textarea
                value={strategyForm.painPoint}
                onChange={(event) => setStrategyForm((prev) => ({ ...prev, painPoint: event.target.value }))}
                className={cn(textareaClass, 'h-20')}
              />
            </label>

            <label className="block space-y-1.5">
              <span className="flex items-center gap-1.5 text-xs font-black text-slate-600">
                <Lightbulb className="h-3.5 w-3.5" />
                点击承诺
              </span>
              <textarea
                value={strategyForm.clickPromise}
                onChange={(event) => setStrategyForm((prev) => ({ ...prev, clickPromise: event.target.value }))}
                className={cn(textareaClass, 'h-16')}
              />
            </label>

            <label className="block space-y-1.5">
              <span className="flex items-center gap-1.5 text-xs font-black text-slate-600">
                <ImageIcon className="h-3.5 w-3.5" />
                封面钩子
              </span>
              <input
                value={strategyForm.coverHook}
                onChange={(event) => setStrategyForm((prev) => ({ ...prev, coverHook: event.target.value }))}
                className={inputClass}
              />
            </label>

            <label className="block space-y-1.5">
              <span className="flex items-center gap-1.5 text-xs font-black text-slate-600">
                <Layers className="h-3.5 w-3.5" />
                内容结构
              </span>
              <textarea
                value={strategyForm.structure}
                onChange={(event) => setStrategyForm((prev) => ({ ...prev, structure: event.target.value }))}
                className={cn(textareaClass, 'h-16')}
              />
            </label>

            <div className="grid grid-cols-2 gap-3">
              <label className="block space-y-1.5">
                <span className="text-xs font-black text-slate-600">行动口径</span>
                <select
                  value={strategyForm.ctaStyle}
                  onChange={(event) => setStrategyForm((prev) => ({ ...prev, ctaStyle: event.target.value }))}
                  className={inputClass}
                >
                  <option value="收藏">收藏</option>
                  <option value="评论">评论</option>
                  <option value="私信">私信</option>
                  <option value="关注">关注</option>
                </select>
              </label>
              <label className="block space-y-1.5">
                <span className="text-xs font-black text-slate-600">证据类型</span>
                <select
                  value={strategyForm.evidenceStyle}
                  onChange={(event) => setStrategyForm((prev) => ({ ...prev, evidenceStyle: event.target.value }))}
                  className={inputClass}
                >
                  <option value="经验">经验</option>
                  <option value="数据">数据</option>
                  <option value="案例">案例</option>
                  <option value="清单">清单</option>
                </select>
              </label>
            </div>

            <label className="block space-y-1.5">
              <span className="text-xs font-black text-slate-600">不要出现</span>
              <textarea
                value={strategyForm.mustAvoidText}
                onChange={(event) => setStrategyForm((prev) => ({ ...prev, mustAvoidText: event.target.value }))}
                className={cn(textareaClass, 'h-16')}
              />
            </label>

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <div className="mb-2 flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-xs font-black text-slate-600">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  承诺一致性
                </span>
                <span className="text-xs font-black text-slate-500">{promiseReadyCount}/{promiseChecks.length}</span>
              </div>
              <div className="space-y-2">
                {promiseChecks.map((check) => (
                  <div key={check.label} className="flex items-start gap-2">
                    <CheckCircle2 className={cn('mt-0.5 h-3.5 w-3.5 shrink-0', check.ready ? 'text-emerald-500' : 'text-amber-500')} />
                    <div className="min-w-0">
                      <div className="text-[11px] font-black text-slate-700">{check.label}</div>
                      <div className="truncate text-[11px] font-semibold text-slate-500">{check.detail}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="shrink-0 border-t border-slate-200 p-4">
            <button
              onClick={handleApplyStrategy}
              className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 text-sm font-black text-white transition hover:bg-slate-800"
            >
              <Wand2 className="h-4 w-4" />
              套用到简报
            </button>
          </div>
        </section>

        <section className="flex min-h-0 flex-col rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="shrink-0 border-b border-slate-200 px-4 py-3">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div>
                <div className="text-sm font-black text-slate-900">2. 对标研究</div>
                <div className="mt-0.5 text-xs font-semibold text-slate-500">筛选值得拆的笔记，再看标题、封面、评论需求</div>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {referenceFilters.map((filter) => (
                  <button
                    key={filter.id}
                    onClick={() => setReferenceFilter(filter.id)}
                    className={cn(
                      'inline-flex h-8 items-center gap-1 rounded-lg border px-2.5 text-[11px] font-black transition',
                      referenceFilter === filter.id
                        ? 'border-blue-500 bg-blue-50 text-blue-700'
                        : 'border-slate-200 bg-white text-slate-500 hover:bg-slate-50'
                    )}
                  >
                    <SlidersHorizontal className="h-3 w-3" />
                    {filter.label} {filter.count}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="grid min-h-0 flex-1 lg:grid-cols-[minmax(260px,0.85fr)_minmax(280px,1fr)]">
            <div className="min-h-0 border-b border-slate-200 lg:border-b-0 lg:border-r">
              <div className="flex items-center justify-between border-b border-slate-100 px-4 py-2">
                <span className="text-xs font-black text-slate-500">{selectedReferenceIds.length} 已选</span>
                <button
                  onClick={() => setSelectedReferenceIds(autoReferenceIds)}
                  className="text-xs font-black text-blue-600 hover:text-blue-700"
                >
                  选推荐 3 篇
                </button>
              </div>
              <div className="min-h-0 max-h-[520px] space-y-2 overflow-auto p-3 custom-scrollbar xl:max-h-none">
                {visibleReferences.map((item: any) => {
                  const selected = selectedReferenceIds.includes(Number(item.id));
                  const metrics = getEngagement(item);
                  const images = referenceImages(item);
                  const reasons = getReferenceReason(item, strategyKeywords);
                  const roleBadges = [
                    metrics.comments > 0 ? '评论需求' : '',
                    metrics.collects > 0 ? '收藏价值' : '',
                    referenceHasKeyword(item, strategyKeywords) ? '关键词' : '',
                    images.length ? '封面' : '',
                  ].filter(Boolean).slice(0, 3);
                  return (
                    <button
                      key={item.id}
                      onClick={() => toggleReferenceSelection(Number(item.id))}
                      className={cn(
                        'group w-full rounded-xl border p-2.5 text-left transition',
                        selected ? 'border-blue-400 bg-blue-50 shadow-sm' : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'
                      )}
                    >
                      <div className="flex gap-3">
                        <div className="h-20 w-16 shrink-0 overflow-hidden rounded-lg bg-slate-100">
                          {images[0] ? (
                            <img src={images[0]} alt={item.title || '对标封面'} className="h-full w-full object-cover transition duration-500 group-hover:scale-105" />
                          ) : (
                            <div className="flex h-full w-full items-center justify-center text-slate-400">
                              <BookOpen className="h-5 w-5" />
                            </div>
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="line-clamp-2 text-[13px] font-black leading-5 text-slate-900">{item.title || '未命名对标'}</div>
                          <div className="mt-1 flex items-center gap-1.5 text-[11px] font-semibold text-slate-500">
                            <img src={referenceAvatar(item)} alt={item.author_name || '作者'} className="h-4 w-4 rounded-full object-cover" />
                            <span className="truncate">{item.author_name || '未知作者'}</span>
                          </div>
                          <div className="mt-2 flex flex-wrap gap-1">
                            {[...reasons.slice(0, 1), ...roleBadges].slice(0, 3).map((reason) => (
                              <span key={reason} className="rounded-md bg-white px-1.5 py-0.5 text-[10px] font-black text-slate-500 ring-1 ring-slate-200">
                                {reason}
                              </span>
                            ))}
                          </div>
                          <div className="mt-2 flex gap-3 text-[11px] font-bold text-slate-400">
                            <span className="inline-flex items-center gap-1"><Heart className="h-3 w-3" />{formatMetricCount(metrics.likes)}</span>
                            <span className="inline-flex items-center gap-1"><Bookmark className="h-3 w-3" />{formatMetricCount(metrics.collects)}</span>
                            <span className="inline-flex items-center gap-1"><MessageCircle className="h-3 w-3" />{formatMetricCount(metrics.comments)}</span>
                          </div>
                        </div>
                      </div>
                    </button>
                  );
                })}

                {!visibleReferences.length && !loadingWorkspace && (
                  <div className="flex min-h-[220px] flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50 p-6 text-center">
                    <Search className="h-8 w-8 text-slate-300" />
                    <div className="mt-2 text-sm font-black text-slate-600">当前筛选没有对标</div>
                    <div className="mt-1 text-xs font-semibold text-slate-400">先去对标图库导入素材，或切回推荐对标</div>
                    <a
                      href={`/library${activeProjectId ? `?project_id=${activeProjectId}` : ''}`}
                      className="mt-4 inline-flex h-9 items-center gap-1.5 rounded-lg bg-slate-900 px-3 text-xs font-black text-white transition hover:bg-slate-800"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      去对标图库
                    </a>
                  </div>
                )}
              </div>
            </div>

            <div className="min-h-0 overflow-auto p-4 custom-scrollbar">
              {activeReference ? (
                <div className="space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="line-clamp-2 text-base font-black leading-6 text-slate-900">{activeReference.title || '未命名对标'}</div>
                      <div className="mt-1 flex items-center gap-2 text-xs font-semibold text-slate-500">
                        <img src={referenceAvatar(activeReference)} alt={activeReference.author_name || '作者'} className="h-5 w-5 rounded-full object-cover" />
                        <span>{activeReference.author_name || '未知作者'}</span>
                      </div>
                    </div>
                    {activeReferenceSourceUrl && (
                      <a
                        href={activeReferenceSourceUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-xs font-black text-slate-600 transition hover:bg-slate-50"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        原笔记
                      </a>
                    )}
                  </div>

                  <div className="grid gap-3 sm:grid-cols-[170px_1fr]">
                    <div className="overflow-hidden rounded-xl bg-slate-100">
                      {activeReferenceImages[0] ? (
                        <img src={activeReferenceImages[0]} alt={activeReference.title || '对标封面'} className="aspect-[3/4] w-full object-cover" />
                      ) : (
                        <div className="flex aspect-[3/4] items-center justify-center text-sm font-bold text-slate-400">暂无封面</div>
                      )}
                    </div>
                    <div className="space-y-3">
                      <div className="grid grid-cols-3 gap-2">
                        <MetricBox icon={Heart} label="点赞" value={formatMetricCount(activeReferenceEngagement.likes)} tone="rose" />
                        <MetricBox icon={Star} label="收藏" value={formatMetricCount(activeReferenceEngagement.collects)} tone="amber" />
                        <MetricBox icon={MessageCircle} label="评论" value={formatMetricCount(activeReferenceEngagement.comments)} tone="blue" />
                      </div>
                      <InsightRow icon={Flame} label="标题钩子" value={inferTitleHook(activeReference.title || '')} />
                      <InsightRow icon={ImageIcon} label="封面承诺" value={activeReferenceImages.length ? strategyForm.coverHook || '封面能承接标题承诺' : '缺少封面素材，生成前要补封面方向'} />
                      <InsightRow icon={MessageCircle} label="评论需求" value={inferCommentDemand(activeReferenceComments)} />
                    </div>
                  </div>

                  {activeReferenceImages.length > 1 && (
                    <div className="grid grid-cols-6 gap-2">
                      {activeReferenceImages.slice(1, 7).map((image: string, index: number) => (
                        <img key={`${image}-${index}`} src={image} alt="对标图片" className="aspect-square rounded-lg bg-slate-100 object-cover" />
                      ))}
                    </div>
                  )}

                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                    <div className="mb-2 flex items-center gap-1.5 text-xs font-black text-slate-500">
                      <FileText className="h-3.5 w-3.5" />
                      正文摘要
                    </div>
                    <p className="text-[13px] font-semibold leading-6 text-slate-700">
                      {snippet(activeReference.body_text || activeReference.fetch_error || '暂无正文', 220)}
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {activeReferenceTags.map((tag) => (
                      <span key={tag} className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2 py-1 text-xs font-black text-slate-600">
                        <Hash className="h-3 w-3" />
                        {tag}
                      </span>
                    ))}
                    {!activeReferenceTags.length && <span className="text-xs font-semibold text-slate-400">暂无标签</span>}
                  </div>

                  <div className="rounded-xl border border-slate-200 bg-white">
                    <div className="border-b border-slate-100 px-3 py-2 text-xs font-black text-slate-500">真实热评</div>
                    <div className="space-y-3 p-3">
                      {activeReferenceComments.map((comment: any) => (
                        <div key={comment.id} className="flex gap-2">
                          <img src={comment.avatar} alt={comment.name} className="h-7 w-7 shrink-0 rounded-full object-cover" />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 text-[11px] text-slate-400">
                              <span className="font-black text-slate-700">{comment.name}</span>
                              <span>赞 {formatMetricCount(comment.likeCount)}</span>
                            </div>
                            <div className="mt-1 text-xs font-semibold leading-5 text-slate-700">{comment.content}</div>
                          </div>
                        </div>
                      ))}
                      {!activeReferenceComments.length && <div className="text-xs font-semibold text-slate-400">暂无真实热评</div>}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="flex min-h-[360px] flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50 p-6 text-center">
                  <BookOpen className="h-9 w-9 text-slate-300" />
                  <div className="mt-2 text-sm font-black text-slate-600">还没有可拆解的对标</div>
                  <div className="mt-1 text-xs font-semibold text-slate-400">导入后这里会展示封面、标题、评论和收藏信号</div>
                  <a
                    href={`/library${activeProjectId ? `?project_id=${activeProjectId}` : ''}`}
                    className="mt-4 inline-flex h-9 items-center gap-1.5 rounded-lg bg-slate-900 px-3 text-xs font-black text-white transition hover:bg-slate-800"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    去对标图库
                  </a>
                </div>
              )}
            </div>
          </div>
        </section>

        <aside className="flex min-h-0 flex-col gap-4 overflow-auto custom-scrollbar xl:overflow-hidden">
          <section className="flex min-h-[340px] flex-col rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="shrink-0 border-b border-slate-200 px-4 py-3">
              <div className="text-sm font-black text-slate-900">3. 生成交付</div>
              <div className="mt-0.5 text-xs font-semibold text-slate-500">简报先约束方向，草稿再做版本</div>
            </div>
            <div className="min-h-0 flex-1 space-y-4 overflow-auto p-4 custom-scrollbar">
              <div className="rounded-xl border border-blue-100 bg-blue-50 p-3">
                <div className="mb-2 flex items-center gap-1.5 text-xs font-black text-blue-700">
                  <Sparkles className="h-3.5 w-3.5" />
                  本次生成依据
                </div>
                <div className="space-y-1 text-xs font-semibold leading-5 text-blue-900">
                  <div>搜索词：{strategyKeywords.slice(0, 3).join(' / ') || '未填写'}</div>
                  <div>人群：{strategyForm.audience || '未填写'}</div>
                  <div>对标：{selectedReferenceIds.length || autoReferenceIds.length} 篇{references.length ? '' : '，当前按策略先生成'}</div>
                  <div>体检：{promiseReadyCount}/{promiseChecks.length} 项通过</div>
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-black text-slate-600">人设</span>
                  <span className="text-xs font-semibold text-slate-400">{personas.length} 个</span>
                </div>
                <div className="space-y-2">
                  {personas.slice(0, 3).map((persona: any) => (
                    <button
                      key={persona.id}
                      onClick={() => setSelectedPersonaId(Number(persona.id))}
                      className={cn(
                        'w-full rounded-xl border px-3 py-2.5 text-left transition',
                        Number(persona.id) === Number(selectedPersonaId) ? 'border-blue-400 bg-blue-50' : 'border-slate-200 bg-white hover:bg-slate-50'
                      )}
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="truncate text-[13px] font-black text-slate-800">{persona.name || '未命名人设'}</div>
                          <div className="mt-0.5 truncate text-xs font-semibold text-slate-500">{persona.tone || '待补充语气'}</div>
                        </div>
                        <Users className="h-4 w-4 text-slate-400" />
                      </div>
                    </button>
                  ))}
                  {!personas.length && <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-3 text-xs font-semibold text-slate-400">暂无人设，可先用策略和对标生成简报</div>}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <label className="block space-y-1.5">
                  <span className="text-xs font-black text-slate-600">简报字数</span>
                  <input
                    type="number"
                    min={120}
                    max={1200}
                    value={briefForm.lengthTarget}
                    onChange={(event) => setBriefForm((prev) => ({ ...prev, lengthTarget: Number(event.target.value) || 300 }))}
                    className={inputClass}
                  />
                </label>
                <label className="block space-y-1.5">
                  <span className="text-xs font-black text-slate-600">草稿版本</span>
                  <input
                    type="number"
                    min={1}
                    max={6}
                    value={draftForm.variantCount}
                    onChange={(event) => setDraftForm((prev) => ({ ...prev, variantCount: Number(event.target.value) || 3 }))}
                    className={inputClass}
                  />
                </label>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <label className="block space-y-1.5">
                  <span className="text-xs font-black text-slate-600">草稿字数</span>
                  <input
                    type="number"
                    min={120}
                    max={1200}
                    value={draftForm.wordLimit}
                    onChange={(event) => setDraftForm((prev) => ({ ...prev, wordLimit: Number(event.target.value) || 300 }))}
                    className={inputClass}
                  />
                </label>
                <label className="flex items-end">
                  <button
                    type="button"
                    onClick={() => setDraftForm((prev) => ({ ...prev, strictMode: !prev.strictMode }))}
                    className={cn(
                      'h-10 w-full rounded-lg border px-3 text-xs font-black transition',
                      draftForm.strictMode ? 'border-blue-500 bg-blue-50 text-blue-700' : 'border-slate-200 bg-white text-slate-500'
                    )}
                  >
                    严格按简报
                  </button>
                </label>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <button
                  onClick={handleGenerateBrief}
                  disabled={generatingBrief || !activeProjectId || readyCount < 4}
                  className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 text-sm font-black text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-300"
                >
                  {generatingBrief ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <FileText className="h-4 w-4" />}
                  {selectedReferenceIds.length || autoReferenceIds.length ? '生成简报' : '策略版简报'}
                </button>
                <button
                  onClick={handleGenerateDrafts}
                  disabled={generatingDrafts || !selectedBriefId}
                  className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 text-sm font-black text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-300"
                >
                  {generatingDrafts ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                  生成草稿
                </button>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-black text-slate-600">最近简报</span>
                  <span className="text-xs font-semibold text-slate-400">{briefs.length} 条</span>
                </div>
                {briefs.slice(0, 3).map((brief: any) => (
                  <button
                    key={brief.id}
                    onClick={() => setSelectedBriefId(Number(brief.id))}
                    className={cn(
                      'w-full rounded-xl border px-3 py-2.5 text-left transition',
                      Number(brief.id) === Number(selectedBriefId) ? 'border-blue-400 bg-blue-50' : 'border-slate-200 bg-white hover:bg-slate-50'
                    )}
                  >
                    <div className="truncate text-[13px] font-black text-slate-800">{brief.name || '未命名简报'}</div>
                    <div className="mt-0.5 truncate text-xs font-semibold text-slate-500">{brief.brief?.topic || brief.topic || '未填写主题'}</div>
                  </button>
                ))}
                {!briefs.length && <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-3 text-xs font-semibold text-slate-400">还没有简报</div>}
              </div>
            </div>
          </section>

          <section className="flex min-h-0 flex-1 flex-col rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="shrink-0 border-b border-slate-200 px-4 py-3">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-sm font-black text-slate-900">草稿与预览</div>
                  <div className="mt-0.5 text-xs font-semibold text-slate-500">检查标题、封面、话题和行动</div>
                </div>
                <button
                  onClick={copyDraftToClipboard}
                  disabled={!selectedDraft}
                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-xs font-black text-slate-600 transition hover:bg-slate-50 disabled:opacity-40"
                >
                  <Copy className="h-3.5 w-3.5" />
                  复制
                </button>
                {selectedDraft && (
                  <a
                    href={`/publish?draft_id=${selectedDraft.id}`}
                    className="inline-flex h-8 items-center gap-1 rounded-lg bg-blue-600 px-2.5 text-xs font-black text-white transition hover:bg-blue-700"
                  >
                    去发布
                    <MoveRight className="h-3.5 w-3.5" />
                  </a>
                )}
              </div>
            </div>
            <div className="min-h-0 flex-1 overflow-auto p-4 custom-scrollbar">
              {selectedDraft ? (
                <div className="space-y-4">
                  <div className="space-y-2">
                    {drafts.slice(0, 4).map((draft: any) => (
                      <button
                        key={draft.id}
                        onClick={() => setSelectedDraftId(Number(draft.id))}
                        className={cn(
                          'w-full rounded-xl border p-3 text-left transition',
                          Number(draft.id) === Number(selectedDraftId) ? 'border-blue-400 bg-blue-50' : 'border-slate-200 bg-white hover:bg-slate-50'
                        )}
                      >
                        <div className="truncate text-[13px] font-black text-slate-800">{draft.title || '未命名草稿'}</div>
                        <div className="mt-1 line-clamp-2 text-xs font-semibold leading-5 text-slate-500">{draft.body_text || '暂无正文'}</div>
                      </button>
                    ))}
                  </div>

                  <div className="rounded-[22px] border border-slate-200 bg-slate-950 p-2 shadow-inner">
                    <div className="overflow-hidden rounded-[16px] bg-white">
                      {selectedDraft.cover_image_url ? (
                        <img src={toXhsImageProxyUrl(selectedDraft.cover_image_url)} alt={selectedDraft.title || '草稿封面'} className="aspect-[3/4] w-full object-cover" />
                      ) : (
                        <div className="flex aspect-[3/4] items-center justify-center bg-slate-100 text-sm font-black text-slate-400">
                          <ImageIcon className="mr-2 h-4 w-4" />
                          待生成封面
                        </div>
                      )}
                      <div className="space-y-3 p-4">
                        <h3 className="text-base font-black leading-6 text-slate-900">{selectedDraft.title || '未命名草稿'}</h3>
                        <p className="whitespace-pre-line text-[13px] font-semibold leading-6 text-slate-700">{snippet(selectedDraft.body_text, 360) || '暂无正文'}</p>
                        <div className="flex flex-wrap gap-1.5">
                          {selectedDraftTopics.slice(0, 8).map((topic: string) => (
                            <span key={topic} className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] font-black text-slate-600">#{topic}</span>
                          ))}
                          {!selectedDraftTopics.length && <span className="text-xs font-semibold text-slate-400">暂无话题</span>}
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-5 gap-1.5">
                    {draftReadiness.map((item) => (
                      <div
                        key={item.label}
                        className={cn(
                          'flex h-12 flex-col items-center justify-center rounded-lg border text-[10px] font-black',
                          item.ready ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-amber-200 bg-amber-50 text-amber-700'
                        )}
                      >
                        <CheckCircle2 className="mb-1 h-3.5 w-3.5" />
                        {item.label}
                      </div>
                    ))}
                  </div>

                  <div className="rounded-xl border border-slate-200 bg-white p-3">
                    <div className="mb-2 flex items-center justify-between">
                      <span className="flex items-center gap-1.5 text-xs font-black text-slate-600">
                        <ShieldCheck className="h-3.5 w-3.5" />
                        发布前体检
                      </span>
                      <span className="text-xs font-black text-slate-500">{promiseReadyCount}/{promiseChecks.length}</span>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      {promiseChecks.map((check) => (
                        <div key={check.label} className={cn('rounded-lg border px-2 py-1.5', check.ready ? 'border-emerald-200 bg-emerald-50' : 'border-amber-200 bg-amber-50')}>
                          <div className={cn('text-[11px] font-black', check.ready ? 'text-emerald-700' : 'text-amber-700')}>{check.label}</div>
                          <div className="mt-0.5 line-clamp-2 text-[11px] font-semibold text-slate-600">{check.detail}</div>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                    <div className="mb-2 flex items-center gap-1.5 text-xs font-black text-slate-500">
                      <Eye className="h-3.5 w-3.5" />
                      发布状态
                    </div>
                    <div className="text-[13px] font-black text-slate-800">{selectedDraft.dispatch_status || selectedDraft.status || 'draft'}</div>
                    <div className="mt-1 text-xs font-semibold text-slate-500">{selectedDraft.dispatch_account_name || '尚未指派账号'}</div>
                  </div>
                </div>
              ) : (
                <div className="flex min-h-[300px] flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50 p-6 text-center">
                  <Sparkles className="h-9 w-9 text-slate-300" />
                  <div className="mt-2 text-sm font-black text-slate-600">还没有草稿</div>
                  <div className="mt-1 text-xs font-semibold text-slate-400">先生成简报，再生成 2-3 个版本做取舍</div>
                </div>
              )}
            </div>
          </section>
        </aside>
      </main>

      {activeBrief && (
        <div className="hidden border-t border-slate-200 bg-white px-5 py-2 text-xs font-semibold text-slate-500 xl:flex xl:items-center xl:justify-between">
          <span className="truncate">当前简报：{activeBrief.name || '未命名简报'} · {activeBrief.brief?.topic || activeBrief.topic || '未填写主题'}</span>
          <span>草稿 {drafts.length} · 发布 {dispatches.length}</span>
        </div>
      )}

      {projectDrawerOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <div>
                <div className="text-sm font-black text-slate-900">新建项目</div>
                <div className="mt-0.5 text-xs font-semibold text-slate-500">用于隔离不同赛道、账号和对标素材</div>
              </div>
              <button onClick={() => setProjectDrawerOpen(false)} className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 text-slate-500">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-4 p-5">
              <input value={projectForm.name} onChange={(event) => setProjectForm((prev) => ({ ...prev, name: event.target.value }))} className={inputClass} placeholder="项目名称" />
              <input value={projectForm.track} onChange={(event) => setProjectForm((prev) => ({ ...prev, track: event.target.value }))} className={inputClass} placeholder="赛道" />
              <input value={projectForm.target_audience} onChange={(event) => setProjectForm((prev) => ({ ...prev, target_audience: event.target.value }))} className={inputClass} placeholder="目标人群" />
              <input value={projectForm.goal} onChange={(event) => setProjectForm((prev) => ({ ...prev, goal: event.target.value }))} className={inputClass} placeholder="目标" />
              <button onClick={handleCreateProject} disabled={creatingProject} className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 text-sm font-black text-white disabled:cursor-not-allowed disabled:bg-slate-300">
                {creatingProject ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
                {creatingProject ? '创建中...' : '创建项目'}
              </button>
            </div>
          </div>
        </div>
      )}

      {(loadingBootstrap || loadingWorkspace) && (
        <div className="fixed bottom-5 right-5 z-40 flex items-center gap-2 rounded-full border border-slate-200 bg-white px-4 py-2 text-sm font-black text-slate-700 shadow-lg">
          <LoaderCircle className="h-4 w-4 animate-spin" />
          正在加载内容工作台
        </div>
      )}
    </div>
  );
}

function MetricBox({ icon: Icon, label, value, tone }: { icon: any; label: string; value: string; tone: 'rose' | 'amber' | 'blue' }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-2.5">
      <Icon className={cn(
        'h-4 w-4',
        tone === 'rose' && 'text-rose-500',
        tone === 'amber' && 'text-amber-500',
        tone === 'blue' && 'text-blue-500'
      )} />
      <div className="mt-1 text-sm font-black text-slate-900">{value}</div>
      <div className="text-[11px] font-semibold text-slate-400">{label}</div>
    </div>
  );
}

function InsightRow({ icon: Icon, label, value }: { icon: any; label: string; value: string }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 p-2.5">
      <div className="mb-1 flex items-center gap-1.5 text-[11px] font-black text-slate-500">
        <Icon className="h-3.5 w-3.5" />
        {label}
      </div>
      <div className="text-xs font-semibold leading-5 text-slate-700">{value}</div>
    </div>
  );
}
