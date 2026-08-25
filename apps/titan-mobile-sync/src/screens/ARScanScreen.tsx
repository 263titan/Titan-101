import React, { useState, useEffect, useRef } from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';

// ─────────────────────────────────────────────────────────────────────────────
// Mobile AR Reticle Temporal Filter
// Smooths 2D coordinate streams from optical registration mark scans
// ─────────────────────────────────────────────────────────────────────────────

export class TemporalPointSmoother {
  private history: Array<[number, number]> = [];
  private readonly windowSize: number;

  constructor(windowSize = 5) {
    this.windowSize = windowSize;
  }

  public update(point: [number, number]): [number, number] {
    this.history.push(point);
    if (this.history.length > this.windowSize) {
      this.history.shift();
    }

    const [sumX, sumY] = this.history.reduce(
      ([accX, accY], [x, y]) => [accX + x, accY + y],
      [0, 0]
    );

    return [sumX / this.history.length, sumY / this.history.length];
  }

  public reset(): void {
    this.history = [];
  }
}

export interface ARScanScreenProps {
  onScanComplete?: (points: Array<[number, number]>) => void;
  isSunlightMode?: boolean;
}

export const ARScanScreen: React.FC<ARScanScreenProps> = ({
  onScanComplete,
  isSunlightMode = false,
}) => {
  const [smoothedPoints, setSmoothedPoints] = useState<Array<[number, number]>>([]);
  const smootherRef = useRef(new TemporalPointSmoother(5));

  const handleRawPoint = (rawPoint: [number, number]) => {
    const smoothed = smootherRef.current.update(rawPoint);
    setSmoothedPoints((prev) => [...prev.slice(-3), smoothed]);
    if (onScanComplete) {
      onScanComplete([smoothed]);
    }
  };

  const themeColors = isSunlightMode
    ? {
        accent: '#00FF66',
        warning: '#FF3366',
        bg: '#000000',
        text: '#FFFFFF',
      }
    : {
        accent: '#10B981',
        warning: '#F59E0B',
        bg: '#0F172A',
        text: '#F8FAFC',
      };

  return (
    <View style={[styles.container, { backgroundColor: themeColors.bg }]}>
      {/* Top Status Bar with Slip Feedback */}
      <View style={styles.topStatusBar}>
        <Text style={[styles.statusText, { color: themeColors.accent }]}>
          RETICLE: LOCKED (5-FRAME MA)
        </Text>
        <View style={[styles.slipBadge, { borderColor: themeColors.accent }]}>
          <Text style={[styles.slipText, { color: themeColors.accent }]}>SLIP: 0.0 mm/s</Text>
        </View>
      </View>

      {/* Target Reticle */}
      <View style={styles.reticleContainer}>
        <View style={[styles.reticle, { borderColor: themeColors.accent }]} />
      </View>

      {/* Control Layer (High Z-Index & Occlusion Safe) */}
      <View style={styles.controlLayer}>
        <TouchableOpacity
          style={[styles.actionBtn, { backgroundColor: themeColors.accent }]}
          onPress={() => smootherRef.current.reset()}
        >
          <Text style={styles.actionBtnText}>Reset Reticle Filter</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  topStatusBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 48,
    paddingBottom: 12,
    zIndex: 100,
  },
  statusText: {
    fontSize: 11,
    fontFamily: 'monospace',
    fontWeight: '700',
  },
  slipBadge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    borderWidth: 1,
  },
  slipText: {
    fontSize: 10,
    fontFamily: 'monospace',
    fontWeight: '700',
  },
  reticleContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  reticle: {
    width: 160,
    height: 160,
    borderRadius: 80,
    borderWidth: 2.5,
    borderStyle: 'dashed',
  },
  controlLayer: {
    padding: 20,
    paddingBottom: 36,
    zIndex: 100,
  },
  actionBtn: {
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionBtnText: {
    color: '#000000',
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
});
