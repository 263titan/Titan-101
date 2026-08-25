import { useState, useCallback } from 'react';

export const useARCamera = () => {
  const [isCameraReady, setIsCameraReady] = useState(true);
  const [currentPose, setCurrentPose] = useState<number[]>([
    1, 0, 0, 0,
    0, 1, 0, 0,
    0, 0, 1, 0,
    0, 0, 0, 1
  ]);

  const captureFrame = useCallback(async (): Promise<string> => {
    // Mocking an ARKit/ARCore frame capture
    return Promise.resolve("mock_base64_frame_data...");
  }, []);

  return {
    isCameraReady,
    currentPose,
    captureFrame
  };
};
