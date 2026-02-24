const express = require('express');
const routes = require('./routes/storeRoutes');

const app = express();

app.use(express.json());
app.get('/health', (_req, res) => {
  res.json({ ok: true });
});
app.use('/api/v1', routes);

app.use((error, _req, res, _next) => {
  const status = error.name === 'ZodError' ? 400 : 500;
  res.status(status).json({
    message: error.message,
    issues: error.issues,
  });
});

module.exports = app;
