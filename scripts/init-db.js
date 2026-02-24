require('dotenv').config();
const fs = require('fs');
const path = require('path');
const db = require('../src/config/db');

async function init() {
  const schemaPath = path.join(__dirname, '..', 'src', 'db', 'schema.sql');
  const sql = fs.readFileSync(schemaPath, 'utf8');
  await db.query(sql);
  // eslint-disable-next-line no-console
  console.log('Database schema initialized');
  await db.pool.end();
}

init().catch(async (error) => {
  // eslint-disable-next-line no-console
  console.error('Failed to initialize DB schema', error);
  await db.pool.end();
  process.exit(1);
});
