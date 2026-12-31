/**
 * pfsenseService.js — Intégration pfSense via XML-RPC API
 *
 * pfSense CE/Plus expose une API XML-RPC intégrée à /xmlrpc.php.
 * Auth : Basic HTTP (admin + password), TLS vérifié par défaut.
 *
 * Fonctions exposées :
 *   testerConnexion()       → vérifie les credentials
 *   bloquerIP(ip, raison)   → ajoute l'IP à la table pfctl SIEM_BLOCKED
 *   debloquerIP(ip)         → retire l'IP de SIEM_BLOCKED
 *   listerIPsBloquees()     → liste les IPs dans SIEM_BLOCKED
 *
 * Pré-requis pfSense (une seule fois, fait automatiquement au 1er blocage) :
 *   - Table pfctl "SIEM_BLOCKED" (créée par pfctl -t si absente)
 *   - Règle firewall bloquant le trafic depuis/vers SIEM_BLOCKED
 *     → Firewall > Rules > [interface] > Bloquer source = SIEM_BLOCKED
 */

const axios = require('axios')
const https = require('https')
const fs    = require('fs')
const net   = require('net')
const path  = require('path')

// Vérification TLS active par défaut. Certificat auto-signé : fournir PFSENSE_CA_CERT.
const httpsAgent = new https.Agent({
  rejectUnauthorized: process.env.PFSENSE_VERIFY_SSL !== 'false',
  ca: process.env.PFSENSE_CA_CERT ? fs.readFileSync(path.resolve(process.env.PFSENSE_CA_CERT)) : undefined,
})

/** Accepte une IPv4 ou une plage CIDR IPv4, et rien d'autre. */
function validerCible(valeur) {
  const [adresse, masque, reste] = String(valeur).split('/')
  const masqueValide = masque === undefined || (/^\d{1,2}$/.test(masque) && Number(masque) <= 32)
  if (reste !== undefined || net.isIPv4(adresse) === false || !masqueValide)
    throw new Error('Format IP invalide')
  return masque === undefined ? adresse : `${adresse}/${masque}`
}

function getCfg() {
  return {
    host: process.env.PFSENSE_HOST     || '192.168.10.1',
    user: process.env.PFSENSE_USER     || 'admin',
    pass: process.env.PFSENSE_PASSWORD || '',
  }
}

// ── Requête XML-RPC générique ─────────────────────────────────────────────────
async function xmlRpc(method, params = []) {
  const { host, user, pass } = getCfg()

  const paramBlocs = params.map(p => {
    const encoded = typeof p === 'string'
      ? `<string><![CDATA[${p}]]></string>`
      : `<string>${String(p)}</string>`
    return `<param><value>${encoded}</value></param>`
  }).join('\n')

  const body = `<?xml version="1.0" encoding="UTF-8"?>
<methodCall>
  <methodName>${method}</methodName>
  <params>${paramBlocs}</params>
</methodCall>`

  const res = await axios.post(
    `https://${host}/xmlrpc.php`,
    body,
    {
      auth    : { username: user, password: pass },
      headers : { 'Content-Type': 'text/xml', 'Accept': 'text/xml' },
      httpsAgent,
      timeout : 12000,
    }
  )
  return res.data
}

// ── Exécuter du code PHP sur pfSense (pfSense CE ≤ 2.7 avec exec_php activé) ─
async function execPHP(php) {
  const xml = await xmlRpc('pfsense.exec_php', [php])
  // La réponse contient les données dans $toreturn
  // Chercher un éventuel retour d'erreur
  if (xml.includes('<fault>') || xml.includes('faultCode')) {
    throw new Error('exec_php refusé — méthode non disponible sur cette version de pfSense')
  }
  return xml
}

// ── Test de connexion ─────────────────────────────────────────────────────────
async function testerConnexion() {
  const { host } = getCfg()
  try {
    // host_firmware_version est disponible dans toutes les versions pfSense CE/Plus
    const xml = await xmlRpc('pfsense.host_firmware_version')
    // Extraire la version si possible
    const vMatch = xml.match(/<string>([^<]{3,50})<\/string>/)
    const version = vMatch ? vMatch[1] : 'pfSense'
    return { connecte: true, host, version }
  } catch (e) {
    const code = e.response?.status
    if (code === 401) return { connecte: false, erreur: 'Authentification refusée — vérifiez les credentials admin' }
    if (code === 403) return { connecte: false, erreur: 'Accès interdit — XML-RPC non autorisé' }
    if (code === 404) return { connecte: false, erreur: 'XML-RPC introuvable sur ce pfSense' }
    if (e.code === 'ECONNREFUSED' || e.code === 'EHOSTUNREACH') {
      return { connecte: false, erreur: `Impossible de joindre pfSense à ${host}` }
    }
    return { connecte: false, erreur: e.message.split('\n')[0].slice(0, 120) }
  }
}

// ── Bloquer une IP via pfctl table SIEM_BLOCKED ───────────────────────────────
async function bloquerIP(ip, raison = 'SIEM auto-block') {
  const cible = validerCible(ip)

  // Seule l'adresse validée entre dans le code PHP. La raison vient des journaux,
  // donc potentiellement d'un attaquant : elle ne quitte jamais le serveur.
  const php = `
    exec('/sbin/pfctl -t SIEM_BLOCKED -T add ' . escapeshellarg('${cible}'), $out, $ret);
    $toreturn = ['success' => ($ret === 0), 'ip' => '${cible}', 'output' => implode("\\n", $out)];
  `
  try {
    const xml = await execPHP(php)
    const ok  = !xml.includes("'success' => false") && !xml.includes('"success":false')
    return { success: ok, ip, raison, methode: 'exec_php' }
  } catch (e) {
    // Fallback : exec_php non disponible → logguer pour action manuelle
    console.warn(`[pfSense] exec_php indisponible — blocage ${ip} doit être manuel:`, e.message)
    return { success: false, ip, raison, methode: 'indisponible', erreur: e.message }
  }
}

// ── Débloquer une IP ──────────────────────────────────────────────────────────
async function debloquerIP(ip) {
  const cible = validerCible(ip)
  const php = `
    exec('/sbin/pfctl -t SIEM_BLOCKED -T delete ' . escapeshellarg('${cible}'), $out, $ret);
    $toreturn = ['success' => ($ret === 0), 'ip' => '${cible}'];
  `
  try {
    await execPHP(php)
    return { success: true, ip }
  } catch (e) {
    return { success: false, ip, erreur: e.message }
  }
}

// ── Lister les IPs bloquées ───────────────────────────────────────────────────
async function listerIPsBloquees() {
  const php = `
    exec('/sbin/pfctl -t SIEM_BLOCKED -T show 2>/dev/null', $out, $ret);
    $toreturn = ['ips' => array_values(array_filter(array_map('trim', $out))), 'success' => true];
  `
  try {
    const xml  = await execPHP(php)
    // Extraire les valeurs string de la réponse XML-RPC
    const ips  = []
    const re   = /<value><string>([^<]+)<\/string><\/value>/g
    let m
    while ((m = re.exec(xml)) !== null) {
      const v = m[1].trim()
      if (/^\d+\.\d+\.\d+\.\d+/.test(v)) ips.push(v)
    }
    return { ips, success: true }
  } catch (e) {
    return { ips: [], success: false, erreur: e.message }
  }
}

module.exports = { testerConnexion, bloquerIP, debloquerIP, listerIPsBloquees }
