const { DateTime } = require('luxon');
const db = require('../config/db');

function clipSegment(start, end, clipStart, clipEnd) {
  const clippedStart = start < clipStart ? clipStart : start;
  const clippedEnd = end > clipEnd ? clipEnd : end;
  if (clippedEnd <= clippedStart) {
    return null;
  }

  return [clippedStart, clippedEnd];
}

async function getStoreMeta(storeId) {
  const result = await db.query('SELECT id, timezone_str FROM stores WHERE id = $1', [storeId]);
  return result.rows[0] ?? null;
}

async function getBusinessHours(storeId) {
  const result = await db.query(
    `SELECT day_of_week, start_time_local, end_time_local
     FROM business_hours
     WHERE store_id = $1`,
    [storeId],
  );

  return result.rows;
}

function getDefaultFullDayHours() {
  const hours = [];
  for (let day = 0; day < 7; day += 1) {
    hours.push({ day_of_week: day, start_time_local: '00:00:00', end_time_local: '23:59:59' });
  }
  return hours;
}

async function getStatusLogs(storeId, startUtc, endUtc) {
  const result = await db.query(
    `SELECT status, timestamp_utc
     FROM store_status_logs
     WHERE store_id = $1
      AND timestamp_utc <= $3
      AND timestamp_utc >= $2 - INTERVAL '1 day'
     ORDER BY timestamp_utc ASC`,
    [storeId, startUtc.toISO(), endUtc.toISO()],
  );

  return result.rows.map((row) => ({
    status: row.status,
    timestamp: DateTime.fromJSDate(row.timestamp_utc, { zone: 'utc' }),
  }));
}

function resolveStatusAt(statusLogs, ts) {
  let current = 'inactive';
  for (const log of statusLogs) {
    if (log.timestamp > ts) {
      break;
    }
    current = log.status;
  }
  return current;
}

function calculateForWindow({ statusLogs, businessHours, timezone, startUtc, endUtc }) {
  let uptimeMs = 0;
  let downtimeMs = 0;

  for (
    let localDay = startUtc.setZone(timezone).startOf('day');
    localDay <= endUtc.setZone(timezone).endOf('day');
    localDay = localDay.plus({ days: 1 })
  ) {
    const dayOfWeek = localDay.weekday % 7;
    const windows = businessHours.filter((entry) => entry.day_of_week === dayOfWeek);

    for (const window of windows) {
      const [startHour, startMinute, startSecond] = window.start_time_local.split(':').map(Number);
      const [endHour, endMinute, endSecond] = window.end_time_local.split(':').map(Number);

      const openLocal = localDay.set({
        hour: startHour,
        minute: startMinute,
        second: startSecond,
      });
      const closeLocal = localDay.set({
        hour: endHour,
        minute: endMinute,
        second: endSecond,
      });

      const openUtc = openLocal.setZone('utc');
      const closeUtc = closeLocal.setZone('utc');
      const clipped = clipSegment(openUtc, closeUtc, startUtc, endUtc);
      if (!clipped) {
        // no overlap
        // eslint-disable-next-line no-continue
        continue;
      }

      const [segmentStart, segmentEnd] = clipped;
      const boundaries = [segmentStart];
      for (const log of statusLogs) {
        if (log.timestamp > segmentStart && log.timestamp < segmentEnd) {
          boundaries.push(log.timestamp);
        }
      }
      boundaries.push(segmentEnd);

      for (let i = 0; i < boundaries.length - 1; i += 1) {
        const from = boundaries[i];
        const to = boundaries[i + 1];
        const diffMs = to.diff(from).toMillis();
        const status = resolveStatusAt(statusLogs, from);

        if (status === 'active') {
          uptimeMs += diffMs;
        } else {
          downtimeMs += diffMs;
        }
      }
    }
  }

  return { uptimeMs, downtimeMs };
}

function formatMetrics(lastHour, lastDay, lastWeek) {
  return {
    uptime_last_hour_minutes: Number((lastHour.uptimeMs / 60000).toFixed(2)),
    downtime_last_hour_minutes: Number((lastHour.downtimeMs / 60000).toFixed(2)),
    uptime_last_day_hours: Number((lastDay.uptimeMs / 3600000).toFixed(2)),
    downtime_last_day_hours: Number((lastDay.downtimeMs / 3600000).toFixed(2)),
    uptime_last_week_hours: Number((lastWeek.uptimeMs / 3600000).toFixed(2)),
    downtime_last_week_hours: Number((lastWeek.downtimeMs / 3600000).toFixed(2)),
  };
}

async function generateReport(storeId) {
  const reportInsert = await db.query(
    'INSERT INTO reports (store_id, status) VALUES ($1, $2) RETURNING id',
    [storeId, 'running'],
  );

  const reportId = reportInsert.rows[0].id;

  try {
    const store = await getStoreMeta(storeId);
    if (!store) {
      throw new Error(`Store ${storeId} not found.`);
    }

    const nowUtc = DateTime.utc();
    const fetchedBusinessHours = await getBusinessHours(storeId);
    const businessHours = fetchedBusinessHours.length
      ? fetchedBusinessHours
      : getDefaultFullDayHours();

    const statusLogs = await getStatusLogs(storeId, nowUtc.minus({ days: 7 }), nowUtc);

    const lastHour = calculateForWindow({
      statusLogs,
      businessHours,
      timezone: store.timezone_str,
      startUtc: nowUtc.minus({ hours: 1 }),
      endUtc: nowUtc,
    });
    const lastDay = calculateForWindow({
      statusLogs,
      businessHours,
      timezone: store.timezone_str,
      startUtc: nowUtc.minus({ days: 1 }),
      endUtc: nowUtc,
    });
    const lastWeek = calculateForWindow({
      statusLogs,
      businessHours,
      timezone: store.timezone_str,
      startUtc: nowUtc.minus({ days: 7 }),
      endUtc: nowUtc,
    });

    const metrics = formatMetrics(lastHour, lastDay, lastWeek);

    await db.query(
      `UPDATE reports
       SET status = 'completed',
           generated_at = NOW(),
           uptime_last_hour_minutes = $2,
           uptime_last_day_hours = $3,
           uptime_last_week_hours = $4,
           downtime_last_hour_minutes = $5,
           downtime_last_day_hours = $6,
           downtime_last_week_hours = $7
       WHERE id = $1`,
      [
        reportId,
        metrics.uptime_last_hour_minutes,
        metrics.uptime_last_day_hours,
        metrics.uptime_last_week_hours,
        metrics.downtime_last_hour_minutes,
        metrics.downtime_last_day_hours,
        metrics.downtime_last_week_hours,
      ],
    );

    return reportId;
  } catch (error) {
    await db.query(
      `UPDATE reports
       SET status = 'failed',
           error_message = $2,
           generated_at = NOW()
       WHERE id = $1`,
      [reportId, error.message],
    );
    throw error;
  }
}

async function getReport(reportId) {
  const result = await db.query('SELECT * FROM reports WHERE id = $1', [reportId]);
  return result.rows[0] ?? null;
}

module.exports = {
  generateReport,
  getReport,
};
