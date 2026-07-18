import dayjs from 'dayjs'
import { http, normalizeApiErrorMessage } from './http.js'

export { normalizeApiErrorMessage } from './http.js'

const deviceStatusMeta = {
  online: { label: '在线', type: 'success' },
  offline: { label: '离线', type: 'info' },
  busy: { label: '忙碌', type: 'warning' },
  error: { label: '异常', type: 'danger' }
}

const accountStatusMeta = {
  active: { label: '正常', type: 'success' },
  pending: { label: '待完善', type: 'warning' },
  banned: { label: '异常', type: 'danger' }
}

const taskStatusMeta = {
  pending: { label: '等待中', type: 'info' },
  queued: { label: '待执行', type: 'info' },
  running: { label: '执行中', type: 'warning' },
  success: { label: '成功', type: 'success' },
  completed: { label: '已完成', type: 'success' },
  completed_with_failures: { label: '完成(含失败)', type: 'warning' },
  failed: { label: '失败', type: 'danger' },
  cancelled: { label: '已取消', type: 'info' }
}

const backupStatusMeta = {
  queued: { label: '排队中', type: 'info' },
  running: { label: '备份中', type: 'warning' },
  completed: { label: '已完成', type: 'success' },
  completed_with_errors: { label: '部分完成', type: 'warning' },
  failed: { label: '失败', type: 'danger' },
  interrupted: { label: '中断', type: 'danger' }
}

const restoreStatusMeta = {
  queued: { label: '排队中', type: 'info' },
  running: { label: '导入中', type: 'warning' },
  completed: { label: '已完成', type: 'success' },
  completed_with_warnings: { label: '已完成(告警)', type: 'warning' },
  failed: { label: '失败', type: 'danger' },
  interrupted: { label: '中断', type: 'danger' }
}

const riskLevelMeta = {
  low: { label: '低风险', type: 'success' },
  medium: { label: '中风险', type: 'warning' },
  high: { label: '高风险', type: 'danger' }
}

const alertLevelMeta = {
  critical: { label: '紧急', type: 'danger' },
  warning: { label: '提醒', type: 'warning' },
  info: { label: '信息', type: 'primary' }
}

const normalizeTags = (value) => {
  if (!value) {
    return []
  }

  if (Array.isArray(value)) {
    return value
  }

  if (typeof value === 'string') {
    return value
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean)
  }

  return []
}

const OFFICIAL_SYNC_DEVICE_ID_RE = /^[0-9a-f]{64}$/i
const DEDICATED_XHS_CLOUD_PREFIX = 'xhs-regbackup-slot'

const pickFirstNonEmpty = (...values) => {
  return values.find((item) => item !== undefined && item !== null && item !== '') ?? ''
}

const uniqueValues = (values) => {
  return [...new Set(values.filter((item) => item !== undefined && item !== null && item !== ''))]
}

const isLowConfidenceXhsNickname = (value) => {
  const text = String(value || '').trim()
  if (!text) return false
  if (text.includes('#') && text.length <= 40) return true
  if (/^[0-9A-F]{6,16}$/.test(text)) return true
  return false
}

const buildXhsAccountDisplay = ({ accountName, accountRedId, accountUserId }) => {
  const safeName = normalizeBusinessDisplayName(accountName) || (isLowConfidenceXhsNickname(accountName) ? '' : String(accountName || '').trim())
  const safeId = normalizeBusinessDisplayName(accountRedId) || normalizeBusinessDisplayName(accountUserId)
  return [safeName, safeId].filter(Boolean).join(' / ') || safeId || safeName || ''
}

const mergeCloudInstanceProfileSync = (profileSync = {}) => {
  return {
    status: String(profileSync.status || '').trim().toLowerCase(),
    reason: String(profileSync.reason || '').trim(),
    updated_at: profileSync.updated_at ?? null
  }
}

const normalizeCloudCurrentAccount = (cloud = {}) => {
  const currentAccount = cloud.current_account && typeof cloud.current_account === 'object'
    ? { ...cloud.current_account }
    : null
  const profileSync = mergeCloudInstanceProfileSync(cloud.xhs_profile_sync || {})
  if (currentAccount || profileSync.status !== 'no_account') {
    return { currentAccount, profileSync }
  }
  return {
    currentAccount: {
      display_name: '无小红书账号',
      nickname: '',
      xhs_user_id: '',
      avatar_url: '',
      avatar_local_path: '',
      is_no_xhs_account: true,
      no_xhs_account_reason: profileSync.reason || '该云机当前未检测到可用小红书账号'
    },
    profileSync
  }
}

const toTimestamp = (value) => {
  if (!value) {
    return 0
  }

  const time = new Date(value).getTime()
  return Number.isFinite(time) ? time : 0
}

const statusWeight = (status) => {
  return {
    busy: 4,
    online: 3,
    error: 2,
    offline: 1
  }[(status || '').toLowerCase()] || 0
}

export const isOfficialSyncedDevice = (device = {}) => {
  const deviceId = String(device.device_id || '').trim()
  const remark = String(device.remark || '')
  return (
    OFFICIAL_SYNC_DEVICE_ID_RE.test(deviceId) &&
    !device.group_name &&
    !device.current_account_id &&
    (remark.includes('android_type=') || remark.includes('internal_ip='))
  )
}

const isOpaqueDeviceId = (value) => {
  return OFFICIAL_SYNC_DEVICE_ID_RE.test(String(value || '').trim())
}

const isTechnicalNameLike = (value) => {
  const text = String(value || '').trim()
  if (!text) return true
  if (text.length > 24) return true
  if (/^(xhs-reg-|import-reg-|slot[-_ ]?\d+|device[-_ ]?\d+|cloud[-_ ]?\d+)$/i.test(text)) return true
  if (/^小红(?:薯|书)[0-9a-f]{4,}$/i.test(text)) return true
  if (/^[\u4e00-\u9fff]{1,4}[0-9a-f]{6,}$/i.test(text)) return true
  if (/^[a-f0-9]{8,}$/i.test(text)) return true
  if (/[\d]{8,}/.test(text)) return true
  if (/^[a-z][a-z0-9_-]{7,}$/i.test(text) && !/[\u4e00-\u9fff]/.test(text)) return true
  return false
}

const readableIdentity = (value) => {
  const text = String(value || '').trim()
  if (!text || isOpaqueDeviceId(text)) {
    return ''
  }
  return normalizeBusinessDisplayName(text)
}

export const normalizeBusinessDisplayName = (value) => {
  const text = String(value || '').trim()
  if (!text) {
    return ''
  }

  const formatted = formatBusinessDisplayName(text)
  if (isTechnicalNameLike(formatted)) {
    return ''
  }

  return formatted
}

const resolveReadableLabel = (candidates = [], fallback = '') => {
  for (const candidate of candidates) {
    const text = normalizeBusinessDisplayName(candidate)
    if (text) {
      return text
    }
  }
  return String(fallback || '').trim()
}

export const resolveReadableCloudName = (cloud = {}, fallback = '未命名云机') => {
  const readable = resolveReadableLabel([
    cloud.display_name,
    cloud.device_name,
    cloud.managed_device_name,
    cloud.runtime_device_name,
    cloud.cloud_name
  ])
  if (readable) {
    return readable
  }

  const port = String(cloud.port ?? cloud.device_port ?? '').trim()
  if (port) {
    return `云机 ${port}`
  }

  const id = String(cloud.id ?? '').trim()
  if (id) {
    return `云机 ${id}`
  }

  return fallback
}

export const resolveReadableAccountName = (account = {}, fallback = '未命名账号') => {
  const readable = resolveReadableLabel([
    account.current_name,
    account.display_name,
    account.nickname
  ])
  if (readable) {
    return readable
  }

  const handle = resolveReadableLabel([account.xhs_user_id])
  if (handle) {
    return handle
  }

  const phone = String(account.phone || '').trim()
  if (phone) {
    return phone
  }

  const id = String(account.id ?? '').trim()
  if (id) {
    return `账号 ${id}`
  }

  return fallback
}

export const formatBusinessDisplayName = (value) => {
  const text = String(value || '').trim()
  if (!text) return ''

  const lower = text.toLowerCase()
  const dedicatedMatch = lower.match(/^xhs-regbackup-slot(\d+)$/)
  if (dedicatedMatch) {
    return `注册云机 ${dedicatedMatch[1]}`
  }

  const runnerMatch = lower.match(/^(?:xhs-reg|import-reg)[-_]?(?:backup[-_]?)?(?:slot)?[-_ ]?(\d+)$/)
  if (runnerMatch) {
    return `注册云机 ${runnerMatch[1]}`
  }

  const slotMatch = lower.match(/slot[-_ ]?(\d+)/)
  if (/^(?:xhs|import|reg|backup)[-_]/.test(lower) && slotMatch) {
    return `注册云机 ${slotMatch[1]}`
  }

  return text
}

export const formatBusinessDisplayNameOrFallback = (value, fallback = '未命名云机') => {
  return normalizeBusinessDisplayName(value) || fallback
}

export const isDedicatedXhsRegisterBackupCloudName = (value) => {
  const text = String(value || '').trim().toLowerCase()
  return text.startsWith(DEDICATED_XHS_CLOUD_PREFIX)
}

export const getDedicatedXhsRegisterBackupMeta = (cloud = {}) => {
  const candidates = [
    cloud?.device_name,
    cloud?.display_name,
    cloud?.managed_device_name,
    cloud?.runtime_device_name,
    cloud?.cloud_name
  ]
  const matched = candidates.find((item) => isDedicatedXhsRegisterBackupCloudName(item))
  if (!matched) {
    return {
      isDedicated: false,
      slotIndex: null,
      label: ''
    }
  }
  const normalized = String(matched).trim().toLowerCase()
  const slotMatch = normalized.match(/slot(\d+)/)
  const slotIndex = slotMatch ? Number(slotMatch[1]) : null
  return {
    isDedicated: true,
    slotIndex,
    label: slotIndex ? `注册/备份专用 · 席位${slotIndex}` : '注册/备份专用'
  }
}

const mergeDevice = (device = {}) => {
  const displayName = resolveReadableCloudName(device)
  return {
    id: device.id ?? null,
    device_id: device.device_id ?? '',
    device_name: displayName,
    display_name: displayName,
    status: String(device.status || 'offline').toLowerCase(),
    ip_address: device.ip_address ?? '',
    port: device.port ?? null,
    api_version: device.api_version ?? 'v2',
    v3_bridged_mode: !!device.v3_bridged_mode,
    group_name: device.group_name ?? '',
    proxy_ip: device.proxy_ip ?? '',
    last_heartbeat: device.last_heartbeat ?? null,
    proxy_region: device.proxy_region ?? '',
    sim_phone: device.sim_phone ?? '',
    current_account_id: device.current_account_id ?? null,
    current_account_name: device.current_account_name ?? '',
    current_account_uid: device.current_account_uid ?? '',
    current_account_phone: device.current_account_phone ?? '',
    current_task_name: device.current_task_name ?? '',
    current_task_status: device.current_task_status ?? '',
    remark: device.remark ?? '',
    tags: normalizeTags(device.tags)
  }
}

const buildInstanceKey = (device = {}) => {
  if (device.port !== null && device.port !== undefined && device.port !== '') {
    return `${String(device.api_version || 'v2').toLowerCase()}:${device.port}`
  }
  return `device:${device.id || device.device_id || Math.random()}`
}

const pickPrimaryRecord = (records = []) => {
  return [...records].sort((left, right) => {
    const statusDiff = statusWeight(right.status) - statusWeight(left.status)
    if (statusDiff !== 0) {
      return statusDiff
    }

    return toTimestamp(right.last_heartbeat) - toTimestamp(left.last_heartbeat)
  })[0] || null
}

const buildRecognizedInstance = (records = []) => {
  const managedRecords = records.filter((item) => !isOfficialSyncedDevice(item))
  const discoveredRecords = records.filter((item) => isOfficialSyncedDevice(item))
  const primaryManaged = pickPrimaryRecord(managedRecords)
  const primaryDiscovered = pickPrimaryRecord(discoveredRecords)
  const primaryRecord = primaryManaged || primaryDiscovered || records[0] || {}
  const runtimeRecord = pickPrimaryRecord(records)
  const status = runtimeRecord?.status || primaryRecord.status || 'offline'
  const displayName = pickFirstNonEmpty(
    readableIdentity(primaryManaged?.device_name),
    readableIdentity(primaryManaged?.device_id),
    readableIdentity(primaryDiscovered?.device_name),
    readableIdentity(primaryDiscovered?.device_id),
    readableIdentity(primaryRecord.device_name),
    readableIdentity(primaryRecord.device_id),
    resolveReadableCloudName(primaryRecord),
    '未命名云机'
  )
  const subtitleCandidates = uniqueValues([
    primaryManaged?.device_name,
    primaryDiscovered?.device_name,
    runtimeRecord?.device_name,
    primaryRecord.device_name
  ].map((item) => readableIdentity(item))).filter((item) => item && item !== displayName)
  const aliasNames = uniqueValues(
    records.flatMap((item) => [readableIdentity(item.device_name), readableIdentity(item.device_id)])
  ).filter((item) => item && item !== displayName)
  const lastHeartbeat = records
    .map((item) => item.last_heartbeat)
    .filter(Boolean)
    .sort((left, right) => toTimestamp(right) - toTimestamp(left))[0] || null
  const instanceLabel = `${String(primaryRecord.api_version || 'v2').toUpperCase()} · ${primaryRecord.port || '--'} 端口`

  return {
    ...primaryRecord,
    id: primaryManaged?.id ?? runtimeRecord?.id ?? primaryRecord.id ?? null,
    actionable_id: runtimeRecord?.id ?? primaryManaged?.id ?? primaryRecord.id ?? null,
    device_name: displayName,
    display_name: displayName,
    display_subtitle: subtitleCandidates[0] || instanceLabel,
    alias_names: aliasNames,
    alias_count: aliasNames.length,
    instance_label: instanceLabel,
    display_status: status,
    status,
    is_running: ['online', 'busy'].includes(status),
    is_managed: managedRecords.length > 0,
    is_discovered: discoveredRecords.length > 0,
    managed_id: primaryManaged?.id ?? null,
    runtime_id: runtimeRecord?.id ?? null,
    managed_device_id: primaryManaged?.device_id ?? '',
    managed_device_name: primaryManaged?.device_name ?? '',
    runtime_device_id: runtimeRecord?.device_id ?? '',
    runtime_device_name: runtimeRecord?.device_name ?? '',
    access_ip_address: pickFirstNonEmpty(primaryManaged?.ip_address, runtimeRecord?.ip_address, primaryRecord.ip_address),
    runtime_ip_address: pickFirstNonEmpty(primaryDiscovered?.ip_address, runtimeRecord?.ip_address, primaryRecord.ip_address),
    ip_address: pickFirstNonEmpty(primaryManaged?.ip_address, runtimeRecord?.ip_address, primaryRecord.ip_address),
    port: primaryManaged?.port ?? runtimeRecord?.port ?? primaryRecord.port ?? null,
    group_name: pickFirstNonEmpty(primaryManaged?.group_name, runtimeRecord?.group_name, primaryRecord.group_name),
    proxy_ip: pickFirstNonEmpty(primaryManaged?.proxy_ip, runtimeRecord?.proxy_ip, primaryRecord.proxy_ip),
    proxy_region: pickFirstNonEmpty(primaryManaged?.proxy_region, runtimeRecord?.proxy_region, primaryRecord.proxy_region),
    sim_phone: pickFirstNonEmpty(primaryManaged?.sim_phone, runtimeRecord?.sim_phone, primaryRecord.sim_phone),
    current_account_id: primaryManaged?.current_account_id ?? runtimeRecord?.current_account_id ?? primaryRecord.current_account_id ?? null,
    current_account_name: pickFirstNonEmpty(primaryManaged?.current_account_name, runtimeRecord?.current_account_name, primaryRecord.current_account_name),
    current_account_uid: pickFirstNonEmpty(primaryManaged?.current_account_uid, runtimeRecord?.current_account_uid, primaryRecord.current_account_uid),
    current_account_phone: pickFirstNonEmpty(primaryManaged?.current_account_phone, runtimeRecord?.current_account_phone, primaryRecord.current_account_phone),
    current_task_name: pickFirstNonEmpty(primaryManaged?.current_task_name, runtimeRecord?.current_task_name, primaryRecord.current_task_name),
    current_task_status: pickFirstNonEmpty(primaryManaged?.current_task_status, runtimeRecord?.current_task_status, primaryRecord.current_task_status),
    last_heartbeat: lastHeartbeat,
    source_label: managedRecords.length && discoveredRecords.length
      ? '已纳管 + 自动识别'
      : managedRecords.length
        ? '已纳管'
        : '自动识别',
    recognition_label: discoveredRecords.length
      ? '运行状态由主机自动识别'
      : '运行状态来自设备记录',
    dedicated_xhs_cloud: getDedicatedXhsRegisterBackupMeta({
      device_name: displayName,
      display_name: displayName,
      managed_device_name: primaryManaged?.device_name,
      runtime_device_name: runtimeRecord?.device_name,
      cloud_name: primaryRecord.device_name
    }),
    record_count: records.length,
    records
  }
}

export const recognizeDeviceInstances = (devices = []) => {
  const groups = new Map()

  devices.forEach((device) => {
    const key = buildInstanceKey(device)
    const current = groups.get(key) || []
    current.push(device)
    groups.set(key, current)
  })

  return [...groups.values()]
    .map((records) => buildRecognizedInstance(records))
    .sort((left, right) => {
      const statusDiff = statusWeight(right.status) - statusWeight(left.status)
      if (statusDiff !== 0) {
        return statusDiff
      }

      if (left.is_managed !== right.is_managed) {
        return left.is_managed ? -1 : 1
      }

      return String(left.display_name || left.device_name || '').localeCompare(
        String(right.display_name || right.device_name || ''),
        'zh-CN'
      )
    })
}

const mergeAccount = (account = {}) => {
  const displayName = resolveReadableAccountName(account)
  return {
    id: account.id ?? null,
    phone: account.phone ?? '',
    password: account.password ?? '',
    nickname: account.nickname ?? '',
    display_name: displayName,
    xhs_user_id: account.xhs_user_id ?? '',
    avatar_url: account.avatar_url ?? '',
    avatar_local_path: account.avatar_local_path ?? '',
    profile_synced_at: account.profile_synced_at ?? null,
    is_auto_created: Boolean(account.is_auto_created ?? false),
    status: String(account.status || 'pending').toLowerCase(),
    device_id: account.device_id ?? null,
    register_date: account.register_date ?? null,
    created_at: account.created_at ?? null,
    last_login: account.last_login ?? null,
    followers_count: Number(account.followers_count ?? 0),
    notes_count: Number(account.notes_count ?? 0),
    sms_phone: account.sms_phone ?? '',
    current_ip: account.current_ip ?? '',
    proxy_region: account.proxy_region ?? '',
    risk_level: account.risk_level ?? 'low',
    tags: normalizeTags(account.tags),
    remark: account.remark ?? '',
    bound_device_name: account.bound_device_name ?? ''
  }
}

const mergeAccountOverviewRuntime = (item = {}) => {
  return {
    slot_id: item.slot_id ?? null,
    slot_name: item.slot_name ?? '',
    slot_index: item.slot_index ?? null,
    cloud_instance_id: item.cloud_instance_id ?? null,
    cloud_name: item.cloud_name ?? '',
    device_id: item.device_id ?? null,
    device_name: item.device_name ?? '',
    device_port: item.device_port ?? null,
    runtime_ip: item.runtime_ip ?? '',
    host_ip: item.host_ip ?? '',
    proxy_ip: item.proxy_ip ?? '',
    proxy_region: item.proxy_region ?? '',
    status: item.status ?? '',
    is_running: Boolean(item.is_running ?? false),
    is_current: Boolean(item.is_current ?? false),
    started_at: item.started_at ?? null,
    ended_at: item.ended_at ?? null
  }
}

const mergeAccountOverviewItem = (account = {}) => {
  const nameHistory = Array.isArray(account.name_history)
    ? account.name_history.filter(Boolean)
    : []
  const ipHistory = Array.isArray(account.ip_history)
    ? account.ip_history.filter(Boolean)
    : []
  const runtimeHistoryPreview = Array.isArray(account.runtime_history_preview)
    ? account.runtime_history_preview.map((item) => mergeAccountOverviewRuntime(item))
    : []

  return {
    id: account.id ?? null,
    phone: account.phone ?? '',
    current_name: resolveReadableAccountName(account),
    nickname: normalizeBusinessDisplayName(account.nickname) || '',
    display_name: resolveReadableAccountName(account),
    xhs_user_id: account.xhs_user_id ?? '',
    avatar_url: account.avatar_url ?? '',
    avatar_local_path: account.avatar_local_path ?? '',
    status: String(account.status || 'pending').toLowerCase(),
    account_state: account.account_state ?? '',
    data_freshness: account.data_freshness ?? 'offline',
    tags: normalizeTags(account.tags),
    remark: account.remark ?? '',
    is_running: Boolean(account.is_running ?? false),
    register_date: account.register_date ?? null,
    created_at: account.created_at ?? null,
    profile_synced_at: account.profile_synced_at ?? null,
    last_profile_source_at: account.last_profile_source_at ?? null,
    last_login: account.last_login ?? null,
    last_active_at: account.last_active_at ?? null,
    last_message_at: account.last_message_at ?? null,
    unread_message_count: Number(account.unread_message_count ?? 0),
    followers_count: Number(account.followers_count ?? 0),
    notes_count: Number(account.notes_count ?? 0),
    current_ip: account.current_ip ?? '',
    proxy_region: account.proxy_region ?? '',
    bound_device_name: account.bound_device_name ?? '',
    current_slot_id: account.current_slot_id ?? null,
    current_slot_name: account.current_slot_name ?? '',
    current_slot_index: account.current_slot_index ?? null,
    current_cloud_instance_id: account.current_cloud_instance_id ?? null,
    current_cloud_name: account.current_cloud_name ?? '',
    current_device_id: account.current_device_id ?? null,
    current_device_name: account.current_device_name ?? '',
    current_device_port: account.current_device_port ?? null,
    current_runtime_ip: account.current_runtime_ip ?? '',
    current_host_ip: account.current_host_ip ?? '',
    name_history: nameHistory,
    ip_history: ipHistory,
    runtime_history_count: Number(account.runtime_history_count ?? runtimeHistoryPreview.length),
    runtime_history_preview: runtimeHistoryPreview
  }
}

export const fallbackDevices = []
export const fallbackAccounts = []

export const fetchDeviceInventory = async ({ managedOnly = false, syncOfficial = false } = {}) => {
  try {
    const response = await http.get('/api/v1/devices/', {
      params: {
        limit: 1000,
        managed_only: managedOnly,
        sync_official: syncOfficial
      },
      timeout: syncOfficial ? 120000 : 60000
    })

    return {
      items: (response.data.devices || []).map((item) => mergeDevice(item)),
      source: 'api'
    }
  } catch (error) {
    return {
      items: [],
      source: 'error',
      error,
      message: normalizeApiErrorMessage(error, '设备接口请求失败')
    }
  }
}

export const syncOfficialDeviceInventory = async () => {
  const response = await http.post('/api/v1/devices/sync/official')
  return response.data
}

export const runCloudLifecycleAction = async (deviceId, action) => {
  const response = await http.post(`/api/v1/devices/${deviceId}/cloud/${action}`)
  return response.data
}

export const runBatchCloudLifecycleAction = async (deviceIds, action) => {
  const response = await http.post(`/api/v1/devices/cloud/${action}`, {
    device_ids: deviceIds
  })
  return response.data
}

export const runCloudInstanceLifecycleAction = async (cloudInstanceId, action) => {
  const response = await http.post(`/api/v1/cloud-instances/${cloudInstanceId}/lifecycle/${action}`)
  return response.data
}

export const assignDeviceProxy = async (deviceId, payload = {}) => {
  const response = await http.post(`/api/v1/devices/${deviceId}/proxy/assign`, payload)
  return response.data
}

export const updateDeviceXhsProfile = async (deviceId, { nickname, avatarFile } = {}) => {
  const formData = new FormData()
  if (nickname && String(nickname).trim()) {
    formData.append('nickname', String(nickname).trim())
  }
  if (avatarFile) {
    formData.append('avatar', avatarFile)
  }
  const response = await http.post(`/api/v1/devices/${deviceId}/xhs/profile`, formData, {
    headers: {
      'Content-Type': 'multipart/form-data'
    }
  })
  return response.data
}

export const fetchDeviceXhsNoteLink = async (deviceId, { timeoutSeconds = 180 } = {}) => {
  const response = await http.post(`/api/v1/streaming/${deviceId}/xhs/note/link`, {
    timeout_seconds: timeoutSeconds
  }, {
    timeout: Math.max(Number(timeoutSeconds) || 180, 30) * 1000 + 10000
  })
  return response.data
}

export const batchUpdateDeviceXhsProfile = async (
  deviceIds,
  {
    nicknameMode = 'fragmented',
    nicknamePrefix,
    nicknameStart = 1,
    nicknameWidth = 2,
    customNicknames,
    gender,
    ageRange,
    keywordText,
    avatarMode = 'auto',
    avatarFile
  } = {}
) => {
  const formData = new FormData()
  formData.append('device_ids', JSON.stringify(deviceIds || []))
  formData.append('nickname_mode', nicknameMode)
  formData.append('avatar_mode', avatarMode)
  if (nicknamePrefix && String(nicknamePrefix).trim()) {
    formData.append('nickname_prefix', String(nicknamePrefix).trim())
    formData.append('nickname_start', String(nicknameStart))
    formData.append('nickname_width', String(nicknameWidth))
  }
  if (customNicknames && String(customNicknames).trim()) {
    formData.append('custom_nicknames', String(customNicknames).trim())
  }
  if (gender) {
    formData.append('gender', gender)
  }
  if (ageRange) {
    formData.append('age_range', ageRange)
  }
  if (keywordText && String(keywordText).trim()) {
    formData.append('keyword_text', String(keywordText).trim())
  }
  if (avatarFile) {
    formData.append('avatar', avatarFile)
  }
  const response = await http.post('/api/v1/devices/xhs/profile/batch', formData, {
    headers: {
      'Content-Type': 'multipart/form-data'
    }
  })
  return response.data
}

export const emitAccountsRefreshEvent = (payload = {}) => {
  window.dispatchEvent(new CustomEvent('accounts:refresh', { detail: payload }))
}

export const fetchAccountInventory = async ({ limit = 1000, includeHidden = false } = {}) => {
  try {
    const response = await http.get('/api/v1/accounts/', {
      params: {
        limit: Math.min(Number(limit) || 1000, 5000),
        include_hidden_accounts: includeHidden || undefined
      },
      timeout: 60000
    })

    return {
      items: (response.data.accounts || []).map((item) => mergeAccount(item)),
      source: 'api'
    }
  } catch (error) {
    return {
      items: [],
      source: 'error',
      error,
      message: normalizeApiErrorMessage(error, '账号接口请求失败')
    }
  }
}

export const fetchAccountOverview = async ({ search = '', runningOnly = false, limit = 2000, includeHidden = false } = {}) => {
  try {
    const response = await http.get('/api/v1/accounts/overview', {
      params: {
        search: search || undefined,
        running_only: runningOnly || undefined,
        include_hidden_accounts: includeHidden || undefined,
        limit
      },
      timeout: 60000
    })

    return {
      data: {
        summary: response.data.summary || {},
        accounts: (response.data.accounts || []).map((item) => mergeAccountOverviewItem(item))
      },
      source: 'api'
    }
  } catch (error) {
    return {
      data: {
        summary: {
          total_accounts: 0,
          running_accounts: 0,
          offline_accounts: 0,
          pending_accounts: 0,
          active_accounts: 0,
          banned_accounts: 0,
          profile_ready_accounts: 0,
          accounts_with_name_history: 0,
          accounts_with_ip_history: 0
        },
        accounts: []
      },
      source: 'error',
      error,
      message: normalizeApiErrorMessage(error, '账号总览接口请求失败')
    }
  }
}

export const fetchAccountRuntimeHistory = async (accountId) => {
  const response = await http.get(`/api/v1/accounts/${accountId}/runtime-history`)
  return {
    total: Number(response.data?.total ?? 0),
    bindings: Array.isArray(response.data?.bindings) ? response.data.bindings : []
  }
}

export const fetchAccountOperationHistory = async (accountId, limit = 200) => {
  const response = await http.get(`/api/v1/accounts/${accountId}/operation-history`, {
    params: { limit },
  })
  return response.data || { summary: {}, actions: [], published: [], timeline: [] }
}

export const fetchAccountPublishedNotesRecovery = async (accountId) => {
  const response = await http.get(`/api/v1/accounts/${accountId}/published-notes/recovery`)
  return response.data || {}
}

export const updateAccountTags = async (accountId, tags = []) => {
  const response = await http.put(`/api/v1/accounts/${accountId}`, {
    tags: normalizeTags(tags),
  })
  return mergeAccountOverviewItem(response.data || {})
}

export const uploadWorkbenchAsset = async (file, kind = 'note-image') => {
  const formData = new FormData()
  formData.append('kind', kind)
  formData.append('file', file)
  const response = await http.post('/api/v1/batch/register/assets/upload', formData, {
    headers: {
      'Content-Type': 'multipart/form-data'
    }
  })
  return response.data?.data || {}
}

export const publishDeviceXhsNote = async (
  deviceId,
  {
    timeoutSeconds = 420,
    title = '',
    body = '',
    topics = [],
    imagePaths = [],
    coverImage = '',
    remoteAlbumDir = '',
    albumName = ''
  } = {}
) => {
  const response = await http.post(`/api/v1/streaming/${deviceId}/xhs/note/publish`, {
    timeout_seconds: timeoutSeconds,
    title,
    body,
    topics,
    image_paths: imagePaths,
    cover_image: coverImage || undefined,
    remote_album_dir: remoteAlbumDir,
    album_name: albumName
  }, {
    timeout: Math.max(Number(timeoutSeconds) || 420, 30) * 1000 + 10000
  })
  return response.data
}
export const fetchNurturingBootstrap = async ({
  includeAccounts = true,
  includeRestoreSlots = true,
  includeAccountTargets = true,
  accountLimit = 300,
  timeout = 60000
} = {}) => {
  try {
    const response = await http.get('/api/v1/nurturing/bootstrap', {
      params: {
        include_accounts: includeAccounts,
        include_restore_slots: includeRestoreSlots,
        include_account_targets: includeAccountTargets,
        account_limit: accountLimit
      },
      timeout
    })
    return {
      data: response.data.data || {},
      source: 'api'
    }
  } catch (error) {
    return {
      data: {
        accounts: [],
        recent_batches: [],
        defaults: {},
        flow_steps: [],
        region_suggestions: [],
        slot_bindings: []
      },
      source: 'error',
      error,
      message: normalizeApiErrorMessage(error, '养号工作台初始化失败')
    }
  }
}

export const fetchNurturingSettings = async () => {
  const response = await http.get('/api/v1/nurturing/settings', { timeout: 15000 })
  return response.data
}

export const saveNurturingSettings = async (payload = {}) => {
  const response = await http.post('/api/v1/nurturing/settings', payload, { timeout: 15000 })
  return response.data
}

export const mergeNurturingPriorityBloggers = async (bloggers = []) => {
  const response = await http.post(
    '/api/v1/nurturing/settings/priority-bloggers/merge',
    { bloggers },
    { timeout: 30000 }
  )
  return response.data
}

export const resolveNurturingPriorityBloggers = async (bloggers = []) => {
  const response = await http.post(
    '/api/v1/nurturing/settings/priority-bloggers/resolve',
    { bloggers },
    { timeout: 30000 }
  )
  return response.data
}

export const createNurturingBatch = async (payload = {}) => {
  const response = await http.post('/api/v1/nurturing/batches', payload, { timeout: 120000 })
  return response.data
}

export const previewNurturingComments = async (payload = {}) => {
  const response = await http.post('/api/v1/nurturing/comment-preview', payload, { timeout: 120000 })
  return response.data
}

export const fetchNurturingBatchStatus = async (batchId) => {
  const response = await http.get(`/api/v1/nurturing/batches/${batchId}`)
  return response.data
}

export const fetchNurturingBatchDetails = async (batchId) => {
  const response = await http.get(`/api/v1/nurturing/batches/${batchId}/details`)
  return response.data
}

export const fetchNurturingBatchSteps = async (batchId, accountId) => {
  const response = await http.get(`/api/v1/nurturing/batches/${batchId}/details/${accountId}/steps`)
  return response.data
}

export const fetchNurturingBatches = async ({ limit = 20, offset = 0 } = {}) => {
  const response = await http.get('/api/v1/nurturing/batches', {
    params: { limit, offset }
  })
  return response.data
}

export const cancelNurturingBatch = async (batchId) => {
  const response = await http.delete(`/api/v1/nurturing/batches/${batchId}`)
  return response.data
}

export const fetchAccountOpsBootstrap = async () => {
  try {
    const response = await http.get('/api/v1/account-ops/bootstrap', {
      timeout: 90000
    })
    return {
      data: response.data?.data || {
        summary: {},
        accounts: [],
        recent_batches: [],
        defaults: {},
        flow_steps: {}
      },
      source: 'api'
    }
  } catch (error) {
    return {
      data: {
        summary: {},
        accounts: [],
        recent_batches: [],
        defaults: {},
        flow_steps: {}
      },
      source: 'error',
      error,
      message: normalizeApiErrorMessage(error, '批量发布页初始化失败')
    }
  }
}

export const fetchAccountOpsPublishAccounts = async () => {
  try {
    const response = await http.get('/api/v1/account-ops/publish-accounts', {
      timeout: 30000
    })
    return {
      data: {
        accounts: response.data?.data?.accounts || []
      },
      source: 'api'
    }
  } catch (error) {
    return {
      data: {
        accounts: []
      },
      source: 'error',
      error,
      message: normalizeApiErrorMessage(error, '发布账号池加载失败')
    }
  }
}

export const uploadAccountOpsAsset = async (file, kind = 'note-image') => {
  const formData = new FormData()
  formData.append('kind', kind)
  formData.append('file', file)
  const response = await http.post('/api/v1/account-ops/assets', formData, {
    headers: {
      'Content-Type': 'multipart/form-data'
    }
  })
  return response.data?.data || {}
}

export const createAccountOpsPublishBatch = async (payload = {}) => {
  const response = await http.post('/api/v1/account-ops/publish-batches', payload)
  return response.data
}

export const createDirectPublishRecord = async (payload = {}) => {
  const response = await http.post('/api/v1/account-ops/publish-direct', payload)
  return response.data
}

export const createManualPublishTrackingRecord = async (payload = {}) => {
  const response = await http.post('/api/v1/account-ops/publish-direct/manual-track', payload)
  return response.data
}

export const previewManualPublishTrackingRecord = async (payload = {}) => {
  const response = await http.post('/api/v1/account-ops/publish-direct/manual-track/preview', payload)
  return response.data
}

export const updateManualPublishTrackingRecord = async (clientNoteId, payload = {}) => {
  const response = await http.patch(`/api/v1/account-ops/publish-direct/manual-track/${encodeURIComponent(clientNoteId)}`, payload)
  return response.data
}

export const fetchDirectPublishRecordStatus = async (clientNoteId) => {
  const response = await http.get('/api/v1/account-ops/publish-direct/status', {
    params: {
      client_note_id: clientNoteId
    }
  })
  return response.data
}

export const fetchDirectPublishRecords = async ({ limit = 50, offset = 0, status = '', accountId = null, search = '', syncRunning = false, syncBatches = true } = {}) => {
  const response = await http.get('/api/v1/account-ops/publish-direct/records', {
    params: {
      limit,
      offset,
      status: status || undefined,
      account_id: accountId || undefined,
      search: search || undefined,
      sync_running: syncRunning || undefined,
      sync_batches: syncBatches || undefined
    }
  })
  return response.data
}

export const createAccountOpsNurtureBatch = async (payload = {}) => {
  const response = await http.post('/api/v1/account-ops/nurture-batches', payload)
  return response.data
}

export const fetchAccountOpsBatches = async ({ limit = 20, offset = 0, taskType = '' } = {}) => {
  const response = await http.get('/api/v1/account-ops/batches', {
    params: {
      limit,
      offset,
      task_type: taskType || undefined
    }
  })
  return response.data
}

export const fetchAccountOpsBatchStatus = async (batchId) => {
  const response = await http.get(`/api/v1/account-ops/batches/${batchId}`)
  return response.data
}

export const fetchAccountOpsBatchDetails = async (batchId) => {
  const response = await http.get(`/api/v1/account-ops/batches/${batchId}/details`)
  return response.data
}

export const fetchAccountOpsBatchSteps = async (batchId, accountId) => {
  const response = await http.get(`/api/v1/account-ops/batches/${batchId}/details/${accountId}/steps`)
  return response.data
}

export const pauseAccountOpsBatch = async (batchId) => {
  const response = await http.post(`/api/v1/account-ops/batches/${batchId}/pause`)
  return response.data
}

export const retryFailedAccountOpsBatch = async (batchId) => {
  const response = await http.post(`/api/v1/account-ops/batches/${batchId}/retry-failed`)
  return response.data
}

export const fetchSlotTopology = async ({ syncBefore = false } = {}) => {
  try {
    const response = await http.get('/api/v1/slots/', {
      params: {
        sync_before: syncBefore || undefined
      },
      timeout: syncBefore ? 120000 : 60000
    })

    return {
      items: Array.isArray(response.data.slots) ? response.data.slots : [],
      source: 'api'
    }
  } catch (error) {
    return {
      items: [],
      source: 'error',
      error,
      message: normalizeApiErrorMessage(error, '运行席位接口请求失败')
    }
  }
}

export const syncSlotRuntimeTopology = async () => {
  const response = await http.post('/api/v1/slots/sync', {}, { timeout: 120000 })
  return response.data
}

export const fetchSlotConfigs = async () => {
  const response = await http.get('/api/v1/slot-configs/')
  return response.data
}

export const discoverSlotConfigs = async ({ hosts = '' } = {}) => {
  const response = await http.get('/api/v1/slot-configs/discover', {
    params: { hosts: hosts || undefined }
  })
  return response.data
}

export const validateSlotConfigs = async (slotBindings) => {
  const response = await http.post('/api/v1/slot-configs/validate', {
    slot_bindings: slotBindings
  })
  return response.data
}

export const previewNewDeviceSlotConfig = async (payload) => {
  const response = await http.post('/api/v1/slot-configs/device/preview', payload)
  return response.data
}

export const createNewDeviceSlotConfig = async (payload) => {
  const response = await http.post('/api/v1/slot-configs/device', payload)
  return response.data
}

export const updateSlotConfig = async (slot, payload) => {
  const response = await http.put(`/api/v1/slot-configs/slots/${slot}`, payload)
  return response.data
}

export const fetchCloudInstances = async ({ slotId = null, runningOnly = false, syncBefore = false } = {}) => {
  try {
    const response = await http.get('/api/v1/cloud-instances/', {
      params: {
        slot_id: slotId || undefined,
        running_only: runningOnly || undefined,
        sync_before: syncBefore || undefined
      }
    })

    const rawItems = Array.isArray(response.data.cloud_instances) ? response.data.cloud_instances : []
    const items = rawItems.map((item) => {
      const { currentAccount, profileSync } = normalizeCloudCurrentAccount(item)
      return {
        ...item,
        current_account: currentAccount,
        xhs_profile_sync: profileSync,
        dedicated_xhs_cloud: getDedicatedXhsRegisterBackupMeta(item)
      }
    })

    return {
      items,
      source: 'api'
    }
  } catch (error) {
    return {
      items: [],
      source: 'error',
      error,
      message: normalizeApiErrorMessage(error, '云机实例接口请求失败')
    }
  }
}

export const runAccountProfileSync = async (deviceId = null) => {
  const response = await http.post('/api/v1/accounts/reconcile-inventory', null, {
    params: deviceId ? { device_id: deviceId } : undefined
  })
  return response.data
}

export const getDeviceStatusMeta = (status) => {
  return deviceStatusMeta[(status || '').toLowerCase()] || { label: status || '--', type: 'info' }
}

export const getAccountStatusMeta = (status) => {
  return accountStatusMeta[(status || '').toLowerCase()] || { label: status || '--', type: 'info' }
}

export const getTaskStatusMeta = (status) => {
  return taskStatusMeta[(status || '').toLowerCase()] || { label: status || '--', type: 'info' }
}

export const getBackupStatusMeta = (status) => {
  return backupStatusMeta[(status || '').toLowerCase()] || { label: status || '--', type: 'info' }
}

export const getRestoreStatusMeta = (status) => {
  return restoreStatusMeta[(status || '').toLowerCase()] || { label: status || '--', type: 'info' }
}

export const getRiskLevelMeta = (level) => {
  return riskLevelMeta[(level || '').toLowerCase()] || { label: level || '--', type: 'info' }
}

export const getAlertLevelMeta = (level) => {
  return alertLevelMeta[(level || '').toLowerCase()] || { label: level || '--', type: 'info' }
}

export const formatDateTime = (value, template = 'MM-DD HH:mm') => {
  if (!value) {
    return '--'
  }

  return dayjs(value).format(template)
}

export const formatPercentage = (value, total) => {
  if (!total) {
    return '0%'
  }

  return `${Math.round((value / total) * 100)}%`
}

export const buildDashboardMetrics = (devices, accounts) => {
  const totalDevices = devices.length
  const onlineDevices = devices.filter((item) => item.status === 'online').length
  const busyDevices = devices.filter((item) => item.status === 'busy').length
  const abnormalDevices = devices.filter((item) => ['offline', 'error'].includes(item.status)).length
  const activeAccounts = accounts.filter((item) => item.status === 'active').length
  const pendingAccounts = accounts.filter((item) => item.status === 'pending').length
  const highRiskAccounts = accounts.filter((item) => item.risk_level === 'high').length

  return {
    totalDevices,
    onlineDevices,
    busyDevices,
    abnormalDevices,
    onlineRate: totalDevices ? Math.round((onlineDevices / totalDevices) * 100) : 0,
    activeAccounts,
    pendingAccounts,
    highRiskAccounts,
    totalAccounts: accounts.length
  }
}

export const buildGroupSummary = (devices) => {
  const groupMap = {}

  devices.forEach((item) => {
    const group = item.group_name || '未分组'
    if (!groupMap[group]) {
      groupMap[group] = {
        group_name: group,
        total: 0,
        online: 0
      }
    }

    groupMap[group].total += 1
    if (item.status === 'online' || item.status === 'busy') {
      groupMap[group].online += 1
    }
  })

  return Object.values(groupMap).map((item) => ({
    ...item,
    usage_rate: item.total ? Math.round((item.online / item.total) * 100) : 0
  }))
}

export const buildRegionSummary = (devices) => {
  const regionMap = {}

  devices.forEach((item) => {
    const region = item.proxy_region || '未标记区域'
    regionMap[region] = (regionMap[region] || 0) + 1
  })

  return Object.entries(regionMap)
    .map(([name, value]) => ({ name, value }))
    .sort((left, right) => right.value - left.value)
}

export const buildTaskMetrics = (tasks) => {
  return {
    total: tasks.length,
    running: tasks.filter((item) => item.status === 'running').length,
    queued: tasks.filter((item) => ['pending', 'queued'].includes(item.status)).length,
    failed: tasks.filter((item) => item.status === 'failed').length,
    completed: tasks.filter((item) => item.status === 'completed').length
  }
}

const mergeTask = (task = {}) => {
  const source = task.source ?? (String(task.task_key || '').startsWith('task_') ? 'task' : 'batch')
  const taskType = task.task_type ?? 'device_check'
  const batchId = task.batch_id ?? (source === 'batch' ? task.task_key ?? null : null)
  const taskId = task.task_id ?? (source === 'task' ? task.id ?? null : null)
  const canCancel =
    (source === 'batch' && ['register', 'publish', 'nurture'].includes(taskType)) ||
    (source === 'task' && taskType === 'nurture' && Boolean(batchId))

  return {
    id: task.id ?? task.task_key ?? null,
    task_key: task.task_key ?? task.id ?? null,
    source,
    batch_id: batchId,
    task_id: taskId,
    task_name: task.task_name ?? '未命名任务',
    task_type: taskType,
    category: task.category ?? 'device',
    status: String(task.status || 'pending').toLowerCase(),
    priority: task.priority ?? '中',
    progress: Number(task.progress ?? task.progress_percentage ?? 0),
    target_count: Number(task.target_count ?? task.total_count ?? 0),
    success_count: Number(task.success_count ?? 0),
    failed_count: Number(task.failed_count ?? 0),
    running_count: Number(task.running_count ?? 0),
    creator: task.creator ?? '系统',
    target_group: task.target_group ?? '未分组',
    summary: task.summary ?? '',
    logs: Array.isArray(task.logs) ? task.logs : [],
    detail_rows: Array.isArray(task.detail_rows) ? task.detail_rows : [],
    created_at: task.created_at ?? null,
    started_at: task.started_at ?? null,
    completed_at: task.completed_at ?? null
    ,
    updated_at: task.updated_at ?? task.completed_at ?? task.started_at ?? task.created_at ?? null,
    cancel_supported: canCancel,
    cancel_reason: canCancel ? '' : '当前任务类型未接入统一停止能力'
  }
}

const mergeBackupItem = (item = {}) => {
  return {
    cloud_name: item.cloud_name ?? '',
    android_type: item.android_type ?? '',
    source_status: item.source_status ?? '',
    index_num: item.index_num ?? null,
    status: String(item.status || 'queued').toLowerCase(),
    export_name: item.export_name ?? '',
    artifact_name: item.artifact_name ?? '',
    local_path: item.local_path ?? '',
    download_url: item.download_url ?? '',
    sha256: item.sha256 ?? '',
    error: item.error ?? '',
    source_runtime_ip: item.source_runtime_ip ?? '',
    source_proxy_ip: item.source_proxy_ip ?? '',
    source_proxy_port: item.source_proxy_port ?? null,
    source_proxy_type: item.source_proxy_type ?? null,
    downloaded_size_bytes: Number(item.downloaded_size_bytes ?? 0),
    expected_size_bytes: item.expected_size_bytes == null ? null : Number(item.expected_size_bytes),
    download_percentage: item.download_percentage == null ? null : Number(item.download_percentage),
    started_at: item.started_at ?? null,
    finished_at: item.finished_at ?? null,
    xhs_snapshot: mergeXhsSnapshot(item.xhs_snapshot || {})
  }
}

const mergeXhsSnapshot = (snapshot = {}) => {
  const ownerProfile = snapshot.owner_profile || {}
  const ownerName = ownerProfile.owner_name ?? ''
  const ownerRedId = ownerProfile.owner_red_id ?? ''
  const ownerUserId = ownerProfile.owner_user_id ?? ''
  return {
    status: String(snapshot.status || 'skipped').toLowerCase(),
    captured_at: snapshot.captured_at ?? null,
    owner_profile: {
      owner_name: isLowConfidenceXhsNickname(ownerName) ? '' : ownerName,
      owner_user_id: ownerUserId,
      owner_red_id: ownerRedId,
      owner_avatar_url: ownerProfile.owner_avatar_url ?? '',
      owner_avatar_local_path: ownerProfile.owner_avatar_local_path ?? ''
    },
    account_display: buildXhsAccountDisplay({ accountName: ownerName, accountRedId: ownerRedId, accountUserId: ownerUserId }),
    warnings: Array.isArray(snapshot.warnings) ? snapshot.warnings : [],
    stats: snapshot.stats ?? {},
    db_basenames: Array.isArray(snapshot.db_basenames) ? snapshot.db_basenames : [],
    local_file_count: Number(snapshot.local_file_count ?? 0),
    has_owner_profile: Boolean(snapshot.has_owner_profile ?? false),
    has_private_data: Boolean(snapshot.has_private_data ?? false),
    has_external_data: Boolean(snapshot.has_external_data ?? false),
    artifact_name: snapshot.artifact_name ?? '',
    artifact_local_path: snapshot.artifact_local_path ?? '',
    artifact_sha256: snapshot.artifact_sha256 ?? '',
    artifact_size_bytes: Number(snapshot.artifact_size_bytes ?? 0),
    download_url: snapshot.download_url ?? ''
  }
}

const mergeRestoreComparison = (comparison = {}) => {
  return {
    status: String(comparison.status || 'skipped').toLowerCase(),
    matched_fields: Array.isArray(comparison.matched_fields) ? comparison.matched_fields : [],
    warnings: Array.isArray(comparison.warnings) ? comparison.warnings : [],
    summary: comparison.summary ?? ''
  }
}

const mergeBackupJob = (job = {}) => {
  return {
    job_id: job.job_id ?? '',
    label: job.label ?? '',
    mode: job.mode ?? 'single',
    status: String(job.status || 'queued').toLowerCase(),
    host_api_url: job.host_api_url ?? '',
    manifest_url: job.manifest_url ?? '',
    job_dir: job.job_dir ?? '',
    archives_dir: job.archives_dir ?? '',
    current_cloud_name: job.current_cloud_name ?? '',
    total_count: Number(job.total_count ?? 0),
    success_count: Number(job.success_count ?? 0),
    failed_count: Number(job.failed_count ?? 0),
    progress_percentage: Number(job.progress_percentage ?? 0),
    requested_cloud_names: Array.isArray(job.requested_cloud_names) ? job.requested_cloud_names : [],
    created_at: job.created_at ?? null,
    started_at: job.started_at ?? null,
    finished_at: job.finished_at ?? null,
    summary: job.summary ?? {},
    items: Array.isArray(job.items) ? job.items.map((item) => mergeBackupItem(item)) : [],
    logs: Array.isArray(job.logs) ? job.logs : []
  }
}

export const normalizeBackupJob = (job = {}) => mergeBackupJob(job)

const mergeXhsAppBackupItem = (item = {}) => {
  const accountName = item.account_name ?? ''
  const accountRedId = item.account_red_id ?? ''
  const accountUserId = item.account_user_id ?? ''
  return {
    package_id: item.package_id ?? '',
    cloud_name: item.cloud_name ?? '',
    status: String(item.status || 'queued').toLowerCase(),
    started_at: item.started_at ?? null,
    finished_at: item.finished_at ?? null,
    artifact_name: item.artifact_name ?? '',
    display_artifact_name: item.display_artifact_name ?? item.artifact_name ?? '',
    artifact_local_path: item.artifact_local_path ?? '',
    manifest_local_path: item.manifest_local_path ?? '',
    has_manifest: Boolean(item.has_manifest ?? false),
    source_root: item.source_root ?? '',
    backup_source: item.backup_source ?? '',
    backup_at: item.backup_at ?? item.finished_at ?? null,
    download_url: item.download_url ?? '',
    archive_size_bytes: Number(item.archive_size_bytes ?? 0),
    archive_sha256: item.archive_sha256 ?? '',
    error: item.error ?? '',
    warnings: Array.isArray(item.warnings) ? item.warnings : [],
    profile: item.profile ?? 'state',
    duration_seconds: Number(item.duration_seconds ?? 0),
    source_host_ip: item.source_host_ip ?? '',
    source_api_port: item.source_api_port ?? null,
    source_adb_port: item.source_adb_port ?? null,
    source_proxy_ip: item.source_proxy_ip ?? '',
    source_proxy_port: item.source_proxy_port ?? null,
    source_proxy_ready: item.source_proxy_ready ?? null,
    account_name: isLowConfidenceXhsNickname(accountName) ? '' : accountName,
    account_red_id: accountRedId,
    account_user_id: accountUserId,
    account_display: buildXhsAccountDisplay({ accountName, accountRedId, accountUserId }) || item.account_display || '',
    strict_clone_requested: Boolean(item.strict_clone_requested ?? false),
    strict_clone_ready: Boolean(item.strict_clone_ready ?? false),
    strict_clone_summary: item.strict_clone_summary ?? '',
    source_xhs_snapshot: mergeXhsSnapshot(item.source_xhs_snapshot || {}),
    source_runtime_validation: item.source_runtime_validation ?? {}
  }
}

const mergeXhsAppBackupJob = (job = {}) => {
  return {
    job_id: job.job_id ?? '',
    label: job.label ?? '',
    mode: job.mode ?? 'single',
    status: String(job.status || 'queued').toLowerCase(),
    profile: job.profile ?? 'state',
    strict_clone: Boolean(job.strict_clone ?? true),
    host_api_url: job.host_api_url ?? '',
    manifest_url: job.manifest_url ?? '',
    job_dir: job.job_dir ?? '',
    current_cloud_name: job.current_cloud_name ?? '',
    total_count: Number(job.total_count ?? 0),
    success_count: Number(job.success_count ?? 0),
    failed_count: Number(job.failed_count ?? 0),
    progress_percentage: Number(job.progress_percentage ?? 0),
    requested_cloud_names: Array.isArray(job.requested_cloud_names) ? job.requested_cloud_names : [],
    created_at: job.created_at ?? null,
    started_at: job.started_at ?? null,
    finished_at: job.finished_at ?? null,
    items: Array.isArray(job.items) ? job.items.map((item) => mergeXhsAppBackupItem(item)) : [],
    logs: Array.isArray(job.logs) ? job.logs : []
  }
}

export const normalizeXhsAppBackupJob = (job = {}) => mergeXhsAppBackupJob(job)

export const fallbackTasks = []

export const fetchTaskCenter = async ({ status, category, limit = 200 } = {}) => {
  try {
    const response = await http.get('/api/v1/tasks/', {
      params: { status, category, limit }
    })
    const payload = response.data.data || {}
    const tasks = (payload.tasks || []).map((item) => mergeTask(item))

    return {
      items: tasks,
      metrics: payload.metrics || buildTaskMetrics(tasks),
      total: payload.total ?? tasks.length,
      source: 'api'
    }
  } catch (error) {
    return {
      items: [],
      metrics: buildTaskMetrics([]),
      total: 0,
      source: 'error',
      error,
      message: normalizeApiErrorMessage(error, '任务接口请求失败')
    }
  }
}

export const fetchTaskDetail = async (taskKey) => {
  const response = await http.get(`/api/v1/tasks/${taskKey}`)
  return mergeTask(response.data.data || {})
}

export const cancelTask = async (task = {}) => {
  const normalized = mergeTask(task)
  if (!normalized.cancel_supported) {
    throw new Error(normalized.cancel_reason || '当前任务不支持停止')
  }

  if (normalized.source === 'batch' && normalized.task_type === 'register') {
    const response = await http.post(`/api/v1/batch/register/${normalized.batch_id}/pause`)
    return response.data
  }

  if (normalized.source === 'batch' && normalized.task_type === 'publish') {
    const response = await http.post(`/api/v1/account-ops/batches/${normalized.batch_id}/pause`)
    return response.data
  }

  if (normalized.source === 'batch' && normalized.task_type === 'nurture') {
    const response = await http.delete(`/api/v1/nurturing/batches/${normalized.batch_id}`)
    return response.data
  }

  throw new Error('当前任务类型未接入统一停止能力')
}

export const fetchBackupJobs = async ({ limit = 30 } = {}) => {
  try {
    const response = await http.get('/api/v1/backups/jobs', {
      params: { limit }
    })
    const jobs = (response.data.data?.jobs || []).map((item) => mergeBackupJob(item))

    return {
      items: jobs,
      total: response.data.data?.total ?? jobs.length,
      source: 'api'
    }
  } catch (error) {
    return {
      items: [],
      total: 0,
      source: 'error',
      error,
      message: normalizeApiErrorMessage(error, '整机备份任务接口请求失败')
    }
  }
}

export const fetchBackupJobDetail = async (jobId) => {
  const response = await http.get(`/api/v1/backups/jobs/${jobId}`)
  return mergeBackupJob(response.data.data || {})
}

export const createBackupJob = async (payload) => {
  const response = await http.post('/api/v1/backups/jobs', payload)
  return mergeBackupJob(response.data.data || {})
}

export const fetchXhsAppBackupJobs = async ({ limit = 30 } = {}) => {
  try {
    const response = await http.get('/api/v1/backups/xhs-app/jobs', {
      params: { limit }
    })
    const jobs = (response.data.data?.jobs || []).map((item) => mergeXhsAppBackupJob(item))

    return {
      items: jobs,
      total: response.data.data?.total ?? jobs.length,
      source: 'api'
    }
  } catch (error) {
    return {
      items: [],
      total: 0,
      source: 'error',
      error,
      message: normalizeApiErrorMessage(error, '小红书数据备份任务接口请求失败')
    }
  }
}

export const fetchXhsAppBackupJobDetail = async (jobId) => {
  const response = await http.get(`/api/v1/backups/xhs-app/jobs/${jobId}`)
  return mergeXhsAppBackupJob(response.data.data || {})
}

export const createXhsAppBackupJob = async (payload) => {
  const response = await http.post('/api/v1/backups/xhs-app/jobs', payload)
  return mergeXhsAppBackupJob(response.data.data || {})
}

export const fetchXhsAppPackages = async ({ limit = 1000, search = '' } = {}) => {
  try {
    const response = await http.get('/api/v1/backups/xhs-app/packages', {
      params: { limit, search: search || undefined },
      timeout: 60000
    })
    const packages = (response.data.data?.packages || []).map((item) => mergeXhsAppBackupItem(item))

    return {
      items: packages,
      total: response.data.data?.total ?? packages.length,
      sourceJobId: response.data.data?.source_job_id || 'local_xhs_packages',
      source: 'api'
    }
  } catch (error) {
    return {
      items: [],
      total: 0,
      sourceJobId: 'local_xhs_packages',
      source: 'error',
      error,
      message: normalizeApiErrorMessage(error, '本地小红书数据包接口请求失败')
    }
  }
}

const mergeRestoreJob = (job = {}) => {
  return {
    job_id: job.job_id ?? '',
    label: job.label ?? '',
    status: String(job.status || 'queued').toLowerCase(),
    stage: job.stage ?? '',
    host_api_url: job.host_api_url ?? '',
    source_job_id: job.source_job_id ?? '',
    source_job_label: job.source_job_label ?? '',
    source_cloud_name: job.source_cloud_name ?? '',
    source_artifact_name: job.source_artifact_name ?? '',
    source_local_path: job.source_local_path ?? '',
    source_backup_size_bytes: Number(job.source_backup_size_bytes ?? 0),
    source_backup_sha256: job.source_backup_sha256 ?? '',
    source_xhs_snapshot: mergeXhsSnapshot(job.source_xhs_snapshot || {}),
    target_name: job.target_name ?? '',
    target_index: Number(job.target_index ?? 0),
    auto_start: Boolean(job.auto_start ?? true),
    verify_checksum: Boolean(job.verify_checksum ?? true),
    verify_xhs_snapshot: Boolean(job.verify_xhs_snapshot ?? true),
    wait_timeout: Number(job.wait_timeout ?? 0),
    job_dir: job.job_dir ?? '',
    archives_dir: job.archives_dir ?? '',
    manifest_url: job.manifest_url ?? '',
    progress_percentage: Number(job.progress_percentage ?? 0),
    checksum: job.checksum ?? {},
    import_result: job.import_result ?? {},
    imported_cloud: job.imported_cloud ?? {},
    device_probe: job.device_probe ?? {},
    restored_xhs_snapshot: mergeXhsSnapshot(job.restored_xhs_snapshot || {}),
    comparison: mergeRestoreComparison(job.comparison || {}),
    created_at: job.created_at ?? null,
    started_at: job.started_at ?? null,
    finished_at: job.finished_at ?? null,
    logs: Array.isArray(job.logs) ? job.logs : []
  }
}

export const normalizeRestoreJob = (job = {}) => mergeRestoreJob(job)

const mergeXhsAppRestoreJob = (job = {}) => {
  return {
    job_id: job.job_id ?? '',
    label: job.label ?? '',
    status: String(job.status || 'queued').toLowerCase(),
    stage: job.stage ?? '',
    fixed_flow: Boolean(job.fixed_flow ?? true),
    host_api_url: job.host_api_url ?? '',
    source_job_id: job.source_job_id ?? '',
    source_job_label: job.source_job_label ?? '',
    source_cloud_name: job.source_cloud_name ?? '',
    source_artifact_name: job.source_artifact_name ?? '',
    source_archive_path: job.source_archive_path ?? '',
    source_archive_size_bytes: Number(job.source_archive_size_bytes ?? 0),
    source_archive_sha256: job.source_archive_sha256 ?? '',
    source_account_display: job.source_account_display ?? '',
    source_account_name: job.source_account_name ?? '',
    source_account_red_id: job.source_account_red_id ?? '',
    source_account_user_id: job.source_account_user_id ?? '',
    source_xhs_snapshot: mergeXhsSnapshot(job.source_xhs_snapshot || {}),
    target_cloud_name: job.target_cloud_name ?? '',
    target_slot_index: job.target_slot_index == null ? null : Number(job.target_slot_index),
    target_slot_id: job.target_slot_id == null ? null : Number(job.target_slot_id),
    target_slot_key: job.target_slot_key ?? '',
    target_slot_label: job.target_slot_label ?? '',
    restore_mode: job.restore_mode ?? 'standard',
    restore_mode_resolved: job.restore_mode_resolved ?? '',
    strict_clone: Boolean(job.strict_clone ?? true),
    clear_existing: Boolean(job.clear_existing ?? true),
    stop_app: Boolean(job.stop_app ?? true),
    restart_app: Boolean(job.restart_app ?? true),
    allow_identity_mismatch: Boolean(job.allow_identity_mismatch ?? false),
    manifest_url: job.manifest_url ?? '',
    progress_percentage: Number(job.progress_percentage ?? 0),
    checksum: job.checksum ?? {},
    result: job.result ?? {},
    restore_verification: job.restore_verification ?? {},
    quick_verify: job.quick_verify ?? {},
    restored_xhs_snapshot: mergeXhsSnapshot(job.restored_xhs_snapshot || {}),
    snapshot_comparison: mergeRestoreComparison(job.snapshot_comparison || {}),
    strict_clone_compare: job.strict_clone_compare ?? {},
    proxy_runtime_status: job.proxy_runtime_status ?? {},
    duration_seconds: Number(job.duration_seconds ?? 0),
    warnings: Array.isArray(job.warnings) ? job.warnings : [],
    created_at: job.created_at ?? null,
    started_at: job.started_at ?? null,
    finished_at: job.finished_at ?? null,
    logs: Array.isArray(job.logs) ? job.logs : []
  }
}

export const normalizeXhsAppRestoreJob = (job = {}) => mergeXhsAppRestoreJob(job)

export const fetchRestoreJobs = async ({ limit = 30 } = {}) => {
  try {
    const response = await http.get('/api/v1/backups/restore-jobs', {
      params: { limit }
    })
    const jobs = (response.data.data?.jobs || []).map((item) => mergeRestoreJob(item))

    return {
      items: jobs,
      total: response.data.data?.total ?? jobs.length,
      source: 'api'
    }
  } catch (error) {
    return {
      items: [],
      total: 0,
      source: 'error',
      error,
      message: normalizeApiErrorMessage(error, '整机恢复任务接口请求失败')
    }
  }
}

export const fetchRestoreJobDetail = async (jobId) => {
  const response = await http.get(`/api/v1/backups/restore-jobs/${jobId}`)
  return mergeRestoreJob(response.data.data || {})
}

export const createRestoreJob = async (payload) => {
  const response = await http.post('/api/v1/backups/restore-jobs', payload)
  return mergeRestoreJob(response.data.data || {})
}

export const fetchXhsAppRestoreJobs = async ({ limit = 30 } = {}) => {
  try {
    const response = await http.get('/api/v1/backups/xhs-app/restore-jobs', {
      params: { limit },
      timeout: 60000
    })
    const jobs = (response.data.data?.jobs || []).map((item) => mergeXhsAppRestoreJob(item))

    return {
      items: jobs,
      total: response.data.data?.total ?? jobs.length,
      source: 'api'
    }
  } catch (error) {
    return {
      items: [],
      total: 0,
      source: 'error',
      error,
      message: normalizeApiErrorMessage(error, '小红书数据恢复任务接口请求失败')
    }
  }
}

export const fetchXhsAppRestoreJobDetail = async (jobId) => {
  const response = await http.get(`/api/v1/backups/xhs-app/restore-jobs/${jobId}`)
  return mergeXhsAppRestoreJob(response.data.data || {})
}

export const createXhsAppRestoreJob = async (payload) => {
  const response = await http.post('/api/v1/backups/xhs-app/restore-jobs', payload)
  return mergeXhsAppRestoreJob(response.data.data || {})
}
