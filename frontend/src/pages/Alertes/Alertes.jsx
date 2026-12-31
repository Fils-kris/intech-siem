import { useState, useEffect, useCallback } from 'react'
import api from '../../services/api'
import ScoreRing from '../../components/UI/ScoreRing'
import LevelBadge from '../../components/UI/LevelBadge'
import { useNotif } from '../../context/NotifContext'
import { useAuth } from '../../context/AuthContext'
import { useRealtimeSync } from '../../hooks/useRealtimeSync'

const ALERTES_STYLES = `
  @keyframes rowSlide {
    from { opacity:0; transform:translateX(-6px); }
    to   { opacity:1; transform:translateX(0); }
  }
  @keyframes panelIn {
    from { opacity:0; transform:translateX(14px); }
    to   { opacity:1; transform:translateX(0); }
  }
  @keyframes checkPop {
    0%   { transform:scale(0) rotate(-20deg); opacity:0; }
    60%  { transform:scale(1.2) rotate(4deg); opacity:1; }
    100% { transform:scale(1) rotate(0deg); opacity:1; }
  }
  @keyframes stepReveal {
    from { opacity:0; transform:translateY(4px); }
    to   { opacity:1; transform:translateY(0); }
  }
  @keyframes statCount {
    from { opacity:0; transform:translateY(5px); }
    to   { opacity:1; transform:translateY(0); }
  }
  .alert-row { transition: background 0.12s ease; }
  .alert-row:hover { background: var(--bg-hover) !important; }
  .sev-tab { transition: all 0.15s ease; }
  .sev-tab:hover { opacity: 0.85; }
`

const SEV_CFG = {
  critique: { color:'#FF2D55', bg:'rgba(255,45,85,0.12)',  border:'rgba(255,45,85,0.3)',  icon:'🔴', label:'Critique' },
  elevee:   { color:'#FFB800', bg:'rgba(255,184,0,0.1)',   border:'rgba(255,184,0,0.28)', icon:'🟠', label:'Élevée'   },
  moyenne:  { color:'#FF6B35', bg:'rgba(255,107,53,0.1)',  border:'rgba(255,107,53,0.25)',icon:'🟡', label:'Moyenne'  },
  faible:   { color:'#00E5FF', bg:'rgba(0,229,255,0.08)',  border:'rgba(0,229,255,0.2)',  icon:'🔵', label:'Faible'   },
}

const STATUTS = ['tous','nouvelle','en_cours','resolue','ignoree']

function tempsRelatif(ts) {
  if (!ts) return '—'
  const diff = Date.now() - new Date(ts).getTime()
  if (diff < 60000)     return 'à l\'instant'
  if (diff < 3600000)   return `${Math.floor(diff/60000)} min`
  if (diff < 86400000)  return `${Math.floor(diff/3600000)}h`
  if (diff < 604800000) return `${Math.floor(diff/86400000)} j`
  return new Date(ts).toLocaleDateString('fr-FR', { day:'2-digit', month:'2-digit', year:'2-digit' })
}

function scoreInfo(score) {
  if (score >= 80) return { label:'Critique', color:'#FF2D55' }
  if (score >= 60) return { label:'Élevé',    color:'#FFB800' }
  if (score >= 40) return { label:'Moyen',    color:'#FF6B35' }
  return              { label:'Faible',   color:'#00E5FF' }
}

/* ─────────────────────────────────────────────────────────────────────────────
   MODAL RÉSOLUTION — Incident debrief
───────────────────────────────────────────────────────────────────────────── */
function ResolutionModal({ data, onClose }) {
  if (!data) return null
  const { alerte, result } = data
  const ai    = result.ai_analysis    || {}
  const ar    = result.active_response || {}
  const steps  = ar.steps  || []
  const errors = ar.errors || []
  const score = parseInt(ai.score_risque || alerte.score_risque) || 0
  const { label: sLabel, color: sColor } = scoreInfo(score)
  const cfg = SEV_CFG[alerte.severite] || SEV_CFG.moyenne

  return (
    <div
      style={{
        position:'fixed', inset:0, background:'rgba(0,0,0,0.78)', zIndex:1000,
        display:'flex', alignItems:'center', justifyContent:'center', padding:16,
        animation:'backdropFadeIn 0.2s ease',
      }}
      onClick={onClose}
    >
      <div
        onClick={e => e.stopPropagation()}
        style={{
          background:'var(--bg-surface)', borderRadius:16,
          width:'100%', maxWidth:540, maxHeight:'90vh', overflowY:'auto',
          border:`1px solid ${cfg.color}30`,
          boxShadow:`0 0 60px ${cfg.color}10, 0 32px 80px rgba(0,0,0,0.9)`,
          animation:'modalScaleIn 0.22s cubic-bezier(0.16,1,0.3,1)',
        }}
      >
        {/* ── Banner succès ── */}
        <div style={{
          padding:'24px 20px', textAlign:'center',
          background:`linear-gradient(180deg, ${cfg.color}12, transparent)`,
          borderBottom:`1px solid ${cfg.color}20`,
        }}>
          <div style={{ fontSize:48, animation:'checkPop 0.5s cubic-bezier(0.34,1.56,0.64,1) 0.1s both', display:'inline-block' }}>✅</div>
          <div style={{ fontWeight:900, fontSize:18, color:'var(--text-primary)', marginTop:8 }}>Incident résolu</div>
          <div style={{ fontFamily:'Fira Code', fontSize:10, color:'var(--text-muted)', marginTop:4, letterSpacing:'0.08em' }}>
            #{alerte.id} · {alerte.agent_nom_humain || alerte.agent_name}
          </div>
        </div>

        <div style={{ padding:'16px 20px', display:'flex', flexDirection:'column', gap:12 }}>

          {/* Message */}
          <div style={{
            padding:'11px 14px', borderRadius:10,
            background:'var(--bg-raised)', border:'1px solid var(--border-mid)',
            fontSize:13, color:'var(--text-primary)', lineHeight:1.55,
          }}>
            {alerte.message_humain || alerte.rule_description}
          </div>

          {/* Score + type */}
          <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:8 }}>
            <ModalCard label="Score IA">
              <div style={{ display:'flex', alignItems:'center', gap:10 }}>
                <ScoreRing score={score} size={40}/>
                <div>
                  <div style={{ fontWeight:800, fontSize:14, color:sColor }}>{sLabel}</div>
                  <div style={{ fontFamily:'Fira Code', fontSize:10, color:'var(--text-muted)' }}>{score}/100</div>
                </div>
              </div>
            </ModalCard>
            <ModalCard label="Type de menace">
              <span style={{
                display:'inline-block', padding:'4px 10px', borderRadius:20,
                background:'rgba(179,110,255,0.12)', border:'1px solid rgba(179,110,255,0.3)',
                fontSize:11, color:'var(--violet)', fontFamily:'Fira Code',
              }}>{ai.threat_type || 'general'}</span>
            </ModalCard>
          </div>

          {/* Recommandation IA */}
          {ai.recommandation && (
            <div style={{
              padding:'10px 13px', borderRadius:10,
              background:'rgba(179,110,255,0.07)', border:'1px solid rgba(179,110,255,0.2)',
              fontSize:12, color:'var(--violet)', lineHeight:1.5,
            }}>
              💡 {ai.recommandation}
            </div>
          )}

          {/* Actions IA */}
          {ai.actions_ia?.length > 0 && (
            <div>
              <div style={{ fontSize:9, fontFamily:'Fira Code', color:'var(--text-muted)', textTransform:'uppercase', letterSpacing:'0.12em', marginBottom:7 }}>Actions IA</div>
              <div style={{ display:'flex', flexWrap:'wrap', gap:5 }}>
                {ai.actions_ia.map((a, i) => (
                  <span key={i} style={{
                    padding:'3px 9px', borderRadius:20,
                    background:'rgba(0,229,255,0.08)', border:'1px solid rgba(0,229,255,0.25)',
                    fontSize:10, color:'var(--cyan)', fontFamily:'Fira Code',
                  }}>{a}</span>
                ))}
              </div>
            </div>
          )}

          {/* AR Steps timeline */}
          {(steps.length > 0 || errors.length > 0) && (
            <div style={{
              padding:'12px 14px', borderRadius:10,
              background:'var(--bg-raised)', border:'1px solid var(--border-dim)',
            }}>
              <div style={{ fontFamily:'Fira Code', fontSize:9, color:'var(--text-muted)', textTransform:'uppercase', letterSpacing:'0.12em', marginBottom:10 }}>
                Wazuh Active Response · {steps.length} étape{steps.length > 1 ? 's' : ''}
              </div>
              {steps.map((s, i) => (
                <div key={i} style={{
                  display:'flex', gap:10, alignItems:'flex-start', marginBottom: i < steps.length-1 ? 8 : 0,
                  animation:`stepReveal 0.3s ease both`, animationDelay:`${i * 0.06}s`,
                }}>
                  <div style={{
                    width:8, height:8, borderRadius:'50%', flexShrink:0, marginTop:4,
                    background: s.success === false ? 'var(--red)' : 'var(--green)',
                    boxShadow: s.success !== false ? '0 0 6px rgba(0,255,148,0.5)' : 'none',
                  }}/>
                  <div style={{ fontSize:12, color: s.success === false ? 'var(--red)' : 'var(--text-secondary)', lineHeight:1.45 }}>
                    {s.action || s.label || s.description || JSON.stringify(s)}
                  </div>
                </div>
              ))}
              {errors.map((e, i) => (
                <div key={i} style={{
                  display:'flex', gap:10, alignItems:'flex-start', marginTop: steps.length > 0 ? 6 : 0,
                }}>
                  <div style={{ width:8, height:8, borderRadius:'50%', flexShrink:0, marginTop:4, background:'var(--amber)' }}/>
                  <div style={{ fontSize:11, color:'var(--amber)', fontFamily:'Fira Code', lineHeight:1.4 }}>⚠️ {e}</div>
                </div>
              ))}
              {steps.length === 0 && errors.length === 0 && (
                <div style={{ fontSize:12, color:'var(--text-muted)', fontStyle:'italic' }}>Aucune étape AR enregistrée</div>
              )}
            </div>
          )}

          <button onClick={onClose} className="btn btn-primary" style={{ justifyContent:'center', marginTop:4 }}>
            Fermer le rapport
          </button>
        </div>
      </div>
    </div>
  )
}

function ModalCard({ label, children }) {
  return (
    <div style={{
      padding:'10px 12px', borderRadius:10,
      background:'var(--bg-raised)', border:'1px solid var(--border-dim)',
    }}>
      <div style={{ fontSize:9, fontFamily:'Fira Code', color:'var(--text-muted)', textTransform:'uppercase', letterSpacing:'0.1em', marginBottom:7 }}>{label}</div>
      {children}
    </div>
  )
}

/* ─────────────────────────────────────────────────────────────────────────────
   MODAL TRIAGE IA — résultats du nettoyage automatique du backlog
───────────────────────────────────────────────────────────────────────────── */
function TriageModal({ data, onClose }) {
  if (!data) return null
  const total   = (data.auto_ignores || 0) + (data.deduplication || 0) + (data.perimes || 0)
  const aucune  = total === 0

  const phases = [
    {
      icon:'🔕', label:'Auto-ignorées (score faible)',
      value: data.auto_ignores || 0,
      desc : `Score IA < ${data.seuil_score || 30}% + confiance suffisante → marquées faux positif`,
      color:'#00E5FF', bg:'rgba(0,229,255,0.08)', border:'rgba(0,229,255,0.22)',
    },
    {
      icon:'⚡', label:'Déduplications burst',
      value: data.deduplication || 0,
      desc : `Même règle Wazuh déclenchée > ${data.seuil_burst || 5} fois en 10 min → 2 gardées, reste ignoré`,
      color:'#FFB800', bg:'rgba(255,184,0,0.08)', border:'rgba(255,184,0,0.22)',
    },
    {
      icon:'📋', label:'Périmées → en cours',
      value: data.perimes || 0,
      desc : `Alertes moyenne/faible non traitées depuis > ${data.stale_h || 24}h → file de travail SOC`,
      color:'#B36EFF', bg:'rgba(179,110,255,0.08)', border:'rgba(179,110,255,0.22)',
    },
  ]

  return (
    <div
      onClick={onClose}
      style={{ position:'fixed', inset:0, background:'rgba(0,0,0,0.80)', zIndex:1000, display:'flex', alignItems:'center', justifyContent:'center', padding:16, animation:'backdropFadeIn 0.2s ease' }}
    >
      <div
        onClick={e => e.stopPropagation()}
        style={{
          background:'var(--bg-surface)', borderRadius:16,
          width:'100%', maxWidth:480,
          border:'1px solid rgba(255,184,0,0.25)',
          boxShadow:'0 0 60px rgba(255,184,0,0.06), 0 32px 80px rgba(0,0,0,0.9)',
          animation:'modalScaleIn 0.22s cubic-bezier(0.16,1,0.3,1)',
          overflow:'hidden',
        }}
      >
        {/* Header */}
        <div style={{
          padding:'20px 22px 16px',
          background:'linear-gradient(180deg, rgba(255,184,0,0.08), transparent)',
          borderBottom:'1px solid rgba(255,184,0,0.15)',
          display:'flex', alignItems:'center', gap:14,
        }}>
          <div style={{
            width:48, height:48, borderRadius:13, flexShrink:0,
            display:'flex', alignItems:'center', justifyContent:'center', fontSize:22,
            background:'rgba(255,184,0,0.12)', border:'1px solid rgba(255,184,0,0.3)',
          }}>🧹</div>
          <div>
            <div style={{ fontWeight:900, fontSize:17, color:'var(--text-primary)' }}>Triage IA — Résultats</div>
            <div style={{ fontSize:11, fontFamily:'Fira Code', color:'var(--text-muted)', marginTop:3 }}>
              {data.timestamp ? new Date(data.timestamp).toLocaleString('fr-FR') : '—'}
            </div>
          </div>
          <button onClick={onClose} style={{ marginLeft:'auto', background:'var(--bg-raised)', border:'1px solid var(--border-dim)', cursor:'pointer', color:'var(--text-muted)', fontSize:14, padding:'6px 9px', borderRadius:8 }}>✕</button>
        </div>

        <div style={{ padding:'18px 22px', display:'flex', flexDirection:'column', gap:12 }}>

          {/* Total badge */}
          <div style={{
            padding:'12px 16px', borderRadius:10, textAlign:'center',
            background: aucune ? 'rgba(0,255,148,0.06)' : 'rgba(255,184,0,0.08)',
            border:`1px solid ${aucune ? 'rgba(0,255,148,0.2)' : 'rgba(255,184,0,0.25)'}`,
          }}>
            <div style={{ fontFamily:'Fira Code', fontWeight:900, fontSize:28, color: aucune ? 'var(--green)' : '#FFB800', lineHeight:1 }}>
              {aucune ? '✓' : total}
            </div>
            <div style={{ fontSize:12, color:'var(--text-secondary)', marginTop:5 }}>
              {aucune
                ? 'Backlog déjà propre — aucune alerte à traiter'
                : `alerte${total > 1 ? 's' : ''} traitée${total > 1 ? 's' : ''} automatiquement`}
            </div>
          </div>

          {/* Phases */}
          {phases.map((p, i) => p.value > 0 && (
            <div key={i} style={{
              padding:'12px 14px', borderRadius:10,
              background: p.bg, border:`1px solid ${p.border}`,
              display:'flex', alignItems:'flex-start', gap:12,
              animation:`stepReveal 0.3s ease both`, animationDelay:`${i * 0.08}s`,
            }}>
              <div style={{
                width:36, height:36, borderRadius:9, flexShrink:0,
                display:'flex', alignItems:'center', justifyContent:'center', fontSize:16,
                background: p.bg, border:`1px solid ${p.border}`,
              }}>{p.icon}</div>
              <div style={{ flex:1 }}>
                <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:3 }}>
                  <span style={{ fontSize:12, fontWeight:700, color: p.color }}>{p.label}</span>
                  <span style={{ fontFamily:'Fira Code', fontWeight:900, fontSize:16, color: p.color }}>{p.value}</span>
                </div>
                <div style={{ fontSize:11, color:'var(--text-muted)', lineHeight:1.4 }}>{p.desc}</div>
              </div>
            </div>
          ))}

          {/* Config info */}
          {!aucune && (
            <div style={{ fontSize:10, fontFamily:'Fira Code', color:'var(--text-muted)', padding:'8px 12px', borderRadius:8, background:'var(--bg-raised)', border:'1px solid var(--border-dim)', lineHeight:1.7 }}>
              Seuil score : {data.seuil_score || 30}% · Burst seuil : {data.seuil_burst || 5}/10 min · Périmé : {data.stale_h || 24}h
            </div>
          )}

          {data.erreur && (
            <div style={{ padding:'10px 14px', borderRadius:10, background:'rgba(255,45,85,0.07)', border:'1px solid rgba(255,45,85,0.22)', fontSize:12, color:'var(--red)' }}>
              ⚠️ Erreur : {data.erreur}
            </div>
          )}

          <button onClick={onClose} className="btn btn-ghost" style={{ justifyContent:'center', marginTop:4, fontSize:12 }}>
            Fermer
          </button>
        </div>
      </div>
    </div>
  )
}

/* ─────────────────────────────────────────────────────────────────────────────
   PAGE PRINCIPALE
───────────────────────────────────────────────────────────────────────────── */
export default function Alertes() {
  const [alertes, setAlertes]                 = useState([])
  const [total, setTotal]                     = useState(0)
  const [loading, setLoading]                 = useState(true)
  const [sel, setSel]                         = useState(null)
  const [search, setSearch]                   = useState('')
  const [sev, setSev]                         = useState('tous')
  const [statut, setStatut]                   = useState('tous')
  const [page, setPage]                       = useState(1)
  const [resolving, setResolving]             = useState(null)
  const [resolutionModal, setResolutionModal] = useState(null)
  const [masquerResolues, setMasquerResolues] = useState(true)
  const [triaging, setTriaging]               = useState(false)
  const [triageModal, setTriageModal]         = useState(null)
  const { ajouter } = useNotif()
  const { user } = useAuth()
  const peutResoudre = user?.role === 'admin' || user?.role === 'superviseur'
  const PER = 25

  const load = useCallback(async () => {
    try {
      const params = new URLSearchParams({ page, limit:PER, include_fp:'false' })
      if (sev !== 'tous') params.append('severite', sev)
      if (statut !== 'tous') params.append('statut', statut)
      if (search) params.append('search', search)
      const r = await api.get(`/alertes?${params}`)
      setAlertes(r.data.alertes || [])
      setTotal(r.data.total || 0)
    } catch {} finally { setLoading(false) }
  }, [page, sev, statut, search])

  useEffect(() => {
    load()
    const iv = setInterval(load, 20000)
    return () => clearInterval(iv)
  }, [load])
  useRealtimeSync(load, ['SYNC_COMPLETE', 'ALERTE_CRITIQUE', 'ALERTE_RESOLUE'])

  const resoudre = async (al) => {
    setResolving(al.id)
    try {
      const r = await api.post(`/alertes/${al.id}/resoudre-complet`)
      setResolutionModal({ alerte: al, result: r.data })
      load()
    } catch (e) {
      ajouter({ type:'critique', titre:'Erreur', message: e.response?.data?.erreur || e.message })
    } finally { setResolving(null) }
  }

  const ignorer = async (al) => {
    try {
      await api.post(`/alertes/${al.id}/action`, { action_id:'ignorer' })
      ajouter({ type:'info', titre:'Alerte ignorée', icon:'🔕' })
      load()
    } catch {}
  }

  const lancerTriage = async () => {
    if (triaging) return
    setTriaging(true)
    try {
      const r = await api.post('/alertes/triage')
      setTriageModal(r.data)
      load()
    } catch (e) {
      ajouter({ type:'critique', titre:'Erreur triage', message: e.response?.data?.erreur || e.message })
    } finally { setTriaging(false) }
  }

  const alertesAffichees = (masquerResolues && statut === 'tous')
    ? alertes.filter(a => a.statut !== 'resolue' && a.statut !== 'ignoree')
    : alertes

  const totalPages = Math.ceil(total / PER)

  /* ── Compteurs par sévérité ── */
  const counts = alertes.reduce((acc, a) => {
    const s = a.severite
    acc[s] = (acc[s] || 0) + 1
    return acc
  }, {})

  /* ── Skeleton ── */
  if (loading && page === 1) return (
    <div className="anim-fade-in" style={{ display:'flex', flexDirection:'column', gap:16 }}>
      <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between' }}>
        <div>
          <div className="skeleton skeleton-title" style={{ width:260, marginBottom:8 }}/>
          <div className="skeleton skeleton-text" style={{ width:190 }}/>
        </div>
      </div>
      <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fit,minmax(120px,1fr))', gap:8 }}>
        {[...Array(4)].map((_,i) => <div key={i} className="skeleton" style={{ height:66, borderRadius:12 }}/>)}
      </div>
      <div style={{ display:'flex', gap:8 }}>
        {[...Array(5)].map((_,i) => <div key={i} className="skeleton" style={{ width: i===0?'1fr':80, flex: i===0?1:undefined, height:36, borderRadius:8 }}/>)}
      </div>
      <div style={{ borderRadius:14, background:'var(--bg-surface)', border:'1px solid var(--border-dim)', overflow:'hidden' }}>
        {[...Array(8)].map((_,i) => (
          <div key={i} style={{
            display:'grid', gridTemplateColumns:'40px 1fr 110px 90px 100px', gap:10,
            padding:'12px 16px', borderBottom:'1px solid var(--border-dim)',
            borderLeft:`3px solid ${['rgba(255,45,85,0.3)','rgba(255,184,0,0.3)','rgba(0,229,255,0.3)','rgba(255,107,53,0.25)'][i%4]}`,
          }}>
            <div className="skeleton skeleton-circle" style={{ width:36, height:36 }}/>
            <div style={{ display:'flex', flexDirection:'column', gap:6 }}>
              <div className="skeleton skeleton-text" style={{ width:'78%' }}/>
              <div className="skeleton skeleton-text" style={{ width:'43%' }}/>
            </div>
            <div className="skeleton skeleton-text" style={{ alignSelf:'center', width:'85%' }}/>
            <div className="skeleton" style={{ alignSelf:'center', width:60, height:22, borderRadius:6 }}/>
            <div style={{ display:'flex', gap:5, alignSelf:'center' }}>
              <div className="skeleton" style={{ width:34, height:28, borderRadius:8 }}/>
              <div className="skeleton" style={{ width:34, height:28, borderRadius:8 }}/>
            </div>
          </div>
        ))}
      </div>
    </div>
  )

  return (
    <>
      <style>{ALERTES_STYLES}</style>
      <ResolutionModal data={resolutionModal} onClose={() => setResolutionModal(null)}/>
      <TriageModal data={triageModal} onClose={() => { setTriageModal(null); load() }}/>

      <div className="anim-fade-up" style={{ display:'flex', gap:16, alignItems:'flex-start' }}>

        {/* ── Left: list ── */}
        <div style={{ flex:1, minWidth:0, display:'flex', flexDirection:'column', gap:14 }}>

          {/* Header */}
          <div style={{ display:'flex', alignItems:'flex-start', justifyContent:'space-between', flexWrap:'wrap', gap:10 }}>
            <div>
              <div style={{ display:'flex', alignItems:'center', gap:10, marginBottom:5 }}>
                <h1 style={{ fontWeight:900, fontSize:22, color:'var(--text-primary)' }}>Alertes de sécurité</h1>
                {alertes.filter(a => a.statut !== 'resolue' && a.statut !== 'ignoree').length > 0 && (
                  <div style={{
                    padding:'2px 9px', borderRadius:6,
                    background:'rgba(255,45,85,0.12)', border:'1px solid rgba(255,45,85,0.3)',
                    fontSize:11, fontWeight:800, fontFamily:'Fira Code', color:'var(--red)',
                  }}>
                    {alertes.filter(a => a.statut !== 'resolue' && a.statut !== 'ignoree').length} EN COURS
                  </div>
                )}
              </div>
              <p style={{ fontSize:11, fontFamily:'Fira Code', color:'var(--text-muted)', letterSpacing:'0.04em' }}>
                {total} alertes · Enrichies par IA · Active Response Wazuh
              </p>
            </div>
            <div style={{ display:'flex', gap:8 }}>
              {peutResoudre && (
                <button
                  onClick={lancerTriage}
                  disabled={triaging}
                  style={{
                    padding:'6px 14px', fontSize:12, borderRadius:9, cursor: triaging ? 'not-allowed' : 'pointer',
                    fontFamily:'Outfit', fontWeight:700, display:'flex', alignItems:'center', gap:6,
                    background: triaging ? 'rgba(255,184,0,0.07)' : 'rgba(255,184,0,0.12)',
                    color: triaging ? 'rgba(255,184,0,0.5)' : '#FFB800',
                    border:`1px solid ${triaging ? 'rgba(255,184,0,0.15)' : 'rgba(255,184,0,0.35)'}`,
                    transition:'all 0.15s',
                    opacity: triaging ? 0.7 : 1,
                  }}
                >
                  <span style={triaging ? { display:'inline-block', animation:'spin 1s linear infinite' } : {}}>{triaging ? '⏳' : '🧹'}</span>
                  {triaging ? 'Triage…' : 'Triage IA'}
                </button>
              )}
              <button onClick={load} className="btn btn-ghost" style={{ fontSize:12, padding:'6px 12px' }}>↻ Actualiser</button>
            </div>
          </div>

          {/* ── Severity stat cards ── */}
          <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fit, minmax(110px, 1fr))', gap:8 }}>
            {Object.entries(SEV_CFG).map(([key, cfg], i) => {
              const count = counts[key] || 0
              const isActive = sev === key
              return (
                <button key={key} onClick={() => { setSev(isActive ? 'tous' : key); setPage(1) }}
                  className="sev-tab"
                  style={{
                    padding:'12px 14px', borderRadius:12, cursor:'pointer', textAlign:'left',
                    background: isActive ? cfg.bg : 'var(--bg-surface)',
                    border: `1px solid ${isActive ? cfg.border : 'var(--border-dim)'}`,
                    boxShadow: isActive ? `0 0 18px ${cfg.color}18` : 'none',
                    transition: 'all 0.18s',
                    animation:`statCount 0.4s ease both`, animationDelay:`${i * 0.06}s`,
                  }}>
                  <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:5 }}>
                    <span style={{ fontSize:12 }}>{cfg.icon}</span>
                    {isActive && <div style={{ width:6, height:6, borderRadius:'50%', background:cfg.color, boxShadow:`0 0 6px ${cfg.color}` }}/>}
                  </div>
                  <div style={{ fontFamily:'Fira Code', fontWeight:900, fontSize:20, color: isActive ? cfg.color : 'var(--text-primary)', lineHeight:1 }}>{count}</div>
                  <div style={{ fontSize:9, fontFamily:'Fira Code', color: isActive ? cfg.color : 'var(--text-muted)', textTransform:'uppercase', letterSpacing:'0.08em', marginTop:4 }}>{cfg.label}</div>
                </button>
              )
            })}
          </div>

          {/* ── Filters ── */}
          <div style={{ display:'flex', gap:8, alignItems:'center', flexWrap:'wrap' }}>
            <div style={{ position:'relative', flex:1, minWidth:180 }}>
              <span style={{ position:'absolute', left:11, top:'50%', transform:'translateY(-50%)', color:'var(--text-muted)', fontSize:13, pointerEvents:'none' }}>🔍</span>
              <input
                value={search} onChange={e => { setSearch(e.target.value); setPage(1) }}
                placeholder="Rechercher une alerte…"
                className="input-field"
                style={{ width:'100%', padding:'8px 12px 8px 33px', fontSize:12 }}
              />
            </div>
            <select value={statut} onChange={e => { setStatut(e.target.value); setPage(1) }}
              className="input-field" style={{ padding:'8px 10px', fontSize:12, cursor:'pointer' }}>
              {STATUTS.map(s => <option key={s} value={s}>{s === 'tous' ? 'Tous statuts' : s.replace('_', ' ')}</option>)}
            </select>
            <button
              onClick={() => setMasquerResolues(v => !v)}
              style={{
                padding:'7px 12px', fontSize:11, borderRadius:9, cursor:'pointer', fontFamily:'Outfit', fontWeight:600,
                background: masquerResolues ? 'var(--bg-raised)' : 'rgba(0,229,255,0.12)',
                color: masquerResolues ? 'var(--text-muted)' : 'var(--cyan)',
                border: `1px solid ${masquerResolues ? 'var(--border-dim)' : 'rgba(0,229,255,0.3)'}`,
                whiteSpace:'nowrap', transition:'all 0.15s',
              }}>
              {masquerResolues ? '🙈 Résolues masquées' : '👁 Toutes affichées'}
            </button>
          </div>

          {/* ── Alert table ── */}
          <div style={{ borderRadius:14, background:'var(--bg-surface)', border:'1px solid var(--border-dim)', overflow:'hidden' }}>

            {/* Header row */}
            <div style={{
              display:'grid', gridTemplateColumns:'3px 40px 1fr 130px 90px 110px', gap:10,
              padding:'9px 16px',
              borderBottom:'1px solid var(--border-dim)',
              fontSize:9, fontFamily:'Fira Code', color:'var(--text-muted)', textTransform:'uppercase', letterSpacing:'0.1em',
              minWidth:500,
            }}>
              <span/><span/><span>Alerte</span><span>Machine</span><span>Niveau</span><span>Action</span>
            </div>

            {alertesAffichees.length === 0 ? (
              <div style={{ padding:'60px 0', textAlign:'center', color:'var(--text-muted)', fontSize:13 }}>
                {masquerResolues && statut === 'tous' ? '✅ Aucune alerte active' : 'Aucune alerte'}
              </div>
            ) : alertesAffichees.map((a, i) => {
              const cfg      = SEV_CFG[a.severite] || SEV_CFG.moyenne
              const isSel    = sel?.id === a.id
              const resolue  = a.statut === 'resolue' || a.statut === 'ignoree'

              return (
                <div
                  key={a.id}
                  onClick={() => setSel(isSel ? null : a)}
                  className="alert-row"
                  style={{
                    display:'grid', gridTemplateColumns:'3px 40px 1fr 130px 90px 110px', gap:10,
                    padding:'12px 16px',
                    borderBottom: i < alertesAffichees.length - 1 ? '1px solid var(--border-dim)' : 'none',
                    cursor:'pointer',
                    background: isSel ? `${cfg.color}06` : '',
                    opacity: resolue ? 0.55 : 1,
                    animation:`rowSlide 0.28s ease both`,
                    animationDelay:`${i * 0.03}s`,
                    minWidth: 500,
                  }}>

                  {/* Severity strip */}
                  <div style={{ borderRadius:4, background: resolue ? 'rgba(0,255,148,0.3)' : cfg.color, opacity: isSel ? 1 : 0.5, alignSelf:'stretch' }}/>

                  {/* Score */}
                  <div style={{ display:'flex', alignItems:'center' }}>
                    <ScoreRing score={parseInt(a.score_risque) || 0} size={36}/>
                  </div>

                  {/* Content */}
                  <div style={{ minWidth:0 }}>
                    <div style={{
                      fontSize:13, fontWeight:600, color:'var(--text-primary)',
                      overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap',
                      textDecoration: resolue ? 'line-through' : 'none',
                      marginBottom:3,
                    }}>
                      {a.message_humain || a.rule_description}
                    </div>
                    <div style={{ fontSize:10, fontFamily:'Fira Code', color:'var(--text-muted)', display:'flex', gap:8, alignItems:'center' }}>
                      <span>{tempsRelatif(a.timestamp)}</span>
                      {a.src_ip && <span style={{ color:'var(--red)', fontWeight:600 }}>{a.src_ip}</span>}
                      {resolue && <span style={{ color:'var(--green)' }}>· {a.statut === 'resolue' ? 'Résolu' : 'Ignoré'}</span>}
                    </div>
                  </div>

                  {/* Machine */}
                  <div style={{
                    alignSelf:'center', fontSize:11, fontFamily:'Fira Code',
                    color:'var(--text-secondary)', overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap',
                  }}>
                    {a.agent_nom_humain || a.agent_name}
                  </div>

                  {/* Level badge */}
                  <div style={{ alignSelf:'center' }}>
                    <LevelBadge level={a.rule_level} badge={a.niveau_badge}/>
                  </div>

                  {/* Actions */}
                  <div style={{ alignSelf:'center', display:'flex', gap:5 }} onClick={e => e.stopPropagation()}>
                    <button
                      onClick={() => peutResoudre && !resolue && resoudre(a)}
                      disabled={!peutResoudre || resolving === a.id || resolue}
                      title={!peutResoudre ? 'Droits insuffisants — rôle superviseur requis' : resolue ? 'Déjà traité' : 'Résoudre via Wazuh'}
                      style={{
                        padding:'5px 8px', borderRadius:8, fontSize:11, border:'none', cursor: (peutResoudre && !resolue) ? 'pointer' : 'not-allowed',
                        background: resolue ? 'rgba(0,255,148,0.08)' : peutResoudre ? 'rgba(0,229,255,0.1)' : 'rgba(255,255,255,0.04)',
                        color: resolue ? 'var(--green)' : peutResoudre ? 'var(--cyan)' : 'var(--text-muted)',
                        border:`1px solid ${resolue ? 'rgba(0,255,148,0.25)' : peutResoudre ? 'rgba(0,229,255,0.3)' : 'var(--border-dim)'}`,
                        opacity: (!peutResoudre && !resolue) || resolving === a.id ? 0.4 : 1,
                        transition:'all 0.15s',
                      }}
                      onMouseEnter={e => peutResoudre && !resolue && (e.currentTarget.style.background = 'rgba(0,229,255,0.18)')}
                      onMouseLeave={e => peutResoudre && !resolue && (e.currentTarget.style.background = 'rgba(0,229,255,0.1)')}
                    >
                      {resolving === a.id ? '⏳' : resolue ? '✅' : '🤖'}
                    </button>
                    <button
                      onClick={() => ignorer(a)}
                      title="Marquer faux positif"
                      style={{
                        padding:'5px 8px', borderRadius:8, fontSize:11, cursor:'pointer', border:'none',
                        background:'rgba(255,255,255,0.04)', color:'var(--text-muted)',
                        border:'1px solid var(--border-dim)', transition:'all 0.15s',
                      }}
                      onMouseEnter={e => { e.currentTarget.style.background = 'rgba(255,45,85,0.08)'; e.currentTarget.style.color = 'var(--red)' }}
                      onMouseLeave={e => { e.currentTarget.style.background = 'rgba(255,255,255,0.04)'; e.currentTarget.style.color = 'var(--text-muted)' }}
                    >🔕</button>
                  </div>
                </div>
              )
            })}

            {/* Pagination */}
            {totalPages > 1 && (
              <div style={{
                display:'flex', justifyContent:'space-between', alignItems:'center',
                padding:'11px 16px', borderTop:'1px solid var(--border-dim)',
              }}>
                <span style={{ fontSize:11, color:'var(--text-muted)', fontFamily:'Fira Code' }}>
                  Page {page}/{totalPages} · {total} alertes
                </span>
                <div style={{ display:'flex', gap:5 }}>
                  <button onClick={() => setPage(p => Math.max(1, p-1))} disabled={page===1} className="btn btn-ghost" style={{ padding:'4px 9px', fontSize:12 }}>‹</button>
                  <button onClick={() => setPage(p => Math.min(totalPages, p+1))} disabled={page===totalPages} className="btn btn-ghost" style={{ padding:'4px 9px', fontSize:12 }}>›</button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* ── Side panel ── */}
        {sel && (() => {
          const cfg = SEV_CFG[sel.severite] || SEV_CFG.moyenne
          const score = parseInt(sel.score_risque) || 0

          return (
            <div className="panel-fixed" style={{ width:288, flexShrink:0 }}>
              <div style={{
                borderRadius:14, background:'var(--bg-surface)',
                border:`1px solid ${cfg.color}30`,
                boxShadow:`0 0 36px ${cfg.color}08, 0 8px 24px rgba(0,0,0,0.3)`,
                overflow:'hidden',
                animation:'panelIn 0.25s cubic-bezier(0.16,1,0.3,1) both',
              }}>

                {/* Panel header */}
                <div style={{
                  padding:'14px 16px',
                  background:`linear-gradient(135deg, ${cfg.color}14, ${cfg.color}06)`,
                  borderBottom:`1px solid ${cfg.color}22`,
                  display:'flex', alignItems:'center', justifyContent:'space-between',
                }}>
                  <div>
                    <div style={{ fontSize:11, fontWeight:800, color:cfg.color, letterSpacing:'0.05em', textTransform:'uppercase' }}>
                      {cfg.icon} {cfg.label}
                    </div>
                    <div style={{ fontFamily:'Fira Code', fontSize:9, color:'var(--text-muted)', marginTop:2, letterSpacing:'0.07em' }}>
                      #{sel.id} · DÉTAIL ALERTE
                    </div>
                  </div>
                  <button onClick={() => setSel(null)} style={{
                    background:'rgba(255,255,255,0.05)', border:'1px solid rgba(255,255,255,0.08)',
                    cursor:'pointer', color:'var(--text-muted)', fontSize:13,
                    width:26, height:26, borderRadius:7,
                    display:'flex', alignItems:'center', justifyContent:'center', transition:'all 0.15s',
                  }}
                  onMouseEnter={e => { e.currentTarget.style.background = 'rgba(255,255,255,0.1)'; e.currentTarget.style.color = 'var(--text-primary)' }}
                  onMouseLeave={e => { e.currentTarget.style.background = 'rgba(255,255,255,0.05)'; e.currentTarget.style.color = 'var(--text-muted)' }}
                  >✕</button>
                </div>

                <div style={{ padding:'14px 15px', display:'flex', flexDirection:'column', gap:11 }}>

                  {/* Message */}
                  <div style={{
                    padding:'10px 12px', borderRadius:10,
                    background:'var(--bg-raised)', border:'1px solid var(--border-mid)',
                    fontSize:12, color:'var(--text-primary)', lineHeight:1.55, fontWeight:500,
                  }}>
                    {sel.message_humain}
                  </div>

                  {/* Score ring centered */}
                  <div style={{ display:'flex', justifyContent:'center', padding:'4px 0' }}>
                    <ScoreRing score={score} size={64}/>
                  </div>

                  {/* Data grid */}
                  <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:7 }}>
                    <PanelField label="Machine" value={sel.agent_nom_humain || sel.agent_name}/>
                    {sel.src_ip && <PanelField label="IP Source" value={sel.src_ip} red/>}
                    <PanelField label="Temps"  value={tempsRelatif(sel.timestamp)}/>
                    <div style={{ alignSelf:'stretch', display:'flex', alignItems:'center', justifyContent:'center' }}>
                      <LevelBadge level={sel.rule_level} badge={sel.niveau_badge}/>
                    </div>
                  </div>

                  {/* Recommandation */}
                  {sel.recommandation && (
                    <div style={{
                      padding:'9px 11px', borderRadius:9,
                      background:'rgba(179,110,255,0.07)', border:'1px solid rgba(179,110,255,0.2)',
                      fontSize:11, color:'var(--violet)', lineHeight:1.5,
                    }}>
                      💡 {sel.recommandation}
                    </div>
                  )}

                  {/* Resolve button */}
                  <button
                    onClick={() => peutResoudre && sel.statut !== 'resolue' && resoudre(sel)}
                    disabled={!peutResoudre || resolving === sel.id || sel.statut === 'resolue'}
                    title={!peutResoudre ? 'Droits insuffisants — rôle superviseur requis' : ''}
                    style={{
                      width:'100%', padding:'12px', borderRadius:10,
                      fontWeight:800, fontSize:12, border:'none',
                      cursor: (peutResoudre && sel.statut !== 'resolue') ? 'pointer' : 'not-allowed',
                      display:'flex', alignItems:'center', justifyContent:'center', gap:7,
                      transition:'all 0.2s', letterSpacing:'0.04em',
                      background: sel.statut === 'resolue'
                        ? 'rgba(0,255,148,0.08)'
                        : !peutResoudre
                          ? 'rgba(255,255,255,0.04)'
                          : resolving === sel.id ? 'rgba(0,229,255,0.15)' : 'var(--cyan)',
                      color: sel.statut === 'resolue' ? 'var(--green)' : peutResoudre ? 'var(--bg-void)' : 'var(--text-muted)',
                      boxShadow: (peutResoudre && sel.statut !== 'resolue' && resolving !== sel.id) ? '0 0 20px rgba(0,229,255,0.3)' : 'none',
                      opacity: (!peutResoudre || resolving === sel.id) && sel.statut !== 'resolue' ? 0.5 : 1,
                    }}>
                    {sel.statut === 'resolue'
                      ? '✅ Déjà résolue'
                      : resolving === sel.id
                        ? <><div className="anim-spin" style={{ width:13,height:13,borderRadius:'50%',border:'2px solid rgba(0,0,0,0.2)',borderTopColor:'var(--bg-void)',flexShrink:0 }}/> Résolution…</>
                        : !peutResoudre ? '🔒 Droits insuffisants' : '🤖 RÉSOUDRE VIA WAZUH'}
                  </button>

                  <button
                    onClick={() => ignorer(sel)}
                    className="btn btn-ghost"
                    style={{ justifyContent:'center', fontSize:11, padding:'8px' }}
                  >
                    🔕 Marquer faux positif
                  </button>
                </div>
              </div>
            </div>
          )
        })()}
      </div>
    </>
  )
}

function PanelField({ label, value, red }) {
  return (
    <div style={{
      padding:'8px 10px', borderRadius:8,
      background:'rgba(0,229,255,0.02)', border:'1px solid var(--border-dim)',
    }}>
      <div style={{ fontSize:9, fontFamily:'Fira Code', color:'var(--text-muted)', letterSpacing:'0.1em', textTransform:'uppercase', marginBottom:4 }}>{label}</div>
      <div style={{
        fontSize:11, fontWeight:700, fontFamily:'Fira Code',
        color: red ? 'var(--red)' : 'var(--text-primary)',
        overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap',
      }}>{value || '—'}</div>
    </div>
  )
}
