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

const agent = buildHttpsAgent()
let token = null
let tokenExpiry = null

const api = axios.create({
  baseURL: `https://${process.env.WAZUH_HOST}:${process.env.WAZUH_PORT}`,
  httpsAgent: agent, timeout: 15000,
})

async function getToken() {
  if (token && tokenExpiry && Date.now() < tokenExpiry) return token
  const res = await api.post('/security/user/authenticate', {}, {
    auth: { username: process.env.WAZUH_USER, password: process.env.WAZUH_PASSWORD }
  })
  token = res.data.data.token
  tokenExpiry = Date.now() + 3500000
  console.log('🔑 Token Wazuh renouvelé')
  return token
}

async function req(method, path, params = {}) {
  const t = await getToken()
  const res = await api({ method, url: path, params, headers: { Authorization: `Bearer ${t}` } })
  return res.data
}

module.exports = {
  async getAlertes(limit = 200) {
    try {
      const res = await axios.get(process.env.WAZUH_ALERTS_URL, { timeout: 10000 })
      const alertes = res.data.alertes || []
      return { data: { affected_items: alertes.slice(0, limit), total_affected_items: alertes.length } }
    } catch { return { data: { affected_items: [], total_affected_items: 0 } } }
  },
  async getAgents() { return await req('GET', '/agents', { limit: 500 }) },
  async getAgentsStatus() {
    // Appel léger : uniquement les champs nécessaires au moniteur de statut
    return await req('GET', '/agents', { limit: 500, select: 'id,name,status,lastKeepAlive,ip' })
  },
  async testerConnexion() {
    try { await getToken(); return { connecte: true, host: process.env.WAZUH_HOST } }
    catch (e) { return { connecte: false, erreur: e.message } }
  },
  resetToken() { token = null; tokenExpiry = null }
}
