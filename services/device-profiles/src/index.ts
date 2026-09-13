// ─────────────────────────────────────────────────────────────────────────────
// @titan/device-profiles — Hardware Profile Registry
// Provides JSON Schema-based hardware profiles for all supported devices.
// ─────────────────────────────────────────────────────────────────────────────

import { createLogger } from '@titan/common';

const log = createLogger('device-profiles');

export interface ExtendedProfile {
  profileId: string;
  brand: string;
  models: string[];
  protocol: string;
  defaultBaudRate: number;
  maxBedWidthMm: number;
  maxBedLengthMm: number;
  capabilities: {
    protocols: string[];
    supportsArms: boolean;
    supportsCut: boolean;
    supportsPrint: boolean;
    cutModes: string[];
    maxSpeedMms: number;
    maxPressureGrams: number;
    maxToolPositions: number;
  };
  /**
   * Nominal consumable limits. All fields optional: absent means the limit
   * is unknown for this profile, never zero.
   */
  consumables?: {
    /** Nominal ink reservoir capacity in milliliters (per cartridge). */
    inkReservoirMl?: number;
    /** Cutter blade life in linear meters of cutting. */
    bladeMaxMeters?: number;
    /** Printhead life in milliliters of ink fired. */
    printheadMaxMl?: number;
  };
}

export type PrinterProfile = ExtendedProfile;
export type CutterProfile = ExtendedProfile;

/** Registry of all known device profiles indexed by model name. */
const profileCache = new Map<string, ExtendedProfile>();

/** Register a device profile in the workspace-level cache. */
export function registerProfile(profile: ExtendedProfile): void {
  if (!profile) return;
  profileCache.set(profile.models[0] ?? profile.profileId, profile);
  log.debug('Registered device profile', { model: profile.models[0] ?? profile.profileId });
}

/** Look up a device profile by model name. */
export function getProfile(model: string): ExtendedProfile | undefined {
  return profileCache.get(model);
}

/** Check if a device model is supported by the Titan stack. */
export function isSupported(model: string): boolean {
  return profileCache.has(model);
}

/** List all registered device models. */
export function listModels(): string[] {
  return Array.from(profileCache.keys());
}

/** Bulk-register profiles (e.g. seeding from the motion-hal catalog at startup). */
export function seedProfiles(profiles: ExtendedProfile[]): number {
  let count = 0;
  for (const profile of profiles) {
    if (!profile) continue;
    registerProfile(profile);
    count += 1;
  }
  return count;
}

/** Clear the registry (primarily for tests). */
export function clearProfiles(): void {
  profileCache.clear();
}

/** Get hardware capabilities summary for a device model. */
export function getCapabilities(model: string): Record<string, unknown> | undefined {
  const profile = profileCache.get(model);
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

/**
 * Get nominal consumable limits for a device model, if the profile declares
 * any. Returns undefined for unknown models or profiles without limits.
 */
export function getConsumableLimits(
  model: string,
): NonNullable<ExtendedProfile['consumables']> | undefined {
  return getProfile(model)?.consumables;
}