require('dotenv').config()
const express = require('express')
const cors    = require('cors')
const helmet  = require('helmet')
const rateLimit = require('express-rate-limit')
const cron    = require('node-cron')
const { WebSocketServer } = require('ws')
const http    = require('http')
const jwt     = require('jsonwebtoken')
const url     = require('url')

const app    = express()
const server = http.createServer(app)

// ── WebSocket sécurisé — authentification JWT à la connexion ──────────────────
const wss     = new WebSocketServer({ noServer: true })
const clients = new Set()

server.on('upgrade', (req, socket, head) => {
  const { query } = url.parse(req.url, true)
  const token = query.token
  if (!token) { socket.destroy(); return }
  try {
    jwt.verify(token, process.env.JWT_SECRET)
    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit('connection', ws, req)
    })
  } catch {
    socket.destroy()
  }
})

wss.on('connection', (ws) => {
  clients.add(ws)
  ws.on('close', () => clients.delete(ws))
})

global.broadcast = (data) => {
  clients.forEach(ws => {
    if (ws.readyState === 1) ws.send(JSON.stringify(data))
  })
}

// ── Sécurité HTTP ─────────────────────────────────────────────────────────────
app.use(helmet({
  crossOriginEmbedderPolicy: false,
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      connectSrc: ["'self'", 'ws:', 'wss:'],
      scriptSrc:  ["'self'"],
      styleSrc:   ["'self'", "'unsafe-inline'"],
      imgSrc:     ["'self'", 'data:'],
    },
  },
}))

// ── CORS — origines autorisées uniquement ─────────────────────────────────────
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || 'http://localhost:5173')
  .split(',').map(o => o.trim())

app.use(cors({
  origin: (origin, cb) => {
    // Autoriser les requêtes sans origin (Postman, apps mobiles internes)
    if (!origin || ALLOWED_ORIGINS.includes(origin)) return cb(null, true)
    cb(new Error(`CORS bloqué: ${origin}`))
  },
  credentials: true,
}))

app.use(express.json({ limit: '1mb' }))

// ── Rate limiting ─────────────────────────────────────────────────────────────
// Login : 10 tentatives max / 15 min
app.use('/api/auth/login', rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { erreur: 'Trop de tentatives de connexion. Réessayez dans 15 minutes.' },
  skip: () => process.env.NODE_ENV === 'development',
}))

// API générale : 300 requêtes / min par IP
app.use('/api/', rateLimit({
  windowMs: 60 * 1000,
  max: 300,
  standardHeaders: true,
  legacyHeaders: false,
  message: { erreur: 'Trop de requêtes. Ralentissez.' },
}))

// ── Journal des requêtes ──────────────────────────────────────────────────────
app.use((req, res, next) => {
  if (process.env.NODE_ENV !== 'production') {
    console.log(`${new Date().toISOString()} ${req.method} ${req.path}`)
  }
  next()
})

// ── Routes ────────────────────────────────────────────────────────────────────
app.use('/api/auth',      require('./routes/auth'))
app.use('/api/dashboard', require('./routes/dashboard'))
app.use('/api/alertes',   require('./routes/alertes'))
app.use('/api/agents',    require('./routes/agents'))
app.use('/api/incidents', require('./routes/incidents'))
app.use('/api/logs',      require('./routes/logs'))
app.use('/api/settings',  require('./routes/settings'))

// ── Healthcheck (sans infos sensibles) ───────────────────────────────────────
const auth = require('./middleware/auth')
app.get('/api/health', auth, (req, res) => {
  res.json({ status: 'OK', version: '3.0.0', timestamp: new Date().toISOString() })
})

// ── 404 / Erreur globale ──────────────────────────────────────────────────────
app.use((req, res) => res.status(404).json({ erreur: 'Route introuvable' }))
app.use((err, req, res, next) => {
  if (err.message?.startsWith('CORS')) return res.status(403).json({ erreur: 'Origine non autorisée' })
  console.error('Erreur serveur:', err.message)
  res.status(500).json({ erreur: 'Erreur interne du serveur' })
})

// ── Démarrage ─────────────────────────────────────────────────────────────────
const PORT = process.env.PORT || 3000

server.listen(PORT, '0.0.0.0', async () => {
  console.log('\n╔══════════════════════════════════════════╗')
  console.log('║     INTECH SIEM Backend v3.0.0           ║')
  console.log('╠══════════════════════════════════════════╣')
  console.log(`║  Port        : ${PORT}                       ║`)
  console.log(`║  Env         : ${process.env.NODE_ENV}               ║`)
  console.log(`║  CORS        : ${ALLOWED_ORIGINS.length} origine(s)           ║`)
  console.log('╚══════════════════════════════════════════╝\n')

  const { synchroniser } = require('./services/syncService')
  await synchroniser()

  const interval = parseInt(process.env.SYNC_INTERVAL) || 30
  cron.schedule(`*/${interval} * * * * *`, synchroniser)
  console.log(`⏱  Sync automatique toutes les ${interval}s`)

  // Moniteur d'état agents — indépendant du sync, intervalle ≤ 7s
  const { demarrer: demarrerMoniteur } = require('./services/agentMonitor')
  await demarrerMoniteur()

  // Triage IA automatique — réduit le backlog d'alertes toutes les N minutes
  const { trier } = require('./services/triageService')
  const TRIAGE_MIN = Math.max(5, parseInt(process.env.TRIAGE_INTERVAL_MIN) || 10)
  await trier() // premier passage au démarrage
  cron.schedule(`*/${TRIAGE_MIN} * * * *`, trier)
  console.log(`🧹 Triage IA automatique toutes les ${TRIAGE_MIN} min`)

  // Rétention automatique — purge quotidienne à 03:00
  const { appliquerRetention } = require('./services/retentionService')
  cron.schedule('0 3 * * *', async () => {
    const stats = await appliquerRetention()
    if (stats.total > 0 && global.broadcast) {
      global.broadcast({ type: 'RETENTION_COMPLETE', stats })
    }
  })
  console.log('🗑  Purge rétention planifiée quotidiennement à 03:00')
})
