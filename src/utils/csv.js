const { parse } = require('csv-parse/sync');

function parseCsv(buffer, columns) {
  return parse(buffer, {
    columns,
    skip_empty_lines: true,
    trim: true,
  });
}

module.exports = { parseCsv };
