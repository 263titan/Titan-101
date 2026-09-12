// ─────────────────────────────────────────────────────────────────────────────
// @titan/device-profiles — Hardware Profile Registry
// Provides JSON Schema-based hardware profiles for all supported devices.
// Re-exports from @titan/motion-hal for backward compatibility and adds
// workspace-level profile discovery utilities.
// ─────────────────────────────────────────────────────────────────────────────

export { getExtendedProfileByModel, getExtendedProfileById, findExtendedProfileByUsbId, findExtendedPrinterProfileByUsbId, matchExtendedModel } from '@titan/motion-hal';
export type { ExtendedProfile, PrinterProfile, CutterProfile } from '@titan/motion-hal';

import { createLogger } from '@titan/common';
import { getExtendedProfileByModel, getExtendedProfileById } from '@titan/motion-hal';

const log = createLogger('device-profiles');

/** Registry of all known device profiles indexed by model name. */
const profileCache = new Map<string, ReturnType<typeof getExtendedProfileByModel>>();

/** Register a device profile in the workspace-level cache. */
export function registerProfile(profile: ReturnType<typeof getExtendedProfileByModel>): void {
  if (!profile) return;
  profileCache.set(profile.models[0] ?? profile.profileId, profile);
  log.debug('Registered device profile', { model: profile.models[0] ?? profile.profileId });
}

/** Look up a device profile by model name. */
export function getProfile(model: string): ReturnType<typeof getExtendedProfileByModel> | undefined {
  const cached = profileCache.get(model);
  if (cached) return cached;
  const profile = getExtendedProfileByModel(model);
  if (profile) registerProfile(profile);
  return profile;
}

/** Check if a device model is supported by the Titan stack. */
export function isSupported(model: string): boolean {
  return getProfile(model) !== undefined;
}

/** List all registered device models. */
export function listModels(): string[] {
  const models = new Set<string>();
  for (const [model] of profileCache) models.add(model);
  for (const profile of [getExtendedProfileByModel('Roland')].filter(Boolean) ?? []) {
    for (const m of profile.models) models.add(m);
  }
  return Array.from(models);
}

/** Get hardware capabilities summary for a device model. */
export function getCapabilities(model: string): Record<string, unknown> | undefined {
  const profile = getProfile(model);
  if (!profile) return undefined;
  return {
    maxBedWidthMm: profile.maxBedWidthMm,
    maxBedLengthMm: profile.maxBedLengthMm,
    defaultBaudRate: profile.defaultBaudRate,
    protocols: profile.capabilities.protocols,
    supportsArms: profile.capabilities.supportsArms,
    supportsCut: profile.capabilities.supportsCut,
    supportsPrint: profile.capabilities.supportsPrint,
    cutModes: profile.capabilities.cutModes,
    maxSpeedMms: profile.capabilities.maxSpeedMms,
    maxPressureGrams: profile.capabilities.maxPressureGrams,
    maxToolPositions: profile.capabilities.maxToolPositions,
  };
}
