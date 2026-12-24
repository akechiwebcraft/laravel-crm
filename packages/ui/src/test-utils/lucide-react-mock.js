// lucide-react ships pure ESM in node_modules, which Jest's default
// transformIgnorePatterns won't transpile. Icons are decorative in every spec
// here, so swap the whole package for a Proxy that hands back one generic
// <svg> component for any icon name a component imports.
const React = require('react');

const MockIcon = React.forwardRef(function MockIcon(props, ref) {
  return React.createElement('svg', { ref, ...props });
});
MockIcon.displayName = 'MockIcon';

module.exports = new Proxy(
  {},
  {
    get: () => MockIcon,
  },
);
