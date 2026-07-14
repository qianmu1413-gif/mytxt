import { createWebSocketUrl, http } from './http.js'

export const fetchStreamingStatus = async (deviceId) => (await http.get(`/api/v1/streaming/${deviceId}/status`)).data
export const fetchStreamingScreenshot = async (deviceId, quality = 'low') => (
  await http.get(`/api/v1/streaming/${deviceId}/screenshot`, { params: { quality } })
).data
export const fetchRuntimeStreamingScreenshot = async (payload = {}) => (
  await http.post('/api/v1/streaming/runtime/screenshot', payload)
).data
export const startRuntimeStreaming = async (payload = {}) => (
  await http.post('/api/v1/streaming/runtime/session/start', payload)
).data
export const startStreaming = async (deviceId, payload = {}) => (await http.post(`/api/v1/streaming/${deviceId}/start`, payload)).data
export const refreshStreamingSession = async (deviceId, payload = {}) => (
  await http.post(`/api/v1/streaming/${deviceId}/start`, { ...payload, force_refresh: true })
).data
export const stopStreaming = async (deviceId) => (await http.post(`/api/v1/streaming/${deviceId}/stop`)).data
export const batchStartStreaming = async (deviceIds = [], payload = {}) => (
  await http.post('/api/v1/streaming/batch/start', { device_ids: deviceIds, ...payload })
).data
export const controlTap = async (deviceId, payload = {}) => (await http.post(`/api/v1/streaming/${deviceId}/control/tap`, payload)).data
export const controlSwipe = async (deviceId, payload = {}) => (await http.post(`/api/v1/streaming/${deviceId}/control/swipe`, payload)).data
export const controlInput = async (deviceId, payload = {}) => (await http.post(`/api/v1/streaming/${deviceId}/control/input`, payload)).data
export const controlKeyevent = async (deviceId, payload = {}) => (await http.post(`/api/v1/streaming/${deviceId}/control/keyevent`, payload)).data
export const controlTouch = async (deviceId, payload = {}) => (await http.post(`/api/v1/streaming/${deviceId}/control/touch`, payload)).data
export const runtimeControlTap = async (payload = {}) => (await http.post('/api/v1/streaming/runtime/control/tap', payload)).data
export const runtimeControlSwipe = async (payload = {}) => (await http.post('/api/v1/streaming/runtime/control/swipe', payload)).data
export const runtimeControlInput = async (payload = {}) => (await http.post('/api/v1/streaming/runtime/control/input', payload)).data
export const runtimeControlKeyevent = async (payload = {}) => (await http.post('/api/v1/streaming/runtime/control/keyevent', payload)).data
export const runtimeControlTouch = async (payload = {}) => (await http.post('/api/v1/streaming/runtime/control/touch', payload)).data
export const createRuntimeControlSocketUrl = () => createWebSocketUrl('/api/v1/streaming/runtime/control/ws')
export const fetchRedroidDirectDevices = async () => (await http.get('/api/v1/streaming/redroid/devices')).data
export const fetchRedroidDirectScreenshot = async (payload = {}) => (
  await http.post('/api/v1/streaming/redroid/screenshot', payload)
).data
export const redroidDirectControlTap = async (payload = {}) => (
  await http.post('/api/v1/streaming/redroid/control/tap', payload)
).data
export const redroidDirectControlSwipe = async (payload = {}) => (
  await http.post('/api/v1/streaming/redroid/control/swipe', payload)
).data
export const redroidDirectControlInput = async (payload = {}) => (
  await http.post('/api/v1/streaming/redroid/control/input', payload)
).data
export const redroidDirectControlKeyevent = async (payload = {}) => (
  await http.post('/api/v1/streaming/redroid/control/keyevent', payload)
).data
