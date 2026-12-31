/**
 * Middleware RBAC — Role-Based Access Control
 * Usage : rbac('admin') | rbac('admin','superviseur')
 */
module.exports = (...roles) => (req, res, next) => {
  if (!req.user) return res.status(401).json({ erreur: 'Non authentifié' })
  if (!roles.includes(req.user.role))
    return res.status(403).json({ erreur: 'Accès refusé — droits insuffisants' })
  next()
}
