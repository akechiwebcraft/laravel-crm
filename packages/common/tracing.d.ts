// Root-level shim so `@rocketcrm/common/tracing` resolves under this repo's
// `moduleResolution: "node"` (classic) TS setting, which does not consult
// package.json `exports` map subpaths (that needs node16/nodenext/bundler —
// too large a repo-wide change to make for this one import). Node's own
// runtime `require()` resolution *does* honor `exports` and uses the mapped
// `./dist/observability/tracing.js` target directly; this file (and its .js
// twin) exist only so the type-checker can find the same module by a plain
// filesystem-relative subpath. Keep in sync with `package.json`'s `exports`.
export * from './dist/observability/tracing';
