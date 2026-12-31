import axios from 'axios'

const api = axios.create({
  baseURL: '/api',
  timeout: 15000,
})

export const healthCheck = () => api.get('/health')
export const getMetrics = () => api.get('/metrics')
export const getModels = () => api.get('/models')
export const getCases = () => api.get('/cases')
export const predictTemperature = (data) => api.post('/predict', data)
export const getDataset = ({
  page = 1,
  pageSize = 50,
  search = '',
  coolingMode = '',
  caseId = '',
  serverId = '',
} = {}) => {
  const params = { page, page_size: pageSize }
  if (search) params.search = search
  if (coolingMode && coolingMode !== 'all') params.cooling_mode = coolingMode
  if (caseId && caseId !== 'all') params.case_id = Number(caseId)
  if (serverId && serverId !== 'all') params.server_id = serverId
  return api.get('/dataset', { params })
}
export const getDatasetStats = () => api.get('/dataset/stats')

export default api
