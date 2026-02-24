const { Pool } = require('pg');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: Number(process.env.DB_POOL_MAX ?? 10),
  ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : undefined,
});

pool.on('error', (error) => {
  // eslint-disable-next-line no-console
  console.error('Unexpected PostgreSQL pool error', error);
});

module.exports = {
  pool,
  query: (text, params) => pool.query(text, params),
};
