const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');

const projectRoot = __dirname;
const workspaceRoot = path.resolve(projectRoot, '..');

const config = getDefaultConfig(projectRoot);

// Watch all files within the monorepo (includes shared/)
config.watchFolders = [...(config.watchFolders ?? []), workspaceRoot];

// Resolve packages from both the mobile project and the workspace root
config.resolver.nodeModulesPaths = [
  path.resolve(projectRoot, 'node_modules'),
  path.resolve(workspaceRoot, 'node_modules'),
];

// Force ALL react entry points to resolve from mobile's own node_modules.
// The workspace root has react@18.3.1 (for Next.js frontend) while mobile needs
// react@19.1.0. Without this, JSX-compiled workspace packages call
// require('react/jsx-dev-runtime') which resolves to React 18, causing
// "Cannot read property 'reactCurrentDispatcher' of undefined".
const reactRoot = path.resolve(projectRoot, 'node_modules/react');
const reactPins = new Set([
  'react',
  'react/jsx-runtime',
  'react/jsx-dev-runtime',
  'react/compiler-runtime',
  'react/jsx-dev-runtime.react-server',
  'react/jsx-runtime.react-server',
]);
config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (reactPins.has(moduleName)) {
    const file = moduleName === 'react'
      ? path.join(reactRoot, 'index.js')
      : path.join(reactRoot, moduleName.replace('react/', '') + '.js');
    return { filePath: file, type: 'sourceFile' };
  }
  return context.resolveRequest(context, moduleName, platform);
};

module.exports = config;
