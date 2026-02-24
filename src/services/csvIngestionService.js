const { DateTime } = require('luxon');
const db = require('../config/db');
const { parseCsv } = require('../utils/csv');

async function upsertStore(storeId, timezoneStr = 'America/Chicago') {
  await db.query(
    `INSERT INTO stores (id, timezone_str)
     VALUES ($1, $2)
     ON CONFLICT (id) DO UPDATE SET timezone_str = EXCLUDED.timezone_str`,
    [storeId, timezoneStr],
  );
}

async function importBusinessHoursCsv(buffer) {
  const rows = parseCsv(buffer, true);
  const client = await db.pool.connect();
  let inserted = 0;

  try {
    await client.query('BEGIN');

    for (const row of rows) {
      const storeId = Number(row.store_id);
      const dayOfWeek = Number(row.dayOfWeek);
      const start = row.start_time_local;
      const end = row.end_time_local;

      if (!Number.isFinite(storeId) || !Number.isFinite(dayOfWeek) || !start || !end) {
        continue;
      }

      await client.query(
        `INSERT INTO stores (id)
         VALUES ($1)
         ON CONFLICT (id) DO NOTHING`,
        [storeId],
      );

      await client.query(
        `INSERT INTO business_hours (store_id, day_of_week, start_time_local, end_time_local)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (store_id, day_of_week, start_time_local, end_time_local) DO NOTHING`,
        [storeId, dayOfWeek, start, end],
      );

      inserted += 1;
    }

    await client.query('COMMIT');
    return { rowsRead: rows.length, rowsInserted: inserted };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

async function importStatusCsv(buffer) {
  const rows = parseCsv(buffer, true);
  const client = await db.pool.connect();
  let inserted = 0;

  try {
    await client.query('BEGIN');

    for (const row of rows) {
      const storeId = Number(row.store_id);
      const status = row.status;
      const utc = DateTime.fromSQL(row.timestamp_utc, { zone: 'utc' });

      if (!Number.isFinite(storeId) || !['active', 'inactive'].includes(status) || !utc.isValid) {
        continue;
      }

      await client.query(
        `INSERT INTO stores (id)
         VALUES ($1)
         ON CONFLICT (id) DO NOTHING`,
        [storeId],
      );

      await client.query(
        `INSERT INTO store_status_logs (store_id, status, timestamp_utc)
         VALUES ($1, $2, $3)`,
        [storeId, status, utc.toISO()],
      );

      inserted += 1;
    }

    await client.query('COMMIT');
    return { rowsRead: rows.length, rowsInserted: inserted };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

module.exports = {
  upsertStore,
  importBusinessHoursCsv,
  importStatusCsv,
};
