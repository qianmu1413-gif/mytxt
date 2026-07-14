import dayjs from 'dayjs';
import { http, normalizeApiErrorMessage } from './data/http.js';

export const normalizeBusinessDisplayName = (value: any) => {
  const text = String(value || '').trim();
  if (!text) return '';
  if (/^(null|undefined|nan)$/i.test(text)) return '';
  return text;
};

export const formatDateTime = (value: any, template = 'MM-DD HH:mm') => {
  if (!value) return '--';
  return dayjs(value).format(template);
};

export const fetchDeviceInventory = async () => {
  try {
    const response = await http.get('/api/v1/devices/', { params: { limit: 1000 } });
    return { items: response.data.devices || [], source: 'api' };
  } catch (error) {
    return { items: [], source: 'error', error, message: normalizeApiErrorMessage(error, '设备接口请求失败') };
  }
};

export const fetchAccountOverview = async () => {
  try {
    const response = await http.get('/api/v1/accounts/overview', { params: { limit: 2000 } });
    return { data: { summary: response.data.summary || {}, accounts: response.data.accounts || [] }, source: 'api' };
  } catch (error) {
    return { data: { summary: {}, accounts: [] }, source: 'error', error, message: normalizeApiErrorMessage(error, '账号总览接口请求失败') };
  }
};

export const fetchStatisticsOverview = async () => {
  try {
    const response = await http.get('/api/v1/statistics/overview');
    return { data: response.data.data || {}, source: 'api' };
  } catch (error) {
    return { data: {}, source: 'error', error, message: normalizeApiErrorMessage(error, '统计接口请求失败') };
  }
};

export const fetchInboxWorkbench = async () => (await http.get('/api/v1/inbox/workbench')).data;
export const fetchInboxSeatDetail = async (accountId: number | string) => (await http.get(`/api/v1/inbox/accounts/${accountId}`)).data;
export const fetchInboxConversationMessages = async (conversationId: number | string) => (await http.get(`/api/v1/inbox/conversations/${conversationId}/messages`)).data;
export const triggerFullMessageSync = async ({ deviceId }: { deviceId?: number | string } = {}) => (await http.post('/api/v1/messages/sync/all', { device_id: deviceId, mode: 'full' })).data;
export const triggerNotificationSync = async ({ deviceId }: { deviceId?: number | string } = {}) => (await http.post('/api/v1/messages/sync/notifications', { device_id: deviceId, mode: 'notifications' })).data;

export const fetchTaskCenter = async () => {
  try {
    const response = await http.get('/api/v1/tasks/');
    return {
      items: response.data.data?.tasks || [],
      metrics: response.data.data?.metrics || {},
      total: response.data.data?.total || 0,
      source: 'api'
    };
  } catch (error) {
    return { items: [], metrics: {}, total: 0, source: 'error', error, message: normalizeApiErrorMessage(error, '任务接口请求失败') };
  }
};

export const fetchTaskDetail = async (taskKey: string) => (await http.get(`/api/v1/tasks/${taskKey}`)).data?.data || {};

export const fetchNurturingBootstrap = async () => (await http.get('/api/v1/nurturing/bootstrap')).data;
export const fetchNurturingBatches = async () => (await http.get('/api/v1/nurturing/batches')).data;

export const fetchRegisterBootstrap = async () => (await http.get('/api/v1/batch/register/bootstrap')).data;
export const fetchRegisterFlow = async () => (await http.get('/api/v1/batch/register/flow')).data;
export const fetchRegisterTasks = async () => (await http.get('/api/v1/batch/tasks')).data;

export const fetchAccountOpsBootstrap = async () => (await http.get('/api/v1/account-ops/bootstrap')).data;
export const fetchAccountOpsBatches = async () => (await http.get('/api/v1/account-ops/batches')).data;
export const fetchDirectPublishRecords = async () => (await http.get('/api/v1/account-ops/publish-direct/records')).data;

export const fetchSlotTopology = async () => {
  try {
    const response = await http.get('/api/v1/slots/');
    return { items: response.data.slots || [], source: 'api' };
  } catch (error) {
    return { items: [], source: 'error', error, message: normalizeApiErrorMessage(error, '运行席位接口请求失败') };
  }
};

export const fetchCloudInstances = async () => {
  try {
    const response = await http.get('/api/v1/cloud-instances/');
    return { items: response.data.cloud_instances || [], source: 'api' };
  } catch (error) {
    return { items: [], source: 'error', error, message: normalizeApiErrorMessage(error, '云机实例接口请求失败') };
  }
};

export const fetchContentStudioBootstrap = async () => (await http.get('/api/v1/content-studio/bootstrap')).data;
export const fetchContentProjects = async () => (await http.get('/api/v1/content-studio/projects')).data;
