#!/usr/bin/env node
// ── macOS Notarization Script ───────────────────────────────────────────────────
// Handles macOS app notarization for Apple Silicon and Intel builds
// ─────────────────────────────────────────────────────────────────────────────

const { notarize } = require('@electron/notarize');

exports.default = async function notarizing(context) {
  const { electronPlatformName, appOutDir } = context;
  
  if (electronPlatformName !== 'darwin') {
    console.log('Not running on macOS, skipping notarization');
    return;
  }
  
  if (!process.env.APPLE_ID || !process.env.APPLE_PASSWORD || !process.env.APPLE_TEAM_ID) {
    console.warn('Apple credentials not set, skipping notarization');
    return;
  }
  
  const appName = context.packager.appInfo.productFilename;
  
  console.log(`Notarizing ${appName}...`);
  
  return await notarize({
    tool: 'notarytool',
    appPath: `${appOutDir}/${appName}.app`,
    appleId: process.env.APPLE_ID,
    appleIdPassword: process.env.APPLE_PASSWORD,
    teamId: process.env.APPLE_TEAM_ID,
  });
};