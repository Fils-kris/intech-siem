const test = require('node:test')
const assert = require('node:assert/strict')
const rbac = require('../middleware/rbac')

function appeler(user) {
  const r = { code: 200, suite: false }
  const res = { status(c) { r.code = c; return this }, json() {} }
  rbac('admin', 'superviseur')({ user }, res, () => { r.suite = true })
  return r
}

test('refuse sans authentification', () => assert.deepEqual(appeler(undefined), { code: 401, suite: false }))
test('refuse un rôle insuffisant', () => assert.deepEqual(appeler({ role: 'analyste' }), { code: 403, suite: false }))
test('laisse passer un rôle autorisé', () => assert.deepEqual(appeler({ role: 'admin' }), { code: 200, suite: true }))
