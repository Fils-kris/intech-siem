import { useLocation } from 'react-router-dom'
import { useState, useEffect } from 'react'
import api from '../../services/api'
import { useAuth } from '../../context/AuthContext'
import SettingsModal from './SettingsModal'

const TITLES = {
  '/dashboard': { title:'Tableau de bord', sub:'Vue d\'ensemble en temps réel' },
  '/menaces':   { title:'Centre des menaces', sub:'Détection et neutralisation active' },
  '/alertes':   { title:'Alertes de sécurité', sub:'Événements analysés par l\'IA' },
  '/agents':    { title:'Machines surveillées', sub:'État et santé des agents' },
  '/incidents': { title:'Gestion des incidents', sub:'Cycle de vie des incidents de sécurité' },
  '/rapport':   { title:'Rapport IA', sub:'Analyse intelligente de l\'infrastructure' },
  '/logs':      { title:'Journaux d\'audit', sub:'Historique complet des événements' },
}

const TOPBAR_STYLES = `
  @keyframes gearSpin { to { transform: rotate(360deg); } }
  @keyframes gearHover { from { transform: rotate(0deg); } to { transform: rotate(90deg); } }
  .gear-btn { transition: all 0.15s ease; }
  .gear-btn:hover { background: rgba(0,229,255,0.12) !important; border-color: rgba(0,229,255,0.35) !important; }
  .gear-btn:hover .gear-icon { display: inline-block; animation: gearHover 0.3s ease forwards; }
  .gear-btn:active { transform: scale(0.95); }
  .status-chip { transition: all 0.2s ease; }
  .status-chip:hover { filter: brightness(1.15); }
`

export default function Topbar() {
  const loc  = useLocation()
  const { user } = useAuth()
  const [status, setStatus]     = useState({ wazuh: false, ai: false, sync: null })
  const [heure, setHeure]       = useState(() => new Date().toLocaleTimeString('fr-FR'))
  const [settingsOpen, setSettingsOpen] = useState(false)
  const info = TITLES[loc.pathname] || { title:'INTECH SIEM', sub:'' }

  const canSettings = user?.role === 'admin' || user?.role === 'superviseur'

  useEffect(() => {
    const check = async () => {
      try {
        const r = await api.get('/dashboard/overview')
        setStatus({ wazuh: r.data?.wazuh?.connecte === true, ai: r.data?.aiEngine?.connecte === true, sync: r.data?.derniere_sync })
      } catch { setStatus(s => ({ ...s, wazuh: false })) }
    }
    check()
    const ivStatus = setInterval(check, 30000)
    const ivClock  = setInterval(() => setHeure(new Date().toLocaleTimeString('fr-FR')), 1000)
    return () => { clearInterval(ivStatus); clearInterval(ivClock) }
  }, [])

  return (
    <>
      <style>{TOPBAR_STYLES}</style>
      <header style={{ height:56, background:'var(--bg-deep)', borderBottom:'1px solid var(--border-dim)', display:'flex', alignItems:'center', justifyContent:'space-between', padding:'0 24px', flexShrink:0, position:'sticky', top:0, zIndex:100 }}>
        <div>
          <h1 style={{ fontWeight:800, fontSize:16, color:'var(--text-primary)', lineHeight:1.2 }}>{info.title}</h1>
          <p style={{ fontSize:11, color:'var(--text-muted)', fontFamily:'Fira Code' }}>{info.sub}</p>
        </div>

        <div style={{ display:'flex', alignItems:'center', gap:10 }}>
          {/* Status Wazuh */}
          <div className="status-chip" style={{ display:'flex', alignItems:'center', gap:6, padding:'4px 10px', borderRadius:8, background:'var(--bg-surface)', border:'1px solid var(--border-dim)', fontSize:11, fontFamily:'Fira Code' }}>
            <span className={status.wazuh ? 'anim-blink' : ''} style={{ width:6, height:6, borderRadius:'50%', background: status.wazuh ? 'var(--green)' : 'var(--red)', display:'inline-block', flexShrink:0 }}/>
            <span style={{ color:'var(--text-secondary)' }}>Wazuh</span>
            <span style={{ color: status.wazuh ? 'var(--green)' : 'var(--red)', fontWeight:600 }}>{status.wazuh ? 'OK' : 'OFF'}</span>
          </div>

          {/* ⚙ Paramètres — cliquable sur le badge Wazuh */}
          {canSettings && (
            <button
              className="gear-btn"
              onClick={() => setSettingsOpen(true)}
              title="Paramètres système"
              style={{
                width:32, height:32, borderRadius:8,
                background:'var(--bg-surface)',
                border:'1px solid var(--border-dim)',
                cursor:'pointer',
                display:'flex', alignItems:'center', justifyContent:'center',
                fontSize:15, flexShrink:0,
              }}
            >
              <span className="gear-icon" style={{ display:'inline-block' }}>⚙️</span>
            </button>
          )}

          {/* Status AI */}
          <div className="status-chip" style={{ display:'flex', alignItems:'center', gap:6, padding:'4px 10px', borderRadius:8, background:'var(--bg-surface)', border:'1px solid var(--border-dim)', fontSize:11, fontFamily:'Fira Code' }}>
            <span className={status.ai ? 'anim-blink' : ''} style={{ width:6, height:6, borderRadius:'50%', background: status.ai ? 'var(--violet)' : 'var(--red)', display:'inline-block', flexShrink:0 }}/>
            <span style={{ color:'var(--text-secondary)' }}>AI Engine</span>
            <span style={{ color: status.ai ? 'var(--violet)' : 'var(--red)', fontWeight:600 }}>{status.ai ? 'OK' : 'OFF'}</span>
          </div>

          {/* Heure */}
          <div style={{ fontFamily:'Fira Code', fontSize:11, color:'var(--text-muted)', minWidth:60, textAlign:'right' }}>
            {heure}
          </div>
        </div>
      </header>

      {/* Modale paramètres */}
      {settingsOpen && <SettingsModal onClose={() => setSettingsOpen(false)}/>}
    </>
  )
}
