#!/usr/bin/env node
// ── Copy Native Modules Script ─────────────────────────────────────────────────
// Copies compiled N-API modules to the appropriate locations in the packaged app
// ─────────────────────────────────────────────────────────────────────────────

const fs = require('fs');
const path = require('path');

function copyNativeModules(electronAppPath) {
  const engineBridgePath = path.join(__dirname, '..', 'engines', 'titan-engine-bridge');
  const targetPath = path.join(electronAppPath, 'engines', 'titan-engine-bridge');
  
  // Create target directory if it doesn't exist
  if (!fs.existsSync(targetPath)) {
    fs.mkdirSync(targetPath, { recursive: true });
  }
  
  // Copy native module files
  const filesToCopy = [
    'index.node',
    'index.js',
    'package.json',
  ];
  
  filesToCopy.forEach(file => {
    const source = path.join(engineBridgePath, file);
    const destination = path.join(targetPath, file);
    
    if (fs.existsSync(source)) {
      fs.copyFileSync(source, destination);
      console.log(`Copied ${file} to ${targetPath}`);
    } else {
      console.warn(`Warning: ${file} not found in ${engineBridgePath}`);
    }
  });
  
  console.log('Native modules copied successfully');
}

if (process.env.ELECTRON_BUILDER_APP_OUT) {
  copyNativeModules(process.env.ELECTRON_BUILDER_APP_OUT);
} else {
  console.error('ELECTRON_BUILDER_APP_OUT environment variable not set');
  process.exit(1);
}