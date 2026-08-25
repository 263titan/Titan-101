export interface ARIntrinsics {
  focalLength: [number, number];
  principalPoint: [number, number];
  resolution: { width: number; height: number };
}

export interface Point2D {
  x: number;
  y: number;
}

export interface Point3D {
  x: number;
  y: number;
  z: number;
}

export interface DefectAreaPayload {
  id: string;
  materialType: string;
  thicknessMm: number;
  boundaryPolygon: Point2D[];
  exclusionZones: Point2D[][];
  timestampNs: number;
}

export interface FrameTransmissionPayload {
  sessionId: string;
  frameBase64: string;
  intrinsics: ARIntrinsics;
  poseMatrix: number[]; // 4x4 flattened transform matrix
  mode: 'MARK_ALIGN' | 'SLIP_DETECT' | 'DEFECT_MAP' | 'TOOL_CALIBRATE';
}
