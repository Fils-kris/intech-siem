const test = require('node:test')
const assert = require('node:assert/strict')
const axios = require('axios')
const pfsense = require('../services/pfsenseService')

function intercepter(t) {
  const envois = []
  t.mock.method(axios, 'post', async (_url, corps) => { envois.push(corps); return { data: '<ok/>' } })
  return envois
}

test('refuse toute cible qui n’est pas une IPv4 ou une plage CIDR', async t => {
  const envois = intercepter(t)
  for (const ip of ["1.2.3.4'); exec('id'); //", '${system(id)}', '999.1.1.1', '1.2.3.4/33', '1.2.3.4/8/8', '', null]) {
    await assert.rejects(pfsense.bloquerIP(ip), /Format IP invalide/)
    await assert.rejects(pfsense.debloquerIP(ip), /Format IP invalide/)
  }
  assert.equal(envois.length, 0)
})

test('n’envoie jamais la raison au pare-feu', async t => {
  const envois = intercepter(t)
  await pfsense.bloquerIP('203.0.113.7', '{${system(id)}}')
  assert.equal(envois.length, 1)
  assert.match(envois[0], /escapeshellarg\('203\.0\.113\.7'\)/)
  assert.doesNotMatch(envois[0], /system/)
})
