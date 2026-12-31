const r    = require('express').Router()
const db   = require('../models/db')
const auth = require('../middleware/auth')
const rbac = require('../middleware/rbac')

// Logs d'audit — réservé aux administrateurs
r.get('/', auth, rbac('admin'), async (req, res) => {
  try {
    const page   = Math.max(1, parseInt(req.query.page) || 1)
    const limit  = Math.min(200, parseInt(req.query.limit) || 50)
    const offset = (page - 1) * limit

    const [logs, total] = await Promise.all([
      db.query(
        `SELECT l.*, u.nom, u.prenom
         FROM audit_logs l
         LEFT JOIN users u ON l.user_id = u.id
         ORDER BY l.created_at DESC
         LIMIT $1 OFFSET $2`,
        [limit, offset]
      ),
      db.query('SELECT COUNT(*) FROM audit_logs'),
    ])
    res.json({ logs: logs.rows, total: parseInt(total.rows[0].count) })
  } catch (e) {
    console.error('Logs GET error:', e.message)
    res.status(500).json({ erreur: 'Erreur interne du serveur' })
  }
})

module.exports = r
