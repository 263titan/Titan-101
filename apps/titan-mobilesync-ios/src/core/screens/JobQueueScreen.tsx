import React, { useCallback, useEffect, useState } from 'react';
// @ts-expect-error react-native types not available
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  RefreshControl,
} from 'react-native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { Job, JobStatus } from '@titan/common';
import { useMobileSyncStore } from '../store.js';

const STATUS_FILTERS: Array<JobStatus | 'all'> = [
  'all',
  'queued',
  'preflight',
  'printing',
  'completed',
  'failed',
];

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

const PRIORITY_COLORS: Record<string, string> = {
  low: '#9CA3AF',
  normal: '#3B82F6',
  high: '#F59E0B',
  urgent: '#EF4444',
};

type JobQueueStackParamList = {
  JobQueue: undefined;
  JobDetail: { jobId: string };
};

interface JobQueueScreenProps {
  navigation: NativeStackNavigationProp<JobQueueStackParamList, 'JobQueue'>;
}

export function JobQueueScreen({ navigation }: JobQueueScreenProps) {
  const { filteredJobs, loading, error, statusFilter, loadJobs, selectJob, setStatusFilter, approveJob, rejectJob } =
    useMobileSyncStore();
  const [refreshing, setRefreshing] = useState(false);

  const jobs = filteredJobs();

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await loadJobs();
    setRefreshing(false);
  }, [loadJobs]);

  useEffect(() => {
    loadJobs();
  }, [loadJobs]);

  const handleJobPress = useCallback(
    (job: Job) => {
      selectJob(job);
      navigation.navigate('JobDetail', { jobId: job.id });
    },
    [selectJob, navigation],
  );

  const handleApprove = useCallback(
    async (jobId: string) => {
      await approveJob(jobId);
    },
    [approveJob],
  );

  const handleReject = useCallback(
    async (jobId: string) => {
      await rejectJob(jobId);
    },
    [rejectJob],
  );

  const renderFilterChip = useCallback(
    (filter: JobStatus | 'all') => {
      const isActive = statusFilter === filter;
      return (
        <TouchableOpacity
          key={filter}
          style={[styles.filterChip, isActive && styles.filterChipActive]}
          onPress={() => setStatusFilter(filter)}
        >
          <Text style={[styles.filterChipText, isActive && styles.filterChipTextActive]}>
            {filter.charAt(0).toUpperCase() + filter.slice(1)}
          </Text>
        </TouchableOpacity>
      );
    },
    [statusFilter, setStatusFilter],
  );

  const renderJob = useCallback(
    ({ item }: { item: Job }) => (
      <TouchableOpacity style={styles.jobCard} onPress={() => handleJobPress(item)}>
        <View style={styles.jobHeader}>
          <View style={styles.jobTitleRow}>
            <View style={[styles.statusDot, { backgroundColor: STATUS_COLORS[item.status] ?? '#9CA3AF' }]} />
            <Text style={styles.jobTitle} numberOfLines={1}>
              {item.title}
            </Text>
          </View>
          <View style={[styles.priorityBadge, { backgroundColor: PRIORITY_COLORS[item.priority] ?? '#3B82F6' }]}>
            <Text style={styles.priorityText}>{item.priority.toUpperCase()}</Text>
          </View>
        </View>
        <View style={styles.jobMeta}>
          <Text style={styles.jobType}>{item.type}</Text>
          <Text style={styles.jobStatus}>{item.status}</Text>
        </View>
        {item.progressPercent != null && (
          <View style={styles.progressContainer}>
            <View style={styles.progressTrack}>
              <View style={[styles.progressFill, { width: `${item.progressPercent}%` }]} />
            </View>
            <Text style={styles.progressText}>{item.progressPercent}%</Text>
          </View>
        )}
        {item.status === 'preflight' && (
          <View style={styles.actionRow}>
            <TouchableOpacity style={styles.approveButton} onPress={() => handleApprove(item.id)}>
              <Text style={styles.approveButtonText}>Approve</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.rejectButton} onPress={() => handleReject(item.id)}>
              <Text style={styles.rejectButtonText}>Reject</Text>
            </TouchableOpacity>
          </View>
        )}
      </TouchableOpacity>
    ),
    [handleJobPress, handleApprove, handleReject],
  );

  if (loading && !refreshing && jobs.length === 0) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color="#3B82F6" />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {error != null && (
        <View style={styles.errorBar}>
          <Text style={styles.errorText}>{error}</Text>
        </View>
      )}
      <FlatList
        horizontal
        data={STATUS_FILTERS}
        renderItem={({ item }: { item: JobStatus | 'all' }) => renderFilterChip(item)}
        keyExtractor={(item: JobStatus | 'all') => item}
        style={styles.filterBar}
        showsHorizontalScrollIndicator={false}
      />
      <FlatList
        data={jobs}
        renderItem={renderJob}
        keyExtractor={(item: Job) => item.id}
        contentContainerStyle={styles.listContent}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        ListEmptyComponent={
          <View style={styles.centered}>
            <Text style={styles.emptyText}>No jobs found</Text>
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
  errorBar: {
    backgroundColor: '#FEF2F2',
    padding: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#FECACA',
  },
  errorText: {
    color: '#DC2626',
    fontSize: 14,
  },
  filterBar: {
    maxHeight: 50,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  filterChip: {
    paddingHorizontal: 16,
    paddingVertical: 6,
    borderRadius: 16,
    backgroundColor: '#E5E7EB',
    marginRight: 8,
  },
  filterChipActive: {
    backgroundColor: '#3B82F6',
  },
  filterChipText: {
    fontSize: 13,
    color: '#4B5563',
    fontWeight: '500',
  },
  filterChipTextActive: {
    color: '#FFFFFF',
  },
  listContent: {
    padding: 12,
  },
  jobCard: {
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
  jobHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  jobTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  statusDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    marginRight: 8,
  },
  jobTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#111827',
    flex: 1,
  },
  priorityBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 4,
  },
  priorityText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  jobMeta: {
    flexDirection: 'row',
    marginTop: 8,
    gap: 12,
  },
  jobType: {
    fontSize: 13,
    color: '#6B7280',
  },
  jobStatus: {
    fontSize: 13,
    color: '#6B7280',
  },
  progressContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 10,
  },
  progressTrack: {
    flex: 1,
    height: 6,
    backgroundColor: '#E5E7EB',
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
    color: '#6B7280',
    marginLeft: 8,
    minWidth: 36,
  },
  actionRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    marginTop: 10,
    gap: 8,
  },
  approveButton: {
    backgroundColor: '#22C55E',
    paddingHorizontal: 16,
    paddingVertical: 6,
    borderRadius: 6,
  },
  approveButtonText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
  },
  rejectButton: {
    backgroundColor: '#EF4444',
    paddingHorizontal: 16,
    paddingVertical: 6,
    borderRadius: 6,
  },
  rejectButtonText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
  },
  emptyText: {
    fontSize: 16,
    color: '#9CA3AF',
    marginTop: 40,
  },
});
