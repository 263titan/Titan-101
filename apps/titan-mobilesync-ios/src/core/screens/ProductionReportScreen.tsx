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
import type { Job } from '@titan/common';
import { useMobileSyncStore } from '../store.js';

interface ReportData {
  totalJobs: number;
  completionRate: number;
  inkCostCents: number;
  jobs: Job[];
}

function groupJobsByDate(jobs: Job[]): Array<{ date: string; jobs: Job[] }> {
  const groups = new Map<string, Job[]>();
  for (const job of jobs) {
    const date = job.createdAt.split('T')[0] ?? 'Unknown';
    const existing = groups.get(date);
    if (existing != null) {
      existing.push(job);
    } else {
      groups.set(date, [job]);
    }
  }
  return Array.from(groups.entries())
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([date, jobs]) => ({ date, jobs }));
}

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

export function ProductionReportScreen() {
  const { apiClient } = useMobileSyncStore();
  const [report, setReport] = useState<ReportData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadReport = useCallback(async () => {
    if (!apiClient) return;
    setLoading(true);
    setError(null);
    try {
      const data = await apiClient.getProductionReport();
      setReport(data);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to load report';
      setError(message);
    } finally {
      setLoading(false);
    }
  }, [apiClient]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await loadReport();
    setRefreshing(false);
  }, [loadReport]);

  useEffect(() => {
    loadReport();
  }, [loadReport]);

  const grouped = report != null ? groupJobsByDate(report.jobs) : [];

  const renderDateGroup = useCallback(({ item }: { item: { date: string; jobs: Job[] } }) => (
    <View style={styles.dateGroup}>
      <Text style={styles.dateHeader}>{item.date}</Text>
      {item.jobs.map((job) => (
        <View key={job.id} style={styles.jobRow}>
          <View style={styles.jobRowLeft}>
            <View style={[styles.statusDot, { backgroundColor: STATUS_COLORS[job.status] ?? '#9CA3AF' }]} />
            <Text style={styles.jobTitle} numberOfLines={1}>{job.title}</Text>
          </View>
          <Text style={styles.jobStatus}>{job.status}</Text>
        </View>
      ))}
    </View>
  ), []);

  if (loading) {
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
      {report != null && (
        <View style={styles.summary}>
          <View style={styles.statCard}>
            <Text style={styles.statValue}>{report.totalJobs}</Text>
            <Text style={styles.statLabel}>Total Jobs</Text>
          </View>
          <View style={styles.statCard}>
            <Text style={styles.statValue}>{(report.completionRate * 100).toFixed(0)}%</Text>
            <Text style={styles.statLabel}>Completion Rate</Text>
          </View>
          <View style={styles.statCard}>
            <Text style={styles.statValue}>${(report.inkCostCents / 100).toFixed(2)}</Text>
            <Text style={styles.statLabel}>Ink Cost</Text>
          </View>
        </View>
      )}
      <FlatList
        data={grouped}
        renderItem={renderDateGroup}
        keyExtractor={(item: { date: string; jobs: Job[] }) => item.date}
        contentContainerStyle={styles.listContent}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        ListEmptyComponent={
          <View style={styles.centered}>
            <Text style={styles.emptyText}>No report data</Text>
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
  summary: {
    flexDirection: 'row',
    padding: 12,
    gap: 10,
  },
  statCard: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    padding: 14,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 3,
    elevation: 2,
  },
  statValue: {
    fontSize: 22,
    fontWeight: '700',
    color: '#111827',
  },
  statLabel: {
    fontSize: 11,
    color: '#9CA3AF',
    marginTop: 4,
    textAlign: 'center',
  },
  listContent: {
    padding: 12,
  },
  dateGroup: {
    marginBottom: 16,
  },
  dateHeader: {
    fontSize: 14,
    fontWeight: '600',
    color: '#6B7280',
    marginBottom: 8,
    paddingBottom: 4,
    borderBottomWidth: 1,
    borderBottomColor: '#E5E7EB',
  },
  jobRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    padding: 12,
    borderRadius: 6,
    marginBottom: 4,
  },
  jobRowLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginRight: 8,
  },
  jobTitle: {
    fontSize: 14,
    color: '#111827',
    flex: 1,
  },
  jobStatus: {
    fontSize: 12,
    color: '#6B7280',
    marginLeft: 8,
  },
  emptyText: {
    fontSize: 16,
    color: '#9CA3AF',
    marginTop: 40,
  },
});
