import * as grpc from '@grpc/grpc-js';
import { truepath as tp, certSrv, titanflow as tf, colorvision as cv } from '@titan/networking';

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

async function testColorvision(): Promise<void> {
  const server = new grpc.Server();
  server.addService(cv.ColorVisionServiceService, {
    computeDeltaE: (call: grpc.ServerUnaryCall<cv.ComputeDeltaERequest, cv.ComputeDeltaEResponse>, cb: grpc.sendUnaryData<cv.ComputeDeltaEResponse>) => {
      const de = Math.abs(call.request.lab1!.l - call.request.lab2!.l);
      cb(null, { deltaE: de, formula: call.request.formula, perceptualDifference: 'slight' });
    },
    validateIcc: (_: grpc.ServerUnaryCall<cv.ValidateICCRequest, cv.ValidateICCResponse>, cb: grpc.sendUnaryData<cv.ValidateICCResponse>) => {
      cb(null, { valid: true, colorSpace: 'RGB', renderingIntent: 'relative-colorimetric', profileType: 'mntr', warnings: [] });
    },
    mapToGamut: (call: grpc.ServerUnaryCall<cv.MapToGamutRequest, cv.MapToGamutResponse>, cb: grpc.sendUnaryData<cv.MapToGamutResponse>) => {
      cb(null, { mapped: call.request.lab, inGamut: true, distance: 0 });
    },
    findNearestSpotColor: (_: grpc.ServerUnaryCall<cv.FindNearestSpotColorRequest, cv.FindNearestSpotColorResponse>, cb: grpc.sendUnaryData<cv.FindNearestSpotColorResponse>) => {
      cb(null, { name: 'PANTONE 185 C', lab: { l: 44, a: 70, b: 48 }, deltaE: 1.25 });
    },
    verifyG7: (_: grpc.ServerUnaryCall<cv.VerifyG7Request, cv.VerifyG7Response>, cb: grpc.sendUnaryData<cv.VerifyG7Response>) => {
      cb(null, { pass: true, npdc: [{ input: 0, output: 1 }], maxDeltaE: 0.4 });
    },
    convertColor: (call: grpc.ServerUnaryCall<cv.ConvertColorRequest, cv.ConvertColorResponse>, cb: grpc.sendUnaryData<cv.ConvertColorResponse>) => {
      cb(null, { values: call.request.from!.values, colorSpace: call.request.toType });
    },
    inferSpectralFromRgb: (_: grpc.ServerUnaryCall<cv.InferSpectralFromRGBRequest, cv.InferSpectralFromRGBResponse>, cb: grpc.sendUnaryData<cv.InferSpectralFromRGBResponse>) => {
      cb(null, { spectralReflectance: { bands: [0.5, 0.5, 0.5] }, deltaE: 0.5, isG7Compliant: true, metamerismIndex: 0.1, confidence: 0.95, lab: { l: 90, a: 0, b: 0 } });
    },
    computeInlineCorrections: (_: grpc.ServerUnaryCall<cv.ComputeInlineCorrectionsRequest, cv.ComputeInlineCorrectionsResponse>, cb: grpc.sendUnaryData<cv.ComputeInlineCorrectionsResponse>) => {
      cb(null, { densityCorrections: [1, 1, 1, 1], dotGainCorrections: [1, 1, 1, 1], deltaEShift: 0, needsCorrection: false, confidence: 0.9 });
    },
  });

  const port = await new Promise<number>((resolve, reject) => {
    server.bindAsync('127.0.0.1:0', grpc.ServerCredentials.createInsecure(), (err, p) => (err ? reject(err) : resolve(p)));
  });

  const client = new cv.ColorVisionServiceClient(`127.0.0.1:${port}`, grpc.credentials.createInsecure());

  const call = <Req, Res>(method: (request: Req, cb: (e: grpc.ServiceError | null, r: Res) => void) => grpc.ClientUnaryCall, req: Req) =>
    new Promise<Res>((resolve, reject) =>
      method.call(client, req, (err, res) => (err ? reject(err) : resolve(res))));

  const [de, icc, gamut, spot, g7, conv, spec, corr] = await Promise.all([
    call(client.computeDeltaE, { lab1: { l: 50, a: 20, b: 10 }, lab2: { l: 52, a: 22, b: 12 }, formula: cv.DeltaEFormula.DELTA_E_2000 }),
    call(client.validateIcc, { profileData: Buffer.from('test').toString('base64') }),
    call(client.mapToGamut, { lab: { l: 95, a: 0, b: 0 }, intent: cv.GamutIntent.GAMUT_INTENT_PERCEPTUAL }),
    call(client.findNearestSpotColor, { lab: { l: 44, a: 70, b: 48 }, library: cv.SpotLibrary.SPOT_LIBRARY_PANTONE }),
    call(client.verifyG7, { measurements: [{ density: 1.0, lab: { l: 50, a: 0, b: 0 } }] }),
    call(client.convertColor, { from: { type: 'srgb', values: [1, 0, 0] }, toType: 'lab' }),
    call(client.inferSpectralFromRgb, { rgbPixels: new Uint8Array([255, 0, 0]), substrateReflectance: 0.92, inkDensityTarget: 1.4, illuminant: 'D65' }),
    call(client.computeInlineCorrections, { frameAnalyses: [{ targetAnalyses: [{ channel: 'c', deltaE: 0.8, density: 1.1 }] }] }),
  ]);

  console.log('DELTA E OK:', JSON.stringify(de));
  console.log('ICC OK:', JSON.stringify(icc));
  console.log('GAMUT OK:', JSON.stringify(gamut));
  console.log('SPOT OK:', JSON.stringify(spot));
  console.log('G7 OK:', JSON.stringify(g7));
  console.log('CONVERT OK:', JSON.stringify(conv));
  console.log('SPECTRAL OK:', JSON.stringify(spec));
  console.log('CORRECTIONS OK:', JSON.stringify(corr));

  client.close();
  await new Promise<void>((r) => server.tryShutdown(() => r()));
}

(async () => {
  await testTruepath();
  await testCertSrv();
  await testTitanflow();
  await testColorvision();
  console.log('ALL SMOKE TESTS PASSED');
  process.exit(0);
})().catch((e) => {
  console.error('SMOKE TEST FAILED', e);
  process.exit(1);
});
