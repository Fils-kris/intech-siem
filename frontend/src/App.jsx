import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { useAuth } from './context/AuthContext'
import Login from './pages/Login/Login'
import Layout from './components/Layout/Layout'
import Dashboard from './pages/Dashboard/Dashboard'
import Alertes from './pages/Alertes/Alertes'
import Agents from './pages/Agents/Agents'
import Incidents from './pages/Incidents/Incidents'
import Logs from './pages/Logs/Logs'
import Menaces from './pages/Menaces/Menaces'
import Rapport from './pages/Rapport/Rapport'
import Loader from './components/UI/Loader'

function Guard({ children }) {
  const { user, loading } = useAuth()
  if (loading) return <Loader full text="Authentification…"/>
  return user ? children : <Navigate to="/login" replace/>
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<Login/>}/>
        <Route path="/" element={<Guard><Layout/></Guard>}>
          <Route index element={<Navigate to="/dashboard" replace/>}/>
          <Route path="dashboard" element={<Dashboard/>}/>
          <Route path="menaces"   element={<Menaces/>}/>
          <Route path="alertes"   element={<Alertes/>}/>
          <Route path="agents"    element={<Agents/>}/>
          <Route path="incidents" element={<Incidents/>}/>
          <Route path="rapport"   element={<Rapport/>}/>
          <Route path="logs"      element={<Logs/>}/>
        </Route>
        <Route path="*" element={<Navigate to="/dashboard" replace/>}/>
      </Routes>
    </BrowserRouter>
  )
}
