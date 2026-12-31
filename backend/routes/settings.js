/**
 * Route /api/settings — Paramètres système INTECH SIEM v3
 * Admin uniquement (sauf GET /stats et GET /test/*)
 */
const r      = require('express').Router()
const db     = require('../models/db')
const auth   = require('../middleware/auth')
const rbac   = require('../middleware/rbac')
const bcrypt = require('bcryptjs')

// ── Initialisation table system_settings si absente ─────────────────────────
;(async () => {
  try {
    await db.query(`
      CREATE TABLE IF NOT EXISTS system_settings (
        key        VARCHAR(100) PRIMARY KEY,
        value      TEXT,
        updated_at TIMESTAMP DEFAULT NOW()
      )
    `)
  } catch (e) { console.warn('settings table init:', e.message) }
})()

// ── Helpers ──────────────────────────────────────────────────────────────────
async function getDbSettings() {
  try {
    const r = await db.query('SELECT key, value FROM system_settings')
    return Object.fromEntries(r.rows.map(row => [row.key, row.value]))
  } catch { return {} }
}

function masked(val) { return val ? '***' : '' }

function merge(dbVal, envKey, def = '') {
  return dbVal ?? process.env[envKey] ?? def
}

// ── GET /api/settings ─────────────────────────────────────────────────────────
r.get('/', auth, rbac('admin', 'superviseur'), async (req, res) => {
  try {
    const db_ = await getDbSettings()
    res.json({
      wazuh: {
        host:       merge(db_.WAZUH_HOST,       'WAZUH_HOST',       '192.168.10.40'),
        port:       merge(db_.WAZUH_PORT,       'WAZUH_PORT',       '55000'),
        user:       merge(db_.WAZUH_USER,       'WAZUH_USER',       'wazuh'),
        password:   masked(db_.WAZUH_PASSWORD || process.env.WAZUH_PASSWORD),
        verify_ssl: merge(db_.WAZUH_VERIFY_SSL, 'WAZUH_VERIFY_SSL', 'true'),
        alerts_url: merge(db_.WAZUH_ALERTS_URL, 'WAZUH_ALERTS_URL', ''),
      },
      ai: {
        url:     merge(db_.AI_ENGINE_URL,     'AI_ENGINE_URL',     'http://localhost:8000'),
        api_key: masked(db_.AI_ENGINE_API_KEY || process.env.AI_ENGINE_API_KEY),
      },
      sync: {
        interval:          merge(db_.SYNC_INTERVAL,       'SYNC_INTERVAL',       '30'),
        resolution_window: merge(db_.RESOLUTION_WINDOW_H, 'RESOLUTION_WINDOW_H', '4'),
      },
      pfsense: {
        host:     merge(db_.PFSENSE_HOST,     'PFSENSE_HOST',     '192.168.10.1'),
        user:     merge(db_.PFSENSE_USER,     'PFSENSE_USER',     'admin'),
        password: masked(db_.PFSENSE_PASSWORD || process.env.PFSENSE_PASSWORD),
      },
      jwt: {
        expires_in: merge(db_.JWT_EXPIRES_IN, 'JWT_EXPIRES_IN', '8h'),
      },
    })
  } catch (e) {
    console.error('settings GET error:', e.message)
    res.status(500).json({ erreur: 'Erreur interne' })
  }
})

// ── PUT /api/settings ─────────────────────────────────────────────────────────
r.put('/', auth, rbac('admin'), async (req, res) => {
  try {
    const { wazuh = {}, ai = {}, sync = {}, pfsense = {}, jwt: jwtCfg = {} } = req.body

    const updates = {}
    // Wazuh
    if (wazuh.host)                   updates.WAZUH_HOST        = wazuh.host
    if (wazuh.port)                   updates.WAZUH_PORT        = String(wazuh.port)
    if (wazuh.user)                   updates.WAZUH_USER        = wazuh.user
    if (wazuh.password && wazuh.password !== '***') updates.WAZUH_PASSWORD = wazuh.password
    if (wazuh.verify_ssl !== undefined) updates.WAZUH_VERIFY_SSL = String(wazuh.verify_ssl)
    if (wazuh.alerts_url)             updates.WAZUH_ALERTS_URL  = wazuh.alerts_url
    // AI
    if (ai.url)                       updates.AI_ENGINE_URL     = ai.url
    if (ai.api_key && ai.api_key !== '***') updates.AI_ENGINE_API_KEY = ai.api_key
    // Sync
    if (sync.interval)                updates.SYNC_INTERVAL       = String(sync.interval)
    if (sync.resolution_window)       updates.RESOLUTION_WINDOW_H = String(sync.resolution_window)
    // pfSense
    if (pfsense.host)                 updates.PFSENSE_HOST     = pfsense.host
    if (pfsense.user)                 updates.PFSENSE_USER     = pfsense.user
    if (pfsense.password && pfsense.password !== '***') updates.PFSENSE_PASSWORD = pfsense.password
    // JWT
    if (jwtCfg.expires_in)            updates.JWT_EXPIRES_IN   = jwtCfg.expires_in

    for (const [key, value] of Object.entries(updates)) {
      await db.query(
        `INSERT INTO system_settings (key, value, updated_at)
         VALUES ($1, $2, NOW())
         ON CONFLICT (key) DO UPDATE SET value=$2, updated_at=NOW()`,
        [key, value]
      )
      // Appliquer immédiatement dans process.env pour les clés non-sensibles
      if (!['WAZUH_PASSWORD','AI_ENGINE_API_KEY','PFSENSE_PASSWORD'].includes(key)) {
        process.env[key] = value
      }
    }

    await db.query(
      'INSERT INTO audit_logs (user_id, action, details) VALUES ($1,$2,$3)',
      [req.user.id, 'UPDATE_SETTINGS', JSON.stringify({ keys: Object.keys(updates) })]
    )
    res.json({ success: true, updated: Object.keys(updates) })
  } catch (e) {
    console.error('settings PUT error:', e.message)
    res.status(500).json({ erreur: 'Erreur interne' })
  }
})

// ── POST /api/settings/test/wazuh ────────────────────────────────────────────
r.post('/test/wazuh', auth, rbac('admin', 'superviseur'), async (req, res) => {
  try {
    const wazuhService = require('../wazuh/wazuhService')
    const result = await wazuhService.testerConnexion()
    res.json(result)
  } catch (e) {
    res.json({ connecte: false, erreur: e.message })
  }
})

// ── POST /api/settings/test/ai ───────────────────────────────────────────────
r.post('/test/ai', auth, rbac('admin', 'superviseur'), async (req, res) => {
  try {
    const aiClient = require('../ai/aiClient')
    const result = await aiClient.testerConnexion()
    res.json(result)
  } catch (e) {
    res.json({ connecte: false, erreur: e.message })
  }
})

// ── POST /api/settings/test/pfsense ──────────────────────────────────────────
r.post('/test/pfsense', auth, rbac('admin', 'superviseur'), async (req, res) => {
  try {
    const pfsense = require('../services/pfsenseService')
    const result  = await pfsense.testerConnexion()
    res.json(result)
  } catch (e) {
    res.json({ connecte: false, erreur: e.message })
  }
})

// ── Tâches maintenance — clés autorisées ─────────────────────────────────────
const MAINTENANCE_TASKS = {
  wazuh_rules_review: { label:'Réviser les règles Wazuh',         freq_j: 30  },
  ia_retrain:         { label:'Réentraîner le modèle IA',         freq_j: 30  },
  backup_test:        { label:'Tester la restauration backup',     freq_j: 30  },
  rbac_audit:         { label:'Audit des accès utilisateurs',      freq_j: 92  },
  wazuh_signatures:   { label:'Mettre à jour signatures Wazuh',   freq_j: 30  },
}

// ── GET /api/settings/tasks — état de chaque tâche maintenance ───────────────
r.get('/tasks', auth, rbac('admin', 'superviseur'), async (req, res) => {
  try {
    const { rows } = await db.query(
      `SELECT key, value FROM system_settings WHERE key LIKE 'task_%'`
    )
    const map = Object.fromEntries(rows.map(r => [r.key, r.value]))
    const tasks = Object.entries(MAINTENANCE_TASKS).map(([key, meta]) => {
      const doneAt   = map[`task_${key}_done_at`]   || null
      const doneBy   = map[`task_${key}_done_by`]   || null
      const doneNote = map[`task_${key}_done_note`] || null
      const overdue  = doneAt
        ? (Date.now() - new Date(doneAt).getTime()) > meta.freq_j * 86_400_000
        : true
      return { key, ...meta, doneAt, doneBy, doneNote, overdue }
    })
    res.json(tasks)
  } catch (e) {
    res.status(500).json({ erreur: e.message })
  }
})

// ── POST /api/settings/tasks/:key/done — marquer une tâche comme faite ───────
r.post('/tasks/:key/done', auth, rbac('admin', 'superviseur'), async (req, res) => {
  try {
    const { key } = req.params
    if (!MAINTENANCE_TASKS[key])
      return res.status(400).json({ erreur: 'Tâche inconnue' })
    const { note = '' } = req.body
    const now     = new Date().toISOString()
    const doneBy  = `${req.user.prenom || ''} ${req.user.nom || ''}`.trim() || `user#${req.user.id}`

    // Récupérer le profil de l'utilisateur pour avoir son nom
    const uRes = await db.query('SELECT nom, prenom FROM users WHERE id=$1', [req.user.id])
    const u    = uRes.rows[0]
    const name = u ? `${u.prenom} ${u.nom}`.trim() : `user#${req.user.id}`

    const upsert = async (k, v) => db.query(
      `INSERT INTO system_settings (key, value, updated_at)
       VALUES ($1,$2,NOW())
       ON CONFLICT (key) DO UPDATE SET value=$2, updated_at=NOW()`,
      [k, v]
    )
    await upsert(`task_${key}_done_at`,   now)
    await upsert(`task_${key}_done_by`,   name)
    await upsert(`task_${key}_done_note`, note)

    await db.query(
      'INSERT INTO audit_logs (user_id, action, details) VALUES ($1,$2,$3)',
      [req.user.id, 'TASK_DONE', JSON.stringify({ key, label: MAINTENANCE_TASKS[key].label, note })]
    )
    res.json({ success:true, key, doneAt:now, doneBy:name })
  } catch (e) {
    res.status(500).json({ erreur: e.message })
  }
})

// ── GET /api/settings/retention — politique + éligibles ──────────────────────
r.get('/retention', auth, rbac('admin'), async (req, res) => {
  try {
    const { compterEligibles, getConfig } = require('../services/retentionService')
    const [eligibles, config] = await Promise.all([compterEligibles(), Promise.resolve(getConfig())])
    res.json({ config, eligibles })
  } catch (e) {
    res.status(500).json({ erreur: e.message })
  }
})

// ── POST /api/settings/retention — déclencher purge manuelle ─────────────────
r.post('/retention', auth, rbac('admin'), async (req, res) => {
  try {
    const { appliquerRetention } = require('../services/retentionService')
    const stats = await appliquerRetention()
    await db.query(
      'INSERT INTO audit_logs (user_id, action, details) VALUES ($1,$2,$3)',
      [req.user.id, 'RETENTION_MANUELLE', JSON.stringify(stats)]
    )
    if (global.broadcast) global.broadcast({ type: 'RETENTION_COMPLETE', stats })
    res.json({ success: true, ...stats })
  } catch (e) {
    res.status(500).json({ erreur: e.message })
  }
})

// ── GET /api/settings/wazuh-rules — taux FP par règle (30 derniers jours) ────
r.get('/wazuh-rules', auth, rbac('admin', 'superviseur'), async (req, res) => {
  try {
    const [globalRes, rulesRes, suppRes] = await Promise.all([
      db.query(`
        SELECT
          COUNT(*)::int                                                           AS total,
          COUNT(*) FILTER (WHERE faux_positif = true)::int                       AS fp_total,
          ROUND(COUNT(*) FILTER (WHERE faux_positif=true)*100.0/NULLIF(COUNT(*),0),1) AS taux_fp
        FROM alertes
        WHERE created_at > NOW() - INTERVAL '30 days'
      `),
      db.query(`
        SELECT
          rule_id, rule_description, rule_level,
          COUNT(*)::int                                                                AS total,
          COUNT(*) FILTER (WHERE faux_positif=true)::int                              AS fp_count,
          ROUND(COUNT(*) FILTER (WHERE faux_positif=true)*100.0/NULLIF(COUNT(*),0),1) AS taux_fp,
          MAX(created_at)                                                              AS derniere_alerte,
          ROUND(AVG(score_risque)::numeric, 1)                                         AS score_moyen
        FROM alertes
        WHERE rule_id IS NOT NULL AND rule_id <> ''
          AND created_at > NOW() - INTERVAL '30 days'
        GROUP BY rule_id, rule_description, rule_level
        HAVING COUNT(*) >= 2
        ORDER BY taux_fp DESC, total DESC
        LIMIT 100
      `),
      db.query(`SELECT value FROM system_settings WHERE key='wazuh_suppressed_rules'`),
    ])

    const supprimees = suppRes.rows[0] ? JSON.parse(suppRes.rows[0].value || '[]') : []
    const rules = rulesRes.rows.map(row => ({
      rule_id:          row.rule_id,
      rule_description: row.rule_description,
      rule_level:       parseInt(row.rule_level) || 0,
      total:            row.total,
      fp_count:         row.fp_count,
      taux_fp:          parseFloat(row.taux_fp) || 0,
      derniere_alerte:  row.derniere_alerte,
      score_moyen:      parseFloat(row.score_moyen) || 0,
      supprimee:        supprimees.includes(row.rule_id),
    }))

    res.json({
      global: {
        total:    parseInt(globalRes.rows[0]?.total)    || 0,
        fp_total: parseInt(globalRes.rows[0]?.fp_total) || 0,
        taux_fp:  parseFloat(globalRes.rows[0]?.taux_fp) || 0,
      },
      rules,
      supprimees,
    })
  } catch (e) {
    console.error('wazuh-rules GET error:', e.message)
    res.status(500).json({ erreur: e.message })
  }
})

// ── POST /api/settings/wazuh-rules/:rule_id/supprimer ────────────────────────
r.post('/wazuh-rules/:rule_id/supprimer', auth, rbac('admin', 'superviseur'), async (req, res) => {
  try {
    const { rule_id } = req.params
    const { rows } = await db.query(`SELECT value FROM system_settings WHERE key='wazuh_suppressed_rules'`)
    const list = rows[0] ? JSON.parse(rows[0].value || '[]') : []
    if (!list.includes(rule_id)) list.push(rule_id)
    await db.query(
      `INSERT INTO system_settings (key, value, updated_at) VALUES ('wazuh_suppressed_rules',$1,NOW())
       ON CONFLICT (key) DO UPDATE SET value=$1, updated_at=NOW()`,
      [JSON.stringify(list)]
    )
    await db.query(
      'INSERT INTO audit_logs (user_id, action, details) VALUES ($1,$2,$3)',
      [req.user.id, 'WAZUH_RULE_SUPPRIMEE', JSON.stringify({ rule_id })]
    )
    res.json({ success: true, rule_id, supprimees: list })
  } catch (e) {
    res.status(500).json({ erreur: e.message })
  }
})

// ── DELETE /api/settings/wazuh-rules/:rule_id/supprimer — restaurer ──────────
r.delete('/wazuh-rules/:rule_id/supprimer', auth, rbac('admin', 'superviseur'), async (req, res) => {
  try {
    const { rule_id } = req.params
    const { rows } = await db.query(`SELECT value FROM system_settings WHERE key='wazuh_suppressed_rules'`)
    const list = rows[0] ? JSON.parse(rows[0].value || '[]') : []
    const updated = list.filter(id => id !== rule_id)
    await db.query(
      `INSERT INTO system_settings (key, value, updated_at) VALUES ('wazuh_suppressed_rules',$1,NOW())
       ON CONFLICT (key) DO UPDATE SET value=$1, updated_at=NOW()`,
      [JSON.stringify(updated)]
    )
    await db.query(
      'INSERT INTO audit_logs (user_id, action, details) VALUES ($1,$2,$3)',
      [req.user.id, 'WAZUH_RULE_RESTAUREE', JSON.stringify({ rule_id })]
    )
    res.json({ success: true, rule_id, supprimees: updated })
  } catch (e) {
    res.status(500).json({ erreur: e.message })
  }
})

// ── POST /api/settings/sync — déclencher sync immédiate ──────────────────────
r.post('/sync', auth, rbac('admin'), async (req, res) => {
  try {
    const { synchroniser } = require('../services/syncService')
    await synchroniser()
    res.json({ success: true, message: 'Synchronisation lancée' })
  } catch (e) {
    res.status(500).json({ erreur: e.message })
  }
})

// ── GET /api/settings/stats — statistiques base de données ───────────────────
r.get('/stats', auth, rbac('admin', 'superviseur'), async (req, res) => {
  try {
    const [alertes, incidents, agents, users, logs, oldest] = await Promise.all([
      db.query('SELECT COUNT(*) total, COUNT(*) FILTER(WHERE statut=\'resolue\') resolues, COUNT(*) FILTER(WHERE statut=\'nouvelle\') nouvelles, COUNT(*) FILTER(WHERE statut=\'ignoree\') ignorees FROM alertes'),
      db.query('SELECT COUNT(*) total FROM incidents'),
      db.query('SELECT COUNT(*) total, COUNT(*) FILTER(WHERE statut=\'actif\') actifs FROM agents'),
      db.query('SELECT COUNT(*) total FROM users WHERE actif=true'),
      db.query('SELECT COUNT(*) total FROM audit_logs'),
      db.query('SELECT MIN(timestamp) oldest FROM alertes'),
    ])
    res.json({
      alertes:    alertes.rows[0],
      incidents:  incidents.rows[0],
      agents:     agents.rows[0],
      users:      users.rows[0],
      audit_logs: logs.rows[0],
      oldest_alerte: oldest.rows[0]?.oldest,
    })
  } catch (e) {
    console.error('settings stats error:', e.message)
    res.status(500).json({ erreur: 'Erreur interne' })
  }
})

// ── POST /api/settings/purge — purger les alertes résolues/ignorées ──────────
r.post('/purge', auth, rbac('admin'), async (req, res) => {
  try {
    const { older_than_days = 30, statuts = ['resolue', 'ignoree'] } = req.body
    const statOk = statuts.filter(s => ['resolue','ignoree','nouvelle','en_cours'].includes(s))
    if (!statOk.length) return res.status(400).json({ erreur: 'Statuts invalides' })

    const result = await db.query(
      `DELETE FROM alertes
       WHERE statut = ANY($1::text[])
         AND created_at < NOW() - INTERVAL '1 day' * $2
       RETURNING id`,
      [statOk, parseInt(older_than_days) || 30]
    )
    await db.query(
      'INSERT INTO audit_logs (user_id, action, details) VALUES ($1,$2,$3)',
      [req.user.id, 'PURGE_ALERTES', JSON.stringify({ supprimees: result.rowCount, statuts: statOk, older_than_days })]
    )
    res.json({ success: true, supprimees: result.rowCount })
  } catch (e) {
    console.error('purge error:', e.message)
    res.status(500).json({ erreur: 'Erreur interne' })
  }
})

// ── GET /api/settings/users ───────────────────────────────────────────────────
r.get('/users', auth, rbac('admin'), async (req, res) => {
  try {
    const result = await db.query(
      `SELECT id, nom, prenom, email, role, actif, derniere_connexion, created_at
       FROM users ORDER BY created_at DESC`
    )
    res.json(result.rows)
  } catch (e) {
    res.status(500).json({ erreur: 'Erreur interne' })
  }
})

// ── POST /api/settings/users — créer un utilisateur ──────────────────────────
r.post('/users', auth, rbac('admin'), async (req, res) => {
  try {
    const { nom, prenom, email, password, role = 'analyste' } = req.body
    if (!nom || !prenom || !email || !password) return res.status(400).json({ erreur: 'Champs requis: nom, prenom, email, password' })
    if (!['admin','superviseur','analyste'].includes(role)) return res.status(400).json({ erreur: 'Rôle invalide' })

    const hash = await bcrypt.hash(password, 10)
    const result = await db.query(
      'INSERT INTO users (nom, prenom, email, password, role) VALUES ($1,$2,$3,$4,$5) RETURNING id,nom,prenom,email,role,actif,created_at',
      [nom.trim(), prenom.trim(), email.trim().toLowerCase(), hash, role]
    )
    await db.query(
      'INSERT INTO audit_logs (user_id, action, details) VALUES ($1,$2,$3)',
      [req.user.id, 'CREATE_USER', JSON.stringify({ email, role })]
    )
    res.status(201).json(result.rows[0])
  } catch (e) {
    if (e.code === '23505') return res.status(400).json({ erreur: 'Email déjà utilisé' })
    res.status(500).json({ erreur: 'Erreur interne' })
  }
})

// ── PUT /api/settings/users/:id — modifier un utilisateur ────────────────────
r.put('/users/:id', auth, rbac('admin'), async (req, res) => {
  try {
    const { nom, prenom, email, role, actif, password } = req.body
    if (role && !['admin','superviseur','analyste'].includes(role)) return res.status(400).json({ erreur: 'Rôle invalide' })

    let pwHash = null
    if (password && password.length >= 8) pwHash = await bcrypt.hash(password, 10)

    const result = await db.query(
      `UPDATE users SET
         nom    = COALESCE($1, nom),
         prenom = COALESCE($2, prenom),
         email  = COALESCE($3, email),
         role   = COALESCE($4, role),
         actif  = COALESCE($5, actif),
         password = CASE WHEN $6::text IS NOT NULL THEN $6 ELSE password END
       WHERE id=$7 RETURNING id,nom,prenom,email,role,actif,created_at`,
      [nom||null, prenom||null, email?.toLowerCase()||null, role||null,
       actif !== undefined ? actif : null, pwHash, req.params.id]
    )
    if (!result.rows.length) return res.status(404).json({ erreur: 'Utilisateur introuvable' })
    await db.query(
      'INSERT INTO audit_logs (user_id, action, details) VALUES ($1,$2,$3)',
      [req.user.id, 'UPDATE_USER', JSON.stringify({ target_id: req.params.id, role })]
    )
    res.json(result.rows[0])
  } catch (e) {
    if (e.code === '23505') return res.status(400).json({ erreur: 'Email déjà utilisé' })
    res.status(500).json({ erreur: 'Erreur interne' })
  }
})

// ── DELETE /api/settings/users/:id ───────────────────────────────────────────
r.delete('/users/:id', auth, rbac('admin'), async (req, res) => {
  try {
    if (parseInt(req.params.id) === req.user.id)
      return res.status(400).json({ erreur: 'Vous ne pouvez pas supprimer votre propre compte' })
    await db.query("UPDATE users SET actif=false WHERE id=$1", [req.params.id])
    await db.query(
      'INSERT INTO audit_logs (user_id, action, details) VALUES ($1,$2,$3)',
      [req.user.id, 'DELETE_USER', JSON.stringify({ target_id: req.params.id })]
    )
    res.json({ success: true })
  } catch (e) {
    res.status(500).json({ erreur: 'Erreur interne' })
  }
})

module.exports = r
