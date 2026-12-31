/**
 * INTECH SIEM — Wazuh Active Response
 *
 * Wazuh 4.7 AR format:
 *   - agents_list en QUERY PARAM (jamais dans le body)
 *   - command = nom + timeout (identifiant ar.conf), ex: "firewall-drop3600"
 *   - srcip passé dans alert.data.srcip (le binaire C lit depuis là)
 *   - Timeout DAPI = 10s → erreur 3021 = "envoyé mais non confirmé" (pas un échec)
 */
const axios = require('axios')
const https = require('https')
const fs    = require('fs')
const path  = require('path')
require('dotenv').config()

function buildHttpsAgent() {
  const verify = process.env.WAZUH_VERIFY_SSL !== 'false'
  const opts   = { rejectUnauthorized: verify }

  if (verify && process.env.WAZUH_CA_CERT) {
    const certPath = path.resolve(process.env.WAZUH_CA_CERT)
    if (fs.existsSync(certPath)) {
      opts.ca = fs.readFileSync(certPath)
      // Le cert Wazuh est auto-signé pour CN=wazuh.com/SAN=localhost,
      // mais on se connecte via IP (192.168.10.40) → vérification du
      // contenu du cert maintenue (anti-MITM), hostname ignoré.
      opts.checkServerIdentity = () => undefined
    }
  }
  return new https.Agent(opts)
}

const httpsAgent = buildHttpsAgent()
let _token = null
let _tokenExpiry = null

async function getToken() {
  if (_token && _tokenExpiry && Date.now() < _tokenExpiry) return _token
  const res = await axios.post(
    `https://${process.env.WAZUH_HOST}:${process.env.WAZUH_PORT || 55000}/security/user/authenticate`,
    {},
    {
      auth: { username: process.env.WAZUH_USER || 'wazuh', password: process.env.WAZUH_PASSWORD },
      httpsAgent,
      timeout: 20000,
    }
  )
  _token = res.data.data.token
  _tokenExpiry = Date.now() + 3500000
  return _token
}

async function wazuhAPI(method, path, data = null) {
  const token = await getToken()
  // AR : 30s (DAPI interne = 10s), syscheck/rootcheck : 25s (communication agent)
  const isAR = path.includes('/active-response')
  const config = {
    method,
    url: `https://${process.env.WAZUH_HOST}:${process.env.WAZUH_PORT || 55000}${path}`,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    httpsAgent,
    timeout: isAR ? 30000 : 25000,
  }
  if (data) config.data = data
  const res = await axios(config)
  return res.data
}

// ── Helpers internes ──────────────────────────────────────────────────────────

const scanner = async (steps, errors, path, label) => {
  try {
    await wazuhAPI('PUT', path)
    steps.push({ action: label })
  } catch (e) {
    errors.push(`${label} — ${e.response?.data?.detail || e.message}`)
  }
}

const effacer = async (steps, errors, path, label) => {
  try {
    await wazuhAPI('DELETE', path)
    steps.push({ action: label })
  } catch (e) {
    if (e.response?.status !== 405) {
      errors.push(`${label} — ${e.response?.data?.detail || e.message}`)
    }
  }
}

/**
 * Appel Active Response Wazuh 4.7
 *
 * - command : identifiant ar.conf (ex: "firewall-drop3600", "disable-account300")
 * - alertData : objet passé dans le champ `alert` du body
 *               Le binaire firewall-drop lit alert.data.srcip
 *               Le binaire disable-account lit alert.data.dstuser
 */
const activeResponse = async (steps, errors, agentId, command, alertData, label) => {
  try {
    const result = await wazuhAPI('PUT', `/active-response?agents_list=${agentId}`, {
      command,
      alert: alertData || {},
    })
    const failed = result?.data?.failed_items || []
    if (failed.length > 0 && result?.data?.total_affected_items === 0) {
      const code1117 = failed.some(f => f.error?.code === 1117)
      if (code1117) {
        errors.push(`${label} — Active Response désactivé sur cet agent (execd non connecté)`)
      } else {
        errors.push(`${label} — ${failed[0]?.error?.message || 'Échec envoi AR'}`)
      }
    } else {
      steps.push({ action: label })
    }
  } catch (e) {
    const code   = e.response?.status
    const wErr   = e.response?.data?.error
    const detail = e.response?.data?.detail || e.message
    if (code === 400 || code === 404) {
      errors.push(`${label} — Commande non configurée sur cet agent (${detail})`)
    } else if (code === 500 && (wErr === 3021 || detail?.includes('Timeout'))) {
      // DAPI timeout : commande transmise, confirmation agent non reçue dans le délai
      steps.push({ action: `${label} (transmise — confirmation agent en attente)` })
    } else {
      errors.push(`${label} — ${detail}`)
    }
  }
}

// ── Active Response automatique selon le type de menace IA ────────────────────
async function executerActionIA(alerte, analysIA) {
  const agentId = alerte.agent_id || '000'
  const typeM   = analysIA?.threat_type || alerte.type_menace || 'general'
  const srcIp   = alerte.src_ip
  const steps   = []
  const errors  = []

  // En mode LAB, on bloque aussi les IPs privées (les attaquants sont sur le même LAN)
  const labMode  = process.env.LAB_MODE === 'true'
  const ipExterne = srcIp &&
    srcIp !== '127.0.0.1' &&
    (labMode || (!srcIp.startsWith('192.168.') && !srcIp.startsWith('10.') && !srcIp.startsWith('172.16.')))

  console.log(`🤖 Active Response — type: ${typeM} | agent: ${agentId} | ip: ${srcIp || '—'}`)

  // Données d'alerte minimales pour les scripts AR (lecture via alert.data.*)
  const alertDataIP = srcIp ? { data: { srcip: srcIp }, agent: { id: agentId, name: alerte.agent_name } } : {}

  try {
    switch (typeM) {

      // ── Rootkit / Malware ───────────────────────────────────────────────────
      case 'rootkit':
      case 'malware':
        await effacer(steps, errors,
          `/rootcheck?agents_list=${agentId}`,
          `Résultats rootcheck effacés sur ${alerte.agent_name}`)
        await effacer(steps, errors,
          `/syscheck?agents_list=${agentId}`,
          `Résultats syscheck effacés sur ${alerte.agent_name}`)
        await scanner(steps, errors,
          `/rootcheck?agents_list=${agentId}`,
          `Nouveau scan rootcheck lancé sur ${alerte.agent_name}`)
        await scanner(steps, errors,
          `/syscheck?agents_list=${agentId}`,
          `Nouveau scan syscheck lancé sur ${alerte.agent_name}`)
        break

      // ── Brute force ─────────────────────────────────────────────────────────
      case 'brute_force':
        if (ipExterne) {
          await activeResponse(steps, errors, agentId,
            'firewall-drop3600', alertDataIP,
            `IP ${srcIp} bloquée via iptables sur ${alerte.agent_name} (1h)`)
          await activeResponse(steps, errors, agentId,
            'host-deny3600', alertDataIP,
            `IP ${srcIp} ajoutée à /etc/hosts.deny sur ${alerte.agent_name} (1h)`)
        } else {
          steps.push({ action: `IP source interne (${srcIp || '?'}) — blocage pare-feu non appliqué` })
        }
        await effacer(steps, errors,
          `/syscheck?agents_list=${agentId}`,
          `Résultats syscheck effacés sur ${alerte.agent_name}`)
        await scanner(steps, errors,
          `/syscheck?agents_list=${agentId}`,
          `Scan d'intégrité relancé sur ${alerte.agent_name}`)
        break

      // ── Intrusion / Attaque web ─────────────────────────────────────────────
      case 'intrusion':
      case 'attaque_web':
        if (ipExterne) {
          await activeResponse(steps, errors, agentId,
            'firewall-drop3600', alertDataIP,
            `IP ${srcIp} bloquée via iptables sur ${alerte.agent_name} (1h)`)
        }
        await effacer(steps, errors,
          `/syscheck?agents_list=${agentId}`,
          `Résultats syscheck effacés sur ${alerte.agent_name}`)
        await scanner(steps, errors,
          `/syscheck?agents_list=${agentId}`,
          `Scan d'intégrité relancé sur ${alerte.agent_name}`)
        break

      // ── DDoS / Scan de ports ────────────────────────────────────────────────
      case 'ddos':
      case 'port_scan':
        if (ipExterne) {
          await activeResponse(steps, errors, agentId,
            'firewall-drop3600', alertDataIP,
            `IP ${srcIp} bloquée via iptables sur ${alerte.agent_name} (1h)`)
        } else {
          steps.push({ action: `Origine interne (${srcIp || '?'}) — pas de blocage pare-feu` })
        }
        await scanner(steps, errors,
          `/syscheck?agents_list=${agentId}`,
          `Scan réseau relancé sur ${alerte.agent_name}`)
        break

      // ── Escalade de privilèges / Violation d'intégrité ─────────────────────
      case 'privilege_escalation':
      case 'integrity_violation':
        await effacer(steps, errors,
          `/syscheck?agents_list=${agentId}`,
          `Résultats syscheck effacés sur ${alerte.agent_name}`)
        await scanner(steps, errors,
          `/syscheck?agents_list=${agentId}`,
          `Scan d'intégrité relancé sur ${alerte.agent_name}`)
        break

      // ── Cas général ─────────────────────────────────────────────────────────
      default:
        await effacer(steps, errors,
          `/syscheck?agents_list=${agentId}`,
          `Résultats syscheck effacés sur ${alerte.agent_name}`)
        await scanner(steps, errors,
          `/syscheck?agents_list=${agentId}`,
          `Scan de sécurité relancé sur ${alerte.agent_name}`)
        break
    }

  } catch (e) {
    console.warn('⚠️  Active Response error:', e.message)
    errors.push(e.message)
    await scanner(steps, errors,
      `/syscheck?agents_list=${agentId}`,
      `Scan de sécurité relancé sur ${alerte.agent_name} (fallback)`)
  }

  const executed = steps.length > 0
  console.log(`✅ AR terminé — ${steps.length} action(s), ${errors.length} erreur(s)`)

  return {
    executed,
    steps,
    errors,
    agent_id:    agentId,
    agent_name:  alerte.agent_name,
    threat_type: typeM,
    timestamp:   new Date().toISOString(),
  }
}

// ── Action manuelle sur un agent spécifique ───────────────────────────────────
async function executerActionManuelle(agentId, action, params = {}) {
  const ip       = params.ip || '0.0.0.0'
  const username = params.username || 'unknown'

  const ACTIONS = {
    firewall_drop: async () => wazuhAPI('PUT', `/active-response?agents_list=${agentId}`, {
      command: 'firewall-drop3600',
      alert:   { data: { srcip: ip }, agent: { id: agentId } },
    }),
    syscheck_scan:  async () => wazuhAPI('PUT', `/syscheck?agents_list=${agentId}`),
    rootcheck_scan: async () => wazuhAPI('PUT', `/rootcheck?agents_list=${agentId}`),
    isolate_host: async () => wazuhAPI('PUT', `/active-response?agents_list=${agentId}`, {
      command: 'firewall-drop3600',
      alert:   { data: { srcip: '0.0.0.0/0' }, agent: { id: agentId } },
    }),
    unisolate_host: async () => wazuhAPI('PUT', `/active-response?agents_list=${agentId}`, {
      command: 'firewall-drop-undo3600',
      alert:   { data: { srcip: '0.0.0.0/0' }, agent: { id: agentId } },
    }),
    disable_account: async () => wazuhAPI('PUT', `/active-response?agents_list=${agentId}`, {
      command: 'disable-account300',
      alert:   { data: { dstuser: username }, agent: { id: agentId } },
    }),
  }

  const fn = ACTIONS[action]
  if (!fn) throw new Error(`Action inconnue: ${action}`)

  const result = await fn()
  return { success: true, action, agent_id: agentId, details: result }
}

module.exports = { executerActionIA, executerActionManuelle, wazuhAPI }
