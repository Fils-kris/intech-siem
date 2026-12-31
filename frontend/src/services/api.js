import axios from 'axios'
const api = axios.create({ baseURL: '/api', timeout: 30000 })
api.interceptors.request.use(c => {
  const t = localStorage.getItem('siem_token')
  if (t) c.headers.Authorization = `Bearer ${t}`
  return c
})
api.interceptors.response.use(r => r, e => {
  if (e.response?.status === 401) {
    localStorage.removeItem('siem_token'); localStorage.removeItem('siem_user')
    window.location.href = '/login'
  }
  return Promise.reject(e)
})
export default api
