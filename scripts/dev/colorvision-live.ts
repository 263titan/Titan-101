import { ColorVisionClient, DeltaEFormula, GamutIntent, SpotLibrary } from '@titan/networking';

async function main(): Promise<void> {
  const cv = new ColorVisionClient({ host: 'localhost', port: 50055, defaultDeadlineMs: 15_000 });

  // 1. ComputeDeltaE
  const de = await cv.computeDeltaE({
    lab1: { l: 50, a: 20, b: 10 },
    lab2: { l: 52, a: 22, b: 12 },
    formula: DeltaEFormula.DELTA_E_2000,
  });
  console.log('ComputeDeltaE:', JSON.stringify(de));

  // 2. ValidateICC (minimal valid ICC header)
  const icc = Buffer.alloc(128);
  icc.writeUInt32BE(132, 0);
  icc.write('mntr', 12, 'ascii');
  icc.write('RGB ', 16, 'ascii');
  icc.writeUInt32BE(0, 64);
  icc.writeUInt8(4, 8);
  icc.writeUInt8(0, 9);
  const v = await cv.validateICC({ profileData: icc.toString('base64') });
  console.log('ValidateICC:', JSON.stringify(v));

  // 3. MapToGamut (in vs out of gamut)
  const g1 = await cv.mapToGamut({ lab: { l: 95, a: 0, b: 0 }, intent: GamutIntent.GAMUT_INTENT_PERCEPTUAL });
  const g2 = await cv.mapToGamut({ lab: { l: 50, a: 80, b: 60 }, intent: GamutIntent.GAMUT_INTENT_SATURATION });
  console.log('MapToGamut (in):', JSON.stringify(g1));
  console.log('MapToGamut (out):', JSON.stringify(g2));

  // 4. FindNearestSpotColor
  const s = await cv.findNearestSpotColor({ lab: { l: 43, a: 71, b: 47 }, library: SpotLibrary.SPOT_LIBRARY_PANTONE });
  console.log('FindNearestSpotColor:', JSON.stringify(s));

  // 5. VerifyG7
  const v7 = await cv.verifyG7({
    measurements: [
      { density: 1.0, lab: { l: 50, a: 0.5, b: 0.5 } },
      { density: 0.5, lab: { l: 70, a: 0.2, b: 0.1 } },
    ],
  });
  console.log('VerifyG7:', JSON.stringify(v7));

  // 6. ConvertColor
  const c1 = await cv.convertColor({ from: { type: 'srgb', values: [1, 0, 0] }, toType: 'lab' });
  const c2 = await cv.convertColor({ from: { type: 'lab', values: [50, 50, 50] }, toType: 'srgb' });
  console.log('ConvertColor srgb->lab:', JSON.stringify(c1));
  console.log('ConvertColor lab->srgb:', JSON.stringify(c2));

  // 7. InferSpectralFromRGB
  const sp = await cv.inferSpectralFromRgb({
    rgbPixels: new Uint8Array([255, 0, 0, 0, 255, 0, 0, 0, 255]),
    substrateReflectance: 0.92,
    inkDensityTarget: 1.4,
    illuminant: 'D65',
  });
  console.log('InferSpectralFromRGB:', JSON.stringify({
    spectralBands: sp.spectralReflectance?.bands.slice(0, 5),
    bandsCount: sp.spectralReflectance?.bands.length,
    deltaE: sp.deltaE,
    isG7Compliant: sp.isG7Compliant,
    metamerismIndex: sp.metamerismIndex,
    confidence: sp.confidence,
    lab: sp.lab,
  }));

  // 8. ComputeInlineCorrections
  const corr = await cv.computeInlineCorrections({
    frameAnalyses: [
      { targetAnalyses: [{ channel: 'c', deltaE: 1.5, density: 1.0 }, { channel: 'k', deltaE: 0.3, density: 1.2 }] },
      { targetAnalyses: [{ channel: 'c', deltaE: 2.0, density: 1.05 }] },
    ],
  });
  console.log('ComputeInlineCorrections:', JSON.stringify(corr));

  console.log('ALL LIVE COLORVISION RPCs OK');
  cv.dispose();
}

main().catch((e) => {
  console.error('LIVE TEST FAILED', e);
  process.exit(1);
});