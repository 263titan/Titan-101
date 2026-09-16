#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'libs', 'networking', 'src', 'grpc', 'generated');
mkdirSync(outDir, { recursive: true });

const protos = [
  'colorvision.proto',
  'devicesync.proto',
  'cert_srv.proto',
  'titanflow.proto',
  'truepath.proto',
];

const plugin = path.join(root, 'node_modules', '.bin', 'protoc-gen-ts_proto');
const protoDir = path.join(root, 'proto');

const args = [
  `--plugin=protoc-gen-ts_proto=${plugin}`,
  `--proto_path=${protoDir}`,
  `--ts_proto_out=${outDir}`,
  '--ts_proto_opt=esModuleInterop',
  '--ts_proto_opt=outputServices=grpc-js',
  '--ts_proto_opt=outputClientImpl=grpc-js',
  '--ts_proto_opt=useOptionals=messages',
  '--ts_proto_opt=useDate=false',
  '--ts_proto_opt=lowerCaseServiceMethods=true',
  ...protos.map((p) => path.join(protoDir, p)),
];

const result = spawnSync('protoc', args, { cwd: root, stdio: 'inherit', shell: process.platform === 'win32' });
process.exit(result.status ?? 1);