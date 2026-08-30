import * as grpc from '@grpc/grpc-js';
import { truepath as tp, certSrv, titanflow as tf } from '@titan/networking';

async function testTruepath(): Promise<void> {
  const server = new grpc.Server();
  // Minimal server impl to exercise the generated service definition decode/encode.
  server.addService(tp.TruePathService, {
    optimizeCutPath: (call: grpc.ServerUnaryCall<tp.OptimizeCutPathRequest, tp.OptimizeCutPathResponse>, cb: grpc.sendUnaryData<tp.OptimizeCutPathResponse>) => {
      cb(null, {
        optimizedPaths: [{ data: 'IN;SP1;', format: 'hpgl2', pathCount: call.request.paths.length }],
        stats: { originalLength: 1.5, optimizedLength: 1.2, travelSaved: 0.3 },
      });
    },
    getDefaultConfig: (_: grpc.ServerUnaryCall<tp.GetDefaultConfigRequest, tp.DefaultConfig>, cb: grpc.sendUnaryData<tp.DefaultConfig>) => {
      cb(null, { bladeOffset: 0.5, overcut: 2, cornerSmooth: true, perforation: false, sequencer: true, outputFormat: tp.OutputFormat.OUTPUT_FORMAT_HPGL2 });
    },
    estimateJob: (call: grpc.ServerUnaryCall<tp.EstimateJobRequest, tp.EstimateJobResponse>, cb: grpc.sendUnaryData<tp.EstimateJobResponse>) => {
      cb(null, { estimatedLength: 10, pathCount: call.request.paths.length, bounds: { minX: 0, minY: 0, maxX: 5, maxY: 5 } });
    },
  });

  const port = await new Promise<number>((resolve, reject) => {
    server.bindAsync('127.0.0.1:0', grpc.ServerCredentials.createInsecure(), (err, p) => (err ? reject(err) : resolve(p)));
  });

  const client = new tp.TruePathClient(`127.0.0.1:${port}`, grpc.credentials.createInsecure());

  await new Promise<void>((resolve, reject) =>
    client.optimizeCutPath({
      paths: [{ points: [{ x: 0, y: 0 }, { x: 10, y: 10 }], closed: false }],
      outputFormat: tp.OutputFormat.OUTPUT_FORMAT_HPGL2,
      bladeOffset: 0.5,
      overcut: 2,
      cornerSmooth: true,
      perforation: false,
      sequencer: true,
    }, (err, res) => {
      if (err) return reject(err);
      console.log('OPTIMIZE OK:', JSON.stringify(res));
      resolve();
    }));

  await new Promise<void>((resolve, reject) =>
    client.getDefaultConfig({}, (err, res) => {
      if (err) return reject(err);
      console.log('DEFAULT OK:', JSON.stringify(res));
      resolve();
    }));

  await new Promise<void>((resolve, reject) =>
    client.estimateJob({ paths: [{ points: [{ x: 0, y: 0 }, { x: 3, y: 4 }], closed: true }], bladeOffset: 0, overcut: 0 }, (err, res) => {
      if (err) return reject(err);
      console.log('ESTIMATE OK:', JSON.stringify(res));
      resolve();
    }));

  client.close();
  await new Promise<void>((r) => server.tryShutdown(() => r()));
}

async function testCertSrv(): Promise<void> {
  const server = new grpc.Server();
  server.addService(certSrv.CertAuthorityService, {
    issueLicense: async (call: grpc.ServerUnaryCall<certSrv.IssueLicenseRequest, certSrv.IssueLicenseResponse>, cb: grpc.sendUnaryData<certSrv.IssueLicenseResponse>) => {
      cb(null, { token: 'xyz.jwt', licenseId: 'lic-1', expiresAt: '2030-01-01T00:00:00.000Z' });
    },
    validateLicense: async (call: grpc.ServerUnaryCall<certSrv.ValidateLicenseRequest, certSrv.ValidateLicenseResponse>, cb: grpc.sendUnaryData<certSrv.ValidateLicenseResponse>) => {
      cb(null, {
        valid: true,
        reason: '',
        license: {
          licenseId: 'lic-1',
          licenseType: certSrv.LicenseType.LICENSE_TYPE_STANDARD,
          seats: 3,
          features: ['plotsync'],
          expiresAt: '2030-01-01T00:00:00.000Z',
          issuedAt: '2025-01-01T00:00:00.000Z',
          machineId: 'abc',
        },
      });
    },
    revokeLicense: (call: grpc.ServerUnaryCall<certSrv.RevokeLicenseRequest, certSrv.RevokeLicenseResponse>, cb: grpc.sendUnaryData<certSrv.RevokeLicenseResponse>) => cb(null, { success: true }),
    releaseSeat: (call: grpc.ServerUnaryCall<certSrv.ReleaseSeatRequest, certSrv.ReleaseSeatResponse>, cb: grpc.sendUnaryData<certSrv.ReleaseSeatResponse>) => cb(null, { success: true }),
    getPublicKey: async (call: grpc.ServerUnaryCall<certSrv.GetPublicKeyRequest, certSrv.GetPublicKeyResponse>, cb: grpc.sendUnaryData<certSrv.GetPublicKeyResponse>) => cb(null, { publicKey: '{"kty":"EC"}' }),
  });

  const port = await new Promise<number>((resolve, reject) => {
    server.bindAsync('127.0.0.1:0', grpc.ServerCredentials.createInsecure(), (err, p) => (err ? reject(err) : resolve(p)));
  });

  const client = new certSrv.CertAuthorityClient(`127.0.0.1:${port}`, grpc.credentials.createInsecure());

  await new Promise<void>((resolve, reject) =>
    client.issueLicense({ type: certSrv.LicenseType.LICENSE_TYPE_STANDARD, seats: 3, features: ['plotsync'], ttlDays: 30, machineId: 'abc' }, (err, res) => {
      if (err) return reject(err);
      console.log('ISSUE OK:', JSON.stringify(res));
      resolve();
    }));

  await new Promise<void>((resolve, reject) =>
    client.validateLicense({ token: 'xyz.jwt', machineId: 'abc' }, (err, res) => {
      if (err) return reject(err);
      console.log('VALIDATE OK:', JSON.stringify(res));
      resolve();
    }));

  client.close();
  await new Promise<void>((r) => server.tryShutdown(() => r()));
}

async function testTitanflow(): Promise<void> {
  const server = new grpc.Server();
  server.addService(tf.TitanFlowService, {
    submitJob: (call: grpc.ServerUnaryCall<tf.SubmitJobRequest, tf.SubmitJobResponse>, cb: grpc.sendUnaryData<tf.SubmitJobResponse>) => {
      cb(null, { jobId: `job-${call.request.assets.length}` });
    },
    getJobStatus: (call: grpc.ServerUnaryCall<tf.GetJobStatusRequest, tf.JobStatusResponse>, cb: grpc.sendUnaryData<tf.JobStatusResponse>) => {
      cb(null, { jobId: call.request.jobId, state: tf.JobState.JOB_STATE_RUNNING, progress: 0.5, currentStep: 'ink', deviceId: 'XP600', errorMessage: '' });
    },
    listPipelines: (_: grpc.ServerUnaryCall<tf.ListPipelinesRequest, tf.ListPipelinesResponse>, cb: grpc.sendUnaryData<tf.ListPipelinesResponse>) => {
      cb(null, { pipelines: [{ pipelineId: 'p1', name: 'Plot', steps: ['export', 'cut'] }] });
    },
    cancelJob: (call: grpc.ServerUnaryCall<tf.CancelJobRequest, tf.CancelJobResponse>, cb: grpc.sendUnaryData<tf.CancelJobResponse>) => cb(null, { success: true }),
    getQueueStats: (_: grpc.ServerUnaryCall<tf.GetQueueStatsRequest, tf.QueueStats>, cb: grpc.sendUnaryData<tf.QueueStats>) => cb(null, { pending: 1, running: 1, completed: 2, failed: 0 }),
  });

  server.addService(tf.FluidCostSyncService, {
    streamFluidCosts: (stream: grpc.ServerDuplexStream<tf.FluidCostEvent, tf.FluidCostSnapshot>) => {
      stream.on('data', (event: tf.FluidCostEvent) => {
        stream.write({
          jobId: event.jobId,
          timestamp: event.timestamp,
          channels: [{ channelName: event.channelName, totalPicoliters: event.consumedPicoliters, totalMillilitres: event.consumedMillilitres, totalCost: event.totalCost }],
          cumulativeTotalCost: event.cumulativeTotalCost,
          estimatedRemainingCost: 0,
        });
      });
      stream.on('end', () => stream.end());
    },
    getFluidCostSnapshot: (call: grpc.ServerUnaryCall<tf.GetFluidCostSnapshotRequest, tf.FluidCostSnapshot>, cb: grpc.sendUnaryData<tf.FluidCostSnapshot>) => {
      cb(null, { jobId: call.request.jobId ?? '', timestamp: 'now', channels: [], cumulativeTotalCost: 0, estimatedRemainingCost: 0 });
    },
  });

  const port = await new Promise<number>((resolve, reject) => {
    server.bindAsync('127.0.0.1:0', grpc.ServerCredentials.createInsecure(), (err, p) => (err ? reject(err) : resolve(p)));
  });

  const client = new tf.TitanFlowClient(`127.0.0.1:${port}`, grpc.credentials.createInsecure());
  await new Promise<void>((resolve, reject) =>
    client.submitJob({
      pipelineId: 'p1',
      assets: [{ filePath: '/a.png', contentType: 'image/png', sizeBytes: 100 }],
      metadata: { 'client': 'cli' },
      priority: tf.Priority.PRIORITY_HIGH,
    }, (err, res) => {
      if (err) return reject(err);
      console.log('SUBMIT OK:', JSON.stringify(res));
      resolve();
    }));
  await new Promise<void>((resolve, reject) =>
    client.getJobStatus({ jobId: 'job-1' }, (err, res) => {
      if (err) return reject(err);
      console.log('STATUS OK:', JSON.stringify(res));
      resolve();
    }));
  client.close();

  const fcClient = new tf.FluidCostSyncClient(`127.0.0.1:${port}`, grpc.credentials.createInsecure());
  const stream = fcClient.streamFluidCosts();
  stream.on('data', (snap: tf.FluidCostSnapshot) => {
    console.log('STREAM SNAP OK:', JSON.stringify(snap));
  });
  const streamDone = new Promise<void>((resolve) => stream.on('end', resolve));
  stream.on('error', (e: Error) => console.error('STREAM ERR', e));
  stream.write({ jobId: 'job-1', channelName: 'C', consumedPicoliters: 5, consumedMillilitres: 0.005, costPerLitre: 10, totalCost: 0.05, timestamp: 'now', cumulativeTotalCost: 0.05 });
  stream.end();
  await streamDone;
  await new Promise<void>((resolve, reject) =>
    fcClient.getFluidCostSnapshot({ jobId: 'job-1' }, (err, res) => {
      if (err) return reject(err);
      console.log('SNAPSHOT OK:', JSON.stringify(res));
      resolve();
    }));
  fcClient.close();
  await new Promise<void>((r) => server.tryShutdown(() => r()));
}

(async () => {
  await testTruepath();
  await testCertSrv();
  await testTitanflow();
  console.log('ALL SMOKE TESTS PASSED');
  process.exit(0);
})().catch((e) => {
  console.error('SMOKE TEST FAILED', e);
  process.exit(1);
});
