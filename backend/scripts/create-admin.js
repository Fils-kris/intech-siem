// Usage : ADMIN_EMAIL=... ADMIN_PASSWORD=... npm run create-admin
require('dotenv').config()
const bcrypt = require('bcryptjs')
const db = require('../models/db')

async function main() {
  const { ADMIN_EMAIL: email, ADMIN_PASSWORD: password } = process.env
  if (!email || !password || password.length < 12)
    throw new Error('ADMIN_EMAIL et ADMIN_PASSWORD (12 caractères minimum) sont requis')
  await db.query(
    `INSERT INTO users (nom, prenom, email, password, role) VALUES ('Admin', 'SIEM', $1, $2, 'admin')`,
    [email, await bcrypt.hash(password, 12)]
  )
  console.log('Administrateur créé')
}

main().catch(e => { console.error(e.message); process.exitCode = 1 }).finally(() => db.end())
