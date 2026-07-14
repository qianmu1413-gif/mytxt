import { http, normalizeApiErrorMessage } from './http.js'


export const buildFallbackOverview = () => {
  return {
    metrics: {
      total_devices: 0,
      online_devices: 0,
      busy_devices: 0,
      abnormal_devices: 0,
      online_rate: 0,
      total_accounts: 0,
      active_accounts: 0,
      pending_accounts: 0,
      high_risk_accounts: 0,
      active_rate: 0,
      high_risk_rate: 0,
      task_total: 0,
      task_running: 0,
      task_queued: 0,
      task_failed: 0,
      task_completed: 0,
      task_success_total: 0
    },
    trends: {
      online: {
        days: [],
        values: [],
        mode: 'empty'
      },
      tasks: {
        days: [],
        success: [],
        failed: []
      }
    },
    region_share: [],
    risk_rows: [],
    group_summary: [],
    alerts: [],
    activity_feed: [],
    recent_tasks: []
  }
}

export const fetchStatisticsOverview = async () => {
  try {
    const response = await http.get('/api/v1/statistics/overview')

    return {
      data: response.data.data || buildFallbackOverview(),
      source: 'api'
    }
  } catch (error) {
    return {
      data: buildFallbackOverview(),
      source: 'error',
      error,
      message: normalizeApiErrorMessage(error, '统计接口请求失败')
    }
  }
}
