import { http } from './http.js'

export const createRegisterBatch = async (payload = {}) => (await http.post('/api/v1/batch/register', payload)).data
export const fetchRegisterBootstrap = async () => (await http.get('/api/v1/batch/register/bootstrap', { timeout: 60000 })).data
export const fetchRegisterFlow = async () => (await http.get('/api/v1/batch/register/flow')).data
export const fetchRegisterTasks = async (params = {}) => (await http.get('/api/v1/batch/tasks', { params })).data
export const fetchRegisterBatch = async (batchId) => (await http.get(`/api/v1/batch/register/${batchId}`)).data
export const fetchRegisterBatchDetails = async (batchId) => (await http.get(`/api/v1/batch/register/${batchId}/details`)).data
export const fetchRegisterBatchSteps = async (batchId, deviceId) => (await http.get(`/api/v1/batch/register/${batchId}/details/${deviceId}/steps`)).data
export const pauseRegisterBatch = async (batchId) => (await http.post(`/api/v1/batch/register/${batchId}/pause`)).data
export const retryFailedRegisterBatch = async (batchId) => (await http.post(`/api/v1/batch/register/${batchId}/retry-failed`)).data
export const retryRegisterDevice = async (batchId, deviceId) => (await http.post(`/api/v1/batch/register/${batchId}/retry-device/${deviceId}`)).data
export const fetchSmsCatalog = async (provider = 'grizzly_sms') => (await http.get('/api/v1/batch/register/sms-catalog', {
  params: { provider }
})).data
export const updateRegisterSmsSettings = async (payload = {}) => (await http.post('/api/v1/batch/register/sms-settings', payload)).data
export const updateCaptchaAiSettings = async (payload = {}) => (await http.post('/api/v1/batch/register/captcha-ai/settings', payload)).data
export const testCaptchaAi = async (payload = {}) => (await http.post('/api/v1/batch/register/captcha-ai/test', payload)).data
export const createPersonaPreview = async (payload = {}) => (await http.post('/api/v1/batch/register/persona-preview', payload)).data
export const uploadRegisterAsset = async (file, kind = 'note-image') => {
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

export const fetchContentStudioBootstrap = async () => (await http.get('/api/v1/content-studio/bootstrap')).data
export const fetchAiGatewaySettings = async () => (await http.get('/api/v1/content-studio/ai-settings')).data
export const saveAiGatewaySettings = async (payload = {}) => (await http.post('/api/v1/content-studio/ai-settings', payload)).data
export const testAiGatewaySettings = async (payload = {}) => (await http.post('/api/v1/content-studio/ai-settings/test', payload, { timeout: 30000 })).data
export const createContentProject = async (payload = {}) => (await http.post('/api/v1/content-studio/projects', payload)).data
export const fetchContentProjectWorkspace = async (projectId) => (await http.get(`/api/v1/content-studio/projects/${projectId}/workspace`)).data
export const generateContentBrief = async (payload = {}) => (await http.post('/api/v1/content-studio/briefs/generate', payload)).data
export const generateContentDrafts = async (payload = {}) => (await http.post('/api/v1/content-studio/drafts/generate', payload)).data
export const fetchProjectHotspots = async (projectId, params = {}) => (await http.get(`/api/v1/xhs-hotspots/projects/${projectId}`, { params })).data
export const harvestProjectHotspots = async (payload = {}) => (await http.post('/api/v1/xhs-hotspots/harvest', payload, { timeout: 15 * 60 * 1000 })).data
export const warmXhsImageCache = async (urls = []) => (await http.post('/api/v1/xhs-hotspots/image-cache/warm', { urls })).data
export const fetchXhsHotspotRuntimeConfig = async () => (await http.get('/api/v1/xhs-hotspots/runtime-config')).data
export const saveXhsHotspotRuntimeConfig = async (payload = {}) => (await http.post('/api/v1/xhs-hotspots/runtime-config', payload)).data
export const testXhsHotspotRuntimeConfig = async () => (await http.post('/api/v1/xhs-hotspots/runtime-config/test', {}, { timeout: 30000 })).data
export const openXhsLoginBrowser = async (payload = {}) => (await http.post('/api/v1/xhs-hotspots/login-browser/open', payload, { timeout: 30000 })).data
export const hydrateProjectHotspots = async (payload = {}) => (await http.post('/api/v1/xhs-hotspots/hydrate', payload)).data
export const runProjectAutoHotspotPipeline = async (projectId) => (await http.post(`/api/v1/xhs-hotspots/projects/${projectId}/auto-run`)).data
