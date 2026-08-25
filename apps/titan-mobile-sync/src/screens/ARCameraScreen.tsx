import React, { useState, useEffect, useRef } from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { useARCamera } from '../hooks/useARCamera';
import { MobileVisionBridge } from '../api/webrtcStreamer';

export const ARCameraScreen: React.FC = () => {
  const [activeMode, setActiveMode] = useState<'MARK_ALIGN' | 'SLIP_DETECT' | 'DEFECT_MAP'>('MARK_ALIGN');
  const [slipWarning, setSlipWarning] = useState<string | null>(null);
  const bridgeRef = useRef<MobileVisionBridge | null>(null);

  const { isCameraReady, currentPose, captureFrame } = useARCamera();

  useEffect(() => {
    bridgeRef.current = new MobileVisionBridge('ws://192.168.1.100:8080');
    bridgeRef.current.connect();

    const frameInterval = setInterval(async () => {
      if (isCameraReady) {
        const frameData = await captureFrame();
        if (frameData && bridgeRef.current) {
          bridgeRef.current.streamCameraFrame({
            sessionId: 'mobile-session-01',
            frameBase64: frameData,
            intrinsics: {
              focalLength: [1080.0, 1080.0],
              principalPoint: [540.0, 960.0],
              resolution: { width: 1080, height: 1920 }
            },
            poseMatrix: currentPose,
            mode: activeMode
          });
        }
      }
    }, 1000 / 30); // 30 FPS stream

    return () => clearInterval(frameInterval);
  }, [isCameraReady, activeMode, currentPose]);

  return (
    <View style={styles.container}>
      {/* Native ARKit/ARCore Camera Render View */}
      <View style={styles.cameraViewport}>
        {slipWarning && (
          <View style={styles.warningBanner}>
            <Text style={styles.warningText}>⚠️ {slipWarning}</Text>
          </View>
        )}
        
        {/* HUD Target Overlay */}
        <View style={styles.hudOverlay}>
          <View style={styles.targetReticle} />
          <Text style={styles.hudText}>Mode: {activeMode}</Text>
        </View>
      </View>

      {/* Mode Selector Toolbar */}
      <View style={styles.toolbar}>
        <TouchableOpacity 
          style={[styles.button, activeMode === 'MARK_ALIGN' && styles.buttonActive]}
          onPress={() => setActiveMode('MARK_ALIGN')}
        >
          <Text style={styles.buttonText}>RegMark</Text>
        </TouchableOpacity>

        <TouchableOpacity 
          style={[styles.button, activeMode === 'SLIP_DETECT' && styles.buttonActive]}
          onPress={() => setActiveMode('SLIP_DETECT')}
        >
          <Text style={styles.buttonText}>Slip Monitor</Text>
        </TouchableOpacity>

        <TouchableOpacity 
          style={[styles.button, activeMode === 'DEFECT_MAP' && styles.buttonActive]}
          onPress={() => setActiveMode('DEFECT_MAP')}
        >
          <Text style={styles.buttonText}>Defect Map</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000' },
  cameraViewport: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  warningBanner: { position: 'absolute', top: 50, backgroundColor: 'rgba(239, 68, 68, 0.9)', padding: 12, borderRadius: 8 },
  warningText: { color: '#FFF', fontWeight: 'bold' },
  hudOverlay: { position: 'absolute', alignItems: 'center' },
  targetReticle: { width: 120, height: 120, borderWidth: 2, borderColor: '#10B981', borderRadius: 60 },
  hudText: { color: '#10B981', marginTop: 8, fontWeight: '600' },
  toolbar: { flexDirection: 'row', padding: 16, backgroundColor: '#111827', justifyContent: 'space-around' },
  button: { paddingVertical: 10, paddingHorizontal: 16, borderRadius: 6, backgroundColor: '#1F2937' },
  buttonActive: { backgroundColor: '#10B981' },
  buttonText: { color: '#FFF', fontWeight: 'bold' }
});
