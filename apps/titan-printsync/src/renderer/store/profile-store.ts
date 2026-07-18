// ─────────────────────────────────────────────────────────────────────────────
// Titan PrintSync — ICC Profile Store
// Manages ICC profiles, assignments, device links, and color pipeline config.
// ─────────────────────────────────────────────────────────────────────────────

import { create } from 'zustand';
import type { IccProfile, ProfileAssignment, DeviceLinkProfile, RenderingIntent } from '../../shared/types.js';

interface ProfileState {
  profiles: IccProfile[];
  assignments: ProfileAssignment[];
  deviceLinks: DeviceLinkProfile[];
  selectedProfileId: string | null;
  defaultSourceId: string | null;
  defaultDestId: string | null;
  renderingIntent: RenderingIntent;
  blackPointCompensation: boolean;

  addProfile: (profile: IccProfile) => void;
  removeProfile: (profileId: string) => void;
  selectProfile: (profileId: string | null) => void;
  setDefaultSource: (profileId: string) => void;
  setDefaultDestination: (profileId: string) => void;
  addAssignment: (assignment: ProfileAssignment) => void;
  removeAssignment: (id: string) => void;
  addDeviceLink: (link: DeviceLinkProfile) => void;
  removeDeviceLink: (linkId: string) => void;
  setRenderingIntent: (intent: RenderingIntent) => void;
  setBlackPointCompensation: (bpc: boolean) => void;
  getActiveProfilePairs: () => Array<{ workspace: string; source: IccProfile | null; dest: IccProfile | null; devicelink: DeviceLinkProfile | null }>;
}

const api = typeof window !== 'undefined' ? window.titanPrintsync : undefined;

export const useProfileStore = create<ProfileState>((set, get) => ({
  profiles: [],
  assignments: [],
  deviceLinks: [],
  selectedProfileId: null,
  defaultSourceId: null,
  defaultDestId: null,
  renderingIntent: 'relative-colorimetric',
  blackPointCompensation: true,

  addProfile: (profile) => set((s) => ({ profiles: [...s.profiles, profile] })),

  removeProfile: (profileId) => set((s) => ({
    profiles: s.profiles.filter((p) => p.profileId !== profileId),
    assignments: s.assignments.filter((a) => a.profileId !== profileId),
    deviceLinks: s.deviceLinks.filter((l) => l.sourceProfileId !== profileId && l.destProfileId !== profileId),
  })),

  selectProfile: (profileId) => set({ selectedProfileId: profileId }),

  setDefaultSource: (profileId) => set({ defaultSourceId: profileId }),

  setDefaultDestination: (profileId) => set({ defaultDestId: profileId }),

  addAssignment: (assignment) => {
    set((s) => ({
      assignments: [...s.assignments.filter((a) => a.purpose !== assignment.purpose || a.workspace !== assignment.workspace), assignment],
    }));
    api?.profile.assign(assignment).catch(() => {});
  },

  removeAssignment: (id) => {
    set((s) => ({ assignments: s.assignments.filter((a) => a.id !== id) }));
    api?.profile.removeAssignment(id).catch(() => {});
  },

  addDeviceLink: (link) => {
    set((s) => ({ deviceLinks: [...s.deviceLinks, link] }));
    api?.profile.createDevicelink(link).catch(() => {});
  },

  removeDeviceLink: (linkId) => {
    set((s) => ({ deviceLinks: s.deviceLinks.filter((l) => l.linkId !== linkId) }));
    api?.profile.removeDevicelink(linkId).catch(() => {});
  },

  setRenderingIntent: (intent) => set({ renderingIntent: intent }),
  setBlackPointCompensation: (bpc) => set({ blackPointCompensation: bpc }),

  getActiveProfilePairs: () => {
    const { profiles, assignments, deviceLinks } = get();
    const workspaces = ['rip', 'dtf', 'sign'] as const;
    return workspaces.map((ws) => {
      const srcAssignment = assignments.find((a) => a.workspace === ws && a.purpose === 'source');
      const destAssignment = assignments.find((a) => a.workspace === ws && a.purpose === 'destination');
      const dlAssignment = assignments.find((a) => a.workspace === ws && a.purpose === 'devicelink');
      return {
        workspace: ws,
        source: srcAssignment ? profiles.find((p) => p.profileId === srcAssignment.profileId) ?? null : null,
        dest: destAssignment ? profiles.find((p) => p.profileId === destAssignment.profileId) ?? null : null,
        devicelink: dlAssignment ? deviceLinks.find((l) => l.linkId === dlAssignment.profileId) ?? null : null,
      };
    });
  },
}));