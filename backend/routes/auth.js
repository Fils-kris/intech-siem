const r       = require('express').Router()
const bcrypt  = require('bcryptjs')
const jwt     = require('jsonwebtoken')
const db      = require('../models/db')
const auth    = require('../middleware/auth')

const MAX_TENTATIVES = 5
const LOCKOUT_MIN   = 15

r.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body

    if (!email || !password)
      return res.status(401).json({ erreur: 'Identifiants invalides' })

    const result = await db.query(
      'SELECT * FROM users WHERE email=$1 AND actif=true',
      [email]
    )
    if (!result.rows.length)
      return res.status(401).json({ erreur: 'Identifiants invalides' })

    const user = result.rows[0]

    // Vérifier le verrouillage du compte
    if (user.verrouille_jusqu && new Date(user.verrouille_jusqu) > new Date()) {
      const minutesRestantes = Math.ceil(
        (new Date(user.verrouille_jusqu) - new Date()) / 60000
      )
      return res.status(429).json({
        erreur: `Compte temporairement verrouillé. Réessayez dans ${minutesRestantes} minute(s).`,
      })
    }

    const motDePasseValide = await bcrypt.compare(password, user.password)

    if (!motDePasseValide) {
      const tentatives = (user.tentatives_echec || 0) + 1
      if (tentatives >= MAX_TENTATIVES) {
        // Verrouiller le compte
        const jusqu = new Date(Date.now() + LOCKOUT_MIN * 60 * 1000)
        await db.query(
          'UPDATE users SET tentatives_echec=$1, verrouille_jusqu=$2 WHERE id=$3',
          [tentatives, jusqu, user.id]
        )
        await db.query(
          'INSERT INTO audit_logs (user_id, action, ip_address, details) VALUES ($1,$2,$3,$4)',
          [user.id, 'ACCOUNT_LOCKED', req.ip, JSON.stringify({ tentatives })]
        )
        return res.status(429).json({
          erreur: `Compte verrouillé après ${MAX_TENTATIVES} tentatives. Réessayez dans ${LOCKOUT_MIN} minutes.`,
        })
      }
      await db.query(
        'UPDATE users SET tentatives_echec=$1 WHERE id=$2',
        [tentatives, user.id]
      )
      return res.status(401).json({ erreur: 'Identifiants invalides' })
    }

    // Succès — réinitialiser le compteur
    await db.query(
      'UPDATE users SET tentatives_echec=0, verrouille_jusqu=NULL, derniere_connexion=NOW() WHERE id=$1',
      [user.id]
    )
    await db.query(
      'INSERT INTO audit_logs (user_id, action, ip_address) VALUES ($1,$2,$3)',
      [user.id, 'LOGIN', req.ip]
    )

    const token = jwt.sign(
      { id: user.id, role: user.role },
      process.env.JWT_SECRET,
      { expiresIn: process.env.JWT_EXPIRES_IN || '8h' }
    )

    res.json({
      token,
      user: { id: user.id, nom: user.nom, prenom: user.prenom, email: user.email, role: user.role },
    })
  } catch (e) {
    console.error('Login error:', e.message)
    res.status(500).json({ erreur: 'Erreur interne du serveur' })
  }
})

r.get('/me', auth, (req, res) => res.json(req.user))

module.exports = r
