const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// Exclusion list for the file watcher
config.resolver.blacklistRE = [
    /android\/.*/,
    /ios\/.*/,
    /node_modules\/.*\/android\/.*/,
    /node_modules\/.*\/ios\/.*/
];

// If using newer Metro versions which use blockList
config.resolver.blockList = [
    /android\/.*/,
    /ios\/.*/,
    /node_modules\/.*\/android\/.*/,
    /node_modules\/.*\/ios\/.*/
];

module.exports = config;
