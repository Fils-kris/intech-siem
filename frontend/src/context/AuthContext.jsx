import { createContext, useContext, useState, useEffect } from 'react'
import api from '../services/api'
const Ctx = createContext()
export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)
  useEffect(() => {
    const t = localStorage.getItem('siem_token')
    const u = localStorage.getItem('siem_user')
    if (t && u) { api.defaults.headers.common['Authorization'] = `Bearer ${t}`; setUser(JSON.parse(u)) }
    setLoading(false)
  }, [])
  const login = async (email, password) => {
    const r = await api.post('/auth/login', { email, password })
    const { token, user: u } = r.data
    localStorage.setItem('siem_token', token)
    localStorage.setItem('siem_user', JSON.stringify(u))
    api.defaults.headers.common['Authorization'] = `Bearer ${token}`
    setUser(u); return u
  }
  const logout = () => {
    localStorage.removeItem('siem_token'); localStorage.removeItem('siem_user')
    delete api.defaults.headers.common['Authorization']; setUser(null)
  }
  return <Ctx.Provider value={{ user, loading, login, logout }}>{children}</Ctx.Provider>
}
export const useAuth = () => useContext(Ctx)
