// Metro bundler settings. The app shares plain TypeScript (types and fitness maths) with the website
// through the "@shared" alias, which points at the website's src/ folder one level up.
const path = require('path');
const {
  getSentryExpoConfig
} = require("@sentry/react-native/metro");

const projectRoot = __dirname;
const sharedRoot = path.resolve(projectRoot, '../src');

const config = getSentryExpoConfig(projectRoot);
config.watchFolders = [...(config.watchFolders ?? []), sharedRoot];
config.resolver.nodeModulesPaths = [path.resolve(projectRoot, 'node_modules')];
config.resolver.extraNodeModules = { '@shared': sharedRoot };

module.exports = config;