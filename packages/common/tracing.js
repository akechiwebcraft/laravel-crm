// See tracing.d.ts — classic-resolution shim; the `exports` map in
// package.json is authoritative for real `require()` calls and points at the
// same compiled file.
module.exports = require('./dist/observability/tracing');
