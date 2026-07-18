// Copyright (c) 2025. Cognizyn — Titan Production Suite. MIT License.

import { createLogger, now, generateId } from '@titan/common';
import { ipcMain } from 'electron';
import { getCurrentDocument, requireDocument, collabUsers, collabMessages, getMainWindow } from './state';
import type { CollabChatMessage } from './types';
import { findObjectById } from './utils';

const log = createLogger('plotsync');

// ═══════════════════════════════════════════════════════════════════════════
// 8. Collaboration
// ═══════════════════════════════════════════════════════════════════════════

export function registerCollaborationHandlers(): void {
  ipcMain.handle('collab:get-users', () => {
    try {
      const currentDocument = getCurrentDocument();
      const docId = currentDocument?.id ?? '';
      const users = collabUsers.get(docId) ?? [];
      return { ok: true, users };
    } catch (error) {
      return { ok: false, error: 'Failed' };
    }
  });

  ipcMain.handle('collab:lock-object', (_event, params: {
    userId: string;
    userName: string;
    objectId: string;
  }) => {
    try {
      const doc = requireDocument();
      const docId = doc.id;

      if (!collabUsers.has(docId)) {
        collabUsers.set(docId, []);
      }
      const users = collabUsers.get(docId)!;

      let user = users.find((u) => u.id === params.userId);
      if (!user) {
        user = {
          id: params.userId,
          name: params.userName,
          color: `#${Math.floor(Math.random() * 0xffffff).toString(16).padStart(6, '0')}`,
          status: 'active',
          lockedObjectIds: [],
          connectedAt: now(),
        };
        users.push(user);
      }

      const alreadyLocked = users.some(
        (u) => u.id !== params.userId && u.lockedObjectIds.includes(params.objectId),
      );
      if (alreadyLocked) {
        return { ok: false, error: 'Object is locked by another user' };
      }

      if (!user.lockedObjectIds.includes(params.objectId)) {
        user.lockedObjectIds.push(params.objectId);
      }

      const obj = findObjectById(doc, params.objectId);
      if (obj) {
        obj.obj.locked = true;
      }

      log.debug('Object locked', { userId: params.userId, objectId: params.objectId });
      return { ok: true };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : 'Failed' };
    }
  });

  ipcMain.handle('collab:unlock-object', (_event, params: { userId: string; objectId: string }) => {
    try {
      const doc = requireDocument();
      const users = collabUsers.get(doc.id) ?? [];
      const user = users.find((u) => u.id === params.userId);
      if (user) {
        user.lockedObjectIds = user.lockedObjectIds.filter((id) => id !== params.objectId);
      }

      const obj = findObjectById(doc, params.objectId);
      if (obj) {
        obj.obj.locked = false;
      }

      log.debug('Object unlocked', { userId: params.userId, objectId: params.objectId });
      return { ok: true };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : 'Failed' };
    }
  });

  ipcMain.on('collab:cursor-move', (_event, params: {
    userId: string;
    userName: string;
    x: number;
    y: number;
  }) => {
    try {
      const doc = getCurrentDocument();
      if (!doc) return;
      const docId = doc.id;

      if (!collabUsers.has(docId)) {
        collabUsers.set(docId, []);
      }
      const users = collabUsers.get(docId)!;
      let user = users.find((u) => u.id === params.userId);
      if (!user) {
        user = {
          id: params.userId,
          name: params.userName,
          color: `#${Math.floor(Math.random() * 0xffffff).toString(16).padStart(6, '0')}`,
          status: 'active',
          lockedObjectIds: [],
          connectedAt: now(),
        };
        users.push(user);
      }
      user.cursorX = params.x;
      user.cursorY = params.y;
      user.status = 'active';

      const mainWindow = getMainWindow();
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('collab:cursor-update', {
          userId: params.userId,
          userName: params.userName,
          x: params.x,
          y: params.y,
          color: user.color,
        });
      }
    } catch {
      // Swallow cursor-move errors silently
    }
  });

  ipcMain.handle('collab:chat', (_event, params: {
    userId: string;
    userName: string;
    content: string;
  }) => {
    try {
      const doc = requireDocument();
      const docId = doc.id;

      if (!collabMessages.has(docId)) {
        collabMessages.set(docId, []);
      }

      const message: CollabChatMessage = {
        id: generateId(),
        userId: params.userId,
        userName: params.userName,
        content: params.content,
        timestamp: now(),
      };
      collabMessages.get(docId)!.push(message);

      const mainWindow = getMainWindow();
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('collab:chat-message', message);
      }

      return { ok: true, message };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : 'Failed' };
    }
  });
}
