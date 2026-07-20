import React, { useCallback, useState } from 'react';
// @ts-expect-error react-native types not available
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  TextInput,
  ScrollView,
} from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { JobAsset } from '@titan/common';
import { useMobileSyncStore } from '../store.js';

type JobDetailStackParamList = {
  JobDetail: { jobId: string };
};

type Props = NativeStackScreenProps<JobDetailStackParamList, 'JobDetail'>;

const STATUS_COLORS: Record<string, string> = {
  draft: '#9CA3AF',
  queued: '#3B82F6',
  preflight: '#F59E0B',
  ripping: '#8B5CF6',
  printing: '#10B981',
  cutting: '#06B6D4',
  completed: '#22C55E',
  failed: '#EF4444',
  cancelled: '#6B7280',
};

export function JobDetailScreen({ route }: Props) {
  const { jobId } = route.params;
  const { jobs, selectedJob, loading, rerouteJob, approveJob, rejectJob } = useMobileSyncStore();
  const job = selectedJob?.id === jobId ? selectedJob : jobs.find((j) => j.id === jobId) ?? null;
  const [rerouteDeviceId, setRerouteDeviceId] = useState('');
  const [showReroute, setShowReroute] = useState(false);

  const handleReroute = useCallback(async () => {
    if (job != null && rerouteDeviceId.trim().length > 0) {
      await rerouteJob(job.id, rerouteDeviceId.trim());
      setShowReroute(false);
      setRerouteDeviceId('');
    }
  }, [job, rerouteDeviceId, rerouteJob]);

  const handleApprove = useCallback(async () => {
    if (job != null) await approveJob(job.id);
  }, [job, approveJob]);

  const handleReject = useCallback(async () => {
    if (job != null) await rejectJob(job.id);
  }, [job, rejectJob]);

  const renderAsset = useCallback(({ item }: { item: JobAsset }) => (
    <View style={styles.assetItem}>
      <Text style={styles.assetFilename} numberOfLines={1}>{item.filename}</Text>
      <Text style={styles.assetMeta}>{item.contentType} · {(item.sizeBytes / 1024).toFixed(1)} KB</Text>
    </View>
  ), []);

  if (loading && job == null) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color="#3B82F6" />
      </View>
    );
  }

  if (job == null) {
    return (
      <View style={styles.centered}>
        <Text style={styles.emptyText}>Job not found</Text>
      </View>
    );
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.header}>
        <Text style={styles.title}>{job.title}</Text>
        <View style={[styles.statusBadge, { backgroundColor: STATUS_COLORS[job.status] ?? '#9CA3AF' }]}>
          <Text style={styles.statusText}>{job.status.toUpperCase()}</Text>
        </View>
      </View>

      <View style={styles.infoGrid}>
        <View style={styles.infoItem}>
          <Text style={styles.infoLabel}>Type</Text>
          <Text style={styles.infoValue}>{job.type}</Text>
        </View>
        <View style={styles.infoItem}>
          <Text style={styles.infoLabel}>Priority</Text>
          <Text style={styles.infoValue}>{job.priority}</Text>
        </View>
        <View style={styles.infoItem}>
          <Text style={styles.infoLabel}>Created</Text>
          <Text style={styles.infoValue}>{new Date(job.createdAt).toLocaleDateString()}</Text>
        </View>
        {job.deviceId != null && (
          <View style={styles.infoItem}>
            <Text style={styles.infoLabel}>Device</Text>
            <Text style={styles.infoValue}>{job.deviceId}</Text>
          </View>
        )}
      </View>

      {job.progressPercent != null && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Progress</Text>
          <View style={styles.progressContainer}>
            <View style={styles.progressTrack}>
              <View style={[styles.progressFill, { width: `${job.progressPercent}%` }]} />
            </View>
            <Text style={styles.progressText}>{job.progressPercent}%</Text>
          </View>
        </View>
      )}

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Device Assignment</Text>
        <TouchableOpacity style={styles.rerouteToggle} onPress={() => setShowReroute(!showReroute)}>
          <Text style={styles.rerouteToggleText}>{showReroute ? 'Cancel' : 'Reroute to Device'}</Text>
        </TouchableOpacity>
        {showReroute && (
          <View style={styles.rerouteRow}>
            <TextInput
              style={styles.rerouteInput}
              placeholder="Enter device ID"
              value={rerouteDeviceId}
              onChangeText={setRerouteDeviceId}
            />
            <TouchableOpacity style={styles.rerouteButton} onPress={handleReroute}>
              <Text style={styles.rerouteButtonText}>Assign</Text>
            </TouchableOpacity>
          </View>
        )}
      </View>

      {job.status === 'preflight' && (
        <View style={styles.actionRow}>
          <TouchableOpacity style={styles.approveButton} onPress={handleApprove}>
            <Text style={styles.approveButtonText}>Approve</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.rejectButton} onPress={handleReject}>
            <Text style={styles.rejectButtonText}>Reject</Text>
          </TouchableOpacity>
        </View>
      )}

      {job.assets.length > 0 && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Assets ({job.assets.length})</Text>
          <FlatList
            data={job.assets}
            renderItem={renderAsset}
            keyExtractor={(item: JobAsset) => item.id}
            scrollEnabled={false}
          />
        </View>
      )}

      {Object.keys(job.metadata).length > 0 && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Metadata</Text>
          {Object.entries(job.metadata).map(([key, value]) => (
            <View key={key} style={styles.metadataRow}>
              <Text style={styles.metadataKey}>{key}</Text>
              <Text style={styles.metadataValue}>{value}</Text>
            </View>
          ))}
        </View>
      )}

      {job.cost != null && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Cost</Text>
          <View style={styles.infoGrid}>
            <View style={styles.infoItem}>
              <Text style={styles.infoLabel}>Material</Text>
              <Text style={styles.infoValue}>${(job.cost.materialCostCents / 100).toFixed(2)}</Text>
            </View>
            <View style={styles.infoItem}>
              <Text style={styles.infoLabel}>Ink</Text>
              <Text style={styles.infoValue}>${(job.cost.inkCostCents / 100).toFixed(2)}</Text>
            </View>
            <View style={styles.infoItem}>
              <Text style={styles.infoLabel}>Labour</Text>
              <Text style={styles.infoValue}>${(job.cost.labourCostCents / 100).toFixed(2)}</Text>
            </View>
            <View style={styles.infoItem}>
              <Text style={styles.infoLabel}>Total</Text>
              <Text style={[styles.infoValue, styles.costTotal]}>${(job.cost.totalCostCents / 100).toFixed(2)}</Text>
            </View>
          </View>
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F9FAFB',
  },
  content: {
    padding: 16,
  },
  centered: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 20,
  },
  title: {
    fontSize: 22,
    fontWeight: '700',
    color: '#111827',
    flex: 1,
    marginRight: 12,
  },
  statusBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 6,
  },
  statusText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  infoGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    marginBottom: 16,
  },
  infoItem: {
    width: '47%',
    backgroundColor: '#FFFFFF',
    borderRadius: 8,
    padding: 12,
  },
  infoLabel: {
    fontSize: 12,
    color: '#9CA3AF',
    marginBottom: 4,
  },
  infoValue: {
    fontSize: 15,
    fontWeight: '600',
    color: '#111827',
  },
  section: {
    marginBottom: 20,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#374151',
    marginBottom: 10,
  },
  progressContainer: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  progressTrack: {
    flex: 1,
    height: 8,
    backgroundColor: '#E5E7EB',
    borderRadius: 4,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: '#3B82F6',
    borderRadius: 4,
  },
  progressText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#374151',
    marginLeft: 12,
    minWidth: 40,
  },
  rerouteToggle: {
    backgroundColor: '#EFF6FF',
    padding: 12,
    borderRadius: 8,
    alignItems: 'center',
  },
  rerouteToggleText: {
    color: '#3B82F6',
    fontSize: 14,
    fontWeight: '600',
  },
  rerouteRow: {
    flexDirection: 'row',
    marginTop: 10,
    gap: 8,
  },
  rerouteInput: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#D1D5DB',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 14,
  },
  rerouteButton: {
    backgroundColor: '#3B82F6',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 8,
  },
  rerouteButtonText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '600',
  },
  actionRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 20,
  },
  approveButton: {
    flex: 1,
    backgroundColor: '#22C55E',
    padding: 14,
    borderRadius: 8,
    alignItems: 'center',
  },
  approveButtonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  rejectButton: {
    flex: 1,
    backgroundColor: '#EF4444',
    padding: 14,
    borderRadius: 8,
    alignItems: 'center',
  },
  rejectButtonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  assetItem: {
    backgroundColor: '#FFFFFF',
    borderRadius: 8,
    padding: 12,
    marginBottom: 6,
  },
  assetFilename: {
    fontSize: 14,
    fontWeight: '500',
    color: '#111827',
  },
  assetMeta: {
    fontSize: 12,
    color: '#9CA3AF',
    marginTop: 4,
  },
  metadataRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    backgroundColor: '#FFFFFF',
    padding: 12,
    borderRadius: 6,
    marginBottom: 4,
  },
  metadataKey: {
    fontSize: 14,
    color: '#6B7280',
  },
  metadataValue: {
    fontSize: 14,
    fontWeight: '500',
    color: '#111827',
  },
  costTotal: {
    fontSize: 16,
    fontWeight: '700',
    color: '#059669',
  },
  emptyText: {
    fontSize: 16,
    color: '#9CA3AF',
  },
});
