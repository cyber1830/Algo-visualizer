const express = require('express');
const multer = require('multer');
const { z } = require('zod');
const { upsertStore, importBusinessHoursCsv, importStatusCsv } = require('../services/csvIngestionService');
const { generateReport, getReport } = require('../services/reportService');

const upload = multer();
const router = express.Router();

router.post('/stores', async (req, res, next) => {
  try {
    const body = z
      .object({
        store_id: z.coerce.number().int().positive(),
        timezone_str: z.string().default('America/Chicago'),
      })
      .parse(req.body);

    await upsertStore(body.store_id, body.timezone_str);
    res.status(201).json({ message: 'Store saved.' });
  } catch (error) {
    next(error);
  }
});

router.post('/imports/business-hours', upload.single('file'), async (req, res, next) => {
  try {
    if (!req.file) {
      return res.status(400).json({ message: 'CSV file is required in form-data field: file' });
    }

    const result = await importBusinessHoursCsv(req.file.buffer);
    return res.status(201).json(result);
  } catch (error) {
    return next(error);
  }
});

router.post('/imports/status', upload.single('file'), async (req, res, next) => {
  try {
    if (!req.file) {
      return res.status(400).json({ message: 'CSV file is required in form-data field: file' });
    }

    const result = await importStatusCsv(req.file.buffer);
    return res.status(201).json(result);
  } catch (error) {
    return next(error);
  }
});

router.post('/reports', async (req, res, next) => {
  try {
    const body = z
      .object({
        store_id: z.coerce.number().int().positive(),
      })
      .parse(req.body);

    const reportId = await generateReport(body.store_id);
    res.status(202).json({ report_id: reportId, status: 'running' });
  } catch (error) {
    next(error);
  }
});

router.get('/reports/:reportId', async (req, res, next) => {
  try {
    const report = await getReport(req.params.reportId);
    if (!report) {
      return res.status(404).json({ message: 'Report not found' });
    }

    return res.status(200).json(report);
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
