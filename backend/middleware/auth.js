const jwt = require('jsonwebtoken')
const db = require('../models/db')
module.exports = async (req, res, next) => {
  const token = req.headers.authorization?.split(' ')[1]
  if (!token) return res.status(401).json({ erreur: 'Token manquant' })
  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET)
    const r = await db.query('SELECT id,nom,prenom,email,role FROM users WHERE id=$1 AND actif=true', [decoded.id])
    if (!r.rows.length) return res.status(401).json({ erreur: 'Utilisateur inactif' })
    req.user = r.rows[0]; next()
  } catch { res.status(401).json({ erreur: 'Token invalide' }) }
}
