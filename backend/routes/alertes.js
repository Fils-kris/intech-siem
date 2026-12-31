const r      = require('express').Router()
const db     = require('../models/db')
const auth   = require('../middleware/auth')
const rbac   = require('../middleware/rbac')
const { synchroniser } = require('../services/syncService')

const STATUTS_VALIDES = ['nouvelle','en_cours','resolue','ignoree']

// ── POST /alertes/sync — admin seulement ─────────────────────────────
r.post('/sync', auth, rbac('admin'), async (req, res) => {
  await synchroniser()
  res.json({ message: 'Synchronisation lancée' })
})

// ── POST /alertes/triage — admin + superviseur ────────────────────────
r.post('/triage', auth, rbac('admin', 'superviseur'), async (req, res) => {
  try {
    const { trier } = require('../services/triageService')
    const stats = await trier()
    const total = (stats.auto_ignores || 0) + (stats.deduplication || 0) + (stats.perimes || 0)
    if (!stats.skipped) {
      await db.query(
        'INSERT INTO audit_logs (user_id, action, details) VALUES ($1,$2,$3)',
        [req.user.id, 'TRIAGE_ALERTES', JSON.stringify({ ...stats, declencheur: 'manuel' })]
      )
    }
    res.json({ success: true, total, ...stats })
  } catch (e) {
    console.error('Triage error:', e.message)
    res.status(500).json({ erreur: 'Erreur lors du triage IA' })
  }
})

// ── POST /alertes/optimiser — réduction bruit / faux positifs ────────
r.post('/optimiser', auth, rbac('admin', 'superviseur'), async (req, res) => {
  try {
    const { liste = ['score_ia', 'whitelist', 'dedup_host', 'correlation'] } = req.body
    const { appliquer } = require('../services/noiseReductionService')
    const result = await appliquer(liste)
    await db.query(
      'INSERT INTO audit_logs (user_id, action, details) VALUES ($1,$2,$3)',
      [req.user.id, 'OPTIMISATION_BRUIT', JSON.stringify({ liste, ...result })]
    )
    res.json({ success: true, ...result })
  } catch (e) {
    console.error('Optimisation bruit error:', e.message)
    res.status(500).json({ erreur: e.message })
  }
})

// ── GET /alertes/stats ────────────────────────────────────────────────
r.get('/stats', auth, async (req, res) => {
  try {
    const [parSeverite, parAgent, parType, fp] = await Promise.all([
      db.query('SELECT severite, COUNT(*) count FROM alertes WHERE faux_positif=false GROUP BY severite'),
      db.query('SELECT agent_name, COUNT(*) count FROM alertes WHERE faux_positif=false GROUP BY agent_name ORDER BY count DESC LIMIT 5'),
      db.query('SELECT type_menace, COUNT(*) count FROM alertes WHERE faux_positif=false GROUP BY type_menace ORDER BY count DESC'),
      db.query('SELECT COUNT(*) count FROM alertes WHERE faux_positif=true'),
    ])
    res.json({
      parSeverite: parSeverite.rows,
      parAgent:    parAgent.rows,
      parType:     parType.rows,
      fauxPositifs: parseInt(fp.rows[0].count),
    })
  } catch (e) {
    console.error('Stats alertes error:', e.message)
    res.status(500).json({ erreur: 'Erreur interne du serveur' })
  }
})

// ── GET /alertes ──────────────────────────────────────────────────────
r.get('/', auth, async (req, res) => {
  try {
    const { page = 1, limit = 25, severite, statut, agent, search, include_fp = 'false' } = req.query
    const offset = (Math.max(1, parseInt(page)) - 1) * Math.min(500, parseInt(limit) || 25)
    const params = []; const where = []; let i = 1

    if (include_fp !== 'true') { where.push('faux_positif=false') }
    if (severite && ['critique','elevee','moyenne','faible'].includes(severite)) {
      where.push(`severite=$${i++}`); params.push(severite)
    }
    if (statut && STATUTS_VALIDES.includes(statut)) {
      where.push(`statut=$${i++}`); params.push(statut)
    }
    if (agent) { where.push(`agent_name=$${i++}`); params.push(agent) }
    if (search) {
      where.push(`(message_humain ILIKE $${i} OR rule_description ILIKE $${i} OR agent_name ILIKE $${i})`)
      params.push(`%${search.slice(0, 100)}%`); i++
    }

    const wh = where.length ? `WHERE ${where.join(' AND ')}` : ''
    const lim = Math.min(500, parseInt(limit) || 25)
    const [alertes, total] = await Promise.all([
      db.query(`SELECT * FROM alertes ${wh} ORDER BY timestamp DESC LIMIT $${i} OFFSET $${i + 1}`, [...params, lim, offset]),
      db.query(`SELECT COUNT(*) FROM alertes ${wh}`, params),
    ])
    res.json({ alertes: alertes.rows, total: parseInt(total.rows[0].count), page: parseInt(page) })
  } catch (e) {
    console.error('Alertes GET error:', e.message)
    res.status(500).json({ erreur: 'Erreur interne du serveur' })
  }
})

// ── GET /alertes/:id ──────────────────────────────────────────────────
r.get('/:id', auth, async (req, res) => {
  try {
    const result = await db.query('SELECT * FROM alertes WHERE id=$1', [req.params.id])
    if (!result.rows.length) return res.status(404).json({ erreur: 'Alerte introuvable' })
    res.json(result.rows[0])
  } catch (e) {
    console.error('Alerte GET/:id error:', e.message)
    res.status(500).json({ erreur: 'Erreur interne du serveur' })
  }
})

// ── PUT /alertes/:id/statut ───────────────────────────────────────────
r.put('/:id/statut', auth, async (req, res) => {
  try {
    const { statut } = req.body
    if (!STATUTS_VALIDES.includes(statut))
      return res.status(400).json({ erreur: `Statut invalide. Valeurs acceptées: ${STATUTS_VALIDES.join(', ')}` })

    const result = await db.query(
      'UPDATE alertes SET statut=$1 WHERE id=$2 RETURNING *',
      [statut, req.params.id]
    )
    if (!result.rows.length) return res.status(404).json({ erreur: 'Alerte introuvable' })
    await db.query(
      'INSERT INTO audit_logs (user_id, action, details) VALUES ($1,$2,$3)',
      [req.user.id, 'UPDATE_ALERTE', JSON.stringify({ id: req.params.id, statut })]
    )
    res.json(result.rows[0])
  } catch (e) {
    console.error('Alerte PUT statut error:', e.message)
    res.status(500).json({ erreur: 'Erreur interne du serveur' })
  }
})

// ── POST /alertes/:id/action ──────────────────────────────────────────
r.post('/:id/action', auth, async (req, res) => {
  try {
    const { action_id } = req.body
    const alerte = (await db.query('SELECT * FROM alertes WHERE id=$1', [req.params.id])).rows[0]
    if (!alerte) return res.status(404).json({ erreur: 'Alerte introuvable' })

    let message = ''
    switch (action_id) {
      case 'creer_incident': {
        const inc = await db.query(
          'INSERT INTO incidents (titre, description, niveau_risque, source_alerte_id) VALUES ($1,$2,$3,$4) RETURNING id',
          [
            `Incident — ${(alerte.message_humain || alerte.rule_description || '').slice(0, 200)}`,
            `Auto-créé depuis alerte #${alerte.id}\nType: ${alerte.type_menace}\nMachine: ${alerte.agent_name}`,
            alerte.severite === 'critique' ? 'critique' : alerte.severite === 'elevee' ? 'eleve' : 'moyen',
            alerte.id,
          ]
        )
        await db.query("UPDATE alertes SET statut='en_cours', incident_id=$1 WHERE id=$2", [inc.rows[0].id, alerte.id])
        message = `Incident #${inc.rows[0].id} créé`
        break
      }
      case 'ignorer':
        await db.query("UPDATE alertes SET statut='ignoree', faux_positif=true WHERE id=$1", [alerte.id])
        message = 'Alerte ignorée (faux positif)'
        break
      case 'surveiller':
        await db.query("UPDATE alertes SET statut='en_cours' WHERE id=$1", [alerte.id])
        message = 'Alerte mise sous surveillance'
        break
      default:
        await db.query("UPDATE alertes SET statut='en_cours' WHERE id=$1", [alerte.id])
        message = `Action "${action_id}" enregistrée`
    }

    await db.query(
      'INSERT INTO audit_logs (user_id, action, details) VALUES ($1,$2,$3)',
      [req.user.id, `ACTION_${(action_id || '').toUpperCase()}`, JSON.stringify({ alerte_id: alerte.id })]
    )
    res.json({ message, action_id, alerte_id: alerte.id })
  } catch (e) {
    console.error('Alerte action error:', e.message)
    res.status(500).json({ erreur: 'Erreur interne du serveur' })
  }
})

// ── POST /alertes/:id/resoudre-complet — admin + superviseur ─────────
r.post('/:id/resoudre-complet', auth, rbac('admin', 'superviseur'), async (req, res) => {
  try {
    const aResult = await db.query('SELECT * FROM alertes WHERE id=$1', [req.params.id])
    if (!aResult.rows.length) return res.status(404).json({ erreur: 'Alerte introuvable' })
    const alerte = aResult.rows[0]

    // Idempotence : déjà résolue → retourner le statut sans re-exécuter l'AR
    if (alerte.statut === 'resolue') {
      return res.json({
        success: true,
        message: `Alerte #${alerte.id} déjà résolue`,
        active_response: { executed: false, steps: [], errors: [], deja_resolue: true },
        ai_analysis: { threat_type: alerte.type_menace || 'general', score_risque: alerte.score_risque },
        alerte_id: alerte.id,
      })
    }

    // 1. Ré-analyse IA pour obtenir le type de menace le plus précis
    let analysIA = {
      threat_type: alerte.type_menace || 'general',
      score_risque: alerte.score_risque,
      recommendation: alerte.recommandation,
    }
    try {
      const aiClient = require('../ai/aiClient')
      analysIA = await aiClient.analyser({
        rule_id:          alerte.rule_id,
        rule_level:       alerte.rule_level,
        rule_description: alerte.rule_description,
        rule_groups:      alerte.rule_groups || [],
        agent_name:       alerte.agent_name,
        agent_id:         alerte.agent_id,
        src_ip:           alerte.src_ip,
        firedtimes:       alerte.firedtimes || 1,
        data:             alerte.data || {},
        syscheck:         alerte.syscheck || {},
        timestamp:        alerte.timestamp,
      })
    } catch (e) {
      console.warn('⚠️  AI Engine indisponible (résolution continue):', e.message)
    }

    // 2. Active Response Wazuh
    let arResult = { executed: false, steps: [], errors: [] }
    try {
      const { executerActionIA } = require('../wazuh/activeResponse')
      arResult = await executerActionIA(alerte, analysIA)
    } catch (e) {
      console.warn('⚠️  Active Response indisponible:', e.message)
      arResult.errors.push('Service Wazuh AR indisponible')
    }

    // 3. Marquer comme résolue + audit (même si AR a eu des erreurs partielles)
    await db.query("UPDATE alertes SET statut='resolue' WHERE id=$1", [alerte.id])
    await db.query(
      'INSERT INTO audit_logs (user_id, action, details) VALUES ($1,$2,$3)',
      [req.user.id, 'RESOLUTION_COMPLETE', JSON.stringify({
        alerte_id:   alerte.id,
        agent:       alerte.agent_name,
        agent_id:    alerte.agent_id,
        type_menace: analysIA.threat_type,
        ar_steps:    arResult.steps?.length || 0,
        ar_errors:   arResult.errors?.length || 0,
        src_ip:      alerte.src_ip,
      })]
    )

    if (global.broadcast) global.broadcast({ type: 'ALERTE_RESOLUE', alerte_id: alerte.id })

    res.json({
      success: true,
      message: `Alerte #${alerte.id} résolue — ${arResult.steps?.length || 0} action(s) Wazuh`,
      active_response: arResult,
      ai_analysis: analysIA,
      alerte_id: alerte.id,
    })
  } catch (e) {
    console.error('resoudre-complet error:', e.message)
    res.status(500).json({ erreur: 'Erreur interne du serveur' })
  }
})

module.exports = r
