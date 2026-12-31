const r    = require('express').Router()
const db   = require('../models/db')
const auth = require('../middleware/auth')
const rbac = require('../middleware/rbac')

const STATUTS_VALIDES   = ['ouvert', 'en_cours', 'en_attente', 'resolu', 'ferme']
const NIVEAUX_VALIDES   = ['critique', 'eleve', 'moyen', 'faible']

r.get('/stats', auth, async (req, res) => {
  try {
    const result = await db.query(`
      SELECT
        COUNT(*) total,
        COUNT(*) FILTER(WHERE statut='ouvert')    ouverts,
        COUNT(*) FILTER(WHERE statut='en_cours')  en_cours,
        COUNT(*) FILTER(WHERE statut='resolu')    resolus,
        COUNT(*) FILTER(WHERE niveau_risque='critique') critiques
      FROM incidents
    `)
    res.json(result.rows[0])
  } catch (e) {
    console.error('Incidents stats error:', e.message)
    res.status(500).json({ erreur: 'Erreur interne du serveur' })
  }
})

r.get('/', auth, async (req, res) => {
  try {
    const { statut, niveau_risque } = req.query
    const params = []; const where = []; let i = 1

    if (statut && STATUTS_VALIDES.includes(statut))         { where.push(`i.statut=$${i++}`);        params.push(statut) }
    if (niveau_risque && NIVEAUX_VALIDES.includes(niveau_risque)) { where.push(`i.niveau_risque=$${i++}`); params.push(niveau_risque) }

    const wh = where.length ? `WHERE ${where.join(' AND ')}` : ''
    const result = await db.query(
      `SELECT i.*,
              COALESCE(i.assigne_texte,
                CASE WHEN u.id IS NOT NULL THEN (u.prenom||' '||u.nom) ELSE NULL END
              ) AS assignee_display,
              u.nom assigne_nom, u.prenom assigne_prenom
       FROM incidents i
       LEFT JOIN users u ON i.assigne_a = u.id
       ${wh}
       ORDER BY i.created_at DESC`,
      params
    )
    res.json(result.rows)
  } catch (e) {
    console.error('Incidents GET error:', e.message)
    res.status(500).json({ erreur: 'Erreur interne du serveur' })
  }
})

r.post('/', auth, async (req, res) => {
  try {
    const { titre, description, niveau_risque, source_alerte_id, assigne_a } = req.body
    if (!titre) return res.status(400).json({ erreur: 'Le titre est requis' })

    const result = await db.query(
      'INSERT INTO incidents (titre, description, niveau_risque, source_alerte_id, assigne_a) VALUES ($1,$2,$3,$4,$5) RETURNING *',
      [titre, description, NIVEAUX_VALIDES.includes(niveau_risque) ? niveau_risque : 'moyen', source_alerte_id || null, assigne_a || null]
    )
    if (source_alerte_id)
      await db.query("UPDATE alertes SET statut='en_cours', incident_id=$1 WHERE id=$2", [result.rows[0].id, source_alerte_id])
    await db.query(
      'INSERT INTO audit_logs (user_id, action, details) VALUES ($1,$2,$3)',
      [req.user.id, 'CREATE_INCIDENT', JSON.stringify({ id: result.rows[0].id })]
    )
    res.status(201).json(result.rows[0])
  } catch (e) {
    console.error('Incident POST error:', e.message)
    res.status(500).json({ erreur: 'Erreur interne du serveur' })
  }
})

// Mise à jour — admin et superviseur uniquement
r.put('/:id', auth, rbac('admin', 'superviseur'), async (req, res) => {
  try {
    const { statut, description, assigne_a, assignee, niveau_risque, notes, phase, commentaires } = req.body
    // assigne_a = integer FK (user ID), assignee = free-text display name
    const assigneId   = assigne_a ? parseInt(assigne_a) || null : null
    const assigneText = typeof assignee === 'string' ? assignee.trim().slice(0, 200) || null : null

    if (statut && !STATUTS_VALIDES.includes(statut))
      return res.status(400).json({ erreur: `Statut invalide. Valeurs acceptées: ${STATUTS_VALIDES.join(', ')}` })
    if (niveau_risque && !NIVEAUX_VALIDES.includes(niveau_risque))
      return res.status(400).json({ erreur: `Niveau invalide. Valeurs acceptées: ${NIVEAUX_VALIDES.join(', ')}` })

    const result = await db.query(
      `UPDATE incidents
       SET statut=$1, description=$2, assigne_a=$3, assigne_texte=$4,
           niveau_risque=$5, notes=$6, phase=$7, commentaires=$8,
           updated_at=NOW(),
           resolved_at = CASE WHEN $1='resolu' THEN NOW() ELSE resolved_at END
       WHERE id=$9 RETURNING *`,
      [statut, description, assigneId, assigneText, niveau_risque, notes,
       phase || 'detection',
       commentaires ? JSON.stringify(commentaires) : '[]',
       req.params.id]
    )
    if (!result.rows.length) return res.status(404).json({ erreur: 'Incident introuvable' })
    await db.query(
      'INSERT INTO audit_logs (user_id, action, details) VALUES ($1,$2,$3)',
      [req.user.id, 'UPDATE_INCIDENT', JSON.stringify({
        id: req.params.id,
        statut,
        niveau_risque,
        assigne_a: assigneText || assigneId,
        phase,
      })]
    )
    res.json(result.rows[0])
  } catch (e) {
    console.error('Incident PUT error:', e.message)
    res.status(500).json({ erreur: 'Erreur interne du serveur' })
  }
})

module.exports = r
