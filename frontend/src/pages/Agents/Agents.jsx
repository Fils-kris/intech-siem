import { useState, useEffect, useCallback } from 'react'
import api from '../../services/api'
import ScoreRing from '../../components/UI/ScoreRing'
import { useNotif } from '../../context/NotifContext'
import { useRealtimeSync } from '../../hooks/useRealtimeSync'
import { useAuth } from '../../context/AuthContext'

// Actions visibles selon le rôle
const ACTIONS_ADMIN      = new Set(['isoler', 'reintegrer', 'bloquer_ip', 'geler', 'quarantaine'])
const ACTIONS_SUPERVISEUR = new Set(['surveiller', 'retirer_surveillance', 'reponse_active', 'purger_sessions', 'forcer_pwd', 'degeler'])
// Actions qui affichent un avertissement d'irréversibilité (admin only)
const ACTIONS_IRREVERSIBLES = new Set(['isoler', 'geler', 'bloquer_ip'])

function peutVoirAction(actionId, role) {
  if (role === 'admin') return true
  if (ACTIONS_ADMIN.has(actionId)) return false          // destructives : admin seulement
  if (role === 'superviseur') return true                // modérées : superviseur OK
  return false                                            // analyste : rien
}

const AGENTS_STYLES = `
  @keyframes cardIn {
    from { opacity:0; transform:translateY(12px); }
    to   { opacity:1; transform:translateY(0); }
  }
  @keyframes statReveal {
    from { opacity:0; transform:translateY(6px); }
    to   { opacity:1; transform:translateY(0); }
  }
  @keyframes topBarFlow {
    0%   { background-position: 0% 50%; }
    100% { background-position: 200% 50%; }
  }
  @keyframes healthPulse {
    0%,100% { box-shadow: 0 0 0 0 currentColor; opacity:0.4; }
    50%     { box-shadow: 0 0 0 4px transparent; opacity:1; }
  }
  @keyframes onlineDot {
    0%,100% { opacity:1; transform:scale(1); }
    50%     { opacity:0.6; transform:scale(0.8); }
  }
  .agent-card {
    transition: transform 0.18s ease, box-shadow 0.18s ease;
    cursor: default;
  }
  .agent-card:hover {
    transform: translateY(-2px);
  }
  .action-btn {
    transition: all 0.15s ease;
  }
  .action-btn:hover:not(:disabled) {
    transform: translateY(-1px);
  }
  @keyframes flashOnline {
    0%   { box-shadow: 0 0 0 0 rgba(0,255,148,0); border-color: rgba(0,229,255,0.15); }
    15%  { box-shadow: 0 0 0 6px rgba(0,255,148,0.35); border-color: rgba(0,255,148,0.7); }
    60%  { box-shadow: 0 0 0 12px rgba(0,255,148,0.0); border-color: rgba(0,255,148,0.4); }
    100% { box-shadow: 0 0 0 0 rgba(0,255,148,0); border-color: rgba(0,229,255,0.15); }
  }
  @keyframes flashOffline {
    0%   { box-shadow: 0 0 0 0 rgba(255,45,85,0); border-color: rgba(0,229,255,0.15); }
    15%  { box-shadow: 0 0 0 6px rgba(255,45,85,0.35); border-color: rgba(255,45,85,0.7); }
    60%  { box-shadow: 0 0 0 12px rgba(255,45,85,0.0); border-color: rgba(255,45,85,0.4); }
    100% { box-shadow: 0 0 0 0 rgba(255,45,85,0); border-color: rgba(0,229,255,0.15); }
  }
  .agent-flash-online  { animation: flashOnline  2.4s ease forwards; }
  .agent-flash-offline { animation: flashOffline 2.4s ease forwards; }
`

const STATUT_COLORS = {
  normal:      '#00FF94',
  surveille:   '#FFB800',
  isole:       '#FF2D55',
  gele:        '#00E5FF',
  quarantaine: '#FF6B35',
}
const STATUT_LABELS = {
  surveille:   '👁 Surveillé',
  isole:       '🔌 Isolé',
  gele:        '❄️ Gelé',
  quarantaine: '⚠️ Quarantaine',
}

function OsIcon({ os = '' }) {
  const lower = os.toLowerCase()
  if (lower.includes('windows')) return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
      <path d="M0 3.449L9.75 2.1v9.451H0m10.949-9.602L24 0v11.4H10.949M0 12.6h9.75v9.451L0 20.699M10.949 12.6H24V24l-13.051-1.801"/>
    </svg>
  )
  if (lower.includes('mac') || lower.includes('darwin')) return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
      <path d="M18.71 19.5c-.83 1.24-1.71 2.45-3.05 2.47-1.34.03-1.77-.79-3.29-.79-1.53 0-2 .77-3.27.82-1.31.05-2.3-1.32-3.14-2.53C4.25 17 2.94 12.45 4.7 9.39c.87-1.52 2.43-2.48 4.12-2.51 1.28-.02 2.5.87 3.29.87.78 0 2.26-1.07 3.8-.91.65.03 2.47.26 3.64 1.98l-.09.06c-.22.14-2.15 1.25-2.13 3.73.03 2.98 2.61 3.97 2.64 3.98l-.06.17c-.2.69-.66 2.09-1.3 2.99M13 3.5c.73-.83 1.94-1.46 2.94-1.5.13 1.17-.34 2.35-1.04 3.19-.69.85-1.83 1.51-2.95 1.42-.15-1.15.41-2.35 1.05-3.11z"/>
    </svg>
  )
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
      <path d="M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zm0 2v12h16V6H4zm2 2h2v2H6V8zm0 4h2v2H6v-2zm4-4h8v2h-8V8zm0 4h6v2h-6v-2z"/>
    </svg>
  )
}

function relativeTime(dateStr) {
  if (!dateStr) return null
  const diff = Date.now() - new Date(dateStr).getTime()
  const m = Math.floor(diff / 60000)
  if (m < 2)  return 'À l\'instant'
  if (m < 60) return `${m} min`
  const h = Math.floor(m / 60)
  if (h < 24) return `${h}h`
  return `${Math.floor(h / 24)}j`
}

function getCardActions(ag) {
  const s = ag.statut_securite || 'normal'
  if (s === 'normal')      return [
    { id:'surveiller',           label:'Surveiller',       icon:'👁',  style:'amber',   requiresAdminPwd:false },
    { id:'isoler',               label:'Isoler',           icon:'🔌',  style:'danger',  requiresAdminPwd:true  },
  ]
  if (s === 'surveille')   return [
    { id:'retirer_surveillance', label:'Fin surveillance', icon:'👁',  style:'ghost',   requiresAdminPwd:false },
    { id:'isoler',               label:'Isoler',           icon:'🔌',  style:'danger',  requiresAdminPwd:true  },
  ]
  if (s === 'isole')       return [
    { id:'reintegrer',           label:'Réintégrer',       icon:'🔗',  style:'success', requiresAdminPwd:true  },
  ]
  if (s === 'gele')        return [
    { id:'degeler',              label:'Dégeler',          icon:'🌡',  style:'ghost',   requiresAdminPwd:false },
    { id:'reintegrer',           label:'Réintégrer',       icon:'🔗',  style:'success', requiresAdminPwd:true  },
  ]
  if (s === 'quarantaine') return [
    { id:'reintegrer',           label:'Libérer',          icon:'🔗',  style:'success', requiresAdminPwd:true  },
  ]
  return []
}

// Actions de résolution affichées quand la machine est en état critique
function getCriticalResolutions(ag) {
  const score      = parseInt(ag.score_sante)      || 100
  const alertsCrit = parseInt(ag.alertes_critiques) || 0
  const statut     = ag.statut_securite || 'normal'

  if (alertsCrit === 0 && score >= 60) return []
  if (['isole','gele','quarantaine'].includes(statut)) return []

  const actions = []

  // Active Response Wazuh — toujours proposé si alertes critiques
  if (alertsCrit > 0)
    actions.push({
      id:'reponse_active', icon:'⚡', label:'Réponse Active',
      desc:'Déclencher le blocage automatique de l\'IP source via Wazuh',
      color:'#FF2D55', bg:'rgba(255,45,85,0.10)', border:'rgba(255,45,85,0.30)',
      requiresAdminPwd:false,
    })

  // Bloquer IP source — si plusieurs critiques
  if (alertsCrit >= 2)
    actions.push({
      id:'bloquer_ip', icon:'🚫', label:'Bloquer IP source',
      desc:'Ajouter l\'IP attaquante à iptables DROP + /etc/hosts.deny',
      color:'#FF6B35', bg:'rgba(255,107,53,0.10)', border:'rgba(255,107,53,0.30)',
      requiresAdminPwd:false,
    })

  // Purger sessions — score dégradé ou forte activité
  if (score < 70 || alertsCrit >= 3)
    actions.push({
      id:'purger_sessions', icon:'🔄', label:'Purger sessions',
      desc:'Tuer toutes les sessions actives et connexions suspectes',
      color:'#FFB800', bg:'rgba(255,184,0,0.10)', border:'rgba(255,184,0,0.30)',
      requiresAdminPwd:false,
    })

  // Forcer changement mot de passe
  if (alertsCrit >= 2 || score < 60)
    actions.push({
      id:'forcer_pwd', icon:'🔑', label:'Réinitialiser accès',
      desc:'Forcer la rotation des clés SSH et mots de passe du compte',
      color:'#B36EFF', bg:'rgba(179,110,255,0.10)', border:'rgba(179,110,255,0.30)',
      requiresAdminPwd:true,
    })

  // Geler la machine — score critique ou nombreuses alertes
  if (score < 50 || alertsCrit >= 3)
    actions.push({
      id:'geler', icon:'❄️', label:'Geler machine',
      desc:'Suspendre tous les services non essentiels sans couper le réseau',
      color:'#00E5FF', bg:'rgba(0,229,255,0.10)', border:'rgba(0,229,255,0.30)',
      requiresAdminPwd:false,
    })

  // Mise en quarantaine — situation grave
  if (score < 40 || alertsCrit >= 5)
    actions.push({
      id:'quarantaine', icon:'⚠️', label:'Quarantaine',
      desc:'Restreindre aux flux de sécurité uniquement — accès réseau limité',
      color:'#FF6B35', bg:'rgba(255,107,53,0.12)', border:'rgba(255,107,53,0.35)',
      requiresAdminPwd:true,
    })

  // Isolation totale — cas extrême
  if (score < 25 || alertsCrit >= 8)
    actions.push({
      id:'isoler', icon:'🔌', label:'Isolation totale',
      desc:'Déconnexion complète du réseau — mesure d\'urgence maximale',
      color:'#FF2D55', bg:'rgba(255,45,85,0.14)', border:'rgba(255,45,85,0.40)',
      requiresAdminPwd:true,
    })

  return actions
}

/* ─────────────────────────────────────────────────────────────────────────────
   PAGE PRINCIPALE
───────────────────────────────────────────────────────────────────────────── */
export default function Agents() {
  const { user }                              = useAuth()
  const role                                  = user?.role || 'analyste'
  const [agents, setAgents]                   = useState([])
  const [loading, setLoading]                 = useState(true)
  const [refreshing, setRefreshing]           = useState(false)
  const [analyzing, setAnalyzing]             = useState(null)
  const [acting, setActing]                   = useState(null)
  const [analysisResults, setAnalysisResults] = useState({})
  const [confirmModal, setConfirmModal]       = useState(null)
  const [analysisModal, setAnalysisModal]     = useState(null)
  const [arResultModal, setArResultModal]     = useState(null)
  const [raison, setRaison]                   = useState('')
  const [adminPwd, setAdminPwd]               = useState('')
  const [showPwd, setShowPwd]                 = useState(false)
  const { ajouter, subscribe, unsubscribe } = useNotif()
  // IDs d'agents qui viennent de changer de statut (pour l'animation flash)
  const [flashAgents, setFlashAgents] = useState({}) // { wazuh_agent_id: 'actif' | 'inactif' }

  const load = useCallback(async () => {
    try { const r = await api.get('/agents'); setAgents(r.data || []) }
    catch {} finally { setLoading(false) }
  }, [])

  const refresh = useCallback(async () => {
    if (refreshing) return
    setRefreshing(true)
    try { const r = await api.get('/agents'); setAgents(r.data || []) }
    catch (e) { ajouter({ type:'critique', titre:'Actualisation échouée', message: e.response?.data?.erreur || e.message }) }
    finally { setRefreshing(false) }
  }, [refreshing, ajouter])

  useEffect(() => {
    load()
    const iv = setInterval(load, 30000)
    return () => clearInterval(iv)
  }, [load])
  useRealtimeSync(load, ['SYNC_COMPLETE', 'AGENT_UPDATE'])

  // ── Temps réel : patch ciblé sur l'agent qui change de statut ────────────
  useEffect(() => {
    const handleStatusChange = (msg) => {
      const wid     = msg.wazuh_agent_id
      const nouveau = msg.nouveau  // 'actif' | 'inactif'
      const now     = msg.timestamp || new Date().toISOString()

      // 1. Patch immédiat dans le state local — sans appel HTTP
      setAgents(prev => prev.map(a =>
        a.wazuh_agent_id === wid
          ? { ...a, statut: nouveau, derniere_activite: now }
          : a
      ))

      // 2. Déclencher l'animation flash sur la carte concernée
      setFlashAgents(prev => ({ ...prev, [wid]: nouveau }))
      setTimeout(() => {
        setFlashAgents(prev => {
          const next = { ...prev }
          delete next[wid]
          return next
        })
      }, 2500)
    }

    subscribe('AGENT_STATUS_CHANGE', handleStatusChange)
    return () => unsubscribe('AGENT_STATUS_CHANGE', handleStatusChange)
  }, [subscribe, unsubscribe])

  const runAnalysis = async (agentId, agentNom) => {
    setAnalyzing(agentId)
    try {
      const r = await api.post(`/agents/${agentId}/action`, { action:'analyser', raison:'Analyse de sécurité manuelle' })
      setAnalysisResults(prev => ({ ...prev, [agentId]:{ ...r.data, timestamp:new Date().toISOString(), agentNom } }))
      ajouter({ type:'faible', titre:'🔬 Analyse terminée', message:`Score : ${r.data.score}/100 — ${agentNom}`, icon:'🔬', duration:8000 })
      load()
    } catch (e) {
      ajouter({ type:'critique', titre:'Erreur analyse', message: e.response?.data?.erreur || e.message })
    } finally { setAnalyzing(null) }
  }

  const openConfirm = (ag, action) => {
    setConfirmModal({ agentId:ag.id, action:action.id, label:action.label, icon:action.icon, desc:action.desc||null, color:action.color||null, agentNom:ag.nom, requiresAdminPwd:action.requiresAdminPwd })
    setRaison(''); setAdminPwd(''); setShowPwd(false)
  }

  const closeConfirm = () => {
    setConfirmModal(null); setRaison(''); setAdminPwd(''); setShowPwd(false)
  }

  const AR_ACTIONS = new Set(['reponse_active', 'bloquer_ip', 'purger_sessions', 'forcer_pwd', 'geler'])

  // Mise à jour locale immédiate → les boutons disparaissent sans attendre load()
  const OPTIMISTIC = {
    surveiller:           { statut_securite: 'surveille' },
    retirer_surveillance: { statut_securite: 'normal' },
    isoler:               { statut_securite: 'isole' },
    reintegrer:           { statut_securite: 'normal' },
    geler:                { statut_securite: 'gele' },
    degeler:              { statut_securite: 'normal' },
    quarantaine:          { statut_securite: 'quarantaine' },
    reponse_active:       { alertes_critiques: 0 },
    bloquer_ip:           { alertes_critiques: 0 },
    purger_sessions:      { alertes_critiques: 0 },
    forcer_pwd:           { alertes_critiques: 0 },
  }

  const executer = async () => {
    if (!confirmModal || !raison.trim()) return
    if (confirmModal.requiresAdminPwd && !adminPwd.trim()) return
    const key = `${confirmModal.agentId}-${confirmModal.action}`
    setActing(key)
    try {
      const payload = { action:confirmModal.action, raison }
      if (confirmModal.requiresAdminPwd) payload.adminPassword = adminPwd
      const r = await api.post(`/agents/${confirmModal.agentId}/action`, payload)

      // Mise à jour optimiste immédiate : le bouton disparaît instantanément
      const patch = OPTIMISTIC[confirmModal.action]
      if (patch) {
        setAgents(prev => prev.map(a =>
          a.id === confirmModal.agentId ? { ...a, ...patch } : a
        ))
      }

      // Pour les actions AR : modal de résultat détaillé
      if (AR_ACTIONS.has(confirmModal.action) && (r.data?.steps || r.data?.errors)) {
        setArResultModal({
          action: confirmModal.action,
          label:  confirmModal.label,
          icon:   confirmModal.icon,
          color:  confirmModal.color,
          agentNom: confirmModal.agentNom,
          ...r.data,
        })
      } else {
        ajouter({ type:'faible', titre:`✅ ${confirmModal.label}`, message:r.data?.message||'Action exécutée', icon:'✅', duration:7000 })
      }
      closeConfirm()
      load() // synchronisation DB en arrière-plan
    } catch (e) {
      ajouter({ type:'critique', titre:'Erreur', message:e.response?.data?.erreur||e.message })
    } finally { setActing(null) }
  }

  /* ── Skeleton ── */
  if (loading) return (
    <div className="anim-fade-in" style={{ display:'flex', flexDirection:'column', gap:16 }}>
      <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between' }}>
        <div>
          <div className="skeleton skeleton-title" style={{ width:260, marginBottom:8 }}/>
          <div className="skeleton skeleton-text" style={{ width:200 }}/>
        </div>
      </div>
      <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fit,minmax(130px,1fr))', gap:8 }}>
        {[...Array(4)].map((_,i) => <div key={i} className="skeleton" style={{ height:70, borderRadius:12 }}/>)}
      </div>
      <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fill,minmax(300px,1fr))', gap:14 }}>
        {[...Array(4)].map((_,i) => (
          <div key={i} className="skeleton" style={{ height:200, borderRadius:14, overflow:'hidden', position:'relative' }}>
            <div style={{ height:3, background:'rgba(255,255,255,0.06)', position:'absolute', top:0, left:0, right:0 }}/>
          </div>
        ))}
      </div>
    </div>
  )

  const actifs     = agents.filter(a => a.statut === 'actif').length
  const surveilles = agents.filter(a => a.statut_securite === 'surveille').length
  const isoles     = agents.filter(a => a.statut_securite === 'isole').length

  return (
    <>
      <style>{AGENTS_STYLES}</style>

      <div className="anim-fade-up" style={{ display:'flex', flexDirection:'column', gap:16 }}>

        {/* ── Header ── */}
        <div style={{ display:'flex', alignItems:'flex-start', justifyContent:'space-between', flexWrap:'wrap', gap:10 }}>
          <div>
            <div style={{ display:'flex', alignItems:'center', gap:10, marginBottom:5 }}>
              <h1 style={{ fontWeight:900, fontSize:22, color:'var(--text-primary)' }}>Flotte d'agents</h1>
              <div style={{
                padding:'2px 9px', borderRadius:6, fontSize:11, fontWeight:800, fontFamily:'Fira Code',
                background: actifs > 0 ? 'rgba(0,255,148,0.12)' : 'rgba(255,255,255,0.04)',
                color: actifs > 0 ? 'var(--green)' : 'var(--text-muted)',
                border: `1px solid ${actifs > 0 ? 'rgba(0,255,148,0.28)' : 'var(--border-dim)'}`,
              }}>
                {actifs}/{agents.length} ACTIFS
              </div>
            </div>
            <p style={{ fontSize:11, fontFamily:'Fira Code', color:'var(--text-muted)', letterSpacing:'0.04em' }}>
              Infrastructure sous supervision Wazuh · {agents.length} agents enregistrés
            </p>
          </div>
          <button
            onClick={refresh}
            disabled={refreshing}
            className="btn btn-ghost"
            style={{ fontSize:12, padding:'6px 14px', opacity: refreshing ? 0.7 : 1, transition:'opacity 0.2s' }}
          >
            <span style={refreshing ? { display:'inline-block', animation:'spinFast 0.7s linear infinite' } : {}}>↻</span>
            {refreshing ? 'Actualisation…' : 'Actualiser'}
          </button>
        </div>

        {/* ── Stats bar ── */}
        <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fit, minmax(130px, 1fr))', gap:8 }}>
          {[
            { label:'Actifs',     val:actifs,                                                   color:'#00FF94', bg:'rgba(0,255,148,0.07)',  border:'rgba(0,255,148,0.2)',  icon:'▶', delay:'0s'    },
            { label:'Inactifs',   val:agents.filter(a=>a.statut!=='actif').length,              color:'#FF2D55', bg:'rgba(255,45,85,0.07)',  border:'rgba(255,45,85,0.2)',  icon:'■', delay:'0.05s' },
            { label:'Surveillés', val:surveilles,                                               color:'#FFB800', bg:'rgba(255,184,0,0.07)',  border:'rgba(255,184,0,0.2)',  icon:'◉', delay:'0.1s'  },
            { label:'Isolés',     val:isoles,                                                   color:'#FF6B35', bg:'rgba(255,107,53,0.07)', border:'rgba(255,107,53,0.2)', icon:'⊗', delay:'0.15s' },
          ].map(s => (
            <div key={s.label} style={{
              padding:'12px 14px', borderRadius:12,
              background: s.val > 0 && (s.label==='Isolés'||s.label==='Inactifs') ? s.bg : 'var(--bg-surface)',
              border:`1px solid ${s.val > 0 ? s.border : 'var(--border-dim)'}`,
              display:'flex', alignItems:'center', gap:12,
              animation:`statReveal 0.4s ease both`, animationDelay:s.delay,
            }}>
              <div style={{
                width:36, height:36, borderRadius:10, flexShrink:0,
                background: s.val > 0 ? s.bg : 'var(--bg-raised)',
                border:`1px solid ${s.val > 0 ? s.border : 'var(--border-dim)'}`,
                display:'flex', alignItems:'center', justifyContent:'center',
                fontSize:14, color: s.val > 0 ? s.color : 'var(--text-muted)',
              }}>{s.icon}</div>
              <div>
                <div style={{ fontFamily:'Fira Code', fontWeight:900, fontSize:22, color: s.val > 0 ? s.color : 'var(--text-muted)', lineHeight:1 }}>{s.val}</div>
                <div style={{ fontSize:10, color:'var(--text-muted)', marginTop:3, textTransform:'uppercase', letterSpacing:'0.07em' }}>{s.label}</div>
              </div>
            </div>
          ))}
        </div>

        {/* ── Agent cards grid ── */}
        <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fill, minmax(300px, 1fr))', gap:14 }}>
          {agents.map((ag, i) => {
            const sc              = STATUT_COLORS[ag.statut_securite || 'normal'] || '#00FF94'
            const cardActions     = getCardActions(ag).filter(a => peutVoirAction(a.id, role))
            const critResolutions = getCriticalResolutions(ag).filter(a => peutVoirAction(a.id, role))
            const hasAnalysis     = !!analysisResults[ag.id]
            const isAnalyzing     = analyzing === ag.id
            const isActif         = ag.statut === 'actif'
            const isIsolated      = ag.statut_securite === 'isole'
            const isSurveille     = ag.statut_securite === 'surveille'
            const alertsCrit      = parseInt(ag.alertes_critiques) || 0
            const score           = parseInt(ag.score_sante) || 100
            // Classe flash si cet agent vient de changer de statut
            const flashStatut     = flashAgents[ag.wazuh_agent_id]
            const flashClass      = flashStatut === 'actif' ? 'agent-flash-online' : flashStatut === 'inactif' ? 'agent-flash-offline' : ''

            return (
              <div
                key={ag.id}
                className={`agent-card ${flashClass}`}
                style={{
                  borderRadius:14, overflow:'hidden',
                  background:'var(--bg-surface)',
                  border:`1px solid ${sc}28`,
                  boxShadow: isIsolated ? `0 0 24px rgba(255,45,85,0.12)` : isSurveille ? `0 0 20px rgba(255,184,0,0.08)` : 'none',
                  animation: flashClass ? undefined : `cardIn 0.4s ease both`,
                  animationDelay: flashClass ? undefined : `${i * 0.06}s`,
                }}
              >
                {/* ── Top status bar ── */}
                <div style={{
                  height: 3,
                  background: sc,
                  opacity: isActif ? 1 : 0.35,
                }}/>

                {/* ── Card header ── */}
                <div style={{
                  padding:'14px 16px 12px',
                  background:`linear-gradient(180deg, ${sc}08, transparent)`,
                  borderBottom:'1px solid var(--border-dim)',
                  display:'flex', alignItems:'flex-start', justifyContent:'space-between',
                }}>
                  <div style={{ display:'flex', alignItems:'center', gap:11 }}>
                    {/* OS icon badge */}
                    <div style={{
                      width:44, height:44, borderRadius:12, flexShrink:0,
                      background:`${sc}12`, border:`1px solid ${sc}30`,
                      display:'flex', alignItems:'center', justifyContent:'center',
                      color:sc, position:'relative',
                    }}>
                      <OsIcon os={ag.os || ''}/>
                      {/* Online/offline dot */}
                      <div style={{
                        position:'absolute', bottom:-2, right:-2,
                        width:10, height:10, borderRadius:'50%',
                        background: isActif ? '#00FF94' : '#FF2D55',
                        border:'2px solid var(--bg-surface)',
                        animation: isActif ? 'onlineDot 2s ease infinite' : 'none',
                      }}/>
                    </div>
                    <div>
                      <div style={{ fontWeight:800, fontSize:15, color:'var(--text-primary)', lineHeight:1.2 }}>{ag.nom}</div>
                      <div style={{ fontSize:11, fontFamily:'Fira Code', color:'var(--text-muted)', marginTop:2 }}>{ag.ip}</div>
                    </div>
                  </div>

                  {/* Score ring */}
                  <ScoreRing score={parseInt(ag.score_sante) || 100} size={46}/>
                </div>

                {/* ── Status + OS badges ── */}
                <div style={{ padding:'10px 16px', display:'flex', gap:6, flexWrap:'wrap' }}>
                  <span style={{
                    padding:'3px 9px', borderRadius:7, fontSize:10, fontWeight:700,
                    background: isActif ? 'rgba(0,255,148,0.09)' : 'rgba(255,45,85,0.09)',
                    color: isActif ? 'var(--green)' : 'var(--red)',
                    border:`1px solid ${isActif ? 'rgba(0,255,148,0.22)' : 'rgba(255,45,85,0.22)'}`,
                    fontFamily:'Fira Code',
                  }}>
                    {isActif ? '● Actif' : '○ Inactif'}
                  </span>
                  {ag.statut_securite && ag.statut_securite !== 'normal' && (
                    <span style={{
                      padding:'3px 9px', borderRadius:7, fontSize:10, fontWeight:700,
                      background:`${sc}14`, color:sc, border:`1px solid ${sc}35`,
                      fontFamily:'Fira Code',
                    }}>
                      {STATUT_LABELS[ag.statut_securite] || ag.statut_securite}
                    </span>
                  )}
                  <span style={{
                    padding:'3px 8px', borderRadius:7, fontSize:10,
                    background:'var(--bg-raised)', border:'1px solid var(--border-dim)', color:'var(--text-muted)',
                  }}>
                    {ag.os || 'Linux'}
                  </span>
                </div>

                {/* ── Metrics ── */}
                <div style={{ padding:'0 16px 12px', display:'grid', gridTemplateColumns:'1fr 1fr 1fr', gap:6 }}>
                  <MetricCell
                    value={alertsCrit} label="Critiques"
                    color={ alertsCrit > 0 ? 'var(--red)' : 'var(--text-muted)' }
                    bar={ alertsCrit > 0 ? Math.min((alertsCrit / 10) * 100, 100) : 0 }
                    barColor="#FF2D55"
                  />
                  <MetricCell
                    value={parseInt(ag.nb_alertes) || 0} label="Alertes"
                    color="var(--text-secondary)"
                    bar={Math.min(((parseInt(ag.nb_alertes) || 0) / 50) * 100, 100)}
                    barColor="#FFB800"
                  />
                  <div style={{
                    padding:'7px 9px', borderRadius:9,
                    background:'var(--bg-raised)', border:'1px solid var(--border-dim)',
                  }}>
                    <div style={{ fontSize:9, fontFamily:'Fira Code', color:'var(--text-muted)', textTransform:'uppercase', letterSpacing:'0.07em', marginBottom:4 }}>Statut</div>
                    {isIsolated ? (
                      <div style={{ fontSize:9, fontFamily:'Fira Code', color:'var(--red)', fontWeight:700, lineHeight:1.3 }}>
                        Isolé{ag.date_isolation ? `\n${new Date(ag.date_isolation).toLocaleDateString('fr-FR')}` : ''}
                      </div>
                    ) : ag.derniere_connexion ? (
                      <div style={{ fontSize:11, fontFamily:'Fira Code', color:'var(--text-muted)', fontWeight:700 }}>{relativeTime(ag.derniere_connexion)}</div>
                    ) : (
                      <div style={{ fontSize:11, fontFamily:'Fira Code', color: isActif ? 'var(--green)' : 'var(--red)', fontWeight:700 }}>
                        {isActif ? 'En ligne' : 'Hors ligne'}
                      </div>
                    )}
                  </div>
                </div>

                {/* ── Panneau résolution critique ── */}
                {isActif && critResolutions.length > 0 && (
                  <div style={{
                    margin:'0 12px 10px',
                    borderRadius:10,
                    border:'1px solid rgba(255,45,85,0.30)',
                    background:'rgba(255,45,85,0.05)',
                    overflow:'hidden',
                  }}>
                    {/* En-tête */}
                    <div style={{
                      padding:'7px 12px',
                      background:'rgba(255,45,85,0.12)',
                      borderBottom:'1px solid rgba(255,45,85,0.20)',
                      display:'flex', alignItems:'center', justifyContent:'space-between',
                    }}>
                      <div style={{ display:'flex', alignItems:'center', gap:6 }}>
                        <span style={{ fontSize:12 }}>🚨</span>
                        <span style={{ fontSize:10, fontWeight:800, fontFamily:'Fira Code', color:'#FF2D55', letterSpacing:'0.08em', textTransform:'uppercase' }}>
                          Résolution requise
                        </span>
                      </div>
                      <span style={{ fontSize:10, fontFamily:'Fira Code', color:'rgba(255,45,85,0.7)' }}>
                        {alertsCrit > 0 ? `${alertsCrit} critique${alertsCrit>1?'s':''}` : `Score ${score}/100`}
                      </span>
                    </div>

                    {/* Grille d'actions de résolution */}
                    <div style={{ padding:'8px', display:'grid', gridTemplateColumns:'1fr 1fr', gap:6 }}>
                      {critResolutions.map(a => (
                        <button
                          key={a.id}
                          onClick={() => openConfirm(ag, { ...a, style:'danger' })}
                          disabled={!!acting}
                          style={{
                            display:'flex', flexDirection:'column', alignItems:'flex-start',
                            gap:2, padding:'8px 10px', borderRadius:8,
                            background:a.bg, border:`1px solid ${a.border}`,
                            cursor: acting ? 'not-allowed' : 'pointer',
                            opacity: acting ? 0.5 : 1,
                            textAlign:'left', transition:'all 0.15s ease',
                          }}
                          onMouseEnter={e => { e.currentTarget.style.transform='translateY(-1px)'; e.currentTarget.style.boxShadow=`0 4px 12px ${a.border}` }}
                          onMouseLeave={e => { e.currentTarget.style.transform='none'; e.currentTarget.style.boxShadow='none' }}
                        >
                          <div style={{ display:'flex', alignItems:'center', gap:5 }}>
                            <span style={{ fontSize:13 }}>{a.icon}</span>
                            <span style={{ fontSize:11, fontWeight:700, color:a.color, fontFamily:'Outfit' }}>{a.label}</span>
                          </div>
                          <span style={{ fontSize:9.5, color:'var(--text-muted)', fontFamily:'Fira Code', lineHeight:1.35, marginLeft:1 }}>
                            {a.desc}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* ── Actions footer — visible uniquement si agent actif ── */}
                {isActif ? (
                  <div style={{
                    padding:'9px 12px',
                    borderTop:'1px solid var(--border-dim)',
                    background:'var(--bg-raised)',
                    display:'flex', gap:5, flexWrap:'wrap', justifyContent:'flex-end',
                  }}>
                    {/* Analyse */}
                    <ActionButton
                      onClick={() => runAnalysis(ag.id, ag.nom)}
                      disabled={isAnalyzing}
                      color="var(--text-muted)"
                      border="var(--border-dim)"
                      bg="rgba(255,255,255,0.04)"
                    >
                      <span style={isAnalyzing ? { display:'inline-block', animation:'spin 1s linear infinite' } : {}}>{isAnalyzing ? '⏳' : '🔬'}</span>
                      {isAnalyzing ? 'Analyse…' : 'Analyser'}
                    </ActionButton>

                    {/* Détail analyse */}
                    {hasAnalysis && (
                      <ActionButton
                        onClick={() => setAnalysisModal(ag.id)}
                        color="var(--cyan)"
                        border="rgba(0,229,255,0.3)"
                        bg="rgba(0,229,255,0.08)"
                      >
                        📊 Résultat
                      </ActionButton>
                    )}

                    {/* Actions contextuelles */}
                    {cardActions.map(a => {
                      const colMap = { danger:['var(--red)','rgba(255,45,85,0.25)','rgba(255,45,85,0.1)'], success:['var(--green)','rgba(0,255,148,0.28)','rgba(0,255,148,0.08)'], amber:['var(--amber)','rgba(255,184,0,0.28)','rgba(255,184,0,0.08)'], ghost:['var(--text-muted)','var(--border-dim)','rgba(255,255,255,0.04)'] }
                      const [col, bord, bg] = colMap[a.style] || colMap.ghost
                      return (
                        <ActionButton
                          key={a.id}
                          onClick={() => openConfirm(ag, a)}
                          disabled={!!acting}
                          color={col} border={bord} bg={bg}
                        >
                          {a.icon} {a.label}
                        </ActionButton>
                      )
                    })}
                  </div>
                ) : (
                  <div style={{
                    padding:'8px 14px',
                    borderTop:'1px solid var(--border-dim)',
                    background:'var(--bg-raised)',
                    display:'flex', alignItems:'center', justifyContent:'center',
                  }}>
                    <span style={{ fontSize:11, fontFamily:'Fira Code', color:'var(--text-muted)', opacity:0.55 }}>
                      ○ Agent hors ligne — aucune action disponible
                    </span>
                  </div>
                )}
              </div>
            )
          })}
        </div>

        {agents.length === 0 && !loading && (
          <div style={{ padding:'80px 0', textAlign:'center', color:'var(--text-muted)', fontSize:13 }}>
            Aucun agent Wazuh enregistré
          </div>
        )}
      </div>

      {/* ══════════════════════════════════════════════════════════════════
          Modal — Confirmation d'action
      ══════════════════════════════════════════════════════════════════ */}
      {confirmModal && (
        <div
          onClick={e => e.target === e.currentTarget && closeConfirm()}
          style={{
            position:'fixed', inset:0, background:'rgba(3,5,8,0.88)', zIndex:1000,
            display:'flex', alignItems:'center', justifyContent:'center', padding:20,
            animation:'backdropFadeIn 0.2s ease',
          }}
        >
          <div
            onClick={e => e.stopPropagation()}
            style={{
              background:'var(--bg-surface)', borderRadius:16,
              border:`1px solid ${confirmModal.action==='isoler'?'rgba(255,45,85,0.3)':confirmModal.action==='reintegrer'?'rgba(0,255,148,0.25)':'var(--border-mid)'}`,
              padding:28, maxWidth:460, width:'100%',
              boxShadow: confirmModal.action==='isoler' ? '0 0 40px rgba(255,45,85,0.15), 0 24px 60px rgba(0,0,0,0.8)' : '0 24px 60px rgba(0,0,0,0.8)',
              animation:'modalScaleIn 0.22s cubic-bezier(0.16,1,0.3,1)',
            }}
          >
            {/* Header */}
            <div style={{ display:'flex', alignItems:'center', gap:13, marginBottom:18 }}>
              <div style={{
                width:48, height:48, borderRadius:13, flexShrink:0,
                display:'flex', alignItems:'center', justifyContent:'center', fontSize:22,
                background: confirmModal.action==='isoler' ? 'rgba(255,45,85,0.12)' : confirmModal.action==='reintegrer' ? 'rgba(0,255,148,0.1)' : 'rgba(255,214,0,0.1)',
                border: `1px solid ${confirmModal.action==='isoler'?'rgba(255,45,85,0.3)':confirmModal.action==='reintegrer'?'rgba(0,255,148,0.25)':'rgba(255,214,0,0.25)'}`,
              }}>{confirmModal.icon}</div>
              <div>
                <h3 style={{ fontWeight:800, fontSize:18, color:'var(--text-primary)', margin:0 }}>{confirmModal.label}</h3>
                <p style={{ fontSize:13, color:'var(--text-secondary)', margin:'3px 0 0' }}>
                  Machine : <strong style={{ color:'var(--cyan)' }}>{confirmModal.agentNom}</strong>
                </p>
              </div>
            </div>

            {/* Description de l'action (résolutions critiques) */}
            {confirmModal.desc && (
              <div style={{ marginBottom:16, padding:'10px 14px', borderRadius:10, background:`${confirmModal.color || 'var(--cyan)'}12`, border:`1px solid ${confirmModal.color || 'var(--cyan)'}30`, fontSize:12, color: confirmModal.color || 'var(--cyan)', lineHeight:1.55 }}>
                ℹ️ {confirmModal.desc}
              </div>
            )}
            {/* Warning banners */}
            {confirmModal.action === 'isoler' && !confirmModal.desc && (
              <div style={{ marginBottom:16, padding:'10px 14px', borderRadius:10, background:'rgba(255,45,85,0.07)', border:'1px solid rgba(255,45,85,0.25)', fontSize:12, color:'var(--red)', lineHeight:1.55 }}>
                ⚠️ Cette action coupera la machine du réseau. Elle ne pourra plus communiquer avec les autres systèmes.
              </div>
            )}
            {confirmModal.action === 'reintegrer' && (
              <div style={{ marginBottom:16, padding:'10px 14px', borderRadius:10, background:'rgba(0,255,148,0.06)', border:'1px solid rgba(0,255,148,0.22)', fontSize:12, color:'var(--green)', lineHeight:1.55 }}>
                ✅ La machine sera reconnectée au réseau. Assurez-vous que la menace est bien neutralisée avant de confirmer.
              </div>
            )}
            {/* Bandeau irréversibilité — actions admin destructives */}
            {ACTIONS_IRREVERSIBLES.has(confirmModal.action) && (
              <div style={{ marginBottom:16, padding:'10px 14px', borderRadius:10, background:'rgba(255,45,85,0.05)', border:'1px solid rgba(255,45,85,0.35)', fontSize:11, color:'#FF6B6B', lineHeight:1.6, display:'flex', gap:8, alignItems:'flex-start' }}>
                <span style={{ fontSize:14, flexShrink:0 }}>🔒</span>
                <span>
                  <strong style={{ display:'block', marginBottom:2 }}>Action irréversible — réservée Administrateur</strong>
                  {confirmModal.action === 'isoler'     && 'La machine sera déconnectée du réseau immédiatement. La réintégration nécessite une intervention manuelle.'}
                  {confirmModal.action === 'geler'      && 'Les services non essentiels seront suspendus et un audit de sécurité complet sera lancé. La remise en marche est manuelle.'}
                  {confirmModal.action === 'bloquer_ip' && "L'IP sera bloquée au niveau iptables et /etc/hosts.deny sur la machine cible. Le déblocage nécessite une action manuelle."}
                </span>
              </div>
            )}

            {/* Raison textarea */}
            <div style={{ marginBottom:14 }}>
              <label style={{ display:'block', fontSize:10, fontWeight:700, color:'var(--text-muted)', marginBottom:7, textTransform:'uppercase', letterSpacing:'0.08em', fontFamily:'Fira Code' }}>
                Message justificatif *
              </label>
              <textarea
                value={raison} onChange={e => setRaison(e.target.value)}
                placeholder={
                  confirmModal.action==='isoler' ? 'Ex : Trafic anormal détecté, comportement suspect…'
                  : confirmModal.action==='reintegrer' ? 'Ex : Menace neutralisée, machine assainie et vérifiée…'
                  : 'Décrivez la raison de cette action…'
                }
                className="input-field"
                rows={3}
                style={{ width:'100%', padding:'10px 14px', fontSize:13, resize:'vertical', minHeight:76, fontFamily:'inherit', boxSizing:'border-box' }}
              />
            </div>

            {/* Admin password */}
            {confirmModal.requiresAdminPwd && (
              <div style={{ marginBottom:20 }}>
                <label style={{ display:'block', fontSize:10, fontWeight:700, color:'var(--text-muted)', marginBottom:7, textTransform:'uppercase', letterSpacing:'0.08em', fontFamily:'Fira Code' }}>
                  🔑 Mot de passe administrateur *
                </label>
                <div style={{ position:'relative' }}>
                  <input
                    type={showPwd ? 'text' : 'password'}
                    value={adminPwd} onChange={e => setAdminPwd(e.target.value)}
                    onKeyDown={e => e.key==='Enter' && executer()}
                    placeholder="Mot de passe administrateur"
                    className="input-field"
                    style={{ width:'100%', padding:'10px 42px 10px 14px', fontSize:13, boxSizing:'border-box' }}
                  />
                  <button type="button" onClick={() => setShowPwd(v => !v)}
                    style={{ position:'absolute', right:12, top:'50%', transform:'translateY(-50%)', background:'none', border:'none', cursor:'pointer', color:'var(--text-muted)', fontSize:15, padding:0, lineHeight:1 }}>
                    {showPwd ? '🙈' : '👁'}
                  </button>
                </div>
              </div>
            )}

            <div style={{ display:'flex', gap:10, justifyContent:'flex-end', marginTop:confirmModal.requiresAdminPwd ? 0 : 6 }}>
              <button onClick={closeConfirm} className="btn btn-ghost">Annuler</button>
              <button
                onClick={executer}
                disabled={!raison.trim() || (confirmModal.requiresAdminPwd && !adminPwd.trim()) || !!acting}
                className={`btn ${confirmModal.action==='isoler'?'btn-danger':confirmModal.action==='reintegrer'?'btn-success':'btn-primary'}`}
              >
                {acting ? '⏳ En cours…' : `${confirmModal.icon} Confirmer`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════
          Modal — Résultats Active Response IA
      ══════════════════════════════════════════════════════════════════ */}
      {arResultModal && (
        <div
          onClick={e => e.target === e.currentTarget && setArResultModal(null)}
          style={{ position:'fixed', inset:0, background:'rgba(3,5,8,0.9)', zIndex:1000, display:'flex', alignItems:'center', justifyContent:'center', padding:16, animation:'backdropFadeIn 0.2s ease' }}
        >
          <ArResultModal data={arResultModal} onClose={() => setArResultModal(null)} />
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════
          Modal — Résultats d'analyse
      ══════════════════════════════════════════════════════════════════ */}
      {analysisModal && analysisResults[analysisModal] && (
        <div
          onClick={e => e.target === e.currentTarget && setAnalysisModal(null)}
          style={{ position:'fixed', inset:0, background:'rgba(3,5,8,0.9)', zIndex:1000, display:'flex', alignItems:'center', justifyContent:'center', padding:16, animation:'backdropFadeIn 0.2s ease' }}
        >
          <AnalysisModal
            data={analysisResults[analysisModal]}
            agentId={analysisModal}
            isRetrying={analyzing === analysisModal}
            onRetry={() => { const ag = agents.find(a => a.id === analysisModal); if (ag) runAnalysis(ag.id, ag.nom) }}
            onClose={() => setAnalysisModal(null)}
          />
        </div>
      )}
    </>
  )
}

/* ── Sous-composants ── */
function MetricCell({ value, label, color, bar, barColor }) {
  return (
    <div style={{ padding:'7px 9px', borderRadius:9, background:'var(--bg-raised)', border:'1px solid var(--border-dim)' }}>
      <div style={{ fontSize:9, fontFamily:'Fira Code', color:'var(--text-muted)', textTransform:'uppercase', letterSpacing:'0.07em', marginBottom:4 }}>{label}</div>
      <div style={{ fontFamily:'Fira Code', fontWeight:900, fontSize:16, color, lineHeight:1, marginBottom:5 }}>{value}</div>
      {bar > 0 ? (
        <div style={{ height:2, borderRadius:2, background:'var(--bg-hover)', overflow:'hidden' }}>
          <div style={{ height:'100%', width:`${bar}%`, background:barColor, borderRadius:2 }}/>
        </div>
      ) : (
        <div style={{ height:2, borderRadius:2, background:'var(--bg-hover)' }}/>
      )}
    </div>
  )
}

function ActionButton({ onClick, disabled, color, border, bg, children }) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className="action-btn"
      style={{
        padding:'5px 10px', borderRadius:8, fontSize:11, border:'none', cursor: disabled ? 'not-allowed' : 'pointer',
        display:'flex', alignItems:'center', gap:4,
        background: bg, color, border:`1px solid ${border}`,
        opacity: disabled ? 0.5 : 1, fontFamily:'Outfit', fontWeight:600,
      }}
    >
      {children}
    </button>
  )
}

/* ─────────────────────────────────────────────────────────────────────────────
   MODAL ACTIVE RESPONSE — résumé des actions AR exécutées
───────────────────────────────────────────────────────────────────────────── */
function ArResultModal({ data, onClose }) {
  const steps  = data.steps  || []
  const errors = data.errors || []
  const color  = data.color  || 'var(--cyan)'
  const hasSuccess = steps.length > 0
  const hasFailed  = errors.length > 0

  return (
    <div style={{
      background:'var(--bg-surface)', border:`1px solid ${color}30`, borderRadius:16,
      maxWidth:520, width:'100%', maxHeight:'80vh', overflowY:'auto',
      animation:'modalScaleIn 0.22s cubic-bezier(0.16,1,0.3,1)',
    }}>
      {/* Header */}
      <div style={{ padding:'18px 22px 14px', borderBottom:'1px solid var(--border-dim)', display:'flex', alignItems:'flex-start', justifyContent:'space-between', gap:12 }}>
        <div style={{ display:'flex', alignItems:'center', gap:11 }}>
          <div style={{ width:44, height:44, borderRadius:12, display:'flex', alignItems:'center', justifyContent:'center', fontSize:20, background:`${color}12`, border:`1px solid ${color}30` }}>
            {data.icon}
          </div>
          <div>
            <div style={{ fontWeight:800, fontSize:16, color:'var(--text-primary)' }}>{data.label}</div>
            <div style={{ fontSize:12, color:'var(--text-muted)', marginTop:2 }}>
              Machine : <strong style={{ color:'var(--cyan)' }}>{data.agentNom}</strong>
            </div>
          </div>
        </div>
        <button onClick={onClose} style={{ background:'var(--bg-raised)', border:'1px solid var(--border-dim)', cursor:'pointer', color:'var(--text-muted)', fontSize:14, padding:'6px 9px', borderRadius:8, flexShrink:0 }}>✕</button>
      </div>

      <div style={{ padding:'16px 22px', display:'flex', flexDirection:'column', gap:14 }}>
        {/* Summary */}
        <div style={{ padding:'12px 16px', borderRadius:10, background: hasSuccess ? 'rgba(0,255,148,0.06)' : 'rgba(255,184,0,0.06)', border:`1px solid ${hasSuccess ? 'rgba(0,255,148,0.22)' : 'rgba(255,184,0,0.22)'}`, fontSize:13, color: hasSuccess ? 'var(--green)' : 'var(--amber)', lineHeight:1.5 }}>
          {hasSuccess ? '✅' : '⚠️'} {data.message}
          {data.threat_type && <span style={{ marginLeft:8, fontSize:11, fontFamily:'Fira Code', opacity:0.75 }}>· menace : {data.threat_type}</span>}
          {data.alerts_processed > 0 && <span style={{ marginLeft:8, fontSize:11, fontFamily:'Fira Code', opacity:0.75 }}>· {data.alerts_processed} alerte(s)</span>}
        </div>

        {/* Steps */}
        {steps.length > 0 && (
          <div>
            <div style={{ fontSize:10, fontWeight:700, color:'var(--text-muted)', textTransform:'uppercase', letterSpacing:'0.08em', fontFamily:'Fira Code', marginBottom:8 }}>
              Actions exécutées ({steps.length})
            </div>
            <div style={{ display:'flex', flexDirection:'column', gap:5 }}>
              {steps.map((s, i) => (
                <div key={i} style={{ display:'flex', alignItems:'flex-start', gap:9, padding:'8px 12px', borderRadius:8, background:'rgba(0,255,148,0.05)', border:'1px solid rgba(0,255,148,0.15)' }}>
                  <span style={{ color:'var(--green)', fontSize:13, flexShrink:0, marginTop:1 }}>✓</span>
                  <span style={{ fontSize:12, color:'var(--text-secondary)', fontFamily:'Fira Code', lineHeight:1.4 }}>{s.action}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Errors */}
        {errors.length > 0 && (
          <div>
            <div style={{ fontSize:10, fontWeight:700, color:'var(--red)', textTransform:'uppercase', letterSpacing:'0.08em', fontFamily:'Fira Code', marginBottom:8 }}>
              Erreurs ({errors.length})
            </div>
            <div style={{ display:'flex', flexDirection:'column', gap:5 }}>
              {errors.map((e, i) => (
                <div key={i} style={{ display:'flex', alignItems:'flex-start', gap:9, padding:'8px 12px', borderRadius:8, background:'rgba(255,45,85,0.05)', border:'1px solid rgba(255,45,85,0.18)' }}>
                  <span style={{ color:'var(--red)', fontSize:13, flexShrink:0, marginTop:1 }}>✗</span>
                  <span style={{ fontSize:12, color:'var(--red)', fontFamily:'Fira Code', lineHeight:1.4, opacity:0.85 }}>{e}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* IPs or users found */}
        {(data.ips_found?.length > 0 || data.users_found?.length > 0) && (
          <div style={{ fontSize:11, fontFamily:'Fira Code', color:'var(--text-muted)', padding:'8px 12px', borderRadius:8, background:'var(--bg-raised)', border:'1px solid var(--border-dim)' }}>
            {data.ips_found?.length > 0 && <div>IPs détectées : {data.ips_found.join(', ')}</div>}
            {data.users_found?.length > 0 && <div>Comptes ciblés : {data.users_found.join(', ')}</div>}
          </div>
        )}

        {steps.length === 0 && errors.length === 0 && (
          <div style={{ textAlign:'center', padding:'20px 0', fontSize:13, color:'var(--text-muted)' }}>
            Aucune action appliquée — Wazuh non accessible ou pas d'éléments à traiter
          </div>
        )}
      </div>

      <div style={{ padding:'12px 22px', borderTop:'1px solid var(--border-dim)', background:'var(--bg-raised)', display:'flex', justifyContent:'flex-end', borderRadius:'0 0 16px 16px' }}>
        <button onClick={onClose} className="btn btn-ghost" style={{ fontSize:12, padding:'7px 16px' }}>Fermer</button>
      </div>
    </div>
  )
}

/* ─────────────────────────────────────────────────────────────────────────────
   MODAL ANALYSE — identique à l'original, habillage amélioré
───────────────────────────────────────────────────────────────────────────── */
function AnalysisModal({ data, agentId, isRetrying, onRetry, onClose }) {
  const [expandedSeverity, setExpandedSeverity] = useState(null)

  const score      = data.score ?? 0
  const scoreColor = score >= 80 ? 'var(--green)' : score >= 50 ? 'var(--amber)' : 'var(--red)'
  const scoreLabel = score >= 80 ? '✅ Machine saine' : score >= 50 ? '⚠️ Attention requise' : '🚨 Potentiellement compromise'

  const SEVER_MAP  = { critiques:'critique', elevees:'elevee', moyennes:'moyenne' }
  const alertBlocks = [
    { key:'critiques', label:'Critiques', color:'var(--red)',           bg:'rgba(255,45,85,0.1)',  clickable:true  },
    { key:'elevees',   label:'Élevées',   color:'var(--amber)',         bg:'rgba(255,187,0,0.1)',  clickable:true  },
    { key:'moyennes',  label:'Moyennes',  color:'var(--cyan)',          bg:'rgba(0,210,255,0.08)', clickable:true  },
    { key:'nouvelles', label:'Nouvelles', color:'var(--text-secondary)',bg:'var(--bg-raised)',     clickable:false },
  ]
  const scans = [
    { id:'syscheck',  label:'Scan Syscheck',  sublabel:'Intégrité des fichiers', ...(data.scanResults?.syscheck  || { status:'pending' }) },
    { id:'rootcheck', label:'Scan Rootcheck', sublabel:'Détection de rootkits',  ...(data.scanResults?.rootcheck || { status:'pending' }) },
  ]
  const filteredRules = (data.topAlerts || []).filter(a => a.severite === SEVER_MAP[expandedSeverity])

  const exportJSON = () => {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type:'application/json' })
    const url  = URL.createObjectURL(blob)
    const a    = document.createElement('a')
    a.href = url; a.download = `rapport_${(data.agentNom||'agent').replace(/\s+/g,'_')}_${new Date().toISOString().slice(0,10)}.json`
    document.body.appendChild(a); a.click(); document.body.removeChild(a); URL.revokeObjectURL(url)
  }

  const SectionLabel = ({ children }) => (
    <div style={{ fontSize:10, fontWeight:700, color:'var(--text-muted)', textTransform:'uppercase', letterSpacing:'0.09em', fontFamily:'Fira Code', marginBottom:10, display:'flex', alignItems:'center', gap:8 }}>
      <div style={{ flex:1, height:1, background:'var(--border-dim)' }}/>{children}<div style={{ flex:1, height:1, background:'var(--border-dim)' }}/>
    </div>
  )

  return (
    <div style={{
      background:'var(--bg-surface)', border:'1px solid var(--border-mid)', borderRadius:16,
      maxWidth:580, width:'100%', maxHeight:'90vh', overflowY:'auto',
      display:'flex', flexDirection:'column',
      animation:'modalScaleIn 0.22s cubic-bezier(0.16,1,0.3,1)',
    }}>

      {/* Header */}
      <div style={{ padding:'20px 24px 16px', borderBottom:'1px solid var(--border-dim)', display:'flex', alignItems:'flex-start', justifyContent:'space-between', gap:12, flexShrink:0 }}>
        <div>
          <div style={{ display:'flex', alignItems:'center', gap:8, marginBottom:4 }}>
            <span style={{ fontSize:18 }}>📊</span>
            <h3 style={{ fontWeight:900, fontSize:17, color:'var(--text-primary)', margin:0 }}>Rapport d'Analyse de Sécurité</h3>
          </div>
          <div style={{ display:'flex', alignItems:'center', gap:10, flexWrap:'wrap' }}>
            <span style={{ fontSize:13, color:'var(--text-muted)' }}>Machine : <strong style={{ color:'var(--cyan)' }}>{data.agentNom}</strong></span>
            {data.timestamp && (
              <span style={{ fontFamily:'Fira Code', fontSize:11, color:'var(--text-muted)', background:'var(--bg-raised)', padding:'2px 7px', borderRadius:5 }}>
                {new Date(data.timestamp).toLocaleString('fr-FR')}
              </span>
            )}
          </div>
        </div>
        <button onClick={onClose} style={{ background:'var(--bg-raised)', border:'1px solid var(--border-dim)', cursor:'pointer', color:'var(--text-muted)', fontSize:14, padding:'6px 9px', borderRadius:8, flexShrink:0 }}>✕</button>
      </div>

      <div style={{ padding:'20px 24px', display:'flex', flexDirection:'column', gap:20 }}>

        {/* Score de santé */}
        <div>
          <SectionLabel>Score de santé</SectionLabel>
          <div style={{ padding:'14px 18px', borderRadius:12, background:'var(--bg-raised)', border:`1px solid ${scoreColor}25` }}>
            <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:10 }}>
              <div>
                <div style={{ fontSize:13, fontWeight:700, color:'var(--text-secondary)', marginBottom:3 }}>Indice de santé global</div>
                <div style={{ fontSize:12, color:scoreColor }}>{scoreLabel}</div>
              </div>
              <div style={{ textAlign:'right' }}>
                <span style={{ fontSize:32, fontWeight:900, color:scoreColor, fontFamily:'Fira Code', lineHeight:1 }}>{score}</span>
                <span style={{ fontSize:14, color:'var(--text-muted)', fontWeight:400 }}>/100</span>
              </div>
            </div>
            <div style={{ position:'relative', height:10, borderRadius:5, background:'var(--bg-base)', overflow:'hidden', marginBottom:8 }}>
              <div style={{ position:'absolute', left:0, top:0, height:'100%', width:`${score}%`, background:`linear-gradient(90deg,${scoreColor}cc,${scoreColor})`, borderRadius:5, transition:'width 0.8s cubic-bezier(0.4,0,0.2,1)' }}/>
              {[50, 80].map(t => <div key={t} style={{ position:'absolute', top:0, left:`${t}%`, width:1, height:'100%', background:'var(--bg-base)', opacity:0.6 }}/>)}
            </div>
            {data.scoreReasons?.length > 0 ? (
              <div style={{ display:'flex', flexDirection:'column', gap:4, marginTop:6 }}>
                {data.scoreReasons.map((r,i) => <div key={i} style={{ display:'flex', alignItems:'center', gap:6, fontSize:11, color:'var(--amber)', fontFamily:'Fira Code' }}><span>↘</span><span>{r}</span></div>)}
              </div>
            ) : (
              <div style={{ fontSize:11, color:'var(--green)', fontFamily:'Fira Code', marginTop:4 }}>↗ Aucun facteur de dégradation détecté</div>
            )}
          </div>
        </div>

        {/* Alertes */}
        {data.stats && (
          <div>
            <SectionLabel>Alertes détectées</SectionLabel>
            <div style={{ display:'grid', gridTemplateColumns:'repeat(4,1fr)', gap:8, marginBottom: expandedSeverity ? 8 : 0 }}>
              {alertBlocks.map(b => {
                const val = data.stats[b.key] ?? 0
                const isA = expandedSeverity === b.key
                return (
                  <div key={b.key} onClick={() => b.clickable && setExpandedSeverity(isA ? null : b.key)} style={{
                    padding:'12px 6px', borderRadius:10, textAlign:'center',
                    background: isA ? b.bg : 'var(--bg-raised)',
                    border:`1px solid ${isA ? b.color+'50' : 'var(--border-dim)'}`,
                    cursor: b.clickable && val > 0 ? 'pointer' : 'default',
                    transition:'all 0.18s ease', transform: isA ? 'translateY(-1px)' : 'none',
                    boxShadow: isA ? `0 4px 14px ${b.color}20` : 'none',
                  }}>
                    <div style={{ fontSize:24, fontWeight:900, color: val > 0 ? b.color : 'var(--text-muted)', lineHeight:1.1 }}>{val}</div>
                    <div style={{ fontSize:10, color:'var(--text-muted)', marginTop:4 }}>{b.label}</div>
                    {b.clickable && val > 0 && <div style={{ fontSize:9, color:b.color, marginTop:3, opacity:0.8 }}>{isA ? '▲ réduire' : '▼ détail'}</div>}
                  </div>
                )
              })}
            </div>

            {expandedSeverity && SEVER_MAP[expandedSeverity] && (
              <div className="anim-fade-up" style={{ borderRadius:10, border:`1px solid ${alertBlocks.find(b=>b.key===expandedSeverity)?.color}30`, overflow:'hidden', background:'var(--bg-raised)' }}>
                {(() => {
                  const blk = alertBlocks.find(b => b.key === expandedSeverity)
                  return (
                    <>
                      <div style={{ padding:'8px 14px', background:`${blk.color}10`, borderBottom:`1px solid ${blk.color}20`, fontSize:11, fontWeight:700, color:blk.color, fontFamily:'Fira Code', display:'flex', justifyContent:'space-between' }}>
                        <span>Règles Wazuh — {blk.label} ({filteredRules.length})</span>
                        <span style={{ opacity:0.7 }}>Classé par fréquence</span>
                      </div>
                      {filteredRules.length > 0 ? (
                        <div style={{ overflowX:'auto' }}>
                          <table style={{ width:'100%', borderCollapse:'collapse', fontSize:12 }}>
                            <thead>
                              <tr style={{ background:'var(--bg-base)' }}>
                                {['Règle déclenchée','ID','Niv.','×','Dernière alerte'].map(h => (
                                  <th key={h} style={{ padding:'7px 10px', textAlign:'left', fontWeight:700, color:'var(--text-muted)', fontSize:10, textTransform:'uppercase', letterSpacing:'0.05em', fontFamily:'Fira Code', whiteSpace:'nowrap' }}>{h}</th>
                                ))}
                              </tr>
                            </thead>
                            <tbody>
                              {filteredRules.map((rule, i) => (
                                <tr key={i} style={{ borderTop:'1px solid var(--border-dim)' }}>
                                  <td style={{ padding:'8px 10px', color:'var(--text-secondary)', maxWidth:220 }}>
                                    <div style={{ overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }} title={rule.rule_description}>{rule.rule_description||'—'}</div>
                                  </td>
                                  <td style={{ padding:'8px 10px', fontFamily:'Fira Code', fontSize:11, color:'var(--text-muted)', whiteSpace:'nowrap' }}>{rule.rule_id||'—'}</td>
                                  <td style={{ padding:'8px 10px', textAlign:'center' }}>
                                    <span style={{ fontFamily:'Fira Code', fontWeight:700, fontSize:12, color: rule.rule_level>=12?'var(--red)':rule.rule_level>=7?'var(--amber)':'var(--cyan)' }}>{rule.rule_level??'—'}</span>
                                  </td>
                                  <td style={{ padding:'8px 10px', textAlign:'center', fontWeight:700, color:'var(--text-secondary)', fontFamily:'Fira Code', fontSize:12 }}>{rule.total}</td>
                                  <td style={{ padding:'8px 10px', fontFamily:'Fira Code', fontSize:10, color:'var(--text-muted)', whiteSpace:'nowrap' }}>
                                    {rule.derniere_alerte ? new Date(rule.derniere_alerte).toLocaleString('fr-FR',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}) : '—'}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      ) : (
                        <div style={{ padding:14, textAlign:'center', fontSize:12, color:'var(--text-muted)' }}>Aucune règle détaillée disponible</div>
                      )}
                    </>
                  )
                })()}
              </div>
            )}
          </div>
        )}

        {/* Anomalies & Confinement */}
        <div>
          <SectionLabel>Anomalies &amp; Confinement</SectionLabel>
          {data.verifiedComponents?.length > 0 && (
            <div style={{ display:'flex', gap:6, flexWrap:'wrap', marginBottom: data.isolationInfo ? 12 : 0 }}>
              {data.verifiedComponents.map((c,i) => (
                <span key={i} style={{ padding:'4px 10px', borderRadius:20, fontSize:11, fontWeight:600, background:'rgba(0,255,148,0.07)', border:'1px solid rgba(0,255,148,0.2)', color:'var(--green)' }}>✓ {c}</span>
              ))}
            </div>
          )}
          {data.isolationInfo ? (
            <div style={{ padding:'12px 16px', borderRadius:10, background:'rgba(255,45,85,0.07)', border:'1px solid rgba(255,45,85,0.25)' }}>
              <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:8 }}>
                <div style={{ display:'flex', alignItems:'center', gap:8 }}>
                  <span style={{ fontSize:16 }}>🔌</span>
                  <span style={{ fontWeight:800, fontSize:13, color:'var(--red)' }}>Machine Confinée</span>
                </div>
                <span style={{ fontFamily:'Fira Code', fontSize:11, color:'var(--red)', opacity:0.8 }}>
                  {data.isolationInfo.created_at ? new Date(data.isolationInfo.created_at).toLocaleDateString('fr-FR',{day:'2-digit',month:'long',year:'numeric',hour:'2-digit',minute:'2-digit'}) : '—'}
                </span>
              </div>
              {data.isolationInfo.raison && (
                <div style={{ fontSize:12, color:'var(--text-secondary)', fontStyle:'italic', padding:'8px 12px', background:'rgba(255,45,85,0.05)', borderRadius:7, borderLeft:'3px solid rgba(255,45,85,0.4)', lineHeight:1.55 }}>
                  "{data.isolationInfo.raison}"
                </div>
              )}
              {data.isolationInfo.operateur && (
                <div style={{ fontSize:11, color:'var(--text-muted)', marginTop:7, fontFamily:'Fira Code' }}>Opérateur : {data.isolationInfo.operateur}</div>
              )}
            </div>
          ) : (
            <div style={{ padding:'10px 14px', borderRadius:8, background:'var(--bg-raised)', border:'1px solid var(--border-dim)', fontSize:12, color:'var(--text-muted)' }}>
              ✓ Aucun confinement actif — machine en circulation normale
            </div>
          )}
        </div>

        {/* Étapes scans */}
        <div>
          <SectionLabel>Étapes exécutées</SectionLabel>
          <div style={{ display:'flex', flexDirection:'column', gap:6 }}>
            {scans.map(scan => {
              const statusConfig = {
                ok:              { icon:'✅', label:'Lancé',          color:'var(--green)', badgeBg:'rgba(0,255,148,0.08)',  badgeBorder:'rgba(0,255,148,0.25)' },
                config_required: { icon:'⚙️', label:'Non configuré', color:'var(--amber)', badgeBg:'rgba(255,187,0,0.08)',  badgeBorder:'rgba(255,187,0,0.25)' },
                error:           { icon:'❌', label:'Erreur',         color:'var(--red)',   badgeBg:'rgba(255,45,85,0.08)',  badgeBorder:'rgba(255,45,85,0.25)' },
                pending:         { icon:'⏸', label:'Non déclenché',  color:'var(--text-muted)', badgeBg:'var(--bg-raised)', badgeBorder:'var(--border-dim)' },
              }
              const cfg = statusConfig[scan.status] || statusConfig.pending
              const detailMessages = { config_required:'Module non activé sur cet agent dans ossec.conf', pending:'Wazuh non accessible — scan non déclenché' }
              const displayDetail = (scan.detail && scan.status !== 'ok') ? scan.detail : (detailMessages[scan.status] || null)

              return (
                <div key={scan.id} style={{ borderRadius:9, background:'var(--bg-raised)', border:`1px solid ${scan.status==='error'?'rgba(255,45,85,0.2)':'var(--border-dim)'}`, overflow:'hidden' }}>
                  <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', padding:'10px 14px', gap:10 }}>
                    <div style={{ display:'flex', alignItems:'center', gap:10, minWidth:0 }}>
                      <span style={{ fontSize:16, flexShrink:0 }}>{cfg.icon}</span>
                      <div style={{ minWidth:0 }}>
                        <div style={{ fontSize:13, fontWeight:600, color:'var(--text-secondary)' }}>{scan.label}</div>
                        <div style={{ fontSize:11, color:'var(--text-muted)' }}>{scan.sublabel}</div>
                      </div>
                    </div>
                    <div style={{ display:'flex', alignItems:'center', gap:8, flexShrink:0 }}>
                      <span style={{ padding:'3px 9px', borderRadius:6, fontSize:11, fontWeight:600, background:cfg.badgeBg, border:`1px solid ${cfg.badgeBorder}`, color:cfg.color, whiteSpace:'nowrap' }}>
                        {cfg.label}{scan.status==='config_required' && <span title="Activez le module dans ossec.conf" style={{ marginLeft:4, cursor:'help', opacity:0.8 }}>ℹ</span>}
                      </span>
                      {(scan.status==='config_required'||scan.status==='error') && (
                        <button onClick={onRetry} disabled={isRetrying} style={{ padding:'4px 10px', borderRadius:6, border:'1px solid var(--border-mid)', background:'none', cursor:isRetrying?'not-allowed':'pointer', fontSize:11, color:'var(--text-muted)', display:'flex', alignItems:'center', gap:4, whiteSpace:'nowrap', opacity:isRetrying?0.5:1 }}>
                          {isRetrying ? '⏳' : '↺'} {isRetrying ? 'En cours…' : 'Réessayer'}
                        </button>
                      )}
                    </div>
                  </div>
                  {displayDetail && (
                    <div style={{ padding:'7px 14px 10px 40px', borderTop:`1px solid ${scan.status==='error'?'rgba(255,45,85,0.12)':'var(--border-dim)'}`, fontSize:11, color:cfg.color, opacity:0.85, fontFamily:'Fira Code', lineHeight:1.5, background:cfg.badgeBg }}>
                      {displayDetail}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
          {scans.every(s => s.status==='error'||s.status==='pending') && (
            <div style={{ marginTop:10, padding:'9px 14px', borderRadius:8, background:'rgba(255,187,0,0.06)', border:'1px solid rgba(255,187,0,0.2)', fontSize:11, color:'var(--amber)', lineHeight:1.6 }}>
              ⚠️ Les scans Wazuh sont indépendants du score de sécurité. L'analyse des alertes et le score calculé ci-dessus restent valides.
            </div>
          )}
        </div>
      </div>

      {/* Footer */}
      <div style={{ padding:'14px 24px', borderTop:'1px solid var(--border-dim)', background:'var(--bg-raised)', display:'flex', alignItems:'center', justifyContent:'space-between', gap:12, flexShrink:0, borderRadius:'0 0 16px 16px' }}>
        <div style={{ display:'flex', gap:14, fontSize:12, fontFamily:'Fira Code', color:'var(--text-muted)', flexWrap:'wrap' }}>
          {data.agent?.nom && <span>🖥️ {data.agent.nom}</span>}
          {data.agent?.ip  && <span>🌐 {data.agent.ip}</span>}
          {data.agent?.os  && <span>💿 {data.agent.os}</span>}
        </div>
        <div style={{ display:'flex', gap:8, flexShrink:0 }}>
          <button onClick={exportJSON} className="btn btn-ghost" style={{ fontSize:12, padding:'6px 12px', display:'flex', alignItems:'center', gap:5 }}>📥 <span>Export JSON</span></button>
          <button onClick={onClose} className="btn btn-ghost" style={{ fontSize:12, padding:'6px 12px' }}>Fermer</button>
        </div>
      </div>
    </div>
  )
}
