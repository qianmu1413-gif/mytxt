import type { CSSProperties, PointerEvent as ReactPointerEvent } from 'react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Search,
  Monitor,
  LayoutGrid,
  CheckSquare,
  Check,
  Expand,
  RefreshCw,
  X,
  Power,
  Globe,
  UserCircle,
  Edit3,
  Heart,
  Target,
  Smartphone,
  Settings,
  LoaderCircle,
  AlertTriangle,
  Eye,
  PanelRightClose,
  PanelRightOpen,
  Radio,
  ExternalLink,
  ArrowLeft,
  Home,
  SquareStack,
  MousePointerClick,
} from 'lucide-react';
import { cn } from '../lib/utils';
import { motion } from 'motion/react';
import {
  fetchDeviceInventory,
  fetchSlotTopology,
  publishDeviceXhsNote,
  runCloudLifecycleAction,
  updateDeviceXhsProfile,
} from '../data/controlCenter.js';
import {
  controlInput,
  controlKeyevent,
  controlSwipe,
  controlTap,
  controlTouch,
  fetchRuntimeStreamingScreenshot,
  fetchStreamingScreenshot,
  fetchStreamingStatus,
  refreshStreamingSession,
  runtimeControlInput,
  runtimeControlKeyevent,
  runtimeControlSwipe,
  runtimeControlTap,
  runtimeControlTouch,
  createRuntimeControlSocketUrl,
  fetchRedroidDirectDevices,
  fetchRedroidDirectScreenshot,
  startRuntimeStreaming,
  startStreaming,
  stopStreaming,
  redroidDirectControlInput,
  redroidDirectControlKeyevent,
  redroidDirectControlSwipe,
  redroidDirectControlTap,
} from '../data/streamingApi.js';
import { normalizeApiErrorMessage, toAssetUrl } from '../data/http.js';

const LAYOUT_OPTIONS = [
  { id: 'layout-overview', label: '全览 · 一屏', cols: 7, rows: 3, fitAll: true },
  { id: 'layout-4', label: '4屏 · 大屏', cols: 4, rows: 1 },
  { id: 'layout-8', label: '8屏 · 4列', cols: 4, rows: 2 },
  { id: 'layout-12', label: '12屏 · 5列', cols: 5, rows: 3 },
  { id: 'layout-16', label: '16屏 · 6列', cols: 6, rows: 3 },
  { id: 'layout-32', label: '32屏 · 8列', cols: 8, rows: 4 },
];

const containerVariants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: { staggerChildren: 0.05 },
  },
};

const itemVariants = {
  hidden: { opacity: 0, scale: 0.95 },
  visible: { opacity: 1, scale: 1, transition: { type: 'spring', stiffness: 300, damping: 24 } },
};

const SCREENSHOT_REFRESH_INTERVAL = 1500;
const PHONE_DISPLAY_ASPECT_RATIO = 9 / 16;
const V2_DEFAULT_CONTROL_SIZE = { width: 720, height: 1280 };
const V3_DEFAULT_CONTROL_SIZE = { width: 1080, height: 2340 };
const TOUCH_MOVE_INTERVAL = 16;
const CONTROL_WS_RECONNECT_DELAY = 650;
const ACTIVE_REALTIME_STREAM_QUALITY = 'high';
const REALTIME_CONNECTING_LABEL = '实时接入中';
const PLAYER_UNREACHABLE_NOTICE_DELAY = 2200;
const PLAYER_RECONNECT_DELAY = 900;
const REALTIME_CONTROL_READY_LABEL = '极速控制';
const WALL_GRID_GAP_PX = 4;
const WALL_MIN_TILE_WIDTH = 56;
const WALL_FALLBACK_TILE_WIDTH = 118;
const WALL_HORIZONTAL_PADDING_PX = 10;
const WALL_VERTICAL_PADDING_PX = 10;
const WALL_GROUP_HEADER_HEIGHT_PX = 22;
const WALL_GROUP_GAP_PX = 4;
const WALL_OVERVIEW_GROUP_LABEL_WIDTH_PX = 58;
const WALL_SCREENSHOT_BATCH_SIZE = 8;

const HOST_GROUP_THEMES = [
  {
    marker: 'bg-slate-900',
    active: 'border-slate-900 bg-slate-900 text-white shadow-sm',
    activeMuted: 'text-slate-500',
    section: 'border-slate-200',
    soft: 'border-slate-200 bg-slate-50 text-slate-700',
  },
  {
    marker: 'bg-blue-600',
    active: 'border-blue-600 bg-blue-600 text-white shadow-sm',
    activeMuted: 'text-blue-600',
    section: 'border-blue-200',
    soft: 'border-blue-100 bg-blue-50 text-blue-700',
  },
  {
    marker: 'bg-emerald-600',
    active: 'border-emerald-600 bg-emerald-600 text-white shadow-sm',
    activeMuted: 'text-emerald-600',
    section: 'border-emerald-200',
    soft: 'border-emerald-100 bg-emerald-50 text-emerald-700',
  },
  {
    marker: 'bg-amber-500',
    active: 'border-amber-500 bg-amber-500 text-white shadow-sm',
    activeMuted: 'text-amber-600',
    section: 'border-amber-200',
    soft: 'border-amber-100 bg-amber-50 text-amber-700',
  },
];

const isV3StreamingCapable = (device: any) => {
  const cloud = device?.raw?.slot_topology?.active_cloud || device?.raw?.active_cloud;
  const version = normalizeText(device?.raw?.api_version || cloud?.api_version).toLowerCase();
  return version === 'v3' || device?.raw?.v3_bridged_mode || Boolean(cloud?.api_port);
};

type DirectTouchAction = 'touchdown' | 'touchmove' | 'touchup';
type DevicePoint = { x: number; y: number };
type DirectTouchQueueItem = {
  device: any;
  action: DirectTouchAction;
  point: DevicePoint;
  errorMessage: string;
};
type LowLatencyControlPayload = {
  action: 'touchdown' | 'touchmove' | 'touchup' | 'tap' | 'keypress';
  x?: number;
  y?: number;
  keycode?: number;
  pointer_id?: number;
};
type PlayerStatus = 'loading' | 'ready' | 'error' | 'idle';
type PlayerState = { mode: PlayerStatus; message: string };
type ScreenshotRefreshTarget = any | any[] | null;

const toNumberOrNull = (value: any) => {
  const next = Number(value);
  return Number.isFinite(next) && next > 0 ? next : null;
};

const normalizeText = (value: any) => String(value || '').trim();

const parseRemarkFields = (remark: any) => {
  const result: Record<string, string> = {};
  normalizeText(remark).split(';').forEach((part) => {
    const [rawKey, ...rawValue] = part.split('=');
    const key = normalizeText(rawKey);
    if (!key) return;
    result[key] = normalizeText(rawValue.join('='));
  });
  return result;
};

const getDeviceEndpointKey = (item: any) => {
  const host = normalizeText(item?.ip_address || item?.host_ip);
  const port = normalizeText(item?.port || item?.api_port);
  const version = normalizeText(item?.api_version || 'v2').toLowerCase();
  return host && port ? `${host}:${port}:${version}` : '';
};

const getSlotEndpointKey = (slot: any) => {
  const host = normalizeText(slot?.host_ip);
  const port = normalizeText(slot?.active_cloud?.api_port || slot?.active_device?.port);
  return host && port ? `${host}:${port}:v3` : '';
};

const parseIpv4Parts = (value: any) => {
  const parts = normalizeText(value).split('.').map((part) => Number(part));
  return parts.length === 4 && parts.every((part) => Number.isInteger(part) && part >= 0 && part <= 255)
    ? parts
    : null;
};

const compareHostKeys = (left: any, right: any) => {
  const leftParts = parseIpv4Parts(left);
  const rightParts = parseIpv4Parts(right);
  if (leftParts && rightParts) {
    for (let index = 0; index < 4; index += 1) {
      const diff = leftParts[index] - rightParts[index];
      if (diff !== 0) return diff;
    }
    return 0;
  }
  return normalizeText(left).localeCompare(normalizeText(right), 'zh-CN');
};

const getStatusRank = (status: any) => ({
  online: 4,
  busy: 3,
  running: 3,
  offline: 2,
  error: 1,
}[normalizeText(status).toLowerCase()] || 0);

const getUpdatedTimestamp = (item: any) => {
  const time = new Date(item?.updated_at || item?.last_heartbeat || item?.created_at || 0).getTime();
  return Number.isFinite(time) ? time : 0;
};

const getHostGroupTheme = (index: number) => HOST_GROUP_THEMES[index % HOST_GROUP_THEMES.length];

const getDeviceTaskLabel = (device: any) => {
  const taskStatus = normalizeText(device?.raw?.current_task_status || device?.raw?.active_device?.current_task_status);
  if (taskStatus === 'success') return '任务成功';
  if (taskStatus === 'failed') return '任务失败';
  if (taskStatus) return taskStatus;
  return '';
};

const getSlotSyncLabel = (device: any) => {
  const syncStatus = normalizeText(device?.raw?.slot_topology?.last_sync_status);
  if (syncStatus === 'running') return '运行';
  if (syncStatus === 'proxy_missing') return '缺代理';
  if (syncStatus === 'idle') return '空闲';
  return syncStatus;
};

const getDeviceWallIssueLabel = (device: any) => {
  const syncStatus = normalizeText(device?.raw?.slot_topology?.last_sync_status);
  if (syncStatus === 'proxy_missing') return '缺代理';
  if (syncStatus === 'cloud_missing') return '缺云机';
  if (syncStatus === 'unreachable') return '不可达';
  if (syncStatus === 'idle') return '空闲';
  if (device?.status === 'running' && !isDeviceControllable(device)) return '无控制ID';
  return '';
};

const compactScreenshotIssue = (message: any) => {
  const text = normalizeText(message);
  if (!text) return '无画面';
  if (text.includes('设备不在线')) return '不在线';
  if (text.includes('超时') || /timeout/i.test(text)) return '截图超时';
  if (text.includes('不可达')) return '不可达';
  if (text.includes('未找到')) return '未找到';
  if (text.includes('权限')) return '无权限';
  if (text.length > 8) return '截图失败';
  return text;
};

const getDeviceRuntimeTarget = (device: any) => {
  if (device?.raw?.redroid_direct) return null;
  const cloud = device?.raw?.slot_topology?.active_cloud || device?.raw?.active_cloud;
  const hostIp = normalizeText(device?.hostIp || device?.raw?.host_ip || cloud?.host_ip);
  const apiPort = toNumberOrNull(cloud?.api_port || device?.raw?.api_port || device?.raw?.port);
  if (!hostIp || !apiPort) return null;
  return {
    host_ip: hostIp,
    api_port: apiPort,
    api_version: normalizeText(cloud?.api_version || device?.raw?.api_version || 'v3') || 'v3',
  };
};

const hasRunningRuntimeTarget = (device: any) => {
  const cloud = device?.raw?.slot_topology?.active_cloud || device?.raw?.active_cloud;
  return Boolean(getDeviceRuntimeTarget(device) && (cloud?.is_running || device?.status === 'running'));
};

const getControlPayload = (device: any, payload: Record<string, any> = {}) => {
  const runtimeTarget = getDeviceRuntimeTarget(device);
  return runtimeTarget ? { ...runtimeTarget, ...payload } : payload;
};

const shouldUseRuntimeControl = (device: any) => {
  if (device?.raw?.redroid_direct) return false;
  const cloud = device?.raw?.slot_topology?.active_cloud || device?.raw?.active_cloud;
  const rawStatus = normalizeText(device?.raw?.status || device?.raw?.active_device?.status).toLowerCase();
  return Boolean(getDeviceRuntimeTarget(device) && (cloud?.is_running || !device?.numericId || rawStatus === 'offline' || rawStatus === ''));
};

const isRedroidDirectDevice = (device: any) => Boolean(device?.raw?.redroid_direct);

const getRedroidControlPayload = (device: any, payload: Record<string, any> = {}) => ({
  container_name: normalizeText(device?.raw?.container_name),
  ...payload,
});

const isDeviceControllable = (device: any) => Boolean(
  isRedroidDirectDevice(device) ||
  device?.numericId ||
  getDeviceRuntimeTarget(device)
);

const pickBetterDeviceRecord = (left: any, right: any, preferredId?: number | null) => {
  if (!left) return right;
  if (!right) return left;
  if (preferredId) {
    if (Number(left.id) === preferredId && Number(right.id) !== preferredId) return left;
    if (Number(right.id) === preferredId && Number(left.id) !== preferredId) return right;
  }

  const leftManaged = normalizeText(left.group_name) ? 1 : 0;
  const rightManaged = normalizeText(right.group_name) ? 1 : 0;
  if (leftManaged !== rightManaged) return rightManaged > leftManaged ? right : left;

  const statusDiff = getStatusRank(right.status) - getStatusRank(left.status);
  if (statusDiff !== 0) return statusDiff > 0 ? right : left;

  return getUpdatedTimestamp(right) > getUpdatedTimestamp(left) ? right : left;
};

export default function StreamingWall() {
  const [deviceResult, setDeviceResult] = useState<any>({ items: [], source: 'api' });
  const [slotResult, setSlotResult] = useState<any>({ items: [], source: 'api' });
  const [selected, setSelected] = useState<string[]>([]);
  const [activeDevice, setActiveDevice] = useState<any | null>(null);
  const [layoutMode, setLayoutMode] = useState<string>('layout-overview');
  const [customCols, setCustomCols] = useState<number>(4);
  const [customRows, setCustomRows] = useState<number>(2);
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [activeHostFilter, setActiveHostFilter] = useState<string>('all');
  const [selectionMode, setSelectionMode] = useState(false);
  const [screenshots, setScreenshots] = useState<Record<string, { src: string; width: number; height: number }>>({});
  const [screenshotIssues, setScreenshotIssues] = useState<Record<string, { text: string; at: string }>>({});
  const [controllerLoading, setControllerLoading] = useState(false);
  const [profileNickname, setProfileNickname] = useState('');
  const [profileAvatarFile, setProfileAvatarFile] = useState<File | null>(null);
  const [notePublishTitle, setNotePublishTitle] = useState('');
  const [notePublishBody, setNotePublishBody] = useState('');
  const [remoteText, setRemoteText] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'info' | 'error' | 'success'; text: string } | null>(null);
  const [streamSessions, setStreamSessions] = useState<Record<string, any>>({});
  const [playerState, setPlayerState] = useState<PlayerState>({
    mode: 'idle',
    message: '',
  });
  const [controlSocketReady, setControlSocketReady] = useState(false);
  const [controlToolsExpanded, setControlToolsExpanded] = useState(false);
  const [lastScreenshotAt, setLastScreenshotAt] = useState<Record<string, string>>({});
  const refreshLockRef = useRef(false);
  const playerHandshakeTimeoutRef = useRef<number | null>(null);
  const playerReconnectTimeoutRef = useRef<number | null>(null);
  const activeDeviceIdRef = useRef<string | null>(null);
  const previewSurfaceRef = useRef<HTMLDivElement | null>(null);
  const phoneFrameRef = useRef<HTMLDivElement | null>(null);
  const gestureStartRef = useRef<{ x: number; y: number; clientX: number; clientY: number; at: number; directTouch: boolean } | null>(null);
  const gesturePointerIdRef = useRef<number | null>(null);
  const touchMoveThrottleRef = useRef<number | null>(null);
  const pendingTouchMoveRef = useRef<{ x: number; y: number } | null>(null);
  const directTouchStartedRef = useRef(false);
  const directTouchQueueRef = useRef<DirectTouchQueueItem[]>([]);
  const directTouchSendingRef = useRef(false);
  const directTouchLastErrorRef = useRef({ text: '', at: 0 });
  const controlSocketRef = useRef<WebSocket | null>(null);
  const controlSocketDeviceIdRef = useRef<string | null>(null);
  const controlSocketReadyRef = useRef(false);
  const controlSocketPendingRef = useRef<LowLatencyControlPayload[]>([]);
  const controlSocketReconnectRef = useRef<number | null>(null);
  const controlSocketReportedRef = useRef(false);
  const wallScrollRef = useRef<HTMLDivElement | null>(null);
  const [wallViewport, setWallViewport] = useState({ width: 0, height: 0 });

  const clearPlayerHandshakeTimeout = () => {
    if (playerHandshakeTimeoutRef.current) {
      window.clearTimeout(playerHandshakeTimeoutRef.current);
      playerHandshakeTimeoutRef.current = null;
    }
  };

  const clearPlayerReconnectTimeout = () => {
    if (playerReconnectTimeoutRef.current) {
      window.clearTimeout(playerReconnectTimeoutRef.current);
      playerReconnectTimeoutRef.current = null;
    }
  };

  const clearControlSocketReconnect = () => {
    if (controlSocketReconnectRef.current) {
      window.clearTimeout(controlSocketReconnectRef.current);
      controlSocketReconnectRef.current = null;
    }
  };

  const startPlayerHandshakeTimeout = () => {
    clearPlayerHandshakeTimeout();
    playerHandshakeTimeoutRef.current = window.setTimeout(() => {
      setPlayerState((prev) => (
        prev.mode === 'loading'
          ? { mode: 'error', message: '实时首帧暂未到达，请检查 WebRTC TCP xx07 与 UDP xx08 是否已放通；当前不会用截图伪装成实时画面。' }
          : prev
      ));
      if (activeDeviceIdRef.current) {
        const fallbackDevice = devices.find((item: any) => item.id === activeDeviceIdRef.current);
        void refreshDeviceScreenshots(fallbackDevice);
      }
    }, PLAYER_UNREACHABLE_NOTICE_DELAY);
  };

  const scheduleActivePlayerReconnect = () => {
    clearPlayerReconnectTimeout();
    playerReconnectTimeoutRef.current = window.setTimeout(() => {
      playerReconnectTimeoutRef.current = null;
      if (!activeDeviceIdRef.current) return;
      void handleRetryRealtimePlayer();
    }, PLAYER_RECONNECT_DELAY);
  };

  const getDeviceControlSize = (device: any) => {
    const fallback = isV3StreamingCapable(device) ? V3_DEFAULT_CONTROL_SIZE : V2_DEFAULT_CONTROL_SIZE;
    const frame = screenshots[device.id];
    const session = streamSessions[device.id];
    const width = Number(
      frame?.width ||
      session?.control_size?.width ||
      device?.raw?.control_size?.width ||
      fallback.width
    );
    const height = Number(
      frame?.height ||
      session?.control_size?.height ||
      device?.raw?.control_size?.height ||
      fallback.height
    );

    return {
      width: width > 0 ? width : fallback.width,
      height: height > 0 ? height : fallback.height,
    };
  };

  const getDeviceControlAspectRatio = (device: any) => {
    const size = getDeviceControlSize(device);
    return size.width / size.height;
  };

  const getDevicePhoneAspectRatio = (device: any) => (
    isV3StreamingCapable(device)
      ? PHONE_DISPLAY_ASPECT_RATIO
      : Math.max(getDeviceControlAspectRatio(device), PHONE_DISPLAY_ASPECT_RATIO)
  );

  const isRealtimeSessionReady = (session: any) => (
    session?.status === 'active' &&
    session?.stream_type === 'webrtc' &&
    session?.quality === ACTIVE_REALTIME_STREAM_QUALITY &&
    Boolean(session?.webrtc?.player_url)
  );

  const appendPlayerParams = (baseUrl: string, params: Record<string, string>) => {
    if (!baseUrl) return '';
    try {
      const url = new URL(baseUrl, window.location.origin);
      Object.entries(params).forEach(([key, value]) => {
        url.searchParams.set(key, value);
      });
      return url.toString();
    } catch {
      const joiner = baseUrl.includes('?') ? '&' : '?';
      const query = new URLSearchParams(params).toString();
      return `${baseUrl}${joiner}${query}`;
    }
  };

  const getRealtimeEndpointLabel = (session: any) => {
    const host = session?.webrtc?.host;
    const port = session?.webrtc?.tcp_port || session?.port;
    return host && port ? `${host}:${port}` : '';
  };

  const loadDevices = async () => {
    const [deviceInventory, slotTopology, redroidResult] = await Promise.all([
      fetchDeviceInventory({ managedOnly: false, syncOfficial: false }),
      fetchSlotTopology({ syncBefore: false }),
      fetchRedroidDirectDevices().catch((error) => ({
        success: false,
        data: { items: [] },
        message: normalizeApiErrorMessage(error, '自建 redroid 加载失败'),
      })),
    ]);
    if (deviceInventory.source === 'error') {
      setFeedback({ type: 'error', text: deviceInventory.message || '设备列表加载失败' });
    } else if (slotTopology.source === 'error') {
      setFeedback({ type: 'error', text: slotTopology.message || '坑位拓扑加载失败' });
    } else if (redroidResult?.success === false) {
      setFeedback({ type: 'error', text: redroidResult.message || '自建 redroid 加载失败' });
    }

    const rawItems = deviceInventory.items || [];
    const byId = new Map<number, any>();
    const byEndpoint = new Map<string, any>();
    rawItems.forEach((item: any) => {
      const numericId = toNumberOrNull(item.id);
      if (numericId) byId.set(numericId, pickBetterDeviceRecord(byId.get(numericId), item, numericId));
      const endpointKey = getDeviceEndpointKey(item);
      if (endpointKey) byEndpoint.set(endpointKey, pickBetterDeviceRecord(byEndpoint.get(endpointKey), item));
    });

    const usedDeviceIds = new Set<number>();
    const usedEndpointKeys = new Set<string>();
    const normalizedItems: any[] = [];
    const sortedSlots = [...(slotTopology.items || [])].sort((left: any, right: any) => {
      const hostCompare = compareHostKeys(left.host_ip, right.host_ip);
      if (hostCompare !== 0) return hostCompare;
      return Number(left.local_index || left.index_num || 999999) - Number(right.local_index || right.index_num || 999999);
    });

    sortedSlots.forEach((slot: any, index: number) => {
      const activeDeviceId = toNumberOrNull(slot?.active_device?.id || slot?.active_cloud?.local_device_id);
      const endpointKey = getSlotEndpointKey(slot);
      const matched = pickBetterDeviceRecord(
        activeDeviceId ? byId.get(activeDeviceId) : null,
        endpointKey ? byEndpoint.get(endpointKey) : null,
        activeDeviceId
      );
      if (activeDeviceId) usedDeviceIds.add(activeDeviceId);
      if (matched?.id) usedDeviceIds.add(Number(matched.id));
      if (endpointKey) usedEndpointKeys.add(endpointKey);

      const running = Boolean(slot?.active_cloud?.is_running || slot?.active_device) || matched?.status === 'online' || matched?.status === 'busy';
      const hostIp = normalizeText(slot.host_ip || matched?.ip_address);
      const localIndex = toNumberOrNull(slot.local_index || slot.index_num);
      const targetIndex = toNumberOrNull(slot.target_index);
      const slotLabel = localIndex ? `坑位${localIndex}` : normalizeText(slot.slot_name) || `坑位${index + 1}`;
      const activeName = normalizeText(slot?.active_device?.device_name || slot?.active_cloud?.cloud_name);
      const displayName = matched?.device_name || activeName || `${hostIp || '未知设备'} ${slotLabel}`;
      const currentAccount = matched?.current_account_name || slot?.current_account?.display_name || slot?.current_account?.nickname || '';
      normalizedItems.push({
        id: matched?.id ? String(matched.id) : `slot:${hostIp || 'unknown'}:${localIndex || index + 1}`,
        numericId: Number(matched?.id || slot?.active_device?.id || 0),
        name: displayName,
        account: currentAccount || '未分配',
        ip: matched?.ip_address || hostIp || '0.0.0.0',
        status: running ? 'running' : 'empty',
        hostIp,
        localIndex,
        targetIndex,
        slotLabel,
        groupLabel: hostIp ? `设备 ${hostIp}` : '未识别设备',
        raw: {
          ...(matched || {}),
          slot_topology: slot,
          host_ip: hostIp,
          local_index: localIndex,
          target_index: targetIndex,
          deduped_from_slot_topology: true,
        },
      });
    });

    if (!sortedSlots.length) {
      rawItems.forEach((item: any, index: number) => {
        const numericId = toNumberOrNull(item.id);
        const endpointKey = getDeviceEndpointKey(item);
        if ((numericId && usedDeviceIds.has(numericId)) || (endpointKey && usedEndpointKeys.has(endpointKey))) return;
        if (endpointKey && byEndpoint.get(endpointKey) !== item) return;
        const running = item.status === 'online' || item.status === 'busy';
        const backupReady = !running && !!item.profile_synced_at;
        const remarkFields = parseRemarkFields(item.remark);
        const hostIp = normalizeText(remarkFields.host_ip || item.ip_address);
        const localIndex = toNumberOrNull(remarkFields.local_target_index);
        const targetIndex = toNumberOrNull(remarkFields.target_index);
        normalizedItems.push({
          id: String(item.id || item.device_id || index),
          numericId: Number(item.id || 0),
          name: item.device_name || `云机 ${String(index + 1).padStart(2, '0')}`,
          account: item.current_account_name || '未分配',
          ip: item.ip_address || '0.0.0.0',
          status: running ? 'running' : backupReady ? 'backup' : 'empty',
          hostIp,
          localIndex,
          targetIndex,
          slotLabel: localIndex ? `坑位${localIndex}` : '',
          groupLabel: hostIp ? `设备 ${hostIp}` : '未分组设备',
          raw: item,
        });
      });
    }

    (redroidResult?.data?.items || []).forEach((item: any, index: number) => {
      const hostIp = normalizeText(item.host_ip || item.ip_address);
      const containerName = normalizeText(item.container_name);
      normalizedItems.unshift({
        id: normalizeText(item.id) || `redroid:${containerName || index + 1}`,
        numericId: 0,
        name: normalizeText(item.name) || normalizeText(item.container_name) || `自建 redroid ${index + 1}`,
        account: normalizeText(item.account_label) || '自建云机',
        ip: hostIp || '0.0.0.0',
        status: item.status === 'running' ? 'running' : 'empty',
        hostIp,
        localIndex: `R${index + 1}`,
        targetIndex: null,
        slotLabel: item.slot_label || `redroid ${index + 1}`,
        groupLabel: item.group_label || (hostIp ? `自建云机 ${hostIp}` : '自建云机'),
        raw: {
          ...item,
          redroid_direct: true,
          host_ip: hostIp,
          container_name: containerName,
          control_size: { width: 1080, height: 1920 },
        },
      });
    });

    setSlotResult(slotTopology);
    setDeviceResult({
      ...deviceInventory,
      items: normalizedItems,
      raw_count: rawItems.length,
      deduped_count: Math.max(0, rawItems.length - normalizedItems.length),
    });
  };

  useEffect(() => {
    loadDevices();
  }, []);

  useEffect(() => {
    return () => {
      clearGesture();
      clearPlayerReconnectTimeout();
      clearControlSocketReconnect();
      controlSocketRef.current?.close();
    };
  }, []);

  useEffect(() => {
    activeDeviceIdRef.current = activeDevice?.id || null;
  }, [activeDevice?.id]);

  useEffect(() => {
    const element = wallScrollRef.current;
    if (!element) return;

    const syncWallViewport = () => {
      setWallViewport({
        width: element.clientWidth,
        height: element.clientHeight,
      });
    };

    syncWallViewport();
    const observer = new ResizeObserver(syncWallViewport);
    observer.observe(element);
    window.addEventListener('resize', syncWallViewport);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', syncWallViewport);
    };
  }, []);

  const devices = useMemo(() => deviceResult.items || [], [deviceResult]);
  const hostGroups = useMemo(() => {
    const groups = new Map<string, { key: string; label: string; hostIp: string; devices: any[]; runningCount: number; controllableCount: number }>();
    devices.forEach((device: any) => {
      const hostIp = normalizeText(device.hostIp || device.ip);
      const key = hostIp || 'ungrouped';
      const current = groups.get(key) || {
        key,
        hostIp,
        label: device.groupLabel || (hostIp ? `设备 ${hostIp}` : '未分组设备'),
        devices: [],
        runningCount: 0,
        controllableCount: 0,
      };
      current.devices.push(device);
      if (device.status === 'running') current.runningCount += 1;
      if (isDeviceControllable(device)) current.controllableCount += 1;
      groups.set(key, current);
    });
    return [...groups.values()].sort((left, right) => compareHostKeys(left.key, right.key));
  }, [devices]);
  const deviceGroupCount = hostGroups.length;

  const currentLayout = useMemo(() => {
    if (layoutMode === 'custom') {
      return { cols: Math.max(1, customCols), rows: Math.max(1, customRows), fitAll: false };
    }
    return LAYOUT_OPTIONS.find((o) => o.id === layoutMode) || LAYOUT_OPTIONS[1];
  }, [layoutMode, customCols, customRows]);
  const isOverviewLayout = Boolean(currentLayout.fitAll);

  const toggleSelect = (id: string) => {
    setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const enterSelectionMode = () => {
    setSelectionMode(true);
  };

  const leaveSelectionMode = () => {
    setSelectionMode(false);
    setSelected([]);
  };

  const toggleAll = () => {
    if (!selectionMode) setSelectionMode(true);
    const visibleIds = displayedDevices.map((d: any) => d.id);
    const everyVisibleSelected = visibleIds.length > 0 && visibleIds.every((id) => selected.includes(id));
    setSelected((prev) => (
      everyVisibleSelected
        ? prev.filter((id) => !visibleIds.includes(id))
        : [...new Set([...prev, ...visibleIds])]
    ));
  };

  const toggleHostGroup = (groupDevices: any[]) => {
    const ids = groupDevices.map((device) => device.id);
    const allSelected = ids.length > 0 && ids.every((id) => selected.includes(id));
    setSelected((prev) => (
      allSelected
        ? prev.filter((id) => !ids.includes(id))
        : [...new Set([...prev, ...ids])]
    ));
  };

  useEffect(() => {
    if (activeHostFilter === 'all') return;
    if (hostGroups.some((group) => group.key === activeHostFilter)) return;
    setActiveHostFilter('all');
  }, [activeHostFilter, hostGroups]);

  useEffect(() => {
    if (selected.length === 0) setSelectionMode(false);
  }, [selected.length]);

  const filteredDevices = useMemo(() => {
    const term = searchTerm.toLowerCase();
    return devices.filter((d: any) => {
      const hostKey = normalizeText(d.hostIp || d.ip) || 'ungrouped';
      if (activeHostFilter !== 'all' && hostKey !== activeHostFilter) return false;
      if (!term) return true;
      return JSON.stringify(d).toLowerCase().includes(term);
    });
  }, [activeHostFilter, devices, searchTerm]);

  const displayedDevices = filteredDevices;
  const displayedHostGroups = useMemo(() => {
    const groups = new Map<string, { key: string; label: string; hostIp: string; devices: any[]; runningCount: number; controllableCount: number }>();
    displayedDevices.forEach((device: any) => {
      const hostIp = normalizeText(device.hostIp || device.ip);
      const key = hostIp || 'ungrouped';
      const current = groups.get(key) || {
        key,
        hostIp,
        label: device.groupLabel || (hostIp ? `设备 ${hostIp}` : '未分组设备'),
        devices: [],
        runningCount: 0,
        controllableCount: 0,
      };
      current.devices.push(device);
      if (device.status === 'running') current.runningCount += 1;
      if (isDeviceControllable(device)) current.controllableCount += 1;
      groups.set(key, current);
    });
    return [...groups.values()].sort((left, right) => compareHostKeys(left.key, right.key));
  }, [displayedDevices]);

  const wallTileWidth = useMemo(() => {
    const cols = Math.max(1, currentLayout.cols);
    const overviewLabelWidth = currentLayout.fitAll && activeHostFilter === 'all' && displayedHostGroups.length > 1
      ? WALL_OVERVIEW_GROUP_LABEL_WIDTH_PX + WALL_GRID_GAP_PX
      : 0;
    const widthLimit = wallViewport.width > 0
      ? (
        wallViewport.width
        - WALL_HORIZONTAL_PADDING_PX
        - overviewLabelWidth
        - (cols - 1) * WALL_GRID_GAP_PX
      ) / cols
      : WALL_FALLBACK_TILE_WIDTH;

    if (!currentLayout.fitAll) {
      return Math.floor(Math.max(WALL_MIN_TILE_WIDTH, widthLimit));
    }

    const groupCount = Math.max(1, displayedHostGroups.length);
    const rowsByGroup = displayedHostGroups.map((group) => Math.max(1, Math.ceil(group.devices.length / cols)));
    const totalRows = Math.max(1, rowsByGroup.reduce((sum, rows) => sum + rows, 0));
    const innerGridGaps = rowsByGroup.reduce((sum, rows) => sum + Math.max(0, rows - 1), 0) * WALL_GRID_GAP_PX;
    const availableHeight = wallViewport.height > 0
      ? wallViewport.height
        - WALL_VERTICAL_PADDING_PX
        - Math.max(0, groupCount - 1) * WALL_GROUP_GAP_PX
        - innerGridGaps
      : 0;
    const heightLimit = availableHeight > 0
      ? (availableHeight / totalRows) * PHONE_DISPLAY_ASPECT_RATIO
      : WALL_FALLBACK_TILE_WIDTH;

    return Math.floor(Math.max(WALL_MIN_TILE_WIDTH, Math.min(widthLimit, heightLimit)));
  }, [
    currentLayout.cols,
    currentLayout.fitAll,
    activeHostFilter,
    displayedHostGroups.length,
    displayedHostGroups,
    wallViewport.height,
    wallViewport.width,
  ]);

  const wallGridStyle = useMemo(() => ({
    gridTemplateColumns: `repeat(${currentLayout.cols}, minmax(0, ${wallTileWidth}px))`,
    gridAutoRows: `${Math.round(wallTileWidth / PHONE_DISPLAY_ASPECT_RATIO)}px`,
    gap: `${WALL_GRID_GAP_PX}px`,
    justifyContent: 'start',
    alignContent: 'start',
  } as CSSProperties), [currentLayout.cols, wallTileWidth]);

  const selectedCount = selected.length;
  const selectedControllableCount = devices.filter((item: any) => selected.includes(item.id) && isDeviceControllable(item)).length;
  const allVisibleSelected = displayedDevices.length > 0 && displayedDevices.every((device: any) => selected.includes(device.id));
  const dedupedCount = Number(deviceResult.deduped_count || 0);
  const runningDeviceCount = devices.filter((item: any) => item.status === 'running').length;
  const visibleRunningDeviceCount = displayedDevices.filter((item: any) => item.status === 'running').length;

  const fetchDeviceScreenshotFrame = async (device: any) => {
    if (isRedroidDirectDevice(device)) {
      return fetchRedroidDirectScreenshot(getRedroidControlPayload(device, { quality: 'low' }));
    }
    const runtimeTarget = getDeviceRuntimeTarget(device);
    const rawStatus = normalizeText(device?.raw?.status || device?.raw?.active_device?.status).toLowerCase();
    if (runtimeTarget && (!device.numericId || rawStatus === 'offline' || hasRunningRuntimeTarget(device))) {
      return fetchRuntimeStreamingScreenshot({
        ...runtimeTarget,
        quality: 'low',
      });
    }
    if (device.numericId) {
      try {
        return await fetchStreamingScreenshot(device.numericId);
      } catch (error) {
        const message = normalizeApiErrorMessage(error, '');
        if (runtimeTarget && (message.includes('设备不在线') || message.includes('不在线'))) {
          return fetchRuntimeStreamingScreenshot({
            ...runtimeTarget,
            quality: 'low',
          });
        }
        throw error;
      }
    }
    if (!runtimeTarget) {
      throw new Error(getDeviceWallIssueLabel(device) || '不可接管');
    }
    return fetchRuntimeStreamingScreenshot({
      ...runtimeTarget,
      quality: 'low',
    });
  };

  const applyScreenshotResponse = (device: any, res: any) => {
    const mimeType = normalizeText(res?.data?.mime_type) || 'image/jpeg';
    const image = res?.data?.image ? `data:${mimeType};base64,${res.data.image}` : '';
    if (!image) {
      setScreenshotIssues((prev) => ({
        ...prev,
        [device.id]: { text: '无画面', at: new Date().toISOString() },
      }));
      return false;
    }
    const capturedAt = new Date().toISOString();
    setScreenshots((prev) => ({
      ...prev,
      [device.id]: {
        src: image,
        width: Number(res?.data?.width || res?.data?.control_size?.width || 0),
        height: Number(res?.data?.height || res?.data?.control_size?.height || 0),
      },
    }));
    setLastScreenshotAt((prev) => ({
      ...prev,
      [device.id]: capturedAt,
    }));
    setScreenshotIssues((prev) => {
      if (!prev[device.id]) return prev;
      const next = { ...prev };
      delete next[device.id];
      return next;
    });
    return true;
  };

  const refreshVisibleScreens = async () => {
    if (activeDevice?.status === 'running' && isV3StreamingCapable(activeDevice) && playerState.mode === 'ready') {
      return;
    }
    if (refreshLockRef.current) return;
    refreshLockRef.current = true;
    try {
      const previewDevices = displayedDevices.filter((device: any) => (
        device.status === 'running' &&
        (isRedroidDirectDevice(device) || device.numericId || getDeviceRuntimeTarget(device)) &&
        !(
          activeDevice?.id === device.id &&
          isV3StreamingCapable(device) &&
          playerState.mode === 'ready'
        )
      ));
      for (let index = 0; index < previewDevices.length; index += WALL_SCREENSHOT_BATCH_SIZE) {
        const batch = previewDevices.slice(index, index + WALL_SCREENSHOT_BATCH_SIZE);
        await Promise.all(
          batch.map(async (device: any) => {
            if (device.status !== 'running') return;
            if (activeDevice?.id === device.id && isV3StreamingCapable(device)) return;
            try {
              const res = await fetchDeviceScreenshotFrame(device);
              applyScreenshotResponse(device, res);
            } catch (error) {
              setScreenshotIssues((prev) => ({
                ...prev,
                [device.id]: {
                  text: compactScreenshotIssue(normalizeApiErrorMessage(error, '截图失败')),
                  at: new Date().toISOString(),
                },
              }));
            }
          })
        );
      }
    } finally {
      refreshLockRef.current = false;
    }
  };

  const refreshDeviceScreenshots = async (target: ScreenshotRefreshTarget) => {
    const targets = (Array.isArray(target) ? target : [target]).filter(Boolean);
    await Promise.all(
      targets.map(async (device: any) => {
        if (device.status !== 'running') return;
        try {
          const res = await fetchDeviceScreenshotFrame(device);
          applyScreenshotResponse(device, res);
        } catch (error) {
          setScreenshotIssues((prev) => ({
            ...prev,
            [device.id]: {
              text: compactScreenshotIssue(normalizeApiErrorMessage(error, '截图失败')),
              at: new Date().toISOString(),
            },
          }));
        }
      })
    );
  };

  useEffect(() => {
    refreshVisibleScreens();
    const timer = setInterval(refreshVisibleScreens, SCREENSHOT_REFRESH_INTERVAL);
    return () => clearInterval(timer);
  }, [displayedDevices, activeDevice?.id, playerState.mode]);

  const loadStreamSession = async (device: any, forceRefresh = false, quality = ACTIVE_REALTIME_STREAM_QUALITY) => {
    if (isRedroidDirectDevice(device)) return null;
    if (!device?.numericId && !getDeviceRuntimeTarget(device)) return null;
    const current = streamSessions[device.id];
    const sessionIsReady = isRealtimeSessionReady(current);
    if (!forceRefresh && sessionIsReady) {
      return current;
    }

    try {
      const runtimeTarget = getDeviceRuntimeTarget(device);
      const useRuntime = shouldUseRuntimeControl(device);
      let session = null;
      if (device.numericId && !useRuntime) {
        const statusResult = await fetchStreamingStatus(device.numericId);
        session = statusResult?.data || null;
      }
      const fetchedSessionIsReady = isRealtimeSessionReady(session);
      const needsRealtimeUpgrade =
        isV3StreamingCapable(device) &&
        device.status === 'running' &&
        (forceRefresh || !fetchedSessionIsReady);
      if (needsRealtimeUpgrade) {
        const startPayload = { stream_type: 'webrtc', quality };
        const started = useRuntime && runtimeTarget
          ? await startRuntimeStreaming({ ...runtimeTarget, ...startPayload })
          : forceRefresh
            ? await refreshStreamingSession(device.numericId, startPayload)
            : await startStreaming(device.numericId, startPayload);
        session = started?.data || null;
      }
      if (session?.webrtc && session.webrtc.tcp_reachable === false) {
        const host = session.webrtc.host || device.ip;
        const port = session.webrtc.tcp_port || session.port;
        const message = `实时端口不可达：${host}:${port}`;
        setPlayerState({ mode: 'loading', message });
      }
      if (session?.webrtc?.player_url && isDeviceControllable(device)) {
        const warmup = shouldUseRuntimeControl(device)
          ? runtimeControlKeyevent(getControlPayload(device, { keycode: 0 }))
          : controlKeyevent(device.numericId, { keycode: 0 });
        void warmup.catch(() => {
          // Control warmup is best-effort; the native player path still handles realtime touch.
        });
      }
      setStreamSessions((prev) => ({
        ...prev,
        [device.id]: session,
      }));
      return session;
    } catch (error) {
      setPlayerState({
        mode: 'loading',
        message: normalizeApiErrorMessage(error, '实时投屏会话加载失败，请稍后重新接入'),
      });
      return null;
    }
  };

  const openDevice = async (device: any) => {
    setActiveDevice(device);
    setProfileNickname('');
    setProfileAvatarFile(null);
    setNotePublishTitle('');
    setNotePublishBody('');
    setRemoteText('');
    setControlToolsExpanded(false);
    setPlayerState({ mode: 'idle', message: '' });
    clearPlayerHandshakeTimeout();
    clearPlayerReconnectTimeout();
    if (device.status === 'running' && !isV3StreamingCapable(device) && !screenshots[device.id]?.src) {
      void fetchDeviceScreenshotFrame(device)
        .then((res) => {
          applyScreenshotResponse(device, res);
        })
        .catch(() => {
          // The realtime player or cached preview will continue to handle the empty state.
      });
    }
    if (isRedroidDirectDevice(device) && device.status === 'running') {
      setPlayerState({ mode: 'idle', message: '' });
      void refreshDeviceScreenshots(device);
      return;
    }
    if (isV3StreamingCapable(device) && device.status === 'running') {
      setPlayerState({ mode: 'loading', message: '正在接入实时画面...' });
      connectControlSocket(device);
      void refreshDeviceScreenshots(device);
      const session = await loadStreamSession(device, true, ACTIVE_REALTIME_STREAM_QUALITY);
      if (session?.webrtc?.player_url) {
        startPlayerHandshakeTimeout();
      } else {
        setPlayerState({
          mode: 'loading',
          message: '正在等待云机返回实时播放地址...',
        });
      }
    }
  };

  const isCardControlTarget = (target: EventTarget | null) => (
    target instanceof Element && Boolean(target.closest('[data-card-control="true"]'))
  );

  const refreshAndKeepFocus = async () => {
    await loadDevices();
    await refreshVisibleScreens();
    if (activeDevice?.numericId && !shouldUseRuntimeControl(activeDevice)) {
      const refreshedSession = await fetchStreamingStatus(activeDevice.numericId).catch(() => null);
      if (refreshedSession?.data) {
        setStreamSessions((prev) => ({
          ...prev,
          [activeDevice.id]: refreshedSession.data,
        }));
      }
    }
  };

  const handleBatchStop = async () => {
    const ids = devices.filter((item: any) => selected.includes(item.id) && item.numericId);
    try {
      await Promise.all(ids.map((item: any) => stopStreaming(item.numericId)));
      setStreamSessions((prev) => {
        const next = { ...prev };
        ids.forEach((item: any) => {
          next[item.id] = null;
        });
        return next;
      });
      setFeedback({ type: 'success', text: '已停止所选投屏会话' });
      await refreshAndKeepFocus();
    } catch (error) {
      setFeedback({ type: 'error', text: normalizeApiErrorMessage(error, '停止投屏失败') });
    }
  };

  const handleStartStop = async (action: 'start' | 'stop' | 'restart') => {
    if (!activeDevice) return;
    setControllerLoading(true);
    try {
      const runtimeTarget = getDeviceRuntimeTarget(activeDevice);
      const useRuntime = shouldUseRuntimeControl(activeDevice);
      if (action === 'start') {
        if (useRuntime && runtimeTarget) {
          await startRuntimeStreaming({ ...runtimeTarget, stream_type: 'webrtc', quality: ACTIVE_REALTIME_STREAM_QUALITY });
        } else {
          await startStreaming(activeDevice.numericId, { stream_type: 'webrtc', quality: ACTIVE_REALTIME_STREAM_QUALITY });
        }
      }
      if (action === 'stop' && activeDevice.numericId) await stopStreaming(activeDevice.numericId);
      if (action === 'restart' && activeDevice.numericId) await runCloudLifecycleAction(activeDevice.numericId, 'restart');
      setFeedback({ type: 'success', text: action === 'restart' ? '重启请求已提交' : action === 'start' ? '推流请求已提交' : '投屏会话已停止' });
      await refreshAndKeepFocus();
      if (action === 'start' && activeDevice) {
        const session = await loadStreamSession(activeDevice, true, ACTIVE_REALTIME_STREAM_QUALITY);
        if (session?.webrtc?.player_url) {
          setPlayerState({ mode: 'loading', message: '正在接入实时画面...' });
          startPlayerHandshakeTimeout();
        } else {
          setPlayerState({ mode: 'loading', message: '正在等待云机返回实时播放地址...' });
        }
      }
      if (action === 'stop') {
        setStreamSessions((prev) => ({ ...prev, [activeDevice.id]: null }));
        setPlayerState({ mode: 'idle', message: '' });
        clearPlayerHandshakeTimeout();
      }
    } catch (error) {
      setFeedback({ type: 'error', text: normalizeApiErrorMessage(error, '设备控制失败') });
    } finally {
      setControllerLoading(false);
    }
  };

  const handleRetryRealtimePlayer = async () => {
    if (!activeDevice) return;
    clearPlayerReconnectTimeout();
    clearPlayerHandshakeTimeout();
    setPlayerState({ mode: 'loading', message: '正在重新接入实时画面...' });
    void refreshDeviceScreenshots(activeDevice);
    const session = await loadStreamSession(activeDevice, true, ACTIVE_REALTIME_STREAM_QUALITY);
    if (session?.webrtc?.player_url) {
      startPlayerHandshakeTimeout();
    } else {
      setPlayerState({ mode: 'loading', message: '正在等待云机返回新的实时地址...' });
    }
  };

  const handleUpdateProfile = async () => {
    if (!activeDevice) return;
    setControllerLoading(true);
    try {
      await updateDeviceXhsProfile(activeDevice.numericId, {
        nickname: profileNickname,
        avatarFile: profileAvatarFile || undefined,
      });
      setFeedback({ type: 'success', text: '资料更新请求已提交' });
      await refreshAndKeepFocus();
      setProfileNickname('');
      setProfileAvatarFile(null);
    } catch (error) {
      setFeedback({ type: 'error', text: normalizeApiErrorMessage(error, '更新资料失败') });
    } finally {
      setControllerLoading(false);
    }
  };

  const handlePublishNote = async () => {
    if (!activeDevice) return;
    setControllerLoading(true);
    try {
      await publishDeviceXhsNote(activeDevice.numericId, {
        title: notePublishTitle,
        body: notePublishBody,
      });
      setFeedback({ type: 'success', text: '发布任务已提交' });
    } catch (error) {
      setFeedback({ type: 'error', text: normalizeApiErrorMessage(error, '发布笔记失败') });
    } finally {
      setControllerLoading(false);
    }
  };

  const mapViewportPointToDevice = (clientX: number, clientY: number, clamp = false) => {
    if (!activeDevice || !previewSurfaceRef.current) return null;

    const mappedElement = phoneFrameRef.current || previewSurfaceRef.current;
    const rect = mappedElement.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;

    const controlSize = getDeviceControlSize(activeDevice);
    const controlWidth = controlSize.width;
    const controlHeight = controlSize.height;
    if (!controlWidth || !controlHeight) return null;

    const localX = clientX - rect.left;
    const localY = clientY - rect.top;
    if (!clamp && (localX < 0 || localY < 0 || localX > rect.width || localY > rect.height)) return null;

    const normalizedX = Math.min(Math.max(localX, 0), rect.width);
    const normalizedY = Math.min(Math.max(localY, 0), rect.height);

    return {
      x: Math.round((normalizedX / rect.width) * controlWidth),
      y: Math.round((normalizedY / rect.height) * controlHeight),
    };
  };

  const reportDirectTouchError = (text: string) => {
    const now = Date.now();
    const lastError = directTouchLastErrorRef.current;
    if (lastError.text === text && now - lastError.at < 1500) return;
    directTouchLastErrorRef.current = { text, at: now };
    setFeedback({ type: 'error', text });
  };

  const closeControlSocket = () => {
    clearControlSocketReconnect();
    const socket = controlSocketRef.current;
    controlSocketRef.current = null;
    controlSocketReadyRef.current = false;
    setControlSocketReady(false);
    controlSocketDeviceIdRef.current = null;
    controlSocketPendingRef.current = [];
    if (socket && socket.readyState <= WebSocket.OPEN) {
      socket.close();
    }
  };

  const flushControlSocketPending = () => {
    const socket = controlSocketRef.current;
    if (!socket || socket.readyState !== WebSocket.OPEN || !controlSocketReadyRef.current) return;
    while (controlSocketPendingRef.current.length) {
      const payload = controlSocketPendingRef.current.shift();
      if (payload) socket.send(JSON.stringify(payload));
    }
  };

  const connectControlSocket = (device: any) => {
    const runtimeTarget = getDeviceRuntimeTarget(device);
    if (!runtimeTarget || !isV3StreamingCapable(device) || device.status !== 'running') {
      closeControlSocket();
      return;
    }
    if (
      controlSocketRef.current &&
      controlSocketDeviceIdRef.current === device.id &&
      controlSocketRef.current.readyState <= WebSocket.OPEN
    ) {
      return;
    }

    closeControlSocket();
    controlSocketDeviceIdRef.current = device.id;
    controlSocketReportedRef.current = false;
    const socket = new WebSocket(createRuntimeControlSocketUrl());
    controlSocketRef.current = socket;

    socket.onopen = () => {
      socket.send(JSON.stringify(runtimeTarget));
    };
    socket.onmessage = (event) => {
      let data: any = null;
      try {
        data = JSON.parse(event.data);
      } catch {
        return;
      }
      if (data?.type === 'ready') {
        controlSocketReportedRef.current = false;
        controlSocketReadyRef.current = true;
        setControlSocketReady(true);
        flushControlSocketPending();
        return;
      }
      if (data?.type === 'error' && !controlSocketReportedRef.current) {
        controlSocketReportedRef.current = true;
        reportDirectTouchError(data.message || '低延迟控制通道异常，已自动降级');
      }
    };
    socket.onerror = () => {
      if (!controlSocketReportedRef.current) {
        controlSocketReportedRef.current = true;
        reportDirectTouchError('低延迟控制通道连接异常，已自动降级');
      }
    };
    socket.onclose = () => {
      if (controlSocketRef.current !== socket) return;
      controlSocketRef.current = null;
      controlSocketReadyRef.current = false;
      setControlSocketReady(false);
      if (activeDeviceIdRef.current === device.id) {
        clearControlSocketReconnect();
        controlSocketReconnectRef.current = window.setTimeout(() => {
          controlSocketReconnectRef.current = null;
          if (activeDeviceIdRef.current === device.id) {
            connectControlSocket(device);
          }
        }, CONTROL_WS_RECONNECT_DELAY);
      }
    };
  };

  const queueLowLatencyControl = (payload: LowLatencyControlPayload) => {
    const pending = controlSocketPendingRef.current;
    if (payload.action === 'touchmove') {
      const lastIndex = pending.length - 1;
      if (pending[lastIndex]?.action === 'touchmove') {
        pending[lastIndex] = payload;
        return;
      }
    }
    pending.push(payload);
  };

  const sendLowLatencyControl = (payload: LowLatencyControlPayload) => {
    const socket = controlSocketRef.current;
    if (!socket || socket.readyState !== WebSocket.OPEN) return false;

    queueLowLatencyControl(payload);
    flushControlSocketPending();
    return true;
  };

  const queueConnectingLowLatencyControl = (device: any, payload: LowLatencyControlPayload) => {
    if (!shouldUseRuntimeControl(device)) return false;
    connectControlSocket(device);
    const socket = controlSocketRef.current;
    if (!socket || socket.readyState !== WebSocket.CONNECTING) return false;
    queueLowLatencyControl(payload);
    return true;
  };

  const sendDirectTouch = async (device: any, action: DirectTouchAction, point: DevicePoint) => {
    const payload = { action, x: point.x, y: point.y, pointer_id: 1 };
    if (isRedroidDirectDevice(device)) return;
    if (
      shouldUseRuntimeControl(device) &&
      (sendLowLatencyControl(payload) || queueConnectingLowLatencyControl(device, payload))
    ) {
      return;
    }
    if (shouldUseRuntimeControl(device)) {
      await runtimeControlTouch(getControlPayload(device, payload));
      return;
    }
    await controlTouch(device.numericId, payload);
  };

  const flushDirectTouchQueue = () => {
    if (directTouchSendingRef.current || !directTouchQueueRef.current.length) return;
    const nextAction = directTouchQueueRef.current.shift();
    if (!nextAction) return;

    directTouchSendingRef.current = true;
    void sendDirectTouch(nextAction.device, nextAction.action, nextAction.point)
      .catch((error) => {
        reportDirectTouchError(normalizeApiErrorMessage(error, nextAction.errorMessage));
      })
      .finally(() => {
        directTouchSendingRef.current = false;
        if (directTouchQueueRef.current.length) {
          flushDirectTouchQueue();
        }
      });
  };

  const enqueueDirectTouchAction = (
    action: DirectTouchAction,
    point: DevicePoint,
    errorMessage = '实时控制失败'
  ) => {
    if (!activeDevice || !isDeviceControllable(activeDevice)) return;
    const nextAction = {
      device: activeDevice,
      action,
      point,
      errorMessage,
    };

    if (action === 'touchmove') {
      const lastIndex = directTouchQueueRef.current.length - 1;
      const lastAction = directTouchQueueRef.current[lastIndex];
      if (lastAction?.device?.id === nextAction.device.id && lastAction.action === 'touchmove') {
        directTouchQueueRef.current[lastIndex] = nextAction;
      } else {
        directTouchQueueRef.current.push(nextAction);
      }
    } else {
      directTouchQueueRef.current.push(nextAction);
    }

    flushDirectTouchQueue();
  };

  const resetDirectTouchQueue = () => {
    directTouchQueueRef.current = [];
    directTouchLastErrorRef.current = { text: '', at: 0 };
  };

  const flushPendingTouchMove = () => {
    if (!gestureStartRef.current?.directTouch || !pendingTouchMoveRef.current) return;
    const nextPoint = pendingTouchMoveRef.current;
    pendingTouchMoveRef.current = null;
    enqueueDirectTouchAction('touchmove', nextPoint, '拖动失败');
  };

  const releasePointerCaptureSafely = (event: ReactPointerEvent<HTMLDivElement>) => {
    try {
      if (event.currentTarget.hasPointerCapture?.(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
    } catch {
      // Some browsers throw when capture has already been released by the page.
    }
  };

  const clearGesture = (flushMove = true) => {
    if (touchMoveThrottleRef.current) {
      window.clearTimeout(touchMoveThrottleRef.current);
      touchMoveThrottleRef.current = null;
    }
    if (flushMove) {
      flushPendingTouchMove();
    }
    pendingTouchMoveRef.current = null;
    directTouchStartedRef.current = false;
    gestureStartRef.current = null;
    gesturePointerIdRef.current = null;
  };

  const isInteractiveSurfaceTarget = (target: EventTarget | null) => (
    target instanceof Element && Boolean(target.closest('[data-screen-control="true"]'))
  );

  const handlePreviewPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (isInteractiveSurfaceTarget(event.target)) return;
    if (!activeDevice || activeDevice.status !== 'running' || !isDeviceControllable(activeDevice)) return;
    connectControlSocket(activeDevice);
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    const point = mapViewportPointToDevice(event.clientX, event.clientY);
    if (!point) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    gesturePointerIdRef.current = event.pointerId;
    gestureStartRef.current = {
      x: point.x,
      y: point.y,
      clientX: event.clientX,
      clientY: event.clientY,
      at: Date.now(),
      directTouch: isV3StreamingCapable(activeDevice) && showRealtimeFrame,
    };
    if (isV3StreamingCapable(activeDevice) && showRealtimeFrame) {
      directTouchStartedRef.current = true;
      enqueueDirectTouchAction('touchdown', point, '按下失败');
    }
  };

  const handlePreviewPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (isInteractiveSurfaceTarget(event.target)) return;
    const start = gestureStartRef.current;
    if (!activeDevice || gesturePointerIdRef.current !== event.pointerId || !start?.directTouch) return;
    const point = mapViewportPointToDevice(event.clientX, event.clientY, true);
    if (!point) return;
    event.preventDefault();

    if (!directTouchStartedRef.current && Math.hypot(event.clientX - start.clientX, event.clientY - start.clientY) < 10) {
      return;
    }

    pendingTouchMoveRef.current = point;

    if (!directTouchStartedRef.current) {
      flushPendingTouchMove();
      return;
    }

    if (touchMoveThrottleRef.current) return;
    touchMoveThrottleRef.current = window.setTimeout(() => {
      touchMoveThrottleRef.current = null;
      flushPendingTouchMove();
    }, TOUCH_MOVE_INTERVAL);
  };

  const handlePreviewPointerCancel = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (gesturePointerIdRef.current !== event.pointerId) return;
    const start = gestureStartRef.current;
    const pendingMove = pendingTouchMoveRef.current;
    const shouldReleaseTouch = Boolean(start?.directTouch && directTouchStartedRef.current);
    const fallbackPoint = mapViewportPointToDevice(event.clientX, event.clientY, true);
    const releasePoint = pendingMove || fallbackPoint || (start ? { x: start.x, y: start.y } : null);

    releasePointerCaptureSafely(event);
    clearGesture(false);

    if (shouldReleaseTouch && releasePoint) {
      enqueueDirectTouchAction('touchup', releasePoint, '释放触摸失败');
    }
  };

  const handlePreviewPointerUp = async (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!activeDevice || activeDevice.status !== 'running' || !isDeviceControllable(activeDevice)) return;
    if (gesturePointerIdRef.current !== event.pointerId) return;

    const start = gestureStartRef.current;
    const mappedEndPoint = mapViewportPointToDevice(event.clientX, event.clientY, true);
    const pendingMove = pendingTouchMoveRef.current;
    releasePointerCaptureSafely(event);
    clearGesture(false);
    if (!start) return;

    event.preventDefault();
    const startPoint = { x: start.x, y: start.y };
    const endPoint = mappedEndPoint || pendingMove || (start.directTouch ? startPoint : null);
    if (!endPoint) return;
    const deltaX = event.clientX - start.clientX;
    const deltaY = event.clientY - start.clientY;
    const distance = Math.hypot(deltaX, deltaY);

    if (start.directTouch && showRealtimeFrame) {
      if (pendingMove) {
        enqueueDirectTouchAction('touchmove', pendingMove, '拖动失败');
      }
      enqueueDirectTouchAction('touchup', endPoint, '释放触摸失败');
      return;
    }

    try {
      setControllerLoading(true);
      const isTap = distance < 12 && Date.now() - start.at < 280;
      if (isTap) {
        if (isRedroidDirectDevice(activeDevice)) {
          await redroidDirectControlTap(getRedroidControlPayload(activeDevice, startPoint));
        } else if (shouldUseRuntimeControl(activeDevice)) {
          await runtimeControlTap(getControlPayload(activeDevice, startPoint));
        } else {
          await controlTap(activeDevice.numericId, startPoint);
        }
      } else {
        const swipePayload = {
          x1: startPoint.x,
          y1: startPoint.y,
          x2: endPoint.x,
          y2: endPoint.y,
          duration: 260,
        };
        if (isRedroidDirectDevice(activeDevice)) {
          await redroidDirectControlSwipe(getRedroidControlPayload(activeDevice, swipePayload));
        } else if (shouldUseRuntimeControl(activeDevice)) {
          await runtimeControlSwipe(getControlPayload(activeDevice, swipePayload));
        } else {
          await controlSwipe(activeDevice.numericId, swipePayload);
        }
      }
      if (!showRealtimeFrame) {
        await refreshDeviceScreenshots(activeDevice);
      }
    } catch (error) {
      setFeedback({ type: 'error', text: normalizeApiErrorMessage(error, '实时控制失败') });
    } finally {
      setControllerLoading(false);
    }
  };

  const handleRemoteKeyevent = async (keycode: number, label: string) => {
    if (!activeDevice || !isDeviceControllable(activeDevice)) return;
    connectControlSocket(activeDevice);
    const shouldRefreshAfterCommand = !showRealtimeFrame;
    const nextDevice = activeDevice;
    const sendKeyevent = () => {
      if (isRedroidDirectDevice(nextDevice)) {
        return redroidDirectControlKeyevent(getRedroidControlPayload(nextDevice, { keycode }));
      }
      if (shouldUseRuntimeControl(nextDevice) && sendLowLatencyControl({ action: 'keypress', keycode, pointer_id: 1 })) {
        return Promise.resolve();
      }
      return shouldUseRuntimeControl(nextDevice)
        ? runtimeControlKeyevent(getControlPayload(nextDevice, { keycode }))
        : controlKeyevent(nextDevice.numericId, { keycode });
    };
    if (!shouldRefreshAfterCommand) {
      setFeedback({ type: 'success', text: `${label} 已发送` });
      void sendKeyevent().catch((error) => {
        setFeedback({ type: 'error', text: normalizeApiErrorMessage(error, `${label} 发送失败`) });
      });
      return;
    }

    try {
      setControllerLoading(true);
      await sendKeyevent();
      setFeedback({ type: 'success', text: `${label} 已发送` });
      await refreshVisibleScreens();
    } catch (error) {
      setFeedback({ type: 'error', text: normalizeApiErrorMessage(error, `${label} 发送失败`) });
    } finally {
      setControllerLoading(false);
    }
  };

  const handleRemoteInput = async () => {
    if (!activeDevice || !isDeviceControllable(activeDevice) || !remoteText.trim()) return;
    connectControlSocket(activeDevice);
    const shouldRefreshAfterCommand = !showRealtimeFrame;
    const nextDevice = activeDevice;
    const nextText = remoteText.trim();
    const sendText = () => {
      if (isRedroidDirectDevice(nextDevice)) {
        return redroidDirectControlInput(getRedroidControlPayload(nextDevice, { text: nextText }));
      }
      return shouldUseRuntimeControl(nextDevice)
        ? runtimeControlInput(getControlPayload(nextDevice, { text: nextText }))
        : controlInput(nextDevice.numericId, { text: nextText });
    };
    if (!shouldRefreshAfterCommand) {
      setRemoteText('');
      setFeedback({ type: 'success', text: '文本已发送到设备' });
      void sendText().catch((error) => {
        setFeedback({ type: 'error', text: normalizeApiErrorMessage(error, '文本发送失败') });
      });
      return;
    }

    try {
      setControllerLoading(true);
      await sendText();
      setFeedback({ type: 'success', text: '文本已发送到设备' });
      setRemoteText('');
      await refreshVisibleScreens();
    } catch (error) {
      setFeedback({ type: 'error', text: normalizeApiErrorMessage(error, '文本发送失败') });
    } finally {
      setControllerLoading(false);
    }
  };

  const renderRunningScreen = (device: any, expanded = false) => {
    const screenshot = screenshots[device.id];
    if (screenshot) {
      return (
        <img
          src={screenshot.src}
          alt={device.name}
          className={cn('w-full h-full bg-white object-fill', !expanded && 'pointer-events-none')}
        />
      );
    }

    const lastUpdated = lastScreenshotAt[device.id];
    const lastUpdatedLabel = lastUpdated ? new Date(lastUpdated).toLocaleTimeString('zh-CN', { hour12: false }) : null;
    const issueLabel = screenshotIssues[device.id]?.text || getDeviceWallIssueLabel(device);

    if (!expanded && isOverviewLayout) {
      return (
        <div className="relative flex h-full w-full flex-col overflow-hidden bg-[#0f172a] text-white">
          <div className="absolute inset-0 bg-[linear-gradient(135deg,rgba(51,65,85,0.62)_0%,rgba(15,23,42,0.96)_56%,rgba(2,6,23,1)_100%)]" />
          <div className="absolute inset-x-0 top-0 h-10 bg-gradient-to-b from-white/10 to-transparent" />
          <div className="relative z-10 flex h-full min-h-0 flex-col justify-between px-1.5 pb-1.5 pt-5">
            <div className="flex min-h-0 flex-1 items-center justify-center">
              <div className="flex h-6 w-6 items-center justify-center rounded-full border border-white/15 bg-white/8 text-slate-200">
                <Radio className="h-3 w-3" />
              </div>
            </div>
            <div className="rounded-sm border border-white/10 bg-black/24 px-1 py-0.5 text-center text-[7px] font-black leading-none text-slate-200 backdrop-blur-sm">
              {issueLabel || lastUpdatedLabel || '等待画面'}
            </div>
          </div>
        </div>
      );
    }

    return (
      <div className="relative flex h-full w-full flex-col items-center justify-center bg-[radial-gradient(circle_at_top,_rgba(59,130,246,0.16),_transparent_48%),linear-gradient(180deg,#f8fafc_0%,#e2e8f0_100%)] px-2 py-4 text-slate-700">
        <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-white bg-white/80 shadow-[0_14px_32px_rgba(15,23,42,0.1)]">
          <Radio className="h-6 w-6 text-blue-600" />
        </div>
        <div className="max-w-[88%] text-center text-[12px] font-black leading-snug text-slate-900">
          {issueLabel || '等待首帧回传'}
        </div>
        <div className="mt-1.5 max-w-[88%] text-center text-[11px] font-medium leading-relaxed text-slate-500">
          当前未拿到截图帧，界面不会伪造手机内容
        </div>
        <div className="mt-3 flex max-w-[88%] items-center gap-1.5 rounded-full border border-slate-200 bg-white/80 px-2.5 py-1 text-[10px] font-semibold text-slate-600 shadow-sm">
          <UserCircle className="h-3 w-3 shrink-0 text-slate-400" />
          <span className="truncate">{device.account || '未挂载账号'}</span>
        </div>
        <div className="mt-3 flex max-w-[90%] flex-wrap items-center justify-center gap-1.5 text-[10px] text-slate-500">
          <span className="rounded-full border border-slate-200 bg-white/80 px-2 py-0.5">在线中</span>
          <span className="rounded-full border border-slate-200 bg-white/80 px-2 py-0.5">
            {lastUpdatedLabel ? `最近回传 ${lastUpdatedLabel}` : '尚无首帧时间'}
          </span>
        </div>
        <button
          onClick={(event) => {
            event.stopPropagation();
            refreshVisibleScreens();
          }}
          className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-bold text-slate-700 shadow-sm transition-colors hover:bg-slate-50"
        >
          <RefreshCw className="h-3 w-3" />
          重试
        </button>
      </div>
    );
  };

  const renderRealtimeErrorState = (device: any) => {
    const endpoint = getRealtimeEndpointLabel(streamSessions[device.id]) || device.ip;
    return (
      <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-slate-950 px-5 text-center text-white">
        <div className="flex h-12 w-12 items-center justify-center rounded-full border border-amber-300/30 bg-amber-400/10 text-amber-200 shadow-[0_0_34px_rgba(251,191,36,0.12)]">
          <AlertTriangle className="h-6 w-6" />
        </div>
        <div className="mt-4 text-sm font-black">实时画面暂未接入</div>
        <div className="mt-2 max-w-[16rem] text-xs font-medium leading-relaxed text-slate-300">
          {playerState.message || '当前没有收到 WebRTC 首帧，页面不会用截图伪装成实时画面。'}
        </div>
        <div className="mt-4 max-w-[16rem] rounded-xl border border-white/10 bg-white/5 px-3 py-2 font-mono text-[11px] font-semibold leading-relaxed text-slate-300">
          {endpoint}
        </div>
        <div className="mt-5 flex items-center gap-2">
          <button
            type="button"
            data-screen-control="true"
            onPointerDown={(event) => event.stopPropagation()}
            onClick={(event) => {
              event.stopPropagation();
              void handleRetryRealtimePlayer();
            }}
            className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white px-3 py-1.5 text-[12px] font-black text-slate-950 shadow-sm transition-colors hover:bg-slate-100"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            重新接入
          </button>
          <button
            type="button"
            data-screen-control="true"
            onPointerDown={(event) => event.stopPropagation()}
            onClick={(event) => {
              event.stopPropagation();
              void refreshDeviceScreenshots(device);
            }}
            className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3 py-1.5 text-[12px] font-bold text-white shadow-sm transition-colors hover:bg-white/15"
          >
            <Eye className="h-3.5 w-3.5" />
            刷新预览
          </button>
        </div>
        <div className="mt-4 max-w-[16rem] text-[11px] font-medium leading-relaxed text-slate-500">
          预览刷新只用于外面的投屏墙；进入控制页后以实时通道为准。
        </div>
      </div>
    );
  };

  const renderRealtimePlaceholder = (device: any) => (
    <div className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-slate-950 px-5 text-center text-white">
      <LoaderCircle className="h-8 w-8 animate-spin text-blue-300" />
      <div className="mt-4 text-sm font-black">{REALTIME_CONNECTING_LABEL}</div>
      <div className="mt-2 max-w-[15rem] text-xs font-medium leading-relaxed text-slate-300">
        正在建立 WebRTC 实时通道，画面接入后会直接显示在这里。
      </div>
      <button
        type="button"
        data-screen-control="true"
        onPointerDown={(event) => event.stopPropagation()}
        onClick={(event) => {
          event.stopPropagation();
          void handleRetryRealtimePlayer();
        }}
        className="mt-5 inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3 py-1.5 text-[12px] font-bold text-white shadow-sm transition-colors hover:bg-white/15"
      >
        <RefreshCw className="h-3.5 w-3.5" />
        重新接入实时
      </button>
      <div className="mt-4 max-w-[15rem] rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-[11px] font-medium leading-relaxed text-slate-300">
        {device.name} · {getRealtimeEndpointLabel(streamSessions[device.id]) || device.ip}
      </div>
    </div>
  );

  const activeSession = activeDevice ? streamSessions[activeDevice.id] : null;
  const activeBasePlayerUrl = activeSession?.webrtc?.player_url ? toAssetUrl(activeSession.webrtc.player_url) : '';
  const activeRealtimeEndpointLabel = getRealtimeEndpointLabel(activeSession);
  const activePlayerUrl = activeDevice
    ? appendPlayerParams(activeBasePlayerUrl, {
      client: `active-${activeDevice.id}`,
      token: '123',
      tshow: '0',
      pf: '1',
      dm: '0',
      portrait: '1',
      native_control: '0',
    })
    : '';
  const activeDeviceWantsRealtime =
    Boolean(activeDevice) &&
    activeDevice?.status === 'running' &&
    isV3StreamingCapable(activeDevice);
  const activeIsRedroidDirect = activeDevice ? isRedroidDirectDevice(activeDevice) : false;
  const canUseRealtimePlayer =
    activeDeviceWantsRealtime &&
    Boolean(activePlayerUrl);
  const showRealtimeFrame = canUseRealtimePlayer && playerState.mode !== 'error';
  const activeDeviceControllable = activeDevice ? isDeviceControllable(activeDevice) : false;
  const activeSupportsMytActions = Boolean(activeDevice?.numericId) && !activeIsRedroidDirect;
  const activeStatusLabel = activeDeviceWantsRealtime
    ? showRealtimeFrame ? '实时 WebRTC' : REALTIME_CONNECTING_LABEL
    : activeIsRedroidDirect ? '自建直控'
    : '兼容预览';
  const activeControlLabel = activeDeviceWantsRealtime && activeDeviceControllable
    ? (controlSocketReady ? REALTIME_CONTROL_READY_LABEL : '控制接入中')
    : '';
  const remoteCommandDisabled = !activeDeviceControllable || (controllerLoading && !showRealtimeFrame);
  const remoteInputDisabled = !activeDeviceControllable || (controllerLoading && !showRealtimeFrame);
  const activeDeviceModal = activeDevice ? createPortal(
    <>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={() => setActiveDevice(null)}
        className="fixed inset-0 bg-slate-50/96 backdrop-blur-sm z-[200]"
      />
      <motion.div
        initial={{ y: '20px', opacity: 0, scale: 0.95 }}
        animate={{ y: 0, opacity: 1, scale: 1 }}
        exit={{ y: '20px', opacity: 0, scale: 0.95 }}
        transition={{ type: 'spring', damping: 25, stiffness: 300 }}
        className={cn(
          'fixed inset-0 z-[210] flex flex-col overflow-hidden bg-[#eef3f8] transition-all duration-200',
          controlToolsExpanded && 'sm:inset-2 sm:rounded-[1.25rem] border border-slate-200 bg-white shadow-2xl'
        )}
      >
        <div className={cn(
          'flex shrink-0 items-center justify-between border-b px-4 py-3 text-slate-800 shadow-sm md:px-5',
          controlToolsExpanded
            ? 'border-slate-100 bg-white'
            : 'pointer-events-none absolute inset-x-0 top-0 z-40 border-transparent bg-transparent px-3 py-3 text-slate-800 shadow-none md:px-5'
        )}>
          <div className={cn(
            !controlToolsExpanded && 'pointer-events-auto max-w-[calc(100vw-7rem)] rounded-xl border border-slate-200 bg-white/92 px-3 py-2 text-slate-900 shadow-[0_12px_32px_rgba(15,23,42,0.12)] backdrop-blur-md sm:max-w-[24rem] md:px-4'
          )}>
            <h2 className={cn(
              'flex items-center gap-2 truncate font-black text-slate-900',
              controlToolsExpanded ? 'text-xl' : 'text-base md:text-lg'
            )}>
              <Smartphone className="h-5 w-5 shrink-0 text-blue-600" />
              <span className="truncate">{activeDevice.name}</span>
            </h2>
            <div className="mt-1 flex min-w-0 items-center gap-1.5 overflow-hidden font-mono text-sm text-slate-500 md:gap-2">
              <span className={cn(
                'flex min-w-0 items-center gap-1.5 rounded-md border px-2 py-1 text-[11px] font-bold md:px-2.5 md:text-xs',
                controlToolsExpanded
                  ? 'border-slate-200 bg-slate-50 text-slate-600'
                  : 'border-slate-200 bg-slate-50 text-slate-600'
              )}><Globe className="h-3.5 w-3.5 shrink-0" /> <span className="truncate">IPv4: {activeDevice.ip}</span></span>
              <span className={cn(
                'hidden items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-bold sm:flex',
                controlToolsExpanded
                  ? 'border-slate-200 bg-slate-50 text-slate-600'
                  : 'border-slate-200 bg-slate-50 text-slate-600'
              )}><Target className="w-3.5 h-3.5" /> ID: {activeDevice.id}</span>
            </div>
          </div>
          <button
            onClick={() => setActiveDevice(null)}
            className={cn(
              'pointer-events-auto group rounded-full border p-3 font-bold transition-colors',
              controlToolsExpanded
                ? 'border-slate-200 bg-slate-50 text-slate-500 shadow-sm hover:bg-slate-100 hover:text-slate-800'
                : 'border-slate-200 bg-white/95 p-2.5 text-slate-500 shadow-[0_14px_34px_rgba(15,23,42,0.14)] hover:bg-white hover:text-slate-800'
            )}
          >
            <X className={cn('group-hover:rotate-90 transition-transform duration-300', controlToolsExpanded ? 'h-6 w-6' : 'h-5 w-5')} />
          </button>
        </div>

        <div className={cn(
          'flex-1 min-h-0 overflow-y-auto p-2 bg-slate-50/50 lg:overflow-hidden',
          !controlToolsExpanded && 'overflow-hidden bg-[#eef3f8] p-0 md:p-0'
        )}>
          <div className={cn(
            'h-full flex flex-col lg:flex-row gap-3 min-h-0',
            !controlToolsExpanded && 'gap-0 lg:gap-0'
          )}>
            <div className={cn(
              'w-full flex flex-col transition-all duration-200',
              controlToolsExpanded
                ? 'relative min-h-[620px] bg-white rounded-2xl shadow-sm border border-slate-200 lg:min-h-0 lg:min-w-0 lg:flex-[1_1_auto]'
                : 'h-full min-h-0 bg-[linear-gradient(180deg,#f8fbff_0%,#edf2f8_56%,#e5ebf3_100%)] rounded-none shadow-none border-0 lg:flex-1'
            )}>
            <div className={cn(
              'flex items-center justify-between border-b border-slate-100 px-3 py-2.5 md:px-4',
              !controlToolsExpanded && 'absolute left-1/2 top-3 z-40 w-[min(620px,calc(100vw-34rem))] -translate-x-1/2 justify-between gap-2 rounded-xl border border-slate-200 bg-white/93 px-3 py-2 shadow-[0_12px_34px_rgba(15,23,42,0.1)] backdrop-blur-md max-xl:left-auto max-xl:right-20 max-xl:w-auto max-xl:translate-x-0'
            )}>
              <h3 className={cn(
                'text-sm font-bold text-slate-800 flex items-center',
                !controlToolsExpanded && 'min-w-0'
              )}>
                <div className={cn(
                  'mr-2.5 rounded-full shadow-[0_0_8px_#f43f5e]',
                  showRealtimeFrame ? 'h-2.5 w-2.5 bg-emerald-500' : 'h-2.5 w-2.5 animate-pulse bg-rose-500'
                )}></div>
                <span className={cn(!controlToolsExpanded && 'truncate')}>
                  {controlToolsExpanded ? '实时操作监视' : activeDevice.name}
                </span>
              </h3>
              <div className="flex items-center gap-2">
                <div className={cn(
                'text-xs font-mono px-2.5 py-1 rounded-md border font-bold',
                controlToolsExpanded
                  ? 'text-slate-600 bg-slate-50 border-slate-200'
                  : showRealtimeFrame
                    ? 'text-emerald-700 bg-emerald-50 border-emerald-200'
                    : activeDeviceWantsRealtime
                      ? 'text-blue-700 bg-blue-50 border-blue-200'
                      : 'text-slate-700 bg-white border-slate-200'
                )}>
                  {activeStatusLabel}
                </div>
                {activeControlLabel && (
                  <div className={cn(
                    'hidden rounded-md border px-2.5 py-1 text-xs font-bold sm:block',
                    controlSocketReady
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                      : 'border-slate-200 bg-white text-slate-500'
                  )}>
                    {activeControlLabel}
                  </div>
                )}
                {activeDeviceWantsRealtime && (
                  <button
                    type="button"
                    data-screen-control="true"
                    onPointerDown={(event) => event.stopPropagation()}
                    onClick={() => void handleRetryRealtimePlayer()}
                    className="inline-flex items-center justify-center rounded-full border border-slate-200 bg-white p-1.5 text-slate-600 shadow-sm transition-colors hover:bg-slate-50 hover:text-slate-900"
                    title="重新接入实时画面"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                  </button>
                )}
                <button
                  onClick={() => setControlToolsExpanded((prev) => !prev)}
                  className={cn(
                    'inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[12px] font-bold shadow-sm transition-colors',
                    controlToolsExpanded
                      ? 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      : 'border-slate-900 bg-slate-900 text-white hover:bg-slate-800'
                  )}
                >
                  {controlToolsExpanded ? <PanelRightClose className="w-3.5 h-3.5" /> : <PanelRightOpen className="w-3.5 h-3.5" />}
                  {controlToolsExpanded ? '收起控制区' : '展开控制区'}
                </button>
              </div>
            </div>

            <div
              ref={previewSurfaceRef}
              onPointerDown={handlePreviewPointerDown}
              onPointerMove={handlePreviewPointerMove}
              onPointerUp={(event) => void handlePreviewPointerUp(event)}
              onPointerCancel={handlePreviewPointerCancel}
              onLostPointerCapture={handlePreviewPointerCancel}
              className={cn(
                'relative flex flex-1 cursor-default items-center justify-center overflow-hidden touch-none',
                    controlToolsExpanded
                      ? 'group min-h-0 bg-[#0f172a] p-2 md:p-3'
                      : 'min-h-0 bg-transparent px-2 pb-3 pt-[4rem] md:px-6 md:pb-4 md:pt-[4rem]'
              )}
            >
              {!controlToolsExpanded && (
                <div className="pointer-events-none absolute left-5 top-5 z-30 hidden w-[220px] rounded-xl border border-slate-200 bg-white/86 p-3 text-slate-800 shadow-[0_12px_34px_rgba(15,23,42,0.1)] backdrop-blur-md xl:block">
                  <div className="flex items-center gap-2 text-[13px] font-black">
                    <Smartphone className="h-4 w-4 text-blue-600" />
                    <span className="truncate">{activeDevice.slotLabel || activeDevice.name}</span>
                  </div>
                  <div className="mt-2 grid grid-cols-1 gap-1.5 text-[11px] font-bold text-slate-500">
                    <span className="truncate rounded-md border border-slate-200 bg-slate-50 px-2 py-1">IP {activeDevice.ip}</span>
                    <span className="truncate rounded-md border border-slate-200 bg-slate-50 px-2 py-1">ID {activeDevice.id}</span>
                  </div>
                </div>
              )}
              <div className={cn(
                'flex h-full min-h-0 w-full max-w-full flex-col items-center justify-center',
                controlToolsExpanded ? 'gap-2' : 'gap-3'
              )}>
                <div
                  ref={phoneFrameRef}
                  className={cn(
                    'relative w-auto max-w-full overflow-hidden bg-white border',
                    controlToolsExpanded
                      ? 'h-[calc(100%_-_3.75rem)] max-h-[calc(100%_-_3.75rem)] rounded-[1.25rem] border-slate-700 shadow-[0_18px_52px_rgba(0,0,0,0.38)]'
                      : 'h-[calc(100%_-_3.6rem)] max-h-[calc(100%_-_3.6rem)] rounded-[1.15rem] border-slate-300 shadow-[0_22px_64px_rgba(15,23,42,0.16)]'
                  )}
                  style={{ aspectRatio: PHONE_DISPLAY_ASPECT_RATIO }}
                >
                  {activeDevice.status === 'running' ? (
                    <div className="w-full h-full bg-white flex flex-col relative overflow-hidden">
                      {activeDeviceWantsRealtime ? (
                        <>
                          {showRealtimeFrame ? (
                            <iframe
                              src={activePlayerUrl}
                              title={`${activeDevice.name} 实时投屏`}
                              className="pointer-events-none absolute inset-0 z-10 h-full w-full bg-black"
                              allow="fullscreen; autoplay"
                              loading="eager"
                              onLoad={() => {
                                startPlayerHandshakeTimeout();
                                setPlayerState((prev) => (
                                  prev.mode === 'ready' || prev.mode === 'error'
                                    ? prev
                                    : { mode: 'loading', message: '等待实时画面首帧...' }
                                ));
                              }}
                              onError={() => setPlayerState({ mode: 'loading', message: '实时播放器载入失败，正在等待重新接入...' })}
                            />
                          ) : (
                            renderRealtimePlaceholder(activeDevice)
                          )}
                          {playerState.mode === 'loading' && playerState.message && (
                            <div className="absolute inset-x-4 bottom-5 z-20 rounded-2xl bg-slate-950/78 px-4 py-2 text-center text-[12px] font-bold leading-relaxed text-white shadow-lg backdrop-blur-md">
                              {playerState.message}
                            </div>
                          )}
                          {playerState.mode === 'error' && showRealtimeFrame && (
                            <div className="absolute inset-x-4 bottom-5 z-20 rounded-2xl border border-amber-200 bg-amber-50/95 px-4 py-2 text-center text-[12px] font-bold leading-relaxed text-amber-900 shadow-lg backdrop-blur-md">
                              {playerState.message}
                            </div>
                          )}
                          {playerState.mode === 'loading' && activeSession?.webrtc?.tcp_reachable === false && (
                            <div className="absolute inset-x-5 top-5 z-20 rounded-2xl border border-amber-300/60 bg-amber-50/95 px-4 py-3 text-center text-[12px] font-bold leading-relaxed text-amber-900 shadow-lg backdrop-blur-md">
                              实时端口暂时不可达：{activeRealtimeEndpointLabel || '未返回端口'}。请确认穿透已开放 TCP xx07 和 UDP xx08。
                            </div>
                          )}
                          {playerState.mode === 'error' && renderRealtimeErrorState(activeDevice)}
                        </>
                      ) : (
                        renderRunningScreen(activeDevice, true)
                      )}
                    </div>
                  ) : (
                    <div className="flex flex-col items-center justify-center text-slate-500 w-full h-full bg-slate-100">
                      <Monitor className="w-12 h-12 mb-4 opacity-50" />
                      <span className="text-sm tracking-widest uppercase font-bold">No Signal</span>
                    </div>
                  )}
                </div>
                <div
                  onPointerDown={(event) => event.stopPropagation()}
                  className={cn(
                    'pointer-events-auto flex h-12 shrink-0 items-center justify-center gap-2.5 px-3',
                    controlToolsExpanded
                      ? 'rounded-2xl border border-slate-700 bg-slate-900 shadow-sm'
                      : 'rounded-full border border-slate-200 bg-white/92 px-3 shadow-[0_14px_40px_rgba(15,23,42,0.13)] backdrop-blur-md'
                  )}
                >
                  <button
                    type="button"
                    onClick={() => void handleRemoteKeyevent(4, '返回')}
                    disabled={remoteCommandDisabled}
                    className="flex h-10 w-10 items-center justify-center rounded-full border border-slate-200 bg-slate-50 text-slate-700 transition-colors hover:bg-white hover:text-slate-950 disabled:opacity-50"
                    title="返回"
                  >
                    <ArrowLeft className="h-5 w-5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleRemoteKeyevent(3, 'Home')}
                    disabled={remoteCommandDisabled}
                    className="flex h-10 w-10 items-center justify-center rounded-full border border-slate-200 bg-slate-50 text-slate-700 transition-colors hover:bg-white hover:text-slate-950 disabled:opacity-50"
                    title="Home"
                  >
                    <Home className="h-5 w-5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleRemoteKeyevent(187, '任务视图')}
                    disabled={remoteCommandDisabled}
                    className="flex h-10 w-10 items-center justify-center rounded-full border border-slate-200 bg-slate-50 text-slate-700 transition-colors hover:bg-white hover:text-slate-950 disabled:opacity-50"
                    title="任务"
                  >
                    <SquareStack className="h-5 w-5" />
                  </button>
                </div>
              </div>
            </div>
            {controlToolsExpanded && playerState.message && (
              <div className={cn(
                'pointer-events-none absolute left-4 bottom-4 z-30 max-w-[520px] rounded-2xl border px-4 py-3 text-sm font-medium shadow-2xl backdrop-blur-md',
                playerState.mode === 'error' ? 'border-amber-200 bg-amber-50/92 text-amber-800' : 'border-blue-200 bg-blue-50/92 text-blue-700'
              )}>
                <div className="flex items-start gap-2">
                  {playerState.mode === 'error' ? <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> : <Eye className="mt-0.5 h-4 w-4 shrink-0" />}
                  <span>{playerState.message}</span>
                </div>
              </div>
            )}
            </div>

            {controlToolsExpanded && (
            <div className="w-full lg:w-[300px] xl:w-[320px] 2xl:w-[340px] lg:shrink-0 lg:min-h-0 lg:overflow-y-auto lg:pr-1 custom-scrollbar">
            <div className="flex flex-col space-y-4">
            <div className="bg-white rounded-3xl p-5 shadow-sm border border-slate-200">
              <h3 className="text-sm font-bold text-slate-800 mb-5 flex items-center gap-2"><Settings className="w-4 h-4 text-slate-400" /> 设备基础控制</h3>
              <div className="grid grid-cols-2 gap-4">
                <button onClick={() => handleStartStop('restart')} disabled={controllerLoading || !activeSupportsMytActions} className="flex items-center justify-center gap-2.5 p-4 rounded-2xl border border-slate-200 bg-slate-50 hover:border-slate-300 hover:bg-white text-[15px] font-bold text-slate-700 transition-all shadow-sm disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400 group">
                  <Power className="w-5 h-5 text-rose-500 group-hover:scale-110 transition-transform" /> 安全重启
                </button>
                <button disabled title="后端暂未提供投屏页动态 IP 轮换接口" className="flex items-center justify-center gap-2.5 p-4 rounded-2xl border border-slate-200 bg-slate-100 text-[15px] font-bold text-slate-400 transition-all shadow-sm cursor-not-allowed">
                  <Globe className="w-5 h-5 text-blue-500 group-hover:scale-110 transition-transform" /> 动态IP轮换
                </button>
                <button disabled title="后端暂未提供软改机型接口" className="flex items-center justify-center gap-2.5 p-4 rounded-2xl border border-slate-200 bg-slate-100 text-[15px] font-bold text-slate-400 transition-all shadow-sm cursor-not-allowed">
                  <Edit3 className="w-5 h-5 text-emerald-500 group-hover:scale-110 transition-transform" /> 软改机型
                </button>
                <button onClick={refreshVisibleScreens} className="flex items-center justify-center gap-2.5 p-4 rounded-2xl border border-slate-200 bg-slate-50 hover:border-slate-300 hover:bg-white text-[15px] font-bold text-slate-700 transition-all shadow-sm group">
                  <RefreshCw className="w-5 h-5 text-amber-500 group-hover:rotate-180 transition-transform duration-500" /> 刷新画面
                </button>
              </div>
            </div>

            <div className="bg-white rounded-3xl p-5 shadow-sm border border-slate-200 flex flex-col">
              <h3 className="text-sm font-bold text-slate-800 mb-5 flex items-center justify-between">
                <span className="flex items-center gap-2"><UserCircle className="w-4 h-4 text-slate-400" /> 当前挂载账号资源</span>
                <span className="text-xs bg-emerald-50 text-emerald-600 px-3 py-1 rounded-md border border-emerald-200 font-bold shadow-sm">● 环境安全</span>
              </h3>

              <div className="flex items-center gap-5 p-5 bg-slate-50 hover:bg-slate-100 transition-colors rounded-2xl border border-slate-200 mb-6 cursor-pointer">
                <div className="w-16 h-16 rounded-full bg-white border-4 border-slate-100 shadow-sm flex items-center justify-center overflow-hidden shrink-0">
                  <UserCircle className="w-10 h-10 text-slate-300" />
                </div>
                <div className="flex-1">
                  <div className="text-lg font-black text-slate-800 tracking-wide">{activeDevice.account}</div>
                  <div className="text-xs text-slate-600 mt-1.5 font-bold bg-white inline-flex items-center px-2 py-0.5 rounded border border-slate-200 shadow-sm">策略组: 小红书种草矩阵</div>
                </div>
                <button disabled title="后端暂未提供快速脱更接口" className="px-5 py-2.5 bg-slate-100 border border-slate-200 text-slate-400 rounded-xl text-sm font-bold transition-all shadow-sm cursor-not-allowed">快速脱更</button>
              </div>

              <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                <div className="rounded-2xl border-2 border-indigo-100 bg-indigo-50/50 p-5">
                  <div className="flex items-center gap-3 text-indigo-700">
                    <Heart className="w-7 h-7 fill-indigo-100" />
                    <span className="text-[15px] font-black">实时推流控制</span>
                  </div>
                  <div className="mt-4 flex gap-2">
                    <button onClick={() => handleStartStop('start')} disabled={controllerLoading || !activeSupportsMytActions} className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-bold text-white disabled:bg-slate-300">启动推流</button>
                    <button onClick={() => handleStartStop('stop')} disabled={controllerLoading || !activeSupportsMytActions} className="rounded-xl border border-indigo-200 bg-white px-4 py-2 text-sm font-bold text-indigo-700 disabled:border-slate-200 disabled:text-slate-400">停止推流</button>
                  </div>
                </div>

                <div className="rounded-2xl border-2 border-purple-100 bg-purple-50/50 p-5">
                  <div className="flex items-center gap-3 text-purple-700">
                    <Target className="w-7 h-7" />
                    <span className="text-[15px] font-black">执行最新发布计划</span>
                  </div>
                  <div className="mt-4 space-y-2">
                    <input value={profileNickname} onChange={(e) => setProfileNickname(e.target.value)} placeholder="新昵称" className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-blue-500" />
                    <input type="file" onChange={(e) => setProfileAvatarFile(e.target.files?.[0] || null)} className="w-full text-xs text-slate-500" />
                    <div className="flex gap-2">
                      <button onClick={handleUpdateProfile} disabled={controllerLoading || !activeSupportsMytActions} className="rounded-xl bg-purple-600 px-4 py-2 text-sm font-bold text-white disabled:bg-slate-300">更新资料</button>
                      <button onClick={refreshVisibleScreens} className="rounded-xl border border-purple-200 bg-white px-4 py-2 text-sm font-bold text-purple-700">刷新预览</button>
                    </div>
                  </div>
                </div>
              </div>

              <div className="mt-4 rounded-2xl border border-slate-200 bg-slate-50 p-4">
                <div className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-3">实时远程控制</div>
                <div className="grid grid-cols-3 gap-3">
                  <button onClick={() => void handleRemoteKeyevent(3, 'Home')} disabled={remoteCommandDisabled} className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-bold text-slate-700 disabled:opacity-50">Home</button>
                  <button onClick={() => void handleRemoteKeyevent(4, '返回')} disabled={remoteCommandDisabled} className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-bold text-slate-700 disabled:opacity-50">返回</button>
                  <button onClick={() => void handleRemoteKeyevent(187, '任务视图')} disabled={remoteCommandDisabled} className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-bold text-slate-700 disabled:opacity-50">任务</button>
                </div>
                <div className="mt-3 flex gap-2">
                  <input
                    value={remoteText}
                    onChange={(e) => setRemoteText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void handleRemoteInput();
                      }
                    }}
                    placeholder="输入要发送到手机的文字"
                    className="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-blue-500"
                  />
                  <button onClick={() => void handleRemoteInput()} disabled={remoteInputDisabled || !remoteText.trim()} className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-bold text-white disabled:bg-slate-300">
                    发送
                  </button>
                </div>
              </div>

              <div className="mt-4 rounded-2xl border border-slate-200 bg-slate-50 p-4">
                <div className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-3">发笔记</div>
                <div className="space-y-2">
                  <input value={notePublishTitle} onChange={(e) => setNotePublishTitle(e.target.value)} placeholder="标题" className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-blue-500" />
                  <textarea value={notePublishBody} onChange={(e) => setNotePublishBody(e.target.value)} placeholder="正文" className="min-h-24 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-blue-500" />
                  <div className="flex justify-end">
                    <button onClick={handlePublishNote} disabled={controllerLoading || !activeSupportsMytActions} className="rounded-xl bg-rose-600 px-4 py-2 text-sm font-bold text-white disabled:bg-slate-300">发布笔记</button>
                  </div>
                </div>
              </div>
            </div>
            </div>
            </div>
            )}
          </div>
        </div>
      </motion.div>
    </>,
    document.body
  ) : null;

  useEffect(() => {
    const handlePlayerMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (!event.data || event.data.type !== 'yunzhen-player-status') return;

      const clientId = String(event.data.client_id || '');
      const state = event.data.state;
      const text = event.data.text || '';
      if (clientId.startsWith('active-')) {
        const deviceId = clientId.slice(7);
        if (deviceId !== activeDeviceIdRef.current) return;
      } else if (clientId) {
        return;
      }

      if (state === 'loading') {
        startPlayerHandshakeTimeout();
        setPlayerState((prev) => (
          prev.mode === 'error'
            ? prev
            : { mode: 'loading', message: text || '正在连接实时画面...' }
        ));
        return;
      }
      if (state === 'ready') {
        clearPlayerHandshakeTimeout();
        setPlayerState({ mode: 'ready', message: '' });
        return;
      }
      if (state === 'playing') {
        clearPlayerHandshakeTimeout();
        setPlayerState({ mode: 'ready', message: '' });
        return;
      }
      if (state === 'error') {
        clearPlayerHandshakeTimeout();
        setPlayerState({ mode: 'loading', message: text || '实时画面连接中断，正在保持实时通道...' });
        scheduleActivePlayerReconnect();
        return;
      }
      if (state === 'closed') {
        startPlayerHandshakeTimeout();
        setPlayerState({ mode: 'loading', message: text || '实时画面重连中...' });
        scheduleActivePlayerReconnect();
      }
    };

    window.addEventListener('message', handlePlayerMessage);
    return () => {
      clearPlayerHandshakeTimeout();
      window.removeEventListener('message', handlePlayerMessage);
    };
  }, []);

  useEffect(() => {
    resetDirectTouchQueue();
    closeControlSocket();
  }, [activeDevice?.id]);

  return (
    <div className="h-full min-h-0 flex flex-col overflow-hidden bg-[#f4f7fb] text-slate-900 font-sans">
      <div className="shrink-0 border-b border-slate-200 bg-white/94 px-2.5 py-1.5 shadow-sm backdrop-blur-xl">
        <div className="flex flex-col gap-1.5 xl:flex-row xl:items-center xl:justify-between">
          <div className="flex min-w-0 flex-1 items-center gap-2 overflow-x-auto no-scrollbar">
            <div className="flex shrink-0 items-center gap-2 pr-1">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-900 text-white shadow-sm">
                <Monitor className="h-4 w-4" />
              </div>
              <div className="min-w-[120px]">
                <div className="text-[13px] font-black leading-tight text-slate-950">投屏墙</div>
                <div className="text-[10px] font-semibold text-slate-500">
                  {deviceGroupCount} 台设备 · {devices.length} 个坑位 · {runningDeviceCount} 运行
                </div>
              </div>
            </div>

            <div className="relative min-w-[170px] shrink-0 lg:min-w-[220px]">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="搜索设备 / 坑位 / IP"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="h-8 w-full rounded-lg border border-slate-200 bg-slate-50 pl-9 pr-3 text-[13px] font-semibold text-slate-800 outline-none transition-all placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:ring-4 focus:ring-blue-500/10"
              />
            </div>

            <div className="flex h-8 shrink-0 items-center rounded-lg border border-slate-200 bg-slate-50 pl-2">
              <LayoutGrid className="h-4 w-4 text-slate-500" />
              <select
                value={layoutMode}
                onChange={(e) => setLayoutMode(e.target.value)}
                className="h-full bg-transparent pl-1.5 pr-2 text-[13px] font-black text-slate-700 outline-none [&>option]:bg-white"
              >
                {LAYOUT_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>{opt.label}</option>
                ))}
                <option value="custom">自定义</option>
              </select>
              {layoutMode === 'custom' && (
                <div className="mr-2 flex items-center gap-1 border-l border-slate-200 pl-2">
                  <input type="number" min="1" max="10" value={customCols} onChange={(e) => setCustomCols(parseInt(e.target.value) || 1)} className="h-6 w-10 rounded-md border border-slate-200 bg-white text-center text-xs font-bold outline-none focus:border-blue-500" title="列数" />
                  <span className="text-xs font-black text-slate-400">x</span>
                  <input type="number" min="1" max="10" value={customRows} onChange={(e) => setCustomRows(parseInt(e.target.value) || 1)} className="h-6 w-10 rounded-md border border-slate-200 bg-white text-center text-xs font-bold outline-none focus:border-blue-500" title="行数" />
                </div>
              )}
            </div>

            <div className="flex h-8 shrink-0 items-center rounded-lg border border-slate-200 bg-white p-0.5">
              <button
                type="button"
                onClick={() => setActiveHostFilter('all')}
                className={cn(
                  'h-7 rounded-md px-2.5 text-[11px] font-black transition-colors',
                  activeHostFilter === 'all'
                    ? 'bg-slate-900 text-white shadow-sm'
                    : 'text-slate-600 hover:bg-slate-100'
                )}
              >
                全部 {devices.length}
              </button>
              {hostGroups.map((group, index) => (
                <button
                  key={group.key}
                  type="button"
                  onClick={() => setActiveHostFilter(group.key)}
                  className={cn(
                    'flex h-7 items-center gap-1.5 rounded-md px-2.5 text-[11px] font-black transition-colors',
                    activeHostFilter === group.key
                      ? getHostGroupTheme(index).active
                      : 'text-slate-600 hover:bg-slate-100'
                  )}
                  title={`${group.label} · ${group.hostIp || '--'} · ${group.devices.length} 个坑位`}
                >
                  <span className={cn('h-1.5 w-1.5 rounded-full', activeHostFilter === group.key ? 'bg-white' : getHostGroupTheme(index).marker)} />
                  <span>设备{index + 1}</span>
                  <span className={cn(activeHostFilter === group.key ? 'text-white/75' : 'text-slate-400')}>
                    {group.runningCount}/{group.devices.length}
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2 overflow-x-auto no-scrollbar">
            {dedupedCount > 0 && (
              <span className="hidden rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-1 text-[10px] font-bold text-emerald-700 xl:inline-flex">
                已合并 {dedupedCount} 条重复记录
              </span>
            )}
            {slotResult.source === 'api' && (
              <span className="hidden rounded-lg border border-blue-200 bg-blue-50 px-2 py-1 text-[10px] font-bold text-blue-700 2xl:inline-flex">
                按宿主和坑位顺序
              </span>
            )}
            <button
              onClick={() => (selectionMode ? leaveSelectionMode() : enterSelectionMode())}
              className={cn(
                'flex h-8 shrink-0 items-center rounded-lg border px-2.5 text-[13px] font-black shadow-sm transition-colors active:scale-95',
                selectionMode
                  ? 'border-blue-600 bg-blue-600 text-white hover:bg-blue-500'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              )}
            >
              <CheckSquare className="mr-2 h-4 w-4" />
              {selectionMode ? '退出选择' : '选择模式'}
            </button>
            <button onClick={refreshVisibleScreens} className="flex h-8 shrink-0 items-center rounded-lg border border-slate-200 bg-white px-2.5 text-[13px] font-black text-slate-700 shadow-sm transition-colors hover:bg-slate-50 active:scale-95">
              <RefreshCw className="mr-2 h-4 w-4" />
              刷新
            </button>
          </div>
        </div>
      </div>

      {feedback && (
        <div className={cn(
          'mx-3 mt-2 shrink-0 rounded-lg border px-4 py-2 text-sm font-semibold shadow-sm',
          feedback.type === 'error' && 'border-rose-200 bg-rose-50 text-rose-700',
          feedback.type === 'success' && 'border-emerald-200 bg-emerald-50 text-emerald-700',
          feedback.type === 'info' && 'border-blue-200 bg-blue-50 text-blue-700'
        )}>
          {feedback.text}
        </div>
      )}

      <div ref={wallScrollRef} className="flex-1 min-h-0 overflow-auto bg-[#151b24] px-1.5 py-1.5 custom-scrollbar">
        <div
          className={cn(
            'flex min-h-full min-w-full flex-col',
            isOverviewLayout ? 'w-full' : 'w-max'
          )}
          style={{ gap: `${WALL_GROUP_GAP_PX}px` }}
        >
          {displayedHostGroups.map((group, groupIndex) => {
            const theme = getHostGroupTheme(groupIndex);
            return (
              <section
                key={group.key}
                className={cn(
                  isOverviewLayout
                    ? 'grid min-w-max items-stretch'
                    : 'min-w-max'
                )}
                style={isOverviewLayout ? {
                  gridTemplateColumns: `${WALL_OVERVIEW_GROUP_LABEL_WIDTH_PX}px minmax(0, max-content)`,
                  gap: `${WALL_GRID_GAP_PX}px`,
                } : undefined}
              >
                <div className={cn(
                  isOverviewLayout
                    ? 'sticky left-0 z-20 flex min-h-full flex-col items-center justify-center gap-1 rounded-md border border-white/10 bg-[#1f2937]/95 px-1 py-1 text-center text-white shadow-sm backdrop-blur'
                    : 'mb-1 flex h-6 items-center justify-between gap-2 rounded-md border border-white/10 bg-white/[0.06] px-2 text-white shadow-sm backdrop-blur'
                )}>
                  <div className={cn(
                    isOverviewLayout
                      ? 'flex min-w-0 flex-col items-center gap-1'
                      : 'flex min-w-0 items-center gap-2'
                  )}>
                    <span className={cn('h-1.5 w-1.5 shrink-0 rounded-full ring-2 ring-white/12', theme.marker)} />
                    <span className={cn(
                      'font-black',
                      isOverviewLayout ? 'text-[10px] leading-none' : 'text-[11px]'
                    )}>设备{groupIndex + 1}</span>
                    <span className={cn(
                      'font-mono font-semibold text-slate-300',
                      isOverviewLayout ? 'max-w-[48px] truncate text-[8px] leading-none' : 'text-[10px]'
                    )}>{group.hostIp || '--'}</span>
                    <span className={cn(
                      'rounded border border-white/10 bg-white/10 font-black leading-none text-slate-200',
                      isOverviewLayout ? 'px-1 py-0.5 text-[8px]' : 'px-1.5 py-0.5 text-[9px]'
                    )}>
                      {group.runningCount}/{group.devices.length} 运行
                    </span>
                  </div>
                  <div className={cn(
                    'flex shrink-0 items-center gap-1.5',
                    isOverviewLayout && 'mt-0.5 flex-col gap-1'
                  )}>
                    <button
                      type="button"
                      data-card-control="true"
                      onClick={() => {
                        setSelectionMode(true);
                        toggleHostGroup(group.devices);
                      }}
                      className={cn(
                        'rounded border border-white/10 bg-white/10 font-black leading-none text-slate-200 transition-colors hover:bg-white/15',
                        isOverviewLayout ? 'px-1.5 py-1 text-[8px]' : 'px-2 py-0.5 text-[9px]'
                      )}
                      title={group.devices.every((device) => selected.includes(device.id)) ? '取消本组选择' : '选择本组'}
                    >
                      {isOverviewLayout ? <CheckSquare className="h-3 w-3" /> : group.devices.every((device) => selected.includes(device.id)) ? '取消本组' : '选择本组'}
                    </button>
                    {selectionMode && !isOverviewLayout && (
                      <span className="hidden rounded bg-blue-500/20 px-2 py-0.5 text-[9px] font-black leading-none text-blue-100 sm:inline-flex">
                        点击屏幕选择
                      </span>
                    )}
                  </div>
                </div>
                <motion.div
                  className="grid content-start justify-start"
                  style={wallGridStyle}
                  variants={containerVariants}
                  initial="hidden"
                  animate="visible"
                  key={`${group.key}-${layoutMode}-${currentLayout.cols}-${currentLayout.rows}`}
                >
                  {group.devices.map((device: any) => (
                    <motion.div
                      variants={itemVariants}
                      key={device.id}
                      role={device.status === 'running' && isDeviceControllable(device) ? 'button' : undefined}
                      tabIndex={device.status === 'running' && isDeviceControllable(device) ? 0 : undefined}
                      onClick={(event) => {
                        if (isCardControlTarget(event.target)) return;
                        if (selectionMode) {
                          toggleSelect(device.id);
                          return;
                        }
                        if (device.status === 'running' && isDeviceControllable(device)) {
                          void openDevice(device);
                        }
                      }}
                      onKeyDown={(event) => {
                        if (device.status !== 'running' || !isDeviceControllable(device)) return;
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault();
                          void openDevice(device);
                        }
                      }}
                      className={cn(
                        'group relative flex min-h-0 overflow-hidden border bg-black transition-all',
                        isOverviewLayout
                          ? 'rounded-[5px] shadow-[0_4px_14px_rgba(0,0,0,0.24)]'
                          : 'rounded-md shadow-[0_8px_22px_rgba(0,0,0,0.28)]',
                        selectionMode ? 'cursor-pointer' : device.status === 'running' && isDeviceControllable(device) && 'cursor-pointer',
                        selected.includes(device.id)
                          ? 'z-10 border-blue-400 ring-2 ring-blue-400 shadow-[0_0_0_1px_rgba(96,165,250,0.35),0_16px_36px_rgba(37,99,235,0.26)]'
                          : 'z-0 border-white/10 hover:border-white/35 hover:shadow-[0_12px_28px_rgba(0,0,0,0.36)]'
                      )}
                      data-wall-device-id={device.id}
                    >
                      <div className={cn('absolute inset-x-0 top-0 z-30 h-0.5', theme.marker)} />
                      <div className={cn(
                        'absolute z-40 flex items-start justify-between gap-1',
                        isOverviewLayout ? 'left-0.5 right-0.5 top-0.5' : 'left-1 right-1 top-1'
                      )}>
                        <div className="flex min-w-0 flex-1 items-center gap-1 overflow-hidden">
                          <span
                            className={cn(
                              'flex shrink-0 items-center justify-center rounded border font-black shadow-sm backdrop-blur transition-colors',
                              isOverviewLayout ? 'h-3.5 w-3.5 text-[8px]' : 'h-4.5 w-4.5 text-[9px]',
                              selected.includes(device.id)
                                ? 'border-blue-400 bg-blue-500 text-white'
                                : selectionMode
                                  ? 'border-white/55 bg-black/45 text-white/70'
                                  : 'border-white/15 bg-black/30 text-white/0'
                            )}
                          >
                            {selected.includes(device.id) ? <Check className="h-3 w-3" /> : selectionMode ? '' : ''}
                          </span>
                          <span className={cn(
                            'shrink-0 rounded bg-black/58 px-1 py-0.5 font-mono font-black leading-none text-white shadow-sm backdrop-blur',
                            isOverviewLayout ? 'text-[8px]' : 'text-[9px]'
                          )}>
                            D{groupIndex + 1}-{device.localIndex || '--'}
                          </span>
                          {device.status !== 'empty' && !isOverviewLayout && (
                            <span className="min-w-0 truncate rounded bg-black/50 px-1 py-0.5 text-[9px] font-bold leading-none text-white/90 shadow-sm backdrop-blur" title={`${device.name} · ${device.hostIp || device.ip}`}>
                              {device.name}
                            </span>
                          )}
                        </div>

                        {device.status === 'running' && (
                          <span className={cn(
                            'shrink-0 rounded px-1 py-0.5 font-black leading-none text-white shadow-sm',
                            getDeviceWallIssueLabel(device) ? 'bg-amber-500/94' : 'bg-emerald-500/92',
                            isOverviewLayout
                              ? screenshots[device.id]?.src ? 'text-[7px]' : 'text-[0px] sm:text-[8px]'
                              : 'text-[8px]'
                          )}>
                            {getDeviceWallIssueLabel(device) || screenshotIssues[device.id]?.text || getDeviceTaskLabel(device) || getSlotSyncLabel(device) || '运行'}
                          </span>
                        )}
                        {device.status === 'backup' && (
                          <span className={cn(
                            'shrink-0 rounded bg-amber-500/92 px-1 py-0.5 font-black leading-none text-white shadow-sm',
                            isOverviewLayout ? 'text-[7px]' : 'text-[8px]'
                          )}>
                            备份
                          </span>
                        )}
                        {device.status === 'empty' && (
                          <span className={cn(
                            'shrink-0 rounded bg-white/86 px-1 py-0.5 font-black leading-none text-slate-600 shadow-sm',
                            isOverviewLayout ? 'text-[7px]' : 'text-[8px]'
                          )}>
                            空闲
                          </span>
                        )}
                      </div>

                      <div className={cn(
                        'flex h-full w-full items-center justify-center',
                        isOverviewLayout ? 'bg-[#0b1018]' : 'bg-black'
                      )}>
                        <div
                          className={cn(
                            'relative h-full overflow-hidden bg-white',
                            device.status === 'empty' && 'bg-slate-100'
                          )}
                          style={{ aspectRatio: PHONE_DISPLAY_ASPECT_RATIO }}
                        >
                          {device.status === 'running' ? (
                            <div className={cn(
                              'relative flex h-full w-full flex-col text-left',
                              selectionMode ? 'cursor-pointer' : isDeviceControllable(device) ? 'cursor-pointer' : 'cursor-default'
                            )}>
                              {renderRunningScreen(device)}
                              <div className={cn(
                                'absolute inset-0 z-30 flex items-center justify-center bg-slate-950/40 opacity-0 transition-opacity duration-150',
                                selectionMode ? 'opacity-100 bg-slate-950/10' : isDeviceControllable(device) && 'group-hover:opacity-100'
                              )}>
                                <div className={cn(
                                  'flex items-center justify-center rounded-full shadow-xl transition-transform duration-150 group-hover:scale-105',
                                  isOverviewLayout ? 'h-6 w-6' : 'h-8 w-8',
                                  selectionMode
                                    ? selected.includes(device.id)
                                      ? 'bg-blue-500 text-white'
                                      : 'bg-white/95 text-slate-900'
                                    : 'bg-white text-slate-900'
                                )}>
                                  {selectionMode ? (
                                    selected.includes(device.id) ? <Check className={cn(isOverviewLayout ? 'h-3 w-3' : 'h-3.5 w-3.5')} /> : <MousePointerClick className={cn(isOverviewLayout ? 'h-3 w-3' : 'h-3.5 w-3.5')} />
                                  ) : (
                                    <Expand className={cn(isOverviewLayout ? 'h-3 w-3' : 'h-3.5 w-3.5')} />
                                  )}
                                </div>
                              </div>
                            </div>
                          ) : device.status === 'backup' ? (
                            <div className={cn(
                              'relative flex h-full w-full flex-col items-center justify-center text-slate-500',
                              isOverviewLayout ? 'bg-slate-200 px-1' : 'bg-slate-200'
                            )}>
                              <Monitor className={cn('text-slate-400', isOverviewLayout ? 'mb-1 h-4 w-4' : 'mb-1.5 h-6 w-6')} />
                              <span className={cn('font-black', isOverviewLayout ? 'text-[8px]' : 'text-[10px]')}>已关机</span>
                              {!isOverviewLayout && (
                                <span className="mt-1 rounded border border-slate-300 bg-white px-1.5 py-0.5 text-[9px] font-bold text-slate-500">已有备份</span>
                              )}
                            </div>
                          ) : (
                            <div className={cn(
                              'flex h-full w-full flex-col items-center justify-center bg-slate-100 text-slate-400',
                              isOverviewLayout && 'px-1'
                            )}>
                              <div className={cn(
                                'flex items-center justify-center rounded-full border-2 border-dashed border-slate-300',
                                isOverviewLayout ? 'mb-1 h-5 w-5' : 'mb-1.5 h-7 w-7'
                              )}>
                                <span className={cn('leading-none text-slate-300', isOverviewLayout ? 'text-xs' : 'text-base')}>+</span>
                              </div>
                              <span className={cn('font-black text-slate-500', isOverviewLayout ? 'text-[8px]' : 'text-[10px]')}>空闲</span>
                              {!isOverviewLayout && (
                                <span className="mt-1 max-w-[86%] truncate rounded border border-slate-200 bg-white px-1 py-0.5 font-mono text-[8px] font-semibold text-slate-400">{device.hostIp || device.ip}</span>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    </motion.div>
                  ))}
                </motion.div>
              </section>
            );
          })}
          {displayedHostGroups.length === 0 && (
            <div className="rounded-xl border border-dashed border-white/20 bg-white/8 px-4 py-10 text-center text-sm font-bold text-slate-300">
              暂无匹配的投屏坑位
            </div>
          )}
          {displayedHostGroups.length > 0 && (
            <div className="pb-1 text-center text-[11px] font-semibold text-slate-500">
              当前显示 {displayedDevices.length} 个坑位 / {visibleRunningDeviceCount} 台运行，向下滚动可查看剩余屏幕
            </div>
          )}
        </div>
      </div>

      {selectionMode && (
        <div className="pointer-events-none absolute inset-x-0 bottom-4 z-50 flex justify-center px-4">
          <div className="pointer-events-auto flex max-w-[calc(100vw-2rem)] items-center gap-2 overflow-x-auto rounded-xl border border-slate-200 bg-white/96 p-2 shadow-[0_18px_48px_rgba(15,23,42,0.22)] backdrop-blur-xl no-scrollbar">
            <div className="flex shrink-0 items-center gap-2 rounded-lg bg-slate-900 px-3 py-2 text-white">
              <CheckSquare className="h-4 w-4" />
              <div>
                <div className="text-[12px] font-black leading-tight">已选 {selectedCount}</div>
                <div className="text-[10px] font-semibold text-slate-300">{selectedControllableCount} 台可控制</div>
              </div>
            </div>
            <button
              type="button"
              onClick={toggleAll}
              className="flex h-10 shrink-0 items-center rounded-lg border border-slate-200 bg-white px-3 text-sm font-black text-slate-700 transition-colors hover:bg-slate-50"
            >
              {allVisibleSelected ? '取消全选' : '全选当前'}
            </button>
            <button
              type="button"
              onClick={() => {
                setSelected([]);
                setSelectionMode(false);
              }}
              disabled={selectedCount === 0}
              className="flex h-10 shrink-0 items-center rounded-lg border border-slate-200 bg-white px-3 text-sm font-black text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400"
            >
              清空
            </button>
            <button
              type="button"
              onClick={handleBatchStop}
              disabled={selectedControllableCount === 0}
              title={selectedControllableCount === 0 ? '请先选择可控制的设备' : `将停止 ${selectedControllableCount} 台设备的投屏会话`}
              className="flex h-10 shrink-0 items-center rounded-lg bg-rose-600 px-4 text-sm font-black text-white transition-colors hover:bg-rose-500 disabled:cursor-not-allowed disabled:bg-slate-300"
            >
              停止所选
            </button>
            <button
              type="button"
              onClick={() => setSelectionMode(false)}
              className="flex h-10 shrink-0 items-center rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm font-black text-slate-600 transition-colors hover:bg-slate-100"
            >
              完成
            </button>
          </div>
        </div>
      )}

      {activeDeviceModal}
    </div>
  );
}
