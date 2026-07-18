import axios from 'axios'

const trimTrailingSlash = (value) => String(value || '').replace(/\/+$/, '')

export const apiBaseUrl = trimTrailingSlash(import.meta.env.VITE_API_BASE_URL || '')
export const wsBaseUrl = trimTrailingSlash(import.meta.env.VITE_WS_BASE_URL || '')
export const consoleApiTokenHeader = String(import.meta.env.VITE_CONSOLE_API_TOKEN_HEADER || 'X-Console-Token').trim() || 'X-Console-Token'
export const consoleApiTokenQuery = String(import.meta.env.VITE_CONSOLE_API_TOKEN_QUERY || 'access_token').trim() || 'access_token'

const readStoredConsoleToken = () => {
  if (typeof window === 'undefined') return ''
  try {
    return window.sessionStorage?.getItem('MYT_CONSOLE_API_TOKEN')
      || window.localStorage?.getItem('MYT_CONSOLE_API_TOKEN')
      || ''
  } catch {
    return ''
  }
}

export const consoleApiToken = String(readStoredConsoleToken() || import.meta.env.VITE_CONSOLE_API_TOKEN || '').trim()

export const http = axios.create({
  baseURL: apiBaseUrl || undefined,
  timeout: 20000,
  headers: consoleApiToken ? { [consoleApiTokenHeader]: consoleApiToken } : undefined
})

export const normalizeApiErrorMessage = (error, fallback = '接口请求失败') => {
  const detail = error?.response?.data?.detail
  if (Array.isArray(detail) && detail.length) {
    return detail.map((item) => item?.msg || item?.message || String(item)).join('；')
  }
  if (typeof detail === 'string' && detail.trim()) {
    return detail.trim()
  }

  const status = Number(error?.response?.status || 0)
  if (status >= 500) return `${fallback}，服务暂时不可用，请稍后重试`
  if (status === 404) return `${fallback}，未找到对应资源`
  if (status === 401 || status === 403) return `${fallback}，当前没有访问权限`

  const message = String(error?.message || '').trim()
  if (error?.code === 'ECONNABORTED' || /timeout|exceeded/i.test(message)) return `${fallback}，接口响应超时，请稍后重试`
  if (/network error/i.test(message)) return `${fallback}，网络连接异常`
  if (message && !/request failed with status code/i.test(message)) return message
  return fallback
}

export const toAssetUrl = (value) => {
  const text = String(value || '').trim()
  if (!text) return ''
  if (/^https?:\/\//i.test(text) || text.startsWith('data:')) return text
  if (!text.startsWith('/')) return text
  return `${apiBaseUrl || window.location.origin}${text}`
}

export const toXhsImageProxyUrl = (value) => {
  const text = String(value || '').trim()
  if (!text) return ''
  const normalized = toAssetUrl(text)
  if (!normalized || normalized.startsWith('data:')) return normalized

  try {
    const parsed = new URL(normalized, apiBaseUrl || window.location.origin)
    const hostname = String(parsed.hostname || '').toLowerCase()
    const isXhsAsset = hostname === 'xhscdn.com'
      || hostname === 'rednotecdn.com'
      || hostname === 'xiaohongshu.com'
      || hostname.endsWith('.xhscdn.com')
      || hostname.endsWith('.rednotecdn.com')
      || hostname.endsWith('.xiaohongshu.com')
    if (!isXhsAsset) return normalized
    return `${apiBaseUrl || window.location.origin}/api/v1/xhs-hotspots/image-proxy?url=${encodeURIComponent(parsed.toString())}`
  } catch {
    return normalized
  }
}

export const createWebSocketUrl = (path) => {
  const normalizedPath = String(path || '').startsWith('/') ? path : `/${path}`
  const url = wsBaseUrl
    ? new URL(`${wsBaseUrl}${normalizedPath}`)
    : new URL(normalizedPath, apiBaseUrl || window.location.origin)
  if (!wsBaseUrl) url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
  if (consoleApiToken) url.searchParams.set(consoleApiTokenQuery, consoleApiToken)
  return url.toString()
}
