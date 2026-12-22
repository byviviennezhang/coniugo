const { getDefaultConfig } = require("expo/metro-config");
const path = require("node:path");
const config = getDefaultConfig(__dirname);
// Match main's independent mobile installation. Watch shared Verb logic only,
// never the private database, Library releases or the parent repository tree.
config.watchFolders = [
  ...new Set([
    ...(config.watchFolders ?? []),
    path.resolve(__dirname, "../src"),
  ]),
];
config.resolver.sourceExts = [
  ...new Set([...config.resolver.sourceExts, "mjs"]),
];
config.resolver.nodeModulesPaths = [path.resolve(__dirname, "node_modules")];
module.exports = config;
