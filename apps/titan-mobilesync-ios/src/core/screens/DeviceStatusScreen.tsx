import React, { useCallback, useEffect, useState } from 'react';
// @ts-expect-error react-native types not available
import {
  View,
  Text,
  FlatList,
  StyleSheet,
  ActivityIndicator,
  RefreshControl,
} from 'react-native';
import type { Device, DeviceState, InkLevel } from '@titan/common';
import { useMobileSyncStore } from '../store.js';

const STATE_COLORS: Record<DeviceState, string> = {
  idle: '#22C55E',
  busy: '#3B82F6',
  error: '#EF4444',
  offline: '#9CA3AF',
  'warming-up': '#F59E0B',
};

function InkBar({ level }: { level: InkLevel }) {
  return (
    <View style={styles.inkRow}>
      <Text style={styles.inkLabel}>{level.channel}</Text>
      <View style={styles.inkTrack}>
        <View
          style={[
            styles.inkFill,
            {
              width: `${level.percentRemaining}%`,
              backgroundColor: level.percentRemaining > 20 ? level.color : '#EF4444',
            },
          ]}
        />
      </View>
      <Text style={styles.inkPercent}>{level.percentRemaining}%</Text>
    </View>
  );
}

export function DeviceStatusScreen() {
  const { devices, loading, loadDevices } = useMobileSyncStore();
  const [refreshing, setRefreshing] = useState(false);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await loadDevices();
    setRefreshing(false);
  }, [loadDevices]);

  useEffect(() => {
    loadDevices();
  }, [loadDevices]);

  const renderDevice = useCallback(({ item }: { item: Device }) => (
    <View style={styles.deviceCard}>
      <View style={styles.deviceHeader}>
        <View style={styles.deviceTitleRow}>
          <View style={[styles.stateDot, { backgroundColor: STATE_COLORS[item.status.state] ?? '#9CA3AF' }]} />
          <View style={styles.deviceTitleCol}>
            <Text style={styles.deviceName} numberOfLines={1}>{item.name}</Text>
            <Text style={styles.deviceModel}>{item.vendor} {item.model}</Text>
          </View>
        </View>
        <View style={[styles.stateBadge, { backgroundColor: STATE_COLORS[item.status.state] ?? '#9CA3AF' }]}>
          <Text style={styles.stateText}>{item.status.state}</Text>
        </View>
      </View>

      <View style={styles.deviceMeta}>
        <Text style={styles.metaItem}>{item.type}</Text>
        <Text style={styles.metaItem}>{item.protocol}</Text>
        <Text style={styles.metaItem}>{item.address}</Text>
      </View>

      {item.status.currentJobId != null && (
        <View style={styles.currentJob}>
          <Text style={styles.currentJobLabel}>Current Job</Text>
          <Text style={styles.currentJobId} numberOfLines={1}>{item.status.currentJobId}</Text>
          {item.status.jobProgress != null && (
            <View style={styles.progressContainer}>
              <View style={styles.progressTrack}>
                <View style={[styles.progressFill, { width: `${item.status.jobProgress}%` }]} />
              </View>
              <Text style={styles.progressText}>{item.status.jobProgress}%</Text>
            </View>
          )}
        </View>
      )}

      {item.status.inkLevels.length > 0 && (
        <View style={styles.inkSection}>
          <Text style={styles.sectionLabel}>Ink Levels</Text>
          {item.status.inkLevels.map((level) => (
            <InkBar key={level.channel} level={level} />
          ))}
        </View>
      )}

      {item.status.errorCodes.length > 0 && (
        <View style={styles.errorSection}>
          <Text style={styles.errorLabel}>Errors</Text>
          {item.status.errorCodes.map((code) => (
            <Text key={code} style={styles.errorCode}>{code}</Text>
          ))}
        </View>
      )}
    </View>
  ), []);

  if (loading && !refreshing && devices.length === 0) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color="#3B82F6" />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <FlatList
        data={devices}
        renderItem={renderDevice}
        keyExtractor={(item: Device) => item.id}
        contentContainerStyle={styles.listContent}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        ListEmptyComponent={
          <View style={styles.centered}>
            <Text style={styles.emptyText}>No devices found</Text>
          </View>
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F9FAFB',
  },
  centered: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  listContent: {
    padding: 12,
  },
  deviceCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    padding: 14,
    marginBottom: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 3,
    elevation: 2,
  },
  deviceHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  deviceTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  stateDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    marginRight: 8,
  },
  deviceTitleCol: {
    flex: 1,
  },
  deviceName: {
    fontSize: 16,
    fontWeight: '600',
    color: '#111827',
  },
  deviceModel: {
    fontSize: 12,
    color: '#9CA3AF',
    marginTop: 2,
  },
  stateBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 4,
  },
  stateText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#FFFFFF',
    textTransform: 'uppercase',
  },
  deviceMeta: {
    flexDirection: 'row',
    marginTop: 8,
    gap: 12,
  },
  metaItem: {
    fontSize: 12,
    color: '#6B7280',
  },
  currentJob: {
    backgroundColor: '#EFF6FF',
    borderRadius: 8,
    padding: 10,
    marginTop: 10,
  },
  currentJobLabel: {
    fontSize: 11,
    color: '#6B7280',
    marginBottom: 2,
  },
  currentJobId: {
    fontSize: 13,
    fontWeight: '500',
    color: '#1E40AF',
  },
  progressContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 8,
  },
  progressTrack: {
    flex: 1,
    height: 6,
    backgroundColor: '#DBEAFE',
    borderRadius: 3,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: '#3B82F6',
    borderRadius: 3,
  },
  progressText: {
    fontSize: 12,
    color: '#3B82F6',
    fontWeight: '600',
    marginLeft: 8,
    minWidth: 36,
  },
  inkSection: {
    marginTop: 12,
  },
  sectionLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: '#374151',
    marginBottom: 6,
  },
  inkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
  },
  inkLabel: {
    width: 36,
    fontSize: 12,
    color: '#6B7280',
  },
  inkTrack: {
    flex: 1,
    height: 8,
    backgroundColor: '#E5E7EB',
    borderRadius: 4,
    overflow: 'hidden',
    marginHorizontal: 8,
  },
  inkFill: {
    height: '100%',
    borderRadius: 4,
  },
  inkPercent: {
    width: 36,
    fontSize: 12,
    color: '#6B7280',
    textAlign: 'right',
  },
  errorSection: {
    marginTop: 10,
    backgroundColor: '#FEF2F2',
    borderRadius: 6,
    padding: 8,
  },
  errorLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: '#DC2626',
    marginBottom: 4,
  },
  errorCode: {
    fontSize: 12,
    color: '#991B1B',
    fontFamily: 'monospace',
  },
  emptyText: {
    fontSize: 16,
    color: '#9CA3AF',
    marginTop: 40,
  },
});
