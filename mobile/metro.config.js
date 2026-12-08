// Learn more https://docs.expo.dev/guides/customizing-metro
const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');

const projectRoot = __dirname;
const serverRoot = path.resolve(projectRoot, '../server');
const sharedRoot = path.join(serverRoot, 'src');
const prismaEnums = path.join(sharedRoot, 'generated/prisma/enums.ts');

/** @type {import('expo/metro-config').MetroConfig} */
const config = getDefaultConfig(projectRoot);

// The app reuses pure logic from the server (../server/src/utils, ../server/src/lib). Only watch
// that folder: the server's node_modules and data must never end up in the bundle.
config.watchFolders = [sharedRoot];

// Fail loudly instead of silently bundling a package from the server's node_modules.
const escapeRegExp = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const defaultBlockList = config.resolver.blockList ?? [];
config.resolver.blockList = [
  ...(Array.isArray(defaultBlockList) ? defaultBlockList : [defaultBlockList]),
  new RegExp(`^${escapeRegExp(path.join(serverRoot, 'node_modules'))}/.*`),
];

const isBareSpecifier = (moduleName) =>
  !moduleName.startsWith('.') && !moduleName.startsWith('/') && !moduleName.startsWith('~/');

config.resolver.resolveRequest = (context, moduleName, platform) => {
  // Shared files import enums (and types) from the generated Prisma client, which only runs in
  // Node. Its enums file is plain constants with no imports, so serve that instead.
  if ('~/generated/prisma/client' === moduleName) {
    return { type: 'sourceFile', filePath: prismaEnums };
  }

  // Packages imported by shared files (zod, date-fns, ...) resolve from mobile/node_modules as if
  // they were imported by the app, so the bundle never picks up the server's copies.
  if (context.originModulePath.startsWith(sharedRoot + path.sep) && isBareSpecifier(moduleName)) {
    return context.resolveRequest(
      { ...context, originModulePath: path.join(projectRoot, 'package.json') },
      moduleName,
      platform,
    );
  }

  return context.resolveRequest(context, moduleName, platform);
};

module.exports = config;
