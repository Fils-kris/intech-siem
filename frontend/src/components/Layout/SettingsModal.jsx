/**
 * SettingsModal — INTECH SIEM v3
 * Modale de paramètres complète et entièrement fonctionnelle.
 */
import { useState, useEffect, useCallback, useRef } from 'react'
import { createPortal } from 'react-dom'
import api from '../../services/api'
import { useAuth } from '../../context/AuthContext'

const MODAL_STYLES = `
  @keyframes modalBg { from{opacity:0} to{opacity:1} }
  @keyframes modalSlide { from{opacity:0;transform:translateY(22px) scale(0.97)} to{opacity:1;transform:translateY(0) scale(1)} }
  @keyframes tabIn { from{opacity:0;transform:translateX(-6px)} to{opacity:1;transform:translateX(0)} }
  @keyframes spin { to{transform:rotate(360deg)} }
  @keyframes pulseGreen { 0%,100%{box-shadow:0 0 0 0 rgba(0,255,148,0.5)} 50%{box-shadow:0 0 0 6px rgba(0,255,148,0)} }
  .sett-tab-btn { transition:all 0.13s ease; }
  .sett-tab-btn:hover { background:rgba(255,255,255,0.06) !important; }
  .sett-input { transition:border-color 0.12s ease,box-shadow 0.12s ease; }
  .sett-input:focus { outline:none; border-color:#00E5FF !important; box-shadow:0 0 0 2px rgba(0,229,255,0.18); }
  .sett-btn { transition:all 0.12s ease; }
  .sett-btn:hover:not(:disabled) { filter:brightness(1.1); transform:translateY(-1px); }
  .sett-btn:active:not(:disabled) { transform:translateY(0); }
  .user-row { transition:background 0.1s ease; }
  .user-row:hover { background:rgba(255,255,255,0.04) !important; }
`

const TABS = [
  { key:'connexion',  icon:'🔌', label:'Connexions'     },
  { key:'sync',       icon:'🔄', label:'Synchronisation' },
  { key:'users',      icon:'👥', label:'Utilisateurs'    },
  { key:'db',         icon:'🗄️', label:'Base de données' },
  { key:'system',     icon:'ℹ️', label:'Système'         },
  { key:'analyse',    icon:'🎯', label:'Analyse SOC'     },
]

const ROLES = { admin:'Admin', superviseur:'Superviseur', analyste:'Analyste' }
const ROLE_COLOR = { admin:'#FF2D55', superviseur:'#FFB800', analyste:'#00E5FF' }

// ── Input field ──────────────────────────────────────────────────────────────
function Field({ label, value, onChange, type='text', placeholder='', half, disabled, helper }) {
  return (
    <div style={{ flex: half ? '0 0 calc(50% - 6px)' : '1 1 100%', display:'flex', flexDirection:'column', gap:5 }}>
      <label style={{ fontSize:11, fontWeight:700, color:'var(--text-secondary)', letterSpacing:'0.05em', fontFamily:'Fira Code', textTransform:'uppercase' }}>
        {label}
      </label>
      <input
        className="sett-input"
        type={type}
        value={value}
        onChange={e => onChange(e.target.value)}
        placeholder={placeholder}
        disabled={disabled}
        style={{
          background:'var(--bg-deep)', border:'1px solid var(--border-dim)',
          borderRadius:8, padding:'9px 12px', fontSize:13, fontFamily:'Outfit',
          color:'var(--text-primary)', width:'100%', boxSizing:'border-box',
          opacity: disabled ? 0.5 : 1, cursor: disabled ? 'not-allowed' : 'text',
        }}
      />
      {helper && <p style={{ fontSize:11, color:'var(--text-muted)', fontFamily:'Fira Code', margin:0 }}>{helper}</p>}
    </div>
  )
}

// ── Spinner ──────────────────────────────────────────────────────────────────
function Spin() {
  return <span style={{ width:14, height:14, border:'2px solid rgba(255,255,255,0.2)', borderTopColor:'#00E5FF', borderRadius:'50%', display:'inline-block', animation:'spin 0.7s linear infinite' }}/>
}

// ── Status badge ─────────────────────────────────────────────────────────────
function StatusBadge({ ok, label }) {
  const c = ok === null ? '#8B9DC3' : ok ? '#00FF94' : '#FF2D55'
  return (
    <span style={{ display:'inline-flex', alignItems:'center', gap:5, fontSize:11, fontFamily:'Fira Code', color:c, background:`${c}18`, border:`1px solid ${c}40`, borderRadius:6, padding:'3px 8px' }}>
      <span style={{ width:6, height:6, borderRadius:'50%', background:c, display:'inline-block', ...(ok ? { animation:'pulseGreen 1.5s ease infinite' } : {}) }}/>
      {label}
    </span>
  )
}

// ── Section title ─────────────────────────────────────────────────────────────
function SectionTitle({ title, desc }) {
  return (
    <div style={{ marginBottom:16 }}>
      <h3 style={{ fontSize:14, fontWeight:800, color:'var(--text-primary)', margin:0, fontFamily:'Outfit' }}>{title}</h3>
      {desc && <p style={{ fontSize:11, color:'var(--text-muted)', margin:'3px 0 0', fontFamily:'Fira Code' }}>{desc}</p>}
    </div>
  )
}

// ── Save button ───────────────────────────────────────────────────────────────
function SaveBtn({ loading, saved, onClick, label='Enregistrer' }) {
  return (
    <button
      className="sett-btn"
      onClick={onClick}
      disabled={loading}
      style={{
        padding:'9px 22px', borderRadius:10, fontSize:13, fontFamily:'Outfit', fontWeight:700,
        cursor:loading?'not-allowed':'pointer',
        background: saved ? 'rgba(0,255,148,0.18)' : 'rgba(0,229,255,0.15)',
        color: saved ? '#00FF94' : '#00E5FF',
        border: `1px solid ${saved ? '#00FF9440' : '#00E5FF40'}`,
        display:'flex', alignItems:'center', gap:7,
      }}
    >
      {loading ? <Spin/> : saved ? '✅' : '💾'} {saved ? 'Enregistré' : label}
    </button>
  )
}

// ═══════════════════════════════════════════════════════════════════════════════
//  TAB: CONNEXIONS
// ═══════════════════════════════════════════════════════════════════════════════
function TabConnexion({ cfg, onChange, onSave, saving, saved }) {
  const [testing, setTesting] = useState({})
  const [testRes, setTestRes] = useState({})

  const test = async (service) => {
    setTesting(p => ({ ...p, [service]:true }))
    try {
      const r = await api.post(`/settings/test/${service}`)
      setTestRes(p => ({ ...p, [service]:r.data }))
    } catch (e) {
      setTestRes(p => ({ ...p, [service]:{ connecte:false, erreur: e.response?.data?.erreur || e.message } }))
    }
    setTesting(p => ({ ...p, [service]:false }))
  }

  const w = cfg.wazuh || {}
  const a = cfg.ai    || {}
  const p = cfg.pfsense || {}

  return (
    <div style={{ display:'flex', flexDirection:'column', gap:28 }}>
      {/* Wazuh */}
      <div style={{ background:'var(--bg-surface)', border:'1px solid var(--border-dim)', borderRadius:12, padding:20 }}>
        <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:16 }}>
          <SectionTitle title="Wazuh Manager" desc="Connexion à l'API Wazuh v4.x"/>
          <div style={{ display:'flex', alignItems:'center', gap:8 }}>
            {testRes.wazuh && <StatusBadge ok={testRes.wazuh.connecte} label={testRes.wazuh.connecte ? `v${testRes.wazuh.version||'?'}` : (testRes.wazuh.erreur||'Hors ligne')}/>}
            <button className="sett-btn" onClick={() => test('wazuh')} disabled={testing.wazuh}
              style={{ padding:'7px 14px', borderRadius:8, fontSize:12, fontFamily:'Fira Code', border:'1px solid var(--border-dim)', background:'var(--bg-deep)', color:'var(--text-secondary)', cursor:'pointer', display:'flex', alignItems:'center', gap:5 }}>
              {testing.wazuh ? <Spin/> : '🧪'} Tester
            </button>
          </div>
        </div>
        <div style={{ display:'flex', flexWrap:'wrap', gap:12 }}>
          <Field label="Hôte" value={w.host||''} onChange={v => onChange('wazuh','host',v)} placeholder="192.168.10.40" half/>
          <Field label="Port" value={w.port||''} onChange={v => onChange('wazuh','port',v)} placeholder="55000" half/>
          <Field label="Utilisateur" value={w.user||''} onChange={v => onChange('wazuh','user',v)} placeholder="wazuh" half/>
          <Field label="Mot de passe" value={w.password||''} onChange={v => onChange('wazuh','password',v)} type="password" placeholder="••••••••" half/>
          <Field label="URL alertes OpenSearch" value={w.alerts_url||''} onChange={v => onChange('wazuh','alerts_url',v)} placeholder="http://192.168.10.40:9200/wazuh-alerts*"/>
          <div style={{ display:'flex', alignItems:'center', gap:10, flex:'0 0 100%' }}>
            <input type="checkbox" id="ssl" checked={w.verify_ssl==='true'} onChange={e => onChange('wazuh','verify_ssl',String(e.target.checked))}
              style={{ width:15, height:15, accentColor:'#00E5FF' }}/>
            <label htmlFor="ssl" style={{ fontSize:12, color:'var(--text-secondary)', fontFamily:'Fira Code', cursor:'pointer' }}>Vérifier le certificat SSL</label>
          </div>
        </div>
      </div>

      {/* AI Engine */}
      <div style={{ background:'var(--bg-surface)', border:'1px solid var(--border-dim)', borderRadius:12, padding:20 }}>
        <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:16 }}>
          <SectionTitle title="Moteur IA" desc="API Python FastAPI — analyse ML des alertes"/>
          <div style={{ display:'flex', alignItems:'center', gap:8 }}>
            {testRes.ai && <StatusBadge ok={testRes.ai.connecte} label={testRes.ai.connecte ? `ML ${testRes.ai.ml_ready?'PRÊT':'non chargé'}` : (testRes.ai.erreur||'Hors ligne')}/>}
            <button className="sett-btn" onClick={() => test('ai')} disabled={testing.ai}
              style={{ padding:'7px 14px', borderRadius:8, fontSize:12, fontFamily:'Fira Code', border:'1px solid var(--border-dim)', background:'var(--bg-deep)', color:'var(--text-secondary)', cursor:'pointer', display:'flex', alignItems:'center', gap:5 }}>
              {testing.ai ? <Spin/> : '🧪'} Tester
            </button>
          </div>
        </div>
        <div style={{ display:'flex', flexWrap:'wrap', gap:12 }}>
          <Field label="URL du service" value={a.url||''} onChange={v => onChange('ai','url',v)} placeholder="http://localhost:8000"/>
          <Field label="Clé API" value={a.api_key||''} onChange={v => onChange('ai','api_key',v)} type="password" placeholder="••••••••" helper="Laisser vide pour ne pas modifier"/>
        </div>
      </div>

      {/* pfSense */}
      <div style={{ background:'var(--bg-surface)', border:`1px solid ${testRes.pfsense?.connecte ? 'rgba(0,255,148,0.25)' : 'var(--border-dim)'}`, borderRadius:12, padding:20 }}>
        <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:16 }}>
          <SectionTitle title="pfSense / Pare-feu" desc="Blocages IP périmètriques via XML-RPC (table SIEM_BLOCKED)"/>
          <div style={{ display:'flex', alignItems:'center', gap:8 }}>
            {testRes.pfsense && (
              <StatusBadge
                ok={testRes.pfsense.connecte}
                label={testRes.pfsense.connecte
                  ? (testRes.pfsense.version || 'Connecté')
                  : (testRes.pfsense.erreur || 'Hors ligne')}
              />
            )}
            <button className="sett-btn" onClick={() => test('pfsense')} disabled={testing.pfsense}
              style={{ padding:'7px 14px', borderRadius:8, fontSize:12, fontFamily:'Fira Code', border:'1px solid var(--border-dim)', background:'var(--bg-deep)', color:'var(--text-secondary)', cursor:'pointer', display:'flex', alignItems:'center', gap:5 }}>
              {testing.pfsense ? <Spin/> : '🧪'} Tester
            </button>
          </div>
        </div>
        <div style={{ display:'flex', flexWrap:'wrap', gap:12 }}>
          <Field label="Hôte" value={p.host||''} onChange={v => onChange('pfsense','host',v)} placeholder="192.168.10.1" half/>
          <Field label="Utilisateur" value={p.user||''} onChange={v => onChange('pfsense','user',v)} placeholder="admin" half/>
          <Field label="Mot de passe" value={p.password||''} onChange={v => onChange('pfsense','password',v)} type="password" placeholder="••••••••"/>
        </div>
        {testRes.pfsense?.connecte && (
          <div style={{ marginTop:12, padding:'9px 13px', borderRadius:9, background:'rgba(0,255,148,0.07)', border:'1px solid rgba(0,255,148,0.22)', fontSize:11, color:'var(--green)', fontFamily:'Fira Code', lineHeight:1.6 }}>
            ✅ pfSense authentifié — blocages périmètriques activés via pfctl table SIEM_BLOCKED<br/>
            <span style={{ opacity:0.7 }}>Lors d'un "Bloquer IP source" sur un agent, l'IP sera aussi bloquée au niveau du pare-feu.</span>
          </div>
        )}
      </div>

      {onSave
        ? <div style={{ display:'flex', justifyContent:'flex-end' }}><SaveBtn loading={saving} saved={saved} onClick={onSave}/></div>
        : <p style={{ fontSize:11, color:'#FF2D55', fontFamily:'Fira Code', textAlign:'right', margin:0 }}>🔒 Lecture seule — droits administrateur requis pour modifier</p>
      }
    </div>
  )
}

// ═══════════════════════════════════════════════════════════════════════════════
//  TAB: SYNCHRONISATION
// ═══════════════════════════════════════════════════════════════════════════════
function TabSync({ cfg, onChange, onSave, saving, saved, isAdmin }) {
  const [syncing, setSyncing] = useState(false)
  const [syncMsg, setSyncMsg] = useState('')

  const forcerSync = async () => {
    setSyncing(true); setSyncMsg('')
    try {
      const r = await api.post('/settings/sync')
      setSyncMsg(r.data.message || 'Synchronisation terminée')
    } catch (e) {
      setSyncMsg('Erreur: ' + (e.response?.data?.erreur || e.message))
    }
    setSyncing(false)
  }

  const s = cfg.sync || {}
  const j = cfg.jwt  || {}

  return (
    <div style={{ display:'flex', flexDirection:'column', gap:24 }}>
      {/* Sync Wazuh */}
      <div style={{ background:'var(--bg-surface)', border:'1px solid var(--border-dim)', borderRadius:12, padding:20 }}>
        <SectionTitle title="Synchronisation Wazuh" desc="Fréquence de récupération des alertes depuis Wazuh"/>
        <div style={{ display:'flex', flexWrap:'wrap', gap:12 }}>
          <Field
            label="Intervalle (secondes)"
            value={s.interval||'30'}
            onChange={v => onChange('sync','interval',v)}
            type="number"
            placeholder="30"
            half
            helper="Valeur recommandée : 30–120s. Redémarrage recommandé."
          />
          <Field
            label="Fenêtre déduplication (heures)"
            value={s.resolution_window||'4'}
            onChange={v => onChange('sync','resolution_window',v)}
            type="number"
            placeholder="4"
            half
            helper="Durée pendant laquelle une alerte résolue ne réapparaît pas."
          />
        </div>

        {/* Range slider intervalle */}
        <div style={{ marginTop:14 }}>
          <label style={{ fontSize:11, color:'var(--text-muted)', fontFamily:'Fira Code', display:'block', marginBottom:6 }}>
            Intervalle: {s.interval||30}s
          </label>
          <input type="range" min="10" max="300" step="5" value={s.interval||30}
            onChange={e => onChange('sync','interval',e.target.value)}
            style={{ width:'100%', accentColor:'#00E5FF' }}/>
          <div style={{ display:'flex', justifyContent:'space-between', fontSize:10, color:'var(--text-muted)', fontFamily:'Fira Code', marginTop:2 }}>
            <span>10s (temps réel)</span><span>150s</span><span>300s (économique)</span>
          </div>
        </div>

        <div style={{ marginTop:16, display:'flex', alignItems:'center', gap:12 }}>
          <button className="sett-btn" onClick={forcerSync} disabled={syncing}
            style={{ padding:'9px 18px', borderRadius:10, fontSize:13, fontFamily:'Outfit', fontWeight:700, border:'1px solid rgba(0,229,255,0.3)', background:'rgba(0,229,255,0.1)', color:'#00E5FF', cursor:syncing?'not-allowed':'pointer', display:'flex', alignItems:'center', gap:7 }}>
            {syncing ? <Spin/> : '🔄'} Synchroniser maintenant
          </button>
          {syncMsg && <span style={{ fontSize:12, color: syncMsg.startsWith('Erreur') ? '#FF2D55' : '#00FF94', fontFamily:'Fira Code' }}>{syncMsg}</span>}
        </div>
      </div>

      {/* JWT */}
      <div style={{ background:'var(--bg-surface)', border:'1px solid var(--border-dim)', borderRadius:12, padding:20 }}>
        <SectionTitle title="Sécurité session" desc="Durée de validité des tokens JWT"/>
        <Field
          label="Expiration JWT"
          value={j.expires_in||'8h'}
          onChange={v => onChange('jwt','expires_in',v)}
          placeholder="8h"
          helper="Exemples: 4h, 8h, 24h, 7d — Redémarrage requis pour appliquer."
        />
      </div>

      {isAdmin && (
        <div style={{ display:'flex', justifyContent:'flex-end' }}>
          <SaveBtn loading={saving} saved={saved} onClick={onSave}/>
        </div>
      )}
    </div>
  )
}

// ═══════════════════════════════════════════════════════════════════════════════
//  TAB: UTILISATEURS
// ═══════════════════════════════════════════════════════════════════════════════
const ROLE_PERMS = {
  analyste:    { color:'#00E5FF', desc:'Lecture seule', perms:['Voir alertes & agents','Créer incidents','Analyser (scan)'] },
  superviseur: { color:'#FFB800', desc:'Opérationnel',  perms:['+ Résoudre alertes','+ Modifier incidents','+ Triage IA','+ Actions modérées (surveiller, purger…)'] },
  admin:       { color:'#FF2D55', desc:'Contrôle total',perms:['+ Config système','+ Gestion utilisateurs','+ Actions destructives (isoler, geler, bloquer IP)','+ Journal d\'audit'] },
}

function TabUsers({ isAdmin }) {
  const [users, setUsers]     = useState([])
  const [loading, setLoading] = useState(true)
  const [form, setForm]       = useState(null)
  const [saving, setSaving]   = useState(false)
  const [err, setErr]         = useState('')
  const [ok, setOk]           = useState('')

  const load = useCallback(async () => {
    try { const r = await api.get('/settings/users'); setUsers(r.data) }
    catch {} finally { setLoading(false) }
  }, [])

  useEffect(() => { if (isAdmin) load() }, [load, isAdmin])

  if (!isAdmin) return (
    <div style={{ textAlign:'center', padding:40, color:'var(--text-muted)', fontSize:13 }}>
      🔒 Accès réservé aux administrateurs
    </div>
  )

  const save = async () => {
    setSaving(true); setErr(''); setOk('')
    try {
      if (form.id) await api.put(`/settings/users/${form.id}`, form)
      else         await api.post('/settings/users', form)
      setOk(form.id ? 'Utilisateur mis à jour' : 'Utilisateur créé'); setForm(null); load()
    } catch (e) { setErr(e.response?.data?.erreur || e.message) }
    finally { setSaving(false) }
  }

  const desactiver = async (u) => {
    if (!window.confirm(`Désactiver le compte de ${u.prenom} ${u.nom} ?`)) return
    try { await api.delete(`/settings/users/${u.id}`); load() }
    catch (e) { setErr(e.response?.data?.erreur || e.message) }
  }

  const resetForm = (u = null) => {
    setErr(''); setOk('')
    setForm(u ? { ...u, password:'' } : { nom:'', prenom:'', email:'', password:'', role:'analyste', actif:true })
  }

  const fmtDate = d => d ? new Date(d).toLocaleString('fr-FR', { day:'2-digit', month:'2-digit', year:'2-digit', hour:'2-digit', minute:'2-digit' }) : '—'

  if (loading) return <div style={{ textAlign:'center', padding:40 }}><Spin/></div>

  const roleSelectionne = ROLE_PERMS[form?.role] || ROLE_PERMS.analyste

  return (
    <div style={{ display:'flex', flexDirection:'column', gap:16 }}>
      {ok  && <div style={{ padding:'10px 16px', borderRadius:8, background:'rgba(0,255,148,0.1)', border:'1px solid rgba(0,255,148,0.25)', color:'#00FF94', fontSize:13 }}>✅ {ok}</div>}
      {err && <div style={{ padding:'10px 16px', borderRadius:8, background:'rgba(255,45,85,0.1)', border:'1px solid rgba(255,45,85,0.25)', color:'#FF2D55', fontSize:13 }}>❌ {err}</div>}

      {/* ── Formulaire création / édition ── */}
      {form !== null && (
        <div style={{ background:'var(--bg-surface)', border:'1px solid rgba(0,229,255,0.2)', borderRadius:12, padding:20 }}>
          <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:16 }}>
            <h3 style={{ margin:0, fontSize:14, fontWeight:800, color:'var(--text-primary)' }}>
              {form.id ? '✏️ Modifier l\'utilisateur' : '➕ Nouvel utilisateur'}
            </h3>
            <button onClick={() => setForm(null)} style={{ background:'none', border:'none', cursor:'pointer', color:'var(--text-muted)', fontSize:18 }}>✕</button>
          </div>

          <div style={{ display:'flex', gap:16, flexWrap:'wrap' }}>
            {/* Champs */}
            <div style={{ flex:'1 1 280px', display:'flex', flexDirection:'column', gap:12 }}>
              <div style={{ display:'flex', gap:12 }}>
                <Field label="Prénom" value={form.prenom||''} onChange={v => setForm(p=>({...p,prenom:v}))} half/>
                <Field label="Nom"    value={form.nom||''}    onChange={v => setForm(p=>({...p,nom:v}))}    half/>
              </div>
              <Field label="Email" value={form.email||''} onChange={v => setForm(p=>({...p,email:v}))} type="email"/>
              <Field
                label={form.id ? 'Nouveau mot de passe (vide = inchangé)' : 'Mot de passe'}
                value={form.password||''} onChange={v => setForm(p=>({...p,password:v}))}
                type="password" placeholder={form.id ? 'Laisser vide pour garder l\'actuel' : 'Min. 8 caractères'}
              />
              {/* Sélecteur de rôle */}
              <div style={{ display:'flex', flexDirection:'column', gap:5 }}>
                <label style={{ fontSize:11, fontWeight:700, color:'var(--text-secondary)', letterSpacing:'0.05em', fontFamily:'Fira Code', textTransform:'uppercase' }}>Rôle</label>
                <div style={{ display:'flex', gap:8 }}>
                  {Object.entries(ROLE_PERMS).map(([key, rp]) => (
                    <button key={key} type="button"
                      onClick={() => setForm(p => ({ ...p, role: key }))}
                      style={{
                        flex:1, padding:'8px 6px', borderRadius:8, cursor:'pointer', fontSize:12, fontWeight:700,
                        fontFamily:'Outfit', border:`2px solid ${form.role===key ? rp.color : 'var(--border-dim)'}`,
                        background: form.role===key ? `${rp.color}18` : 'var(--bg-deep)',
                        color: form.role===key ? rp.color : 'var(--text-muted)',
                        transition:'all 0.15s ease',
                      }}>
                      {ROLES[key]}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Panneau permissions du rôle sélectionné */}
            <div style={{ flex:'0 0 200px', background:'var(--bg-deep)', borderRadius:10, padding:'14px 16px', border:`1px solid ${roleSelectionne.color}30` }}>
              <div style={{ fontSize:11, fontWeight:800, color:roleSelectionne.color, fontFamily:'Fira Code', marginBottom:4, textTransform:'uppercase', letterSpacing:'0.06em' }}>
                {ROLES[form.role||'analyste']}
              </div>
              <div style={{ fontSize:10, color:'var(--text-muted)', fontFamily:'Fira Code', marginBottom:10 }}>
                {roleSelectionne.desc}
              </div>
              <div style={{ display:'flex', flexDirection:'column', gap:5 }}>
                {roleSelectionne.perms.map((p, i) => (
                  <div key={i} style={{ display:'flex', gap:5, alignItems:'flex-start' }}>
                    <span style={{ color:roleSelectionne.color, fontSize:9, marginTop:2, flexShrink:0 }}>✓</span>
                    <span style={{ fontSize:10, color:'var(--text-secondary)', fontFamily:'Fira Code', lineHeight:1.4 }}>{p}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div style={{ display:'flex', justifyContent:'flex-end', gap:8, marginTop:16 }}>
            <button onClick={() => setForm(null)} className="sett-btn"
              style={{ padding:'9px 18px', borderRadius:10, fontSize:13, border:'1px solid var(--border-dim)', background:'var(--bg-deep)', color:'var(--text-muted)', cursor:'pointer' }}>
              Annuler
            </button>
            <SaveBtn loading={saving} saved={false} onClick={save} label={form.id ? 'Mettre à jour' : 'Créer'}/>
          </div>
        </div>
      )}

      {/* ── Liste des utilisateurs ── */}
      <div style={{ background:'var(--bg-surface)', border:'1px solid var(--border-dim)', borderRadius:12, overflow:'hidden' }}>
        <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', padding:'14px 18px', borderBottom:'1px solid var(--border-dim)' }}>
          <div style={{ display:'flex', gap:14 }}>
            <span style={{ fontSize:13, fontWeight:700, color:'var(--text-primary)' }}>
              {users.filter(u=>u.actif).length} actif{users.filter(u=>u.actif).length>1?'s':''}
            </span>
            {['admin','superviseur','analyste'].map(r => {
              const n = users.filter(u=>u.role===r&&u.actif).length
              if (!n) return null
              return <span key={r} style={{ fontSize:10, fontFamily:'Fira Code', color:ROLE_COLOR[r], background:`${ROLE_COLOR[r]}12`, border:`1px solid ${ROLE_COLOR[r]}30`, borderRadius:5, padding:'2px 7px' }}>{ROLES[r]} ×{n}</span>
            })}
          </div>
          <button onClick={() => resetForm()} className="sett-btn"
            style={{ padding:'7px 14px', borderRadius:8, fontSize:12, fontFamily:'Fira Code', border:'1px solid rgba(0,229,255,0.3)', background:'rgba(0,229,255,0.1)', color:'#00E5FF', cursor:'pointer' }}>
            ➕ Ajouter
          </button>
        </div>

        {users.map(u => {
          const rp = ROLE_PERMS[u.role] || { color:'#8B9DC3' }
          return (
            <div key={u.id} className="user-row" style={{ display:'flex', alignItems:'center', gap:12, padding:'11px 18px', borderBottom:'1px solid var(--border-dim)', opacity: u.actif ? 1 : 0.45 }}>
              {/* Avatar */}
              <div style={{ width:36, height:36, borderRadius:'50%', flexShrink:0,
                background:`${rp.color}20`, border:`2px solid ${rp.color}50`,
                display:'flex', alignItems:'center', justifyContent:'center',
                fontSize:14, fontWeight:800, color:rp.color }}>
                {(u.prenom||'?')[0].toUpperCase()}
              </div>
              {/* Identité */}
              <div style={{ flex:1, minWidth:0 }}>
                <div style={{ fontWeight:700, fontSize:13, color:'var(--text-primary)', display:'flex', alignItems:'center', gap:6 }}>
                  {u.prenom} {u.nom}
                  {!u.actif && <span style={{ fontSize:9, color:'#FF2D55', fontFamily:'Fira Code', border:'1px solid rgba(255,45,85,0.3)', borderRadius:4, padding:'1px 5px' }}>DÉSACTIVÉ</span>}
                </div>
                <div style={{ fontSize:10, color:'var(--text-muted)', fontFamily:'Fira Code', marginTop:1 }}>{u.email}</div>
              </div>
              {/* Rôle */}
              <span style={{ fontSize:11, fontFamily:'Fira Code', color:rp.color, background:`${rp.color}12`, border:`1px solid ${rp.color}35`, borderRadius:5, padding:'2px 9px', flexShrink:0 }}>
                {ROLES[u.role]||u.role}
              </span>
              {/* Dernière connexion */}
              <span style={{ fontSize:10, fontFamily:'Fira Code', color:'var(--text-dim)', flexShrink:0, minWidth:90, textAlign:'right' }}>
                {u.derniere_connexion ? fmtDate(u.derniere_connexion) : 'jamais'}
              </span>
              {/* Actions */}
              <div style={{ display:'flex', gap:5, flexShrink:0 }}>
                <button onClick={() => resetForm(u)} className="sett-btn"
                  style={{ padding:'5px 10px', borderRadius:6, fontSize:11, border:'1px solid var(--border-dim)', background:'var(--bg-deep)', color:'var(--text-secondary)', cursor:'pointer' }}
                  title="Modifier">✏️</button>
                {u.actif && (
                  <button onClick={() => desactiver(u)} className="sett-btn"
                    style={{ padding:'5px 10px', borderRadius:6, fontSize:11, border:'1px solid rgba(255,45,85,0.25)', background:'rgba(255,45,85,0.08)', color:'#FF2D55', cursor:'pointer' }}
                    title="Désactiver">🚫</button>
                )}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

// ═══════════════════════════════════════════════════════════════════════════════
//  TAB: BASE DE DONNÉES
// ═══════════════════════════════════════════════════════════════════════════════
function TabDB({ isAdmin }) {
  const [stats, setStats]   = useState(null)
  const [loading, setLoading] = useState(true)
  const [purging, setPurging] = useState(false)
  const [purgeMsg, setPurgeMsg] = useState('')
  const [purgeDays, setPurgeDays] = useState(30)
  const [purgeStatuts, setPurgeStatuts] = useState(['resolue','ignoree'])

  useEffect(() => {
    api.get('/settings/stats')
      .then(r => setStats(r.data))
      .catch(() => {})
      .finally(() => setLoading(false))
  }, [])

  const purge = async () => {
    if (!window.confirm(`Supprimer les alertes ${purgeStatuts.join('+')} de plus de ${purgeDays} jours ?`)) return
    setPurging(true); setPurgeMsg('')
    try {
      const r = await api.post('/settings/purge', { older_than_days: purgeDays, statuts: purgeStatuts })
      setPurgeMsg(`✅ ${r.data.supprimees} alerte(s) supprimée(s)`)
      api.get('/settings/stats').then(r => setStats(r.data)).catch(()=>{})
    } catch (e) { setPurgeMsg('❌ ' + (e.response?.data?.erreur || e.message)) }
    finally { setPurging(false) }
  }

  if (loading) return <div style={{ textAlign:'center', padding:40 }}><Spin/></div>

  const a = stats?.alertes || {}
  const total = parseInt(a.total) || 0
  const resolues = parseInt(a.resolues) || 0
  const nouvelles = parseInt(a.nouvelles) || 0
  const ignorees = parseInt(a.ignorees) || 0
  const en_cours = total - resolues - nouvelles - ignorees

  return (
    <div style={{ display:'flex', flexDirection:'column', gap:20 }}>
      {/* Statistiques */}
      <div style={{ background:'var(--bg-surface)', border:'1px solid var(--border-dim)', borderRadius:12, padding:20 }}>
        <SectionTitle title="Statistiques base de données" desc="État actuel des données du SIEM"/>
        <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fill, minmax(150px, 1fr))', gap:10 }}>
          {[
            { label:'Alertes total', val:total, color:'#00E5FF' },
            { label:'Nouvelles', val:nouvelles, color:'#FFB800' },
            { label:'En cours', val:en_cours, color:'#FF6B35' },
            { label:'Résolues', val:resolues, color:'#00FF94' },
            { label:'Ignorées', val:ignorees, color:'#8B9DC3' },
            { label:'Incidents', val:parseInt(stats?.incidents?.total)||0, color:'#FF2D55' },
            { label:'Agents', val:parseInt(stats?.agents?.actifs)||0, color:'#00FF94' },
            { label:'Utilisateurs', val:parseInt(stats?.users?.total)||0, color:'#8B9DC3' },
            { label:'Logs audit', val:parseInt(stats?.audit_logs?.total)||0, color:'#3D5280' },
          ].map(item => (
            <div key={item.label} style={{ background:'var(--bg-deep)', borderRadius:10, padding:'12px 14px', border:`1px solid ${item.color}25` }}>
              <div style={{ fontSize:22, fontWeight:900, color:item.color, fontFamily:'Fira Code', lineHeight:1 }}>
                {(item.val||0).toLocaleString('fr-FR')}
              </div>
              <div style={{ fontSize:10, color:'var(--text-muted)', marginTop:4, fontFamily:'Fira Code', textTransform:'uppercase', letterSpacing:'0.04em' }}>
                {item.label}
              </div>
            </div>
          ))}
        </div>
        {stats?.oldest_alerte && (
          <p style={{ fontSize:11, color:'var(--text-muted)', fontFamily:'Fira Code', margin:'12px 0 0' }}>
            Alerte la plus ancienne: {new Date(stats.oldest_alerte).toLocaleDateString('fr-FR', { day:'2-digit', month:'2-digit', year:'numeric', hour:'2-digit', minute:'2-digit' })}
          </p>
        )}
      </div>

      {/* Purge */}
      {isAdmin && (
        <div style={{ background:'var(--bg-surface)', border:'1px solid rgba(255,45,85,0.2)', borderRadius:12, padding:20 }}>
          <SectionTitle title="Purge des alertes" desc="Suppression définitive des alertes archivées pour optimiser la base de données"/>
          <div style={{ display:'flex', flexWrap:'wrap', gap:14 }}>
            <div style={{ flex:'0 0 100%' }}>
              <label style={{ fontSize:11, fontWeight:700, color:'var(--text-secondary)', letterSpacing:'0.05em', fontFamily:'Fira Code', textTransform:'uppercase', display:'block', marginBottom:6 }}>
                Statuts à purger
              </label>
              <div style={{ display:'flex', gap:8 }}>
                {['resolue','ignoree','en_cours'].map(s => (
                  <label key={s} style={{ display:'flex', alignItems:'center', gap:5, cursor:'pointer', fontSize:12, fontFamily:'Fira Code', color:'var(--text-secondary)' }}>
                    <input type="checkbox" checked={purgeStatuts.includes(s)}
                      onChange={e => setPurgeStatuts(p => e.target.checked ? [...p,s] : p.filter(x=>x!==s))}
                      style={{ accentColor:'#FF2D55' }}/>
                    {s}
                  </label>
                ))}
              </div>
            </div>
            <div style={{ flex:'0 0 calc(50% - 7px)', display:'flex', flexDirection:'column', gap:5 }}>
              <label style={{ fontSize:11, fontWeight:700, color:'var(--text-secondary)', letterSpacing:'0.05em', fontFamily:'Fira Code', textTransform:'uppercase' }}>
                Antérieures à (jours)
              </label>
              <input type="number" value={purgeDays} min={1} max={365} onChange={e => setPurgeDays(parseInt(e.target.value)||30)}
                className="sett-input"
                style={{ background:'var(--bg-deep)', border:'1px solid var(--border-dim)', borderRadius:8, padding:'9px 12px', fontSize:13, color:'var(--text-primary)' }}/>
            </div>
            <div style={{ flex:'0 0 calc(50% - 7px)', display:'flex', flexDirection:'column', gap:5, alignItems:'flex-start', justifyContent:'flex-end' }}>
              <p style={{ margin:0, fontSize:11, color:'#FF2D55', fontFamily:'Fira Code' }}>
                ⚠️ Action irréversible
              </p>
              <button className="sett-btn" onClick={purge} disabled={purging || !purgeStatuts.length}
                style={{ padding:'9px 18px', borderRadius:10, fontSize:13, fontFamily:'Outfit', fontWeight:700, border:'1px solid rgba(255,45,85,0.35)', background:'rgba(255,45,85,0.12)', color:'#FF2D55', cursor:purging?'not-allowed':'pointer', display:'flex', alignItems:'center', gap:7 }}>
                {purging ? <Spin/> : '🗑️'} Purger
              </button>
            </div>
          </div>
          {purgeMsg && <p style={{ margin:'12px 0 0', fontSize:12, fontFamily:'Fira Code', color: purgeMsg.startsWith('✅') ? '#00FF94' : '#FF2D55' }}>{purgeMsg}</p>}
        </div>
      )}
    </div>
  )
}

// ═══════════════════════════════════════════════════════════════════════════════
//  TAB: SYSTÈME
// ═══════════════════════════════════════════════════════════════════════════════
function TabSystem() {
  const [health, setHealth] = useState(null)

  useEffect(() => {
    api.get('/health').then(r => setHealth(r.data)).catch(() => {})
  }, [])

  const infoRows = [
    { label:'Version SIEM',       val:'v3.0.0' },
    { label:'Node.js',            val: typeof window !== 'undefined' ? 'Serveur Node.js' : '—' },
    { label:'Statut backend',     val: health ? `✅ ${health.status}` : '⏳ Vérification…' },
    { label:'Heure serveur',      val: health?.timestamp ? new Date(health.timestamp).toLocaleString('fr-FR') : '—' },
    { label:'Base de données',    val:'PostgreSQL 15' },
    { label:'Moteur IA',         val:'FastAPI + scikit-learn + XGBoost' },
    { label:'Active Response',   val:'Wazuh v4.x API REST' },
  ]

  return (
    <div style={{ display:'flex', flexDirection:'column', gap:20 }}>
      <div style={{ background:'var(--bg-surface)', border:'1px solid var(--border-dim)', borderRadius:12, padding:20 }}>
        <SectionTitle title="Informations système" desc="Version et état des composants INTECH SIEM v3"/>
        <div style={{ display:'flex', flexDirection:'column', gap:0 }}>
          {infoRows.map((row, i) => (
            <div key={row.label} style={{ display:'flex', justifyContent:'space-between', alignItems:'center', padding:'10px 0', borderBottom: i < infoRows.length-1 ? '1px solid var(--border-dim)' : 'none' }}>
              <span style={{ fontSize:12, color:'var(--text-muted)', fontFamily:'Fira Code' }}>{row.label}</span>
              <span style={{ fontSize:12, fontWeight:700, color:'var(--text-primary)', fontFamily:'Fira Code' }}>{row.val}</span>
            </div>
          ))}
        </div>
      </div>

      <div style={{ background:'var(--bg-surface)', border:'1px solid var(--border-dim)', borderRadius:12, padding:20 }}>
        <SectionTitle title="Architecture du LAB" desc="Topologie réseau de l'infrastructure"/>
        <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fill, minmax(130px, 1fr))', gap:10 }}>
          {[
            { icon:'🖥️', name:'Wazuh Manager',  ip:'192.168.10.40', role:'SIEM Core' },
            { icon:'🛡️', name:'pfSense',         ip:'192.168.10.1',  role:'Pare-feu' },
            { icon:'🤖', name:'AI Engine',       ip:'localhost:8000', role:'ML/Détection' },
            { icon:'🗄️', name:'PostgreSQL',      ip:'localhost:5432', role:'Base données' },
          ].map(n => (
            <div key={n.name} style={{ background:'var(--bg-deep)', borderRadius:10, padding:'12px 14px', border:'1px solid var(--border-dim)', textAlign:'center' }}>
              <div style={{ fontSize:22, marginBottom:6 }}>{n.icon}</div>
              <div style={{ fontSize:12, fontWeight:800, color:'var(--text-primary)', fontFamily:'Outfit' }}>{n.name}</div>
              <div style={{ fontSize:10, color:'var(--text-muted)', fontFamily:'Fira Code', margin:'2px 0' }}>{n.ip}</div>
              <div style={{ fontSize:10, color:'var(--accent)', fontFamily:'Fira Code' }}>{n.role}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

// ═══════════════════════════════════════════════════════════════════════════════
//  COMPOSANT : Amélioration continue — checklist mensuelle/trimestrielle
// ═══════════════════════════════════════════════════════════════════════════════
const TASK_META = {
  wazuh_rules_review: { icon:'🔍', freq:'Mensuel',       freqDays:30,  desc:'Réviser les règles Wazuh — viser taux faux positifs < 5%' },
  ia_retrain:         { icon:'🤖', freq:'Mensuel',       freqDays:30,  desc:'Réentraîner le modèle IA sur les nouvelles menaces du LAB' },
  backup_test:        { icon:'💾', freq:'Mensuel',       freqDays:30,  desc:'Tester la procédure de restauration backup (RPO/RTO)' },
  rbac_audit:         { icon:'🔐', freq:'Trimestriel',   freqDays:92,  desc:'Audit des accès utilisateurs — révision de la matrice RBAC' },
  wazuh_signatures:   { icon:'📋', freq:'Mensuel',       freqDays:30,  desc:'Mettre à jour les signatures Wazuh (wazuh-logtest)' },
}

function ContinuousImprovementPanel() {
  const { user } = useAuth()
  const isSuperv = user?.role === 'admin' || user?.role === 'superviseur'

  const [tasks,    setTasks]    = useState([])
  const [loading,  setLoading]  = useState(true)
  const [marking,  setMarking]  = useState(null)   // key de la tâche en cours
  const [noteKey,  setNoteKey]  = useState(null)   // key pour laquelle on saisit une note
  const [note,     setNote]     = useState('')
  const [err,      setErr]      = useState('')

  const load = useCallback(async () => {
    try {
      const r = await api.get('/settings/tasks')
      setTasks(r.data || [])
    } catch {}
    finally { setLoading(false) }
  }, [])

  useEffect(() => { load() }, [load])

  const marquerFait = async (key) => {
    setMarking(key); setErr('')
    try {
      await api.post(`/settings/tasks/${key}/done`, { note })
      setNoteKey(null); setNote('')
      await load()
    } catch (e) { setErr(e.response?.data?.erreur || e.message) }
    finally { setMarking(null) }
  }

  const fmtDate = (iso) => {
    if (!iso) return null
    const d  = new Date(iso)
    const now = new Date()
    const diff = Math.floor((now - d) / 86_400_000)
    const abs = d.toLocaleDateString('fr-FR', { day:'2-digit', month:'short', year:'2-digit' })
    return diff === 0 ? `aujourd'hui` : diff === 1 ? 'hier' : `${abs} (il y a ${diff}j)`
  }

  const overdueCount = tasks.filter(t => t.overdue).length

  return (
    <div style={{ borderRadius:10, border:`1px solid ${overdueCount > 0 ? 'rgba(255,184,0,0.3)' : 'rgba(0,255,148,0.2)'}`, overflow:'hidden' }}>
      {/* En-tête */}
      <div style={{
        padding:'9px 14px',
        background: overdueCount > 0 ? 'rgba(255,184,0,0.07)' : 'rgba(0,255,148,0.06)',
        borderBottom:`1px solid ${overdueCount > 0 ? 'rgba(255,184,0,0.2)' : 'rgba(0,255,148,0.15)'}`,
        display:'flex', alignItems:'center', justifyContent:'space-between',
      }}>
        <div style={{ display:'flex', alignItems:'center', gap:10 }}>
          <div style={{ width:22, height:22, borderRadius:'50%',
            background:'rgba(0,255,148,0.2)', border:'1px solid rgba(0,255,148,0.5)',
            display:'flex', alignItems:'center', justifyContent:'center',
            fontSize:11, fontWeight:900, color:'#00FF94', flexShrink:0 }}>
            4
          </div>
          <span style={{ fontSize:12, fontWeight:800, color:'#00FF94', fontFamily:'Outfit', letterSpacing:'0.02em' }}>
            CONTINU (chaque mois) — Amélioration continue
          </span>
        </div>
        {overdueCount > 0 && (
          <span style={{ fontSize:10, fontFamily:'Fira Code', color:'#FFB800',
            background:'rgba(255,184,0,0.12)', border:'1px solid rgba(255,184,0,0.3)',
            borderRadius:5, padding:'2px 8px' }}>
            {overdueCount} tâche{overdueCount > 1 ? 's' : ''} en retard
          </span>
        )}
        {overdueCount === 0 && tasks.length > 0 && (
          <span style={{ fontSize:10, fontFamily:'Fira Code', color:'#00FF94',
            background:'rgba(0,255,148,0.08)', border:'1px solid rgba(0,255,148,0.25)',
            borderRadius:5, padding:'2px 8px' }}>
            ✓ Tout à jour
          </span>
        )}
      </div>

      {err && (
        <div style={{ padding:'6px 14px', fontSize:11, color:'#FF2D55', fontFamily:'Fira Code', background:'rgba(255,45,85,0.07)', borderBottom:'1px solid rgba(255,45,85,0.15)' }}>
          ❌ {err}
        </div>
      )}

      {/* Liste des tâches */}
      <div style={{ display:'flex', flexDirection:'column' }}>
        {loading
          ? <div style={{ padding:20, textAlign:'center', color:'var(--text-muted)', fontSize:12, fontFamily:'Fira Code' }}>Chargement…</div>
          : tasks.map((task, i) => {
              const meta   = TASK_META[task.key] || {}
              const isOver = task.overdue
              const accentColor = isOver ? '#FFB800' : '#00FF94'
              const isNoting = noteKey === task.key

              return (
                <div key={task.key} style={{
                  borderBottom: i < tasks.length - 1 ? '1px solid rgba(255,255,255,0.05)' : 'none',
                  background: isOver ? 'rgba(255,184,0,0.03)' : 'transparent',
                }}>
                  {/* Ligne principale */}
                  <div style={{ display:'flex', alignItems:'center', gap:10, padding:'10px 14px' }}>
                    {/* Icône état */}
                    <div style={{ width:28, height:28, borderRadius:8, flexShrink:0,
                      background:`${accentColor}12`, border:`1px solid ${accentColor}35`,
                      display:'flex', alignItems:'center', justifyContent:'center', fontSize:14 }}>
                      {meta.icon}
                    </div>

                    {/* Contenu */}
                    <div style={{ flex:1, minWidth:0 }}>
                      <div style={{ display:'flex', alignItems:'center', gap:8, flexWrap:'wrap' }}>
                        <span style={{ fontFamily:'Outfit', fontWeight:700, fontSize:12, color:'var(--text-primary)' }}>
                          {meta.desc}
                        </span>
                        <span style={{ fontSize:9, fontFamily:'Fira Code', color:accentColor,
                          background:`${accentColor}12`, border:`1px solid ${accentColor}30`,
                          borderRadius:4, padding:'1px 6px', flexShrink:0 }}>
                          {meta.freq}
                        </span>
                        {isOver && (
                          <span style={{ fontSize:9, fontFamily:'Fira Code', color:'#FFB800', fontWeight:700 }}>
                            ⚠ EN RETARD
                          </span>
                        )}
                      </div>
                      <div style={{ marginTop:3, fontFamily:'Fira Code', fontSize:10, color:'var(--text-muted)' }}>
                        {task.doneAt
                          ? <>✓ Dernière exécution : <span style={{ color:'var(--text-secondary)' }}>{fmtDate(task.doneAt)}</span>
                            {task.doneBy && <span style={{ color:'var(--text-dim)' }}> · par {task.doneBy}</span>}
                            {task.doneNote && <span style={{ color:'rgba(0,229,255,0.5)', fontStyle:'italic' }}> — {task.doneNote}</span>}
                          </>
                          : <span style={{ color:'#FF6B6B' }}>Jamais exécutée</span>
                        }
                      </div>
                    </div>

                    {/* Bouton Marquer */}
                    {isSuperv && (
                      <button
                        onClick={() => { setNoteKey(isNoting ? null : task.key); setNote('') }}
                        disabled={marking === task.key}
                        style={{ flexShrink:0, padding:'5px 11px', borderRadius:7, fontSize:10, fontFamily:'Fira Code', fontWeight:700,
                          border:`1px solid ${isOver ? 'rgba(255,184,0,0.4)' : 'rgba(0,255,148,0.3)'}`,
                          background: isOver ? 'rgba(255,184,0,0.1)' : 'rgba(0,255,148,0.08)',
                          color: isOver ? '#FFB800' : '#00FF94',
                          cursor: marking ? 'not-allowed' : 'pointer', opacity: marking === task.key ? 0.5 : 1,
                          whiteSpace:'nowrap', transition:'all 0.15s' }}>
                        {marking === task.key ? '⏳' : isNoting ? '↑ Masquer' : '✓ Marquer fait'}
                      </button>
                    )}
                  </div>

                  {/* Zone de note + confirmation */}
                  {isNoting && (
                    <div style={{ padding:'0 14px 12px 52px', display:'flex', gap:8, alignItems:'flex-end' }}>
                      <input
                        type="text"
                        value={note}
                        onChange={e => setNote(e.target.value)}
                        onKeyDown={e => e.key === 'Enter' && marquerFait(task.key)}
                        placeholder="Note optionnelle (ex: v4.9.1 installée, backup OK en 4min…)"
                        style={{ flex:1, background:'var(--bg-deep)', border:'1px solid var(--border-dim)',
                          borderRadius:7, padding:'7px 12px', fontSize:11, color:'var(--text-primary)',
                          fontFamily:'Fira Code', outline:'none' }}
                        autoFocus
                      />
                      <button onClick={() => marquerFait(task.key)} disabled={!!marking}
                        style={{ padding:'7px 14px', borderRadius:7, fontSize:11, fontWeight:700,
                          border:'1px solid rgba(0,255,148,0.4)', background:'rgba(0,255,148,0.15)',
                          color:'#00FF94', cursor: marking ? 'not-allowed' : 'pointer', fontFamily:'Fira Code', whiteSpace:'nowrap' }}>
                        ✓ Confirmer
                      </button>
                    </div>
                  )}
                </div>
              )
            })
        }
      </div>
    </div>
  )
}

// ═══════════════════════════════════════════════════════════════════════════════
//  COMPOSANT : Politique de rétention — purge automatique + manuelle
// ═══════════════════════════════════════════════════════════════════════════════
const RETENTION_ROWS = [
  { key:'alertes_resolues', label:'Alertes résolues',  standard:'ISO 27001 A.16' },
  { key:'alertes_ignorees', label:'Alertes ignorées',  standard:'Bonne pratique' },
  { key:'audit_logs',       label:'Logs d\'audit',     standard:'RGPD/NIS2 Art.32' },
  { key:'incidents',        label:'Incidents (résolus)',standard:'NIST SP800-61' },
  { key:'actions_agents',   label:'Actions agents',    standard:'Bonne pratique' },
]

function RetentionPanel() {
  const { user } = useAuth()
  const isAdmin = user?.role === 'admin'

  const [data,    setData]    = useState(null)   // { config, eligibles }
  const [running, setRunning] = useState(false)
  const [result,  setResult]  = useState(null)   // stats après purge
  const [err,     setErr]     = useState('')

  useEffect(() => {
    if (!isAdmin) return
    api.get('/settings/retention').then(r => setData(r.data)).catch(() => {})
  }, [isAdmin])

  const purger = async () => {
    if (!window.confirm('Lancer la purge manuelle selon la politique de rétention configurée ?')) return
    setRunning(true); setErr(''); setResult(null)
    try {
      const r = await api.post('/settings/retention')
      setResult(r.data)
      // Rafraîchir les éligibles
      const r2 = await api.get('/settings/retention')
      setData(r2.data)
    } catch (e) { setErr(e.response?.data?.erreur || e.message) }
    finally { setRunning(false) }
  }

  const cfg       = data?.config     || {}
  const eligibles = data?.eligibles  || {}
  const totalElig = Object.values(eligibles).reduce((s, v) => s + (v || 0), 0)

  return (
    <div style={{ borderRadius:10, border:'1px solid var(--border-dim)', overflow:'hidden' }}>
      {/* En-tête */}
      <div style={{ padding:'9px 14px', background:'rgba(0,229,255,0.06)', borderBottom:'1px solid var(--border-dim)', display:'flex', alignItems:'center', justifyContent:'space-between' }}>
        <span style={{ fontSize:12, fontWeight:700, color:'#00E5FF', fontFamily:'Outfit' }}>
          📦 Politique de rétention — purge automatique 03:00 quotidien
        </span>
        {isAdmin && (
          <button onClick={purger} disabled={running}
            style={{ padding:'4px 12px', borderRadius:6, fontSize:11, fontFamily:'Fira Code', fontWeight:700,
              border:'1px solid rgba(255,45,85,0.35)', background: running ? 'rgba(255,45,85,0.15)' : 'rgba(255,45,85,0.08)',
              color:'#FF6B6B', cursor: running ? 'not-allowed' : 'pointer', opacity: running ? 0.6 : 1 }}>
            {running ? '⏳ Purge en cours…' : '🗑 Purger maintenant'}
          </button>
        )}
      </div>

      {/* Feedback */}
      {err    && <div style={{ padding:'7px 14px', fontSize:11, color:'#FF2D55', fontFamily:'Fira Code', background:'rgba(255,45,85,0.07)', borderBottom:'1px solid rgba(255,45,85,0.15)' }}>❌ {err}</div>}
      {result && result.total > 0 && (
        <div style={{ padding:'7px 14px', fontSize:11, color:'#00FF94', fontFamily:'Fira Code', background:'rgba(0,255,148,0.06)', borderBottom:'1px solid rgba(0,255,148,0.15)' }}>
          ✅ Purge terminée — {result.total} enregistrement{result.total>1?'s':''} supprimé{result.total>1?'s':''}
        </div>
      )}
      {result && result.total === 0 && (
        <div style={{ padding:'7px 14px', fontSize:11, color:'var(--text-muted)', fontFamily:'Fira Code', background:'rgba(255,255,255,0.02)', borderBottom:'1px solid var(--border-dim)' }}>
          ℹ️ Aucun enregistrement à purger — politique à jour
        </div>
      )}

      {/* Tableau */}
      <div style={{ overflowX:'auto', padding:14 }}>
        <table style={{ width:'100%', borderCollapse:'collapse', fontFamily:'Fira Code', fontSize:11 }}>
          <thead>
            <tr style={{ borderBottom:'1px solid var(--border-dim)' }}>
              {['Type de données', 'Rétention configurée', 'Éligibles à purger', 'Référentiel'].map(h => (
                <th key={h} style={{ textAlign:'left', padding:'5px 10px', color:'var(--text-muted)', fontWeight:700 }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {RETENTION_ROWS.map((row, ri) => {
              const jours = cfg[row.key]
              const elig  = eligibles[row.key] || 0
              return (
                <tr key={row.key} style={{ borderBottom:'1px solid rgba(255,255,255,0.04)', background: ri%2===0?'transparent':'rgba(255,255,255,0.015)' }}>
                  <td style={{ padding:'7px 10px', color:'var(--text-secondary)' }}>{row.label}</td>
                  <td style={{ padding:'7px 10px', color:'#00FF94', fontWeight:700 }}>
                    {jours ? `${jours} jours` : <span style={{ color:'var(--text-muted)' }}>—</span>}
                  </td>
                  <td style={{ padding:'7px 10px' }}>
                    {elig > 0
                      ? <span style={{ color:'#FFB800', fontWeight:700 }}>{elig} enreg.</span>
                      : <span style={{ color:'rgba(0,255,148,0.6)' }}>✓ aucun</span>}
                  </td>
                  <td style={{ padding:'7px 10px', color:'var(--text-muted)', fontSize:10 }}>{row.standard}</td>
                </tr>
              )
            })}
          </tbody>
          {totalElig > 0 && (
            <tfoot>
              <tr style={{ borderTop:'1px solid rgba(255,184,0,0.3)' }}>
                <td colSpan={2} style={{ padding:'7px 10px', color:'#FFB800', fontWeight:700, fontFamily:'Fira Code', fontSize:11 }}>
                  Total éligible
                </td>
                <td style={{ padding:'7px 10px', color:'#FFB800', fontWeight:900 }}>{totalElig} enreg.</td>
                <td/>
              </tr>
            </tfoot>
          )}
        </table>

        {/* Bandeau cron info */}
        <div style={{ marginTop:10, fontFamily:'Fira Code', fontSize:10, color:'rgba(0,229,255,0.55)',
          background:'rgba(0,229,255,0.04)', border:'1px solid rgba(0,229,255,0.12)', borderRadius:7, padding:'8px 12px', lineHeight:1.7 }}>
          🕒 Cron actif · exécution automatique quotidienne à <strong style={{ color:'rgba(0,229,255,0.85)' }}>03:00</strong>
          {' · '}Loggé dans l'audit sous <strong style={{ color:'rgba(0,229,255,0.85)' }}>RETENTION_MANUELLE</strong> lors d'un déclenchement manuel
        </div>
      </div>
    </div>
  )
}

// ═══════════════════════════════════════════════════════════════════════════════
//  COMPOSANT : Révision des règles Wazuh — taux FP cible < 5 %
// ═══════════════════════════════════════════════════════════════════════════════
const FP_TARGET = 5   // objectif < 5 %

function WazuhRulesPanel() {
  const { user } = useAuth()
  const isSuperv = user?.role === 'admin' || user?.role === 'superviseur'

  const [data,    setData]    = useState(null)   // { global, rules, supprimees }
  const [loading, setLoading] = useState(true)
  const [acting,  setActing]  = useState(null)   // rule_id en cours
  const [err,     setErr]     = useState('')
  const [expanded, setExpanded] = useState(false)  // afficher + de règles

  const load = useCallback(async () => {
    setLoading(true); setErr('')
    try {
      const r = await api.get('/settings/wazuh-rules')
      setData(r.data)
    } catch (e) { setErr(e.response?.data?.erreur || e.message) }
    finally { setLoading(false) }
  }, [])

  useEffect(() => { load() }, [load])

  const supprimer = async (rule_id) => {
    setActing(rule_id)
    try {
      await api.post(`/settings/wazuh-rules/${encodeURIComponent(rule_id)}/supprimer`)
      await load()
    } catch (e) { setErr(e.response?.data?.erreur || e.message) }
    finally { setActing(null) }
  }

  const restaurer = async (rule_id) => {
    setActing(rule_id)
    try {
      await api.delete(`/settings/wazuh-rules/${encodeURIComponent(rule_id)}/supprimer`)
      await load()
    } catch (e) { setErr(e.response?.data?.erreur || e.message) }
    finally { setActing(null) }
  }

  const taux     = data?.global?.taux_fp ?? null
  const atteint  = taux !== null && taux <= FP_TARGET
  const accentC  = atteint ? '#00FF94' : taux > 20 ? '#FF2D55' : '#FFB800'

  // Règles à afficher : by défaut les 8 premières, tout si expanded
  const rules      = data?.rules || []
  const visible    = expanded ? rules : rules.slice(0, 8)
  const nbSupp     = (data?.supprimees || []).length

  const fmtDate = (iso) => {
    if (!iso) return '—'
    const d = new Date(iso)
    return d.toLocaleDateString('fr-FR', { day:'2-digit', month:'short' })
  }

  const levelColor = (lvl) => {
    if (lvl >= 12) return '#FF2D55'
    if (lvl >= 8)  return '#FFB800'
    if (lvl >= 5)  return '#00E5FF'
    return '#8E8E9A'
  }

  return (
    <div style={{ borderRadius:10, border:`1px solid ${accentC}30`, overflow:'hidden' }}>
      {/* En-tête */}
      <div style={{ padding:'9px 14px', background:`${accentC}08`,
        borderBottom:`1px solid ${accentC}20`,
        display:'flex', alignItems:'center', justifyContent:'space-between', flexWrap:'wrap', gap:8 }}>
        <div style={{ display:'flex', alignItems:'center', gap:10 }}>
          <span style={{ fontSize:16 }}>🔍</span>
          <span style={{ fontSize:12, fontWeight:800, color:accentC, fontFamily:'Outfit', letterSpacing:'0.02em' }}>
            Révision des règles Wazuh — Objectif FP &lt; {FP_TARGET}%
          </span>
        </div>
        <button onClick={load} disabled={loading}
          style={{ fontSize:10, fontFamily:'Fira Code', color:'var(--text-muted)',
            background:'transparent', border:'1px solid var(--border-dim)', borderRadius:5,
            padding:'2px 8px', cursor:'pointer' }}>
          {loading ? '⏳' : '↻ Actualiser'}
        </button>
      </div>

      {err && (
        <div style={{ padding:'6px 14px', fontSize:11, color:'#FF2D55', fontFamily:'Fira Code',
          background:'rgba(255,45,85,0.07)', borderBottom:'1px solid rgba(255,45,85,0.15)' }}>
          ❌ {err}
        </div>
      )}

      {/* Jauge globale */}
      {!loading && data && (
        <div style={{ padding:'12px 14px 8px', borderBottom:'1px solid rgba(255,255,255,0.05)' }}>
          <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:6 }}>
            <div style={{ fontFamily:'Fira Code', fontSize:11, color:'var(--text-secondary)' }}>
              Taux FP global (30 j) —{' '}
              <strong style={{ color:accentC, fontSize:14 }}>{taux?.toFixed(1) ?? '—'}%</strong>
              <span style={{ color:'var(--text-muted)', fontSize:10 }}> / {data.global.fp_total} FP sur {data.global.total} alertes</span>
            </div>
            <div style={{ display:'flex', gap:8, alignItems:'center' }}>
              {nbSupp > 0 && (
                <span style={{ fontSize:10, fontFamily:'Fira Code', color:'#FF6B6B',
                  background:'rgba(255,107,107,0.1)', border:'1px solid rgba(255,107,107,0.3)',
                  borderRadius:5, padding:'2px 7px' }}>
                  {nbSupp} règle{nbSupp > 1 ? 's' : ''} supprimée{nbSupp > 1 ? 's' : ''}
                </span>
              )}
              <span style={{ fontSize:10, fontFamily:'Fira Code', color:accentC,
                background:`${accentC}10`, border:`1px solid ${accentC}30`,
                borderRadius:5, padding:'2px 7px' }}>
                {atteint ? '✓ Objectif atteint' : `Objectif: < ${FP_TARGET}%`}
              </span>
            </div>
          </div>
          {/* Barre de progression */}
          <div style={{ height:6, borderRadius:3, background:'rgba(255,255,255,0.07)', overflow:'hidden', position:'relative' }}>
            {/* Marqueur objectif */}
            <div style={{ position:'absolute', left:`${Math.min(FP_TARGET, 100)}%`, top:0, bottom:0,
              width:1, background:'rgba(0,255,148,0.4)', zIndex:2 }}/>
            <div style={{ height:'100%', borderRadius:3, transition:'width 0.5s ease',
              width:`${Math.min(taux || 0, 100)}%`,
              background: atteint ? '#00FF94' : `linear-gradient(90deg, #FFB800, ${accentC})` }}/>
          </div>
          <div style={{ marginTop:4, fontSize:9, fontFamily:'Fira Code', color:'var(--text-dim)',
            display:'flex', justifyContent:'space-between' }}>
            <span>0%</span>
            <span style={{ color:'rgba(0,255,148,0.6)' }}>↑ cible {FP_TARGET}%</span>
            <span>100%</span>
          </div>
        </div>
      )}

      {/* Tableau des règles */}
      {loading
        ? <div style={{ padding:20, textAlign:'center', color:'var(--text-muted)', fontSize:12, fontFamily:'Fira Code' }}>Analyse en cours…</div>
        : rules.length === 0
          ? <div style={{ padding:16, textAlign:'center', color:'var(--text-muted)', fontSize:11, fontFamily:'Fira Code' }}>Aucune donnée — synchronisez Wazuh d'abord.</div>
          : (
            <div>
              {/* En-tête colonnes */}
              <div style={{ display:'grid', gridTemplateColumns:'60px 1fr 55px 55px 60px 55px 80px',
                padding:'5px 14px', borderBottom:'1px solid rgba(255,255,255,0.05)',
                fontSize:9, fontFamily:'Fira Code', color:'var(--text-dim)',
                textTransform:'uppercase', letterSpacing:'0.06em' }}>
                <span>Règle ID</span>
                <span>Description</span>
                <span>Niveau</span>
                <span>Total</span>
                <span style={{ color:'#FF6B6B' }}>FP %</span>
                <span>Score</span>
                <span>Action</span>
              </div>

              {visible.map((rule, i) => {
                const isSupp = rule.supprimee
                const fpColor = rule.taux_fp >= 50 ? '#FF2D55'
                  : rule.taux_fp >= 20 ? '#FFB800'
                  : rule.taux_fp > 5  ? '#FFCC00'
                  : '#00FF94'

                return (
                  <div key={rule.rule_id} style={{
                    display:'grid', gridTemplateColumns:'60px 1fr 55px 55px 60px 55px 80px',
                    padding:'7px 14px', alignItems:'center',
                    borderBottom: i < visible.length - 1 ? '1px solid rgba(255,255,255,0.03)' : 'none',
                    background: isSupp ? 'rgba(255,107,107,0.04)' : i % 2 === 0 ? 'transparent' : 'rgba(255,255,255,0.01)',
                    opacity: isSupp ? 0.65 : 1,
                  }}>
                    {/* Rule ID */}
                    <span style={{ fontFamily:'Fira Code', fontSize:10, color: isSupp ? '#FF6B6B' : '#00E5FF',
                      textDecoration: isSupp ? 'line-through' : 'none' }}>
                      {rule.rule_id}
                    </span>
                    {/* Description */}
                    <span style={{ fontFamily:'Outfit', fontSize:11, color:'var(--text-secondary)',
                      overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap',
                      paddingRight:8, title: rule.rule_description }}>
                      {rule.rule_description || '(sans description)'}
                    </span>
                    {/* Niveau Wazuh */}
                    <span style={{ fontFamily:'Fira Code', fontSize:10, fontWeight:700,
                      color: levelColor(rule.rule_level), textAlign:'center' }}>
                      L{rule.rule_level}
                    </span>
                    {/* Total */}
                    <span style={{ fontFamily:'Fira Code', fontSize:10, color:'var(--text-muted)', textAlign:'center' }}>
                      {rule.total}
                    </span>
                    {/* FP % */}
                    <div style={{ display:'flex', alignItems:'center', gap:4 }}>
                      <span style={{ fontFamily:'Fira Code', fontSize:11, fontWeight:700, color:fpColor }}>
                        {rule.taux_fp.toFixed(0)}%
                      </span>
                      <div style={{ flex:1, height:3, borderRadius:2,
                        background:'rgba(255,255,255,0.06)', overflow:'hidden', minWidth:20 }}>
                        <div style={{ height:'100%', width:`${Math.min(rule.taux_fp,100)}%`,
                          background:fpColor, borderRadius:2 }}/>
                      </div>
                    </div>
                    {/* Score moyen */}
                    <span style={{ fontFamily:'Fira Code', fontSize:10, color:'var(--text-muted)', textAlign:'center' }}>
                      {rule.score_moyen || '—'}
                    </span>
                    {/* Action */}
                    {isSuperv && (
                      isSupp
                        ? <button onClick={() => restaurer(rule.rule_id)} disabled={acting === rule.rule_id}
                            style={{ fontSize:9, fontFamily:'Fira Code', padding:'3px 7px', borderRadius:5, cursor:'pointer',
                              border:'1px solid rgba(0,229,255,0.3)', background:'rgba(0,229,255,0.07)', color:'#00E5FF',
                              opacity: acting === rule.rule_id ? 0.5 : 1, whiteSpace:'nowrap' }}>
                            {acting === rule.rule_id ? '⏳' : '↩ Restaurer'}
                          </button>
                        : <button onClick={() => supprimer(rule.rule_id)} disabled={!!acting}
                            style={{ fontSize:9, fontFamily:'Fira Code', padding:'3px 7px', borderRadius:5, cursor:'pointer',
                              border:`1px solid ${fpColor}40`, background:`${fpColor}0D`, color:fpColor,
                              opacity: acting ? 0.5 : 1, whiteSpace:'nowrap' }}>
                            {acting === rule.rule_id ? '⏳' : '🚫 Supprimer'}
                          </button>
                    )}
                  </div>
                )
              })}

              {/* Voir plus / moins */}
              {rules.length > 8 && (
                <div style={{ textAlign:'center', padding:'8px 0',
                  borderTop:'1px solid rgba(255,255,255,0.05)' }}>
                  <button onClick={() => setExpanded(e => !e)}
                    style={{ fontSize:10, fontFamily:'Fira Code', color:'var(--text-muted)',
                      background:'transparent', border:'none', cursor:'pointer' }}>
                    {expanded ? `▲ Masquer (${rules.length - 8} règles)` : `▼ Voir ${rules.length - 8} règles supplémentaires`}
                  </button>
                </div>
              )}
            </div>
          )
      }

      {/* Légende rapide */}
      {!loading && rules.length > 0 && (
        <div style={{ padding:'8px 14px', borderTop:'1px solid rgba(255,255,255,0.05)',
          fontFamily:'Fira Code', fontSize:9, color:'var(--text-dim)',
          display:'flex', gap:14, flexWrap:'wrap', background:'rgba(255,255,255,0.01)' }}>
          <span><span style={{ color:'#FF2D55' }}>■</span> FP ≥ 50% — supprimer</span>
          <span><span style={{ color:'#FFB800' }}>■</span> FP ≥ 20% — à surveiller</span>
          <span><span style={{ color:'#FFCC00' }}>■</span> FP &gt; 5% — bruit acceptable</span>
          <span><span style={{ color:'#00FF94' }}>■</span> FP ≤ 5% — objectif atteint</span>
          <span style={{ marginLeft:'auto' }}>Données : 30 derniers jours · min. 2 alertes/règle</span>
        </div>
      )}
    </div>
  )
}

// ═══════════════════════════════════════════════════════════════════════════════
//  COMPOSANT : Réduction du bruit — 4 optimisations applicables
// ═══════════════════════════════════════════════════════════════════════════════
const NOISE_OPS = [
  { key:'score_ia',    num:'1', label:'Seuil de score IA',       desc:'Auto-ignorer les alertes avec score IA < 20% (bruit réseau connu)',                      detail:'Cible les alertes non scorées ou dont le score_risque est inférieur à 20%. Jamais appliqué sur critique / élevée.' },
  { key:'whitelist',  num:'2', label:'Whitelist interne',        desc:'Exclure les IPs internes de confiance (192.168.10.x) des règles de scan',               detail:'Marque comme faux positifs les alertes dont l\'IP source correspond au préfixe réseau interne configuré (WHITELIST_IPS).' },
  { key:'dedup_host', num:'3', label:'Déduplication renforcée',  desc:'Grouper les alertes du même hôte dans une fenêtre de 15 min (garder les 2 plus récentes)', detail:'Si un hôte génère plus de 5 alertes en 15 min, seules les 2 plus récentes sont conservées. Protège contre les tempêtes d\'événements.' },
  { key:'correlation',num:'4', label:'Corrélation multi-règles', desc:'N\'alerter que si 3+ règles Wazuh distinctes se déclenchent en 60s (chaîne d\'attaque)', detail:'Une alerte isolée est ignorée si son agent n\'a pas déclenché au moins 3 règles distinctes en 60 secondes — filtre les sondes de port ponctuelles.' },
]

function NoiseReductionPanel() {
  const { user } = useAuth()
  const isSuperv = user?.role === 'admin' || user?.role === 'superviseur'
  const [applying, setApplying] = useState(null)   // key de l'op en cours, ou 'all'
  const [results,  setResults]  = useState({})      // { score_ia: 12, whitelist: 5, … }
  const [err,      setErr]      = useState('')

  const apply = async (keys) => {
    const k = keys.length === 1 ? keys[0] : 'all'
    setApplying(k); setErr('')
    try {
      const r = await api.post('/alertes/optimiser', { liste: keys })
      const newStats = r.data?.stats || {}
      setResults(prev => ({ ...prev, ...newStats }))
    } catch (e) {
      setErr(e.response?.data?.erreur || e.message)
    } finally { setApplying(null) }
  }

  return (
    <div style={{ borderRadius:10, border:'1px solid rgba(255,184,0,0.2)', overflow:'hidden' }}>
      {/* En-tête */}
      <div style={{ padding:'9px 14px', background:'rgba(255,184,0,0.06)', borderBottom:'1px solid rgba(255,184,0,0.2)', display:'flex', alignItems:'center', justifyContent:'space-between' }}>
        <span style={{ fontSize:12, fontWeight:700, color:'#FFB800', fontFamily:'Outfit' }}>
          📉 Réduction du bruit et des faux positifs
        </span>
        {isSuperv && (
          <button
            onClick={() => apply(NOISE_OPS.map(o => o.key))}
            disabled={!!applying}
            style={{ padding:'4px 12px', borderRadius:6, fontSize:11, fontFamily:'Fira Code', fontWeight:700, border:'1px solid rgba(255,184,0,0.4)', background: applying==='all' ? 'rgba(255,184,0,0.2)' : 'rgba(255,184,0,0.1)', color:'#FFB800', cursor: applying ? 'not-allowed' : 'pointer', opacity: applying ? 0.6 : 1, transition:'all 0.15s' }}>
            {applying === 'all' ? '⏳ En cours…' : '⚡ Tout appliquer'}
          </button>
        )}
      </div>

      {err && (
        <div style={{ padding:'8px 14px', background:'rgba(255,45,85,0.08)', borderBottom:'1px solid rgba(255,45,85,0.2)', fontSize:11, color:'#FF2D55', fontFamily:'Fira Code' }}>
          ❌ {err}
        </div>
      )}

      {/* Liste des optimisations */}
      <div style={{ padding:'10px 14px', display:'flex', flexDirection:'column', gap:10 }}>
        {NOISE_OPS.map(op => {
          const res = results[op.key]
          const count = typeof res === 'number' ? res : null
          const hasError = res?.erreur
          const isDone = count !== null && !hasError

          return (
            <div key={op.key} style={{ display:'flex', gap:10, alignItems:'flex-start', padding:'8px 10px', borderRadius:8, background:'rgba(255,184,0,0.03)', border:'1px solid rgba(255,184,0,0.1)' }}>
              {/* Numéro */}
              <div style={{ width:22, height:22, borderRadius:'50%', flexShrink:0, marginTop:1,
                background: isDone ? 'rgba(0,255,148,0.15)' : 'rgba(255,184,0,0.15)',
                border:`1px solid ${isDone ? 'rgba(0,255,148,0.4)' : 'rgba(255,184,0,0.3)'}`,
                display:'flex', alignItems:'center', justifyContent:'center',
                fontSize:10, fontFamily:'Fira Code', fontWeight:900,
                color: isDone ? '#00FF94' : '#FFB800' }}>
                {isDone ? '✓' : op.num}
              </div>

              {/* Contenu */}
              <div style={{ flex:1, minWidth:0 }}>
                <div style={{ fontFamily:'Outfit', fontWeight:700, fontSize:12, color:'var(--text-primary)', marginBottom:2 }}>
                  {op.label}
                  {isDone && <span style={{ marginLeft:8, fontSize:10, color:'#00FF94', fontFamily:'Fira Code' }}>{count} alerte{count!==1?'s':''} traitée{count!==1?'s':''}</span>}
                  {hasError && <span style={{ marginLeft:8, fontSize:10, color:'#FF2D55', fontFamily:'Fira Code' }}>erreur</span>}
                </div>
                <div style={{ fontFamily:'Fira Code', fontSize:10, color:'rgba(232,244,255,0.45)', lineHeight:1.5 }}>{op.desc}</div>
                <div style={{ fontFamily:'Fira Code', fontSize:9.5, color:'rgba(232,244,255,0.28)', lineHeight:1.4, marginTop:3 }}>{op.detail}</div>
              </div>

              {/* Bouton Appliquer individuel */}
              {isSuperv && (
                <button
                  onClick={() => apply([op.key])}
                  disabled={!!applying}
                  style={{ flexShrink:0, padding:'4px 10px', borderRadius:6, fontSize:10, fontFamily:'Fira Code', fontWeight:700,
                    border:`1px solid ${isDone ? 'rgba(0,255,148,0.3)' : 'rgba(255,184,0,0.3)'}`,
                    background: isDone ? 'rgba(0,255,148,0.08)' : 'rgba(255,184,0,0.08)',
                    color: isDone ? '#00FF94' : '#FFB800',
                    cursor: applying ? 'not-allowed' : 'pointer',
                    opacity: applying ? 0.5 : 1, transition:'all 0.15s', whiteSpace:'nowrap' }}>
                  {applying === op.key ? '⏳' : isDone ? '↺ Ré-appliquer' : 'Appliquer'}
                </button>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}

// ═══════════════════════════════════════════════════════════════════════════════
//  TAB: ANALYSE SOC — Architecte SIEM Senior
// ═══════════════════════════════════════════════════════════════════════════════
function TabAnalyse({ cfg }) {
  const [overview,    setOverview]    = useState(null)
  const [stats,       setStats]       = useState(null)
  const [users,       setUsers]       = useState([])
  const [pfConnecte,  setPfConnecte]  = useState(null) // null=inconnu, true/false
  const [loading,     setLoading]     = useState(true)
  const [expanded,    setExpanded]    = useState({ risques:true, optim:true, gouv:false, roadmap:false })

  useEffect(() => {
    Promise.all([
      api.get('/dashboard/overview').catch(()   => ({ data: null })),
      api.get('/settings/stats').catch(()       => ({ data: null })),
      api.get('/settings/users').catch(()       => ({ data: []   })),
      api.post('/settings/test/pfsense').catch(() => ({ data: { connecte: false } })),
    ]).then(([ov, st, us, pf]) => {
      setOverview(ov.data)
      setStats(st.data)
      setUsers(us.data || [])
      setPfConnecte(pf.data?.connecte === true)
    }).finally(() => setLoading(false))
  }, [])

  if (loading) return <div style={{ textAlign:'center', padding:60 }}><Spin/></div>

  // ── Données brutes ─────────────────────────────────────────────────────────
  const wazuh       = cfg.wazuh    || {}
  const ai_cfg      = cfg.ai       || {}
  const sync        = cfg.sync     || {}
  const jwtCfg      = cfg.jwt      || {}
  const pfsense     = cfg.pfsense  || {}
  const wazuhOK     = overview?.wazuh?.connecte    === true
  const aiOK        = overview?.aiEngine?.connecte === true
  const totalAl     = parseInt(stats?.alertes?.total)     || 0
  const nouvelles   = parseInt(stats?.alertes?.nouvelles) || 0
  const resolues    = parseInt(stats?.alertes?.resolues)  || 0
  const syncSec     = parseInt(sync.interval)             || 30
  const jwtExp      = jwtCfg.expires_in || '8h'
  const admins      = users.filter(u => u.role === 'admin'       && u.actif)
  const superviseurs= users.filter(u => u.role === 'superviseur' && u.actif)

  // ── Génération des findings ────────────────────────────────────────────────
  const F = []
  const POIDS = { CRITICAL:25, HIGH:15, MEDIUM:7, LOW:3 }

  if (!wazuhOK)
    F.push({ sev:'CRITICAL', cat:'Disponibilité', icon:'🔴',
      title:'Wazuh Manager hors ligne',
      desc:`L'API Wazuh (${wazuh.host||'?'}:${wazuh.port||'55000'}) est injoignable. Le SIEM est aveugle — aucun événement collecté, aucune alerte générée.`,
      rec:`Vérifier l'état du service ossec sur ${wazuh.host||'?'} (systemctl status wazuh-manager), les credentials (user: ${wazuh.user||'wazuh'}), et la connectivité réseau port ${wazuh.port||55000}.`,
      ref:'ISO 27001 A.12.6 · NIST SP800-137 DE.CM-1' })

  if (!aiOK)
    F.push({ sev:'HIGH', cat:'Détection IA', icon:'🤖',
      title:'AI Engine hors ligne — classification ML désactivée',
      desc:'Sans le moteur ML, les alertes Wazuh ne sont pas scorées par confiance. Les menaces de type DDoS, BruteForce et Injection ne sont pas discriminées des faux positifs.',
      rec:`Démarrer l'API Python : cd ai-engine-ml && uvicorn app:app --host 0.0.0.0 --port 8000. Vérifier que ML_READY=True au démarrage.`,
      ref:'MITRE ATT&CK Detect · NIST DE.CM-4 · ISO 27001 A.12.2' })

  if (wazuh.verify_ssl === 'false')
    F.push({ sev:'HIGH', cat:'Sécurité réseau', icon:'🔓',
      title:'Certificat SSL Wazuh non vérifié (MITM possible)',
      desc:`verify_ssl=false sur la connexion à ${wazuh.host}:${wazuh.port} expose les credentials Wazuh et les données d'alertes aux attaques Man-in-the-Middle sur le réseau interne.`,
      rec:`Importer le certificat CA Wazuh (/var/ossec/etc/sslmanager.cert) dans le backend Node.js et passer verify_ssl=true dans l'onglet Connexions.`,
      ref:'ISO 27001 A.14.1.2 · NIST SC-8 · TLS 1.2+' })

  if (syncSec > 120)
    F.push({ sev:'MEDIUM', cat:'Performance', icon:'⏱',
      title:`Délai de synchronisation élevé (${syncSec}s)`,
      desc:`Avec ${syncSec}s entre chaque pull Wazuh, une attaque en cours peut se propager ${syncSec}s avant d'apparaître dans le dashboard et déclencher la réponse active.`,
      rec:`Réduire l'intervalle à 30s (production critique) ou 60s (surveillance légère) dans l'onglet Synchronisation. Valeur actuelle acceptable uniquement en dev/test.`,
      ref:'NIST SP800-137 · ISO 27001 A.16.1.2 — MTTD (Mean Time To Detect)' })

  if (syncSec < 15)
    F.push({ sev:'LOW', cat:'Performance', icon:'⚡',
      title:`Synchronisation trop fréquente (${syncSec}s) — surcharge potentielle`,
      desc:`Un intervalle sous 15s génère des connexions PostgreSQL excessives et peut saturer l'API REST Wazuh (rate limiting).`,
      rec:'Minimum recommandé : 15s. Valeur optimale : 30s couplée aux broadcasts WebSocket pour les alertes critiques temps réel.',
      ref:'Bonne pratique Wazuh API · PostgreSQL connection pooling' })

  const jwtLong = ['7d','30d','48h','72h'].some(v => jwtExp.includes(v)) || parseInt(jwtExp) >= 24
  if (jwtLong)
    F.push({ sev:'MEDIUM', cat:'Sécurité session', icon:'🔑',
      title:`Token JWT longue durée (${jwtExp}) — révocation impossible`,
      desc:`Un JWT ne peut pas être invalidé avant son expiration naturelle. Si un token de ${jwtExp} est volé, l'attaquant conserve l'accès SOC sans pouvoir l'interrompre.`,
      rec:'Réduire à 4–8h pour les analystes, 2h pour les admins. Envisager une liste de révocation (table DB blacklist ou Redis) pour forcer la déconnexion immédiate.',
      ref:'ISO 27001 A.9.4 · OWASP A07:2021 · RFC 7519' })

  if (totalAl > 0 && nouvelles / totalAl > 0.5)
    F.push({ sev:'HIGH', cat:'Opérationnel SOC', icon:'🌊',
      title:`Alert fatigue — ${Math.round(nouvelles/totalAl*100)}% non traitées (${nouvelles.toLocaleString('fr-FR')} alertes)`,
      desc:`${Math.round(nouvelles/totalAl*100)}% des alertes sont en statut "nouvelle" et non traitées. Ce backlog non géré masque les vraies menaces critiques et épuise l'équipe SOC.`,
      rec:'Configurer l\'auto-résolution IA des alertes à faible score (< 30%). Affiner les règles Wazuh pour réduire le bruit. Planifier des sessions de triage quotidiennes (max 30 min).',
      ref:'MITRE D3FEND · CIS Control 6 — Gestion des alertes' })

  if (admins.length === 1)
    F.push({ sev:'MEDIUM', cat:'Gouvernance', icon:'👤',
      title:'Administrateur unique — Single Point of Failure',
      desc:`Un seul compte admin actif (${admins[0]?.prenom||''} ${admins[0]?.nom||''}). En cas d'absence ou de départ, aucun autre compte ne peut administrer le SIEM.`,
      rec:'Créer un second compte administrateur de secours. Stocker les credentials dans un gestionnaire sécurisé (KeePass, Vaultwarden). Documenter la procédure d\'urgence.',
      ref:'ISO 27001 A.9.2 · CIS Control 5 · Continuité opérationnelle' })

  if (superviseurs.length === 0)
    F.push({ sev:'MEDIUM', cat:'Gouvernance', icon:'🏛',
      title:'Absence de superviseur SOC — escalade non structurée',
      desc:'Sans superviseur, les analystes escaladent directement vers l\'admin pour chaque incident. L\'administrateur devient goulot d\'étranglement opérationnel.',
      rec:'Créer au moins 1 compte superviseur (onglet Utilisateurs) pour assurer la validation des incidents critiques sans droit admin complet.',
      ref:'ISO 27001 A.6.1 · NIST RS.CO-3 — Communication des incidents' })

  // pfSense : finding uniquement si la connexion réelle a échoué (ou n'a pas été testée)
  if (pfConnecte === false)
    F.push({ sev:'LOW', cat:'Intégration réseau', icon:'🛡',
      title:'pfSense non authentifié — périmètre réseau non contrôlé',
      desc:'Sans credentials pfSense valides, les blocages IP au niveau du pare-feu périmétrique doivent être faits manuellement, rallongeant le temps de confinement.',
      rec:'Configurer les credentials pfSense (onglet Connexions) pour activer l\'isolation réseau automatique lors des incidents de type "propagation latérale".',
      ref:'CIS Control 13 · MITRE ATT&CK TA0011 — Command & Control' })

  F.sort((a, b) => ({ CRITICAL:0, HIGH:1, MEDIUM:2, LOW:3 }[a.sev] - { CRITICAL:0, HIGH:1, MEDIUM:2, LOW:3 }[b.sev]))

  // Score de conformité
  const deducts = F.reduce((acc, f) => acc + (POIDS[f.sev] || 0), 0)
  const score = Math.max(0, 100 - deducts)
  const scoreColor = score >= 80 ? '#00FF94' : score >= 60 ? '#FFB800' : '#FF2D55'
  const scoreLabel = score >= 80 ? 'BON' : score >= 60 ? 'À AMÉLIORER' : 'CRITIQUE'

  const toggle = key => setExpanded(p => ({ ...p, [key]: !p[key] }))

  const SEV_STYLE = {
    CRITICAL: { bg:'rgba(255,45,85,0.1)',   border:'rgba(255,45,85,0.3)',   color:'#FF2D55' },
    HIGH:     { bg:'rgba(255,107,53,0.1)',  border:'rgba(255,107,53,0.3)',  color:'#FF6B35' },
    MEDIUM:   { bg:'rgba(255,184,0,0.1)',   border:'rgba(255,184,0,0.3)',   color:'#FFB800' },
    LOW:      { bg:'rgba(139,157,195,0.08)',border:'rgba(139,157,195,0.2)', color:'#8B9DC3' },
  }

  const AccordionHeader = ({ sKey, title, badge, count }) => (
    <div onClick={() => toggle(sKey)}
      style={{
        display:'flex', alignItems:'center', justifyContent:'space-between',
        padding:'11px 16px', cursor:'pointer', userSelect:'none',
        background: expanded[sKey] ? 'rgba(0,229,255,0.06)' : 'var(--bg-surface)',
        border:'1px solid var(--border-dim)',
        borderRadius: expanded[sKey] ? '10px 10px 0 0' : 10,
        transition:'all 0.13s',
      }}>
      <div style={{ display:'flex', alignItems:'center', gap:8 }}>
        <span style={{ fontSize:15 }}>{badge}</span>
        <span style={{ fontSize:13, fontWeight:800, color:'var(--text-primary)', fontFamily:'Outfit' }}>{title}</span>
        {count !== undefined && <span style={{ fontSize:11, fontFamily:'Fira Code', color:'var(--text-muted)' }}>({count})</span>}
      </div>
      <span style={{ color:'var(--text-muted)', fontSize:11 }}>{expanded[sKey] ? '▲' : '▼'}</span>
    </div>
  )

  const panelStyle = {
    border:'1px solid var(--border-dim)', borderTop:'none',
    borderRadius:'0 0 10px 10px', padding:16,
    background:'var(--bg-surface)', display:'flex', flexDirection:'column', gap:10,
  }

  return (
    <div style={{ display:'flex', flexDirection:'column', gap:14 }}>

      {/* ── Score global ─────────────────────────────────────────────────── */}
      <div style={{ background:'var(--bg-surface)', border:`1px solid ${scoreColor}40`, borderRadius:12, padding:18, display:'flex', alignItems:'center', gap:20 }}>
        {/* Jauge SVG */}
        <div style={{ position:'relative', width:72, height:72, flexShrink:0 }}>
          <svg viewBox="0 0 72 72" style={{ width:'100%', height:'100%', transform:'rotate(-90deg)' }}>
            <circle cx="36" cy="36" r="28" fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth="8"/>
            <circle cx="36" cy="36" r="28" fill="none" stroke={scoreColor} strokeWidth="8"
              strokeDasharray={`${2*Math.PI*28*score/100} 999`} strokeLinecap="round"
              style={{ filter:`drop-shadow(0 0 6px ${scoreColor}90)`, transition:'stroke-dasharray 0.8s ease' }}/>
          </svg>
          <div style={{ position:'absolute', inset:0, display:'flex', alignItems:'center', justifyContent:'center',
            fontFamily:'Fira Code', fontSize:17, fontWeight:900, color:scoreColor }}>{score}</div>
        </div>
        <div style={{ flex:1 }}>
          <div style={{ fontFamily:'Outfit', fontWeight:900, fontSize:15, color:'var(--text-primary)', marginBottom:2 }}>
            Score de conformité SOC —&nbsp;
            <span style={{ color:scoreColor }}>{scoreLabel}</span>
          </div>
          <div style={{ fontFamily:'Fira Code', fontSize:10, color:'var(--text-muted)', marginBottom:10, letterSpacing:'0.04em' }}>
            ANALYSE BASÉE SUR LES DONNÉES RÉELLES DU SYSTÈME · ISO 27001 · NIST CSF 2.0 · MITRE ATT&CK
          </div>
          <div style={{ display:'flex', gap:7, flexWrap:'wrap' }}>
            {[['CRITICAL','#FF2D55'], ['HIGH','#FF6B35'], ['MEDIUM','#FFB800'], ['LOW','#8B9DC3']].map(([sev, col]) => {
              const cnt = F.filter(f=>f.sev===sev).length
              return cnt > 0 ? (
                <span key={sev} style={{ fontSize:11, fontFamily:'Fira Code', color:col,
                  background:`${col}15`, border:`1px solid ${col}40`, borderRadius:5, padding:'2px 9px' }}>
                  {cnt} {sev}
                </span>
              ) : null
            })}
            {F.length === 0 && <span style={{ color:'#00FF94', fontFamily:'Fira Code', fontSize:12 }}>✅ Configuration conforme — aucun problème détecté</span>}
          </div>
        </div>
        <div style={{ fontFamily:'Fira Code', fontSize:10, color:'var(--text-muted)', textAlign:'right', flexShrink:0 }}>
          <div style={{ marginBottom:3 }}>Résolu: <span style={{ color:'#00FF94' }}>{resolues.toLocaleString('fr-FR')}</span></div>
          <div style={{ marginBottom:3 }}>Nouvelles: <span style={{ color:'#FFB800' }}>{nouvelles.toLocaleString('fr-FR')}</span></div>
          <div>Total: <span style={{ color:'#00E5FF' }}>{totalAl.toLocaleString('fr-FR')}</span></div>
        </div>
      </div>

      {/* ── SECTION 1 — Risques ─────────────────────────────────────────── */}
      <div>
        <AccordionHeader sKey="risques" title="Analyse des risques et failles" badge="🔍" count={F.length}/>
        {expanded.risques && (
          <div style={panelStyle}>
            {F.length === 0
              ? <p style={{ color:'#00FF94', fontFamily:'Fira Code', fontSize:13, margin:0, padding:'8px 0' }}>
                  ✅ Aucune faille critique détectée dans la configuration actuelle.
                </p>
              : F.map((f, i) => {
                  const s = SEV_STYLE[f.sev]
                  return (
                    <div key={i} style={{ background:s.bg, border:`1px solid ${s.border}`, borderRadius:10, padding:'12px 16px' }}>
                      <div style={{ display:'flex', alignItems:'flex-start', gap:10 }}>
                        <span style={{ fontSize:18, flexShrink:0, marginTop:2 }}>{f.icon}</span>
                        <div style={{ flex:1 }}>
                          <div style={{ display:'flex', alignItems:'center', gap:7, marginBottom:5, flexWrap:'wrap' }}>
                            <span style={{ fontFamily:'Outfit', fontWeight:800, fontSize:13, color:'var(--text-primary)' }}>{f.title}</span>
                            <span style={{ fontSize:10, fontFamily:'Fira Code', color:s.color,
                              background:`${s.color}20`, border:`1px solid ${s.border}`, borderRadius:4, padding:'1px 7px', flexShrink:0 }}>
                              {f.sev}
                            </span>
                            <span style={{ fontSize:10, fontFamily:'Fira Code', color:'var(--text-muted)', background:'rgba(255,255,255,0.04)', borderRadius:4, padding:'1px 6px' }}>{f.cat}</span>
                          </div>
                          <p style={{ fontFamily:'Fira Code', fontSize:11, color:'rgba(232,244,255,0.6)', margin:'0 0 7px', lineHeight:1.55 }}>{f.desc}</p>
                          <div style={{ fontFamily:'Fira Code', fontSize:11, color:'#00E5FF', lineHeight:1.45, marginBottom:5 }}>
                            ➜ {f.rec}
                          </div>
                          <div style={{ fontSize:10, fontFamily:'Fira Code', color:'var(--text-muted)', opacity:0.7 }}>📋 {f.ref}</div>
                        </div>
                      </div>
                    </div>
                  )
                })
            }
          </div>
        )}
      </div>

      {/* ── SECTION 2 — Optimisations ───────────────────────────────────── */}
      <div>
        <AccordionHeader sKey="optim" title="Recommandations d'optimisation technique" badge="⚙️"/>
        {expanded.optim && (
          <div style={panelStyle}>
            {/* Rétention */}
            <RetentionPanel/>

            {/* Sync */}
            <div style={{ borderRadius:10, border:'1px solid var(--border-dim)', overflow:'hidden' }}>
              <div style={{ padding:'9px 14px', background:'rgba(0,255,148,0.05)', borderBottom:'1px solid var(--border-dim)', fontSize:12, fontWeight:700, color:'#00FF94', fontFamily:'Outfit' }}>
                🔄 État de la synchronisation
              </div>
              <div style={{ padding:14, display:'flex', flexDirection:'column', gap:0 }}>
                {[
                  ['Intervalle actuel', `${syncSec}s`, syncSec <= 30 ? '✅ Optimal' : syncSec <= 60 ? '⚠️ Acceptable' : '❌ Trop élevé'],
                  ['Fenêtre déduplication', `${sync.resolution_window||4}h`, parseInt(sync.resolution_window||4) >= 4 ? '✅ Correct' : '⚠️ Trop court'],
                  ['WebSocket temps réel', 'Actif', '✅ Broadcasts actifs'],
                  ['Batch alertes/cycle', '200 alertes', '✅ Adapté au volume LAB'],
                  ['JWT expiration', jwtExp, !jwtLong ? '✅ Durée raisonnable' : '⚠️ Réduire à 4–8h'],
                  ['SSL Wazuh', wazuh.verify_ssl==='true' ? 'Activé' : 'Désactivé', wazuh.verify_ssl==='true' ? '✅ Sécurisé' : '❌ Vulnérable MITM'],
                ].map((row, ri) => (
                  <div key={ri} style={{ display:'flex', justifyContent:'space-between', alignItems:'center',
                    padding:'7px 0', borderBottom: ri < 5 ? '1px solid rgba(255,255,255,0.04)' : 'none',
                    fontFamily:'Fira Code', fontSize:11 }}>
                    <span style={{ color:'var(--text-muted)' }}>{row[0]}</span>
                    <span style={{ color:'var(--text-secondary)' }}>{row[1]}</span>
                    <span style={{ fontWeight:700, color: row[2].startsWith('✅') ? '#00FF94' : row[2].startsWith('⚠️') ? '#FFB800' : '#FF2D55' }}>
                      {row[2]}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Révision des règles Wazuh */}
            <WazuhRulesPanel/>

            {/* Réduction du bruit */}
            <NoiseReductionPanel/>
          </div>
        )}
      </div>

      {/* ── SECTION 3 — Gouvernance & Conformité ────────────────────────── */}
      <div>
        <AccordionHeader sKey="gouv" title="Gouvernance — Matrice RBAC & Cadres de conformité" badge="🏛"/>
        {expanded.gouv && (
          <div style={panelStyle}>
            {/* RBAC */}
            <div style={{ borderRadius:10, border:'1px solid var(--border-dim)', overflow:'hidden' }}>
              <div style={{ padding:'9px 14px', background:'rgba(0,229,255,0.05)', borderBottom:'1px solid var(--border-dim)', fontSize:12, fontWeight:700, color:'#00E5FF', fontFamily:'Outfit' }}>
                🔐 Matrice RBAC — Contrôle d'accès par rôle (INTECH SIEM v3)
              </div>
              <div style={{ padding:14, overflowX:'auto' }}>
                <table style={{ width:'100%', borderCollapse:'collapse', fontFamily:'Fira Code', fontSize:11 }}>
                  <thead>
                    <tr style={{ borderBottom:'1px solid var(--border-dim)' }}>
                      <th style={{ textAlign:'left', padding:'6px 10px', color:'var(--text-muted)' }}>Fonctionnalité</th>
                      <th style={{ textAlign:'center', padding:'6px 10px', color:'#FF2D55' }}>👑 Admin</th>
                      <th style={{ textAlign:'center', padding:'6px 10px', color:'#FFB800' }}>🎖 Superviseur</th>
                      <th style={{ textAlign:'center', padding:'6px 10px', color:'#00E5FF' }}>🔵 Analyste</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[
                      ['Consulter alertes / agents / incidents', '✅','✅','✅'],
                      ['Résoudre / ignorer alertes',            '✅','✅','✅'],
                      ['Déclencher réponse active (AR)',        '✅','✅','❌'],
                      ['Gérer & fermer incidents',              '✅','✅','✅'],
                      ['Exporter rapports IA (PDF/JSON)',       '✅','✅','✅'],
                      ['Voir paramètres système (lecture)',     '✅','✅','❌'],
                      ['Modifier paramètres SIEM',             '✅','❌','❌'],
                      ['Gérer les utilisateurs (CRUD)',        '✅','❌','❌'],
                      ['Purger base de données',               '✅','❌','❌'],
                      ['Forcer synchronisation Wazuh',         '✅','❌','❌'],
                      ['Voir logs d\'audit complets',          '✅','✅','❌'],
                      ['Analyse SOC (cet onglet)',             '✅','✅','❌'],
                    ].map((row, ri) => (
                      <tr key={ri} style={{ borderBottom:'1px solid rgba(255,255,255,0.04)', background: ri%2===0 ? 'transparent' : 'rgba(255,255,255,0.015)' }}>
                        <td style={{ padding:'6px 10px', color:'var(--text-secondary)' }}>{row[0]}</td>
                        {[row[1], row[2], row[3]].map((cell, ci) => (
                          <td key={ci} style={{ padding:'6px 10px', textAlign:'center', color: cell==='✅' ? '#00FF94' : cell==='❌' ? '#FF2D55' : '#FFB800', fontWeight:700 }}>
                            {cell}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div style={{ padding:'8px 14px', borderTop:'1px solid var(--border-dim)', display:'flex', gap:12, flexWrap:'wrap' }}>
                {[
                  { role:'Admin', count:admins.length, color:'#FF2D55' },
                  { role:'Superviseur', count:superviseurs.length, color:'#FFB800' },
                  { role:'Analyste', count:users.filter(u=>u.role==='analyste'&&u.actif).length, color:'#00E5FF' },
                ].map(r => (
                  <div key={r.role} style={{ fontFamily:'Fira Code', fontSize:11, display:'flex', alignItems:'center', gap:6 }}>
                    <span style={{ width:8, height:8, borderRadius:'50%', background:r.color, display:'inline-block' }}/>
                    <span style={{ color:r.color }}>{r.count} {r.role}{r.count > 1 ? 's' : ''}</span>
                    <span style={{ color:'var(--text-muted)' }}>actif{r.count > 1 ? 's' : ''}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Cadres conformité */}
            <div>
              <h4 style={{ fontFamily:'Outfit', fontWeight:800, fontSize:13, color:'var(--text-primary)', margin:'4px 0 10px' }}>Alignement cadres de sécurité</h4>
              <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:10 }}>
                {[
                  { name:'ISO 27001:2022',   color:'#00E5FF',  ok: wazuhOK && !F.some(f=>f.sev==='CRITICAL'),
                    items:['A.9.4 — RBAC configuré','A.12.4 — Logs d\'audit actifs','A.16.1 — Gestion des incidents','A.14 — Sécurité développement'] },
                  { name:'NIST CSF 2.0',     color:'#7B61FF',  ok: wazuhOK && aiOK,
                    items:['ID.AM — Inventaire agents','DE.CM — Détection continue','RS.AN — Analyse incidents','PR.AC — Contrôle accès'] },
                  { name:'MITRE ATT&CK',     color:'#FF6B35',  ok: aiOK,
                    items:['Detect: 14 techniques couvertes','Contain: AR iptables/hosts','T1562 — Réponse active','T1059 — Exécution détectée IA'] },
                  { name:'RGPD / NIS2',      color:'#00FF94',  ok: parseInt(stats?.audit_logs?.total||0) > 0,
                    items:['Journalisation accès SOC','Notification incidents 72h','Minimisation des données','Rétention limitée et documentée'] },
                ].map(f => (
                  <div key={f.name} style={{ border:`1px solid ${f.color}30`, borderRadius:10, padding:'12px 14px', background:`${f.color}07` }}>
                    <div style={{ display:'flex', alignItems:'center', gap:7, marginBottom:8 }}>
                      <span style={{ fontSize:13 }}>{f.ok ? '✅' : '⚠️'}</span>
                      <span style={{ fontFamily:'Outfit', fontWeight:800, fontSize:12, color:f.color }}>{f.name}</span>
                    </div>
                    <div style={{ display:'flex', flexDirection:'column', gap:3 }}>
                      {f.items.map(item => (
                        <div key={item} style={{ fontFamily:'Fira Code', fontSize:10, color:'rgba(232,244,255,0.5)', display:'flex', gap:5, alignItems:'flex-start', lineHeight:1.3 }}>
                          <span style={{ color:f.color, flexShrink:0 }}>›</span><span>{item}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* ── SECTION 4 — Feuille de route ────────────────────────────────── */}
      <div>
        <AccordionHeader sKey="roadmap" title="Feuille de route d'implémentation" badge="🗺"/>
        {expanded.roadmap && (
          <div style={panelStyle}>
            {(() => {
              const bySev = {
                CRITICAL: F.filter(f => f.sev==='CRITICAL'),
                HIGH:     F.filter(f => f.sev==='HIGH'),
                MEDIUM:   F.filter(f => f.sev==='MEDIUM'),
                LOW:      F.filter(f => f.sev==='LOW'),
              }

              const phases = [
                ...(bySev.CRITICAL.length ? [{ phase:'IMMÉDIAT (< 24h)', prio:1, color:'#FF2D55', impact:'Critique — SIEM non opérationnel',
                  items: bySev.CRITICAL.map(f=>`[${f.cat}] ${f.title.split(' — ')[0]}`) }] : []),
                ...(bySev.HIGH.length     ? [{ phase:'COURT TERME (7 jours)', prio:2, color:'#FF6B35', impact:'Élevé — Failles de sécurité actives',
                  items: bySev.HIGH.map(f=>`[${f.cat}] ${f.title.split(' — ')[0]}`) }] : []),
                ...(bySev.MEDIUM.length   ? [{ phase:'MOYEN TERME (30 jours)', prio:3, color:'#FFB800', impact:'Moyen — Gouvernance et performance',
                  items: bySev.MEDIUM.map(f=>`[${f.cat}] ${f.title.split(' — ')[0]}`) }] : []),
                // Phase CONTINU rendue par composant dédié — voir <ContinuousImprovementPanel/>

                ...(bySev.LOW.length ? [{ phase:'OPTIMISATION (90 jours)', prio:5, color:'#8B9DC3', impact:'Faible — Améliorations qualité',
                  items: bySev.LOW.map(f=>`[${f.cat}] ${f.title.split(' — ')[0]}`) }] : []),
              ]

              return phases.map((step, si) => (
                <div key={si} style={{ borderRadius:10, border:`1px solid ${step.color}25`, overflow:'hidden' }}>
                  <div style={{ padding:'9px 14px', background:`${step.color}0D`, display:'flex', alignItems:'center', justifyContent:'space-between' }}>
                    <div style={{ display:'flex', alignItems:'center', gap:9 }}>
                      <div style={{ width:24, height:24, borderRadius:'50%', background:`${step.color}25`, border:`1px solid ${step.color}60`,
                        display:'flex', alignItems:'center', justifyContent:'center', fontSize:11, fontWeight:900, color:step.color, flexShrink:0 }}>
                        {step.prio}
                      </div>
                      <span style={{ fontFamily:'Outfit', fontWeight:800, fontSize:12, color:step.color }}>{step.phase}</span>
                    </div>
                    <span style={{ fontFamily:'Fira Code', fontSize:10, color:'rgba(232,244,255,0.4)' }}>{step.impact}</span>
                  </div>
                  <div style={{ padding:'10px 14px', display:'flex', flexDirection:'column', gap:5 }}>
                    {step.items.map((item, ii) => (
                      <div key={ii} style={{ display:'flex', alignItems:'flex-start', gap:8, fontFamily:'Fira Code', fontSize:11, color:'var(--text-secondary)', lineHeight:1.45 }}>
                        <span style={{ color:step.color, flexShrink:0, marginTop:1 }}>›</span>
                        <span>{item}</span>
                      </div>
                    ))}
                  </div>
                </div>
              ))
            })()}

            <ContinuousImprovementPanel/>

            <div style={{ marginTop:4, padding:'10px 14px', borderRadius:9, background:'rgba(0,229,255,0.04)', border:'1px solid rgba(0,229,255,0.12)', fontFamily:'Fira Code', fontSize:11, color:'var(--text-muted)', lineHeight:1.55 }}>
              💡 <strong style={{ color:'var(--text-secondary)' }}>Priorité absolue :</strong> Toujours maintenir Wazuh + AI Engine connectés avant toute autre optimisation. Un SIEM sans collecte ni classification est pire qu'une absence de SIEM.
            </div>
          </div>
        )}
      </div>

    </div>
  )
}

// ═══════════════════════════════════════════════════════════════════════════════
//  COMPOSANT PRINCIPAL — SettingsModal
// ═══════════════════════════════════════════════════════════════════════════════
export default function SettingsModal({ onClose }) {
  const { user } = useAuth()
  const isAdmin   = user?.role === 'admin'
  const isSuperv  = isAdmin || user?.role === 'superviseur'

  const [tab, setTab]     = useState('connexion')
  const [cfg, setCfg]     = useState({})
  const [loading, setLoading] = useState(true)
  const [saving, setSaving]   = useState(false)
  const [saved, setSaved]     = useState(false)
  const savedTimer = useRef(null)

  // Charger la config initiale
  useEffect(() => {
    api.get('/settings')
      .then(r => setCfg(r.data))
      .catch(() => {})
      .finally(() => setLoading(false))
  }, [])

  // Fermer sur Escape
  useEffect(() => {
    const handler = e => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [onClose])

  const onChange = (section, key, val) => {
    setCfg(p => ({ ...p, [section]: { ...(p[section]||{}), [key]: val } }))
    setSaved(false)
  }

  const save = async () => {
    setSaving(true); setSaved(false)
    try {
      await api.put('/settings', cfg)
      setSaved(true)
      clearTimeout(savedTimer.current)
      savedTimer.current = setTimeout(() => setSaved(false), 3000)
    } catch (e) {
      console.error('settings save error:', e.message)
    }
    setSaving(false)
  }

  const tabsVisible = isAdmin
    ? TABS
    : TABS.filter(t => !['users','db'].includes(t.key))

  const renderTab = () => {
    if (loading) return <div style={{ display:'flex', justifyContent:'center', padding:60 }}><Spin/></div>
    switch (tab) {
      case 'connexion': return <TabConnexion cfg={cfg} onChange={onChange} onSave={isAdmin ? save : null} saving={saving} saved={saved}/>
      case 'sync':      return <TabSync      cfg={cfg} onChange={onChange} onSave={isAdmin ? save : null} saving={saving} saved={saved} isAdmin={isAdmin}/>
      case 'users':     return <TabUsers isAdmin={isAdmin}/>
      case 'db':        return <TabDB isAdmin={isAdmin}/>
      case 'system':    return <TabSystem/>
      case 'analyse':   return <TabAnalyse cfg={cfg}/>
      default:          return null
    }
  }

  const modalContent = (
    <>
      <style>{MODAL_STYLES}</style>

      {/* Conteneur centrage absolu — couvre tout l'écran */}
      <div style={{
        position:'fixed', inset:0, zIndex:9999,
        display:'flex', alignItems:'center', justifyContent:'center',
      }}>
        {/* Backdrop semi-transparent */}
        <div
          onClick={onClose}
          style={{
            position:'absolute', inset:0,
            background:'rgba(5, 10, 25, 0.82)',
            backdropFilter:'blur(4px)',
            WebkitBackdropFilter:'blur(4px)',
            animation:'modalBg 0.2s ease',
          }}
        />

        {/* Modal centré par flexbox (pas de translate) */}
        <div style={{
          position:'relative', zIndex:1,
          width:'min(960px, 95vw)',
          height:'min(760px, 90vh)',
          background:'#0D1B2E',
          border:'1px solid rgba(0,229,255,0.18)',
          borderRadius:18,
          boxShadow:'0 0 0 1px rgba(255,255,255,0.04), 0 40px 100px rgba(0,0,0,0.75), 0 0 60px rgba(0,229,255,0.06)',
          display:'flex',
          flexDirection:'column',
          overflow:'hidden',
          animation:'modalSlide 0.22s cubic-bezier(0.16,1,0.3,1) both',
        }}>

        {/* Header */}
        <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', padding:'18px 24px', borderBottom:'1px solid var(--border-dim)', flexShrink:0, background:'var(--bg-deep)' }}>
          <div style={{ display:'flex', alignItems:'center', gap:12 }}>
            <div style={{ width:36, height:36, borderRadius:10, background:'rgba(0,229,255,0.1)', border:'1px solid rgba(0,229,255,0.2)', display:'flex', alignItems:'center', justifyContent:'center', fontSize:18 }}>⚙️</div>
            <div>
              <h2 style={{ margin:0, fontSize:16, fontWeight:900, color:'var(--text-primary)', fontFamily:'Outfit' }}>Paramètres système</h2>
              <p style={{ margin:0, fontSize:11, color:'var(--text-muted)', fontFamily:'Fira Code' }}>INTECH SIEM v3 — Configuration {isAdmin ? 'Administrateur' : 'Superviseur'}</p>
            </div>
          </div>
          <button onClick={onClose}
            style={{ width:32, height:32, borderRadius:8, background:'var(--bg-surface)', border:'1px solid var(--border-dim)', cursor:'pointer', color:'var(--text-muted)', fontSize:16, display:'flex', alignItems:'center', justifyContent:'center' }}>
            ✕
          </button>
        </div>

        {/* Body */}
        <div style={{ display:'flex', flex:1, overflow:'hidden' }}>
          {/* Sidebar tabs */}
          <div style={{ width:160, borderRight:'1px solid var(--border-dim)', padding:'12px 10px', display:'flex', flexDirection:'column', gap:3, flexShrink:0, background:'var(--bg-deep)' }}>
            {tabsVisible.map(t => (
              <button key={t.key} className="sett-tab-btn"
                onClick={() => { setTab(t.key); setSaved(false) }}
                style={{
                  display:'flex', alignItems:'center', gap:9,
                  padding:'9px 12px', borderRadius:9,
                  background: tab === t.key ? 'rgba(0,229,255,0.1)' : 'transparent',
                  border: tab === t.key ? '1px solid rgba(0,229,255,0.2)' : '1px solid transparent',
                  color: tab === t.key ? '#00E5FF' : 'var(--text-muted)',
                  fontSize:12, fontFamily:'Outfit', fontWeight: tab === t.key ? 700 : 500,
                  cursor:'pointer', width:'100%', textAlign:'left',
                }}>
                <span style={{ fontSize:16 }}>{t.icon}</span>
                <span>{t.label}</span>
              </button>
            ))}
            <div style={{ flex:1 }}/>
            {/* Info rôle */}
            <div style={{ padding:'8px 12px', borderRadius:8, background:'var(--bg-surface)', border:'1px solid var(--border-dim)' }}>
              <div style={{ fontSize:10, fontFamily:'Fira Code', color:'var(--text-muted)', textTransform:'uppercase', letterSpacing:'0.05em' }}>Connecté</div>
              <div style={{ fontSize:11, fontWeight:700, color:ROLE_COLOR[user?.role]||'#8B9DC3', fontFamily:'Fira Code', marginTop:2 }}>
                {ROLES[user?.role]||user?.role||'?'}
              </div>
            </div>
          </div>

          {/* Content */}
          <div style={{ flex:1, overflowY:'auto', padding:24, animation:'tabIn 0.15s ease' }}>
            {renderTab()}
          </div>
        </div>
        </div>{/* fin modal */}
      </div>{/* fin conteneur centrage */}
    </>
  )

  return createPortal(modalContent, document.body)
}
