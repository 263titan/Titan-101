# PlotVision™ Service

> Camera-based contour alignment and registration mark detection.

## Overview

PlotVision connects to a camera mounted on the cutting table and uses the `plotvision-engine` (computer vision) to detect registration marks, QR codes, and printed contours. It translates detected positions into coordinate corrections that TruePath applies to align cut paths perfectly with printed graphics.

## Key Features

- **Crop Mark Detection:** Locate standard registration marks (cross, circle, QR)
- **Contour Tracing:** Detect printed contour outlines for automatic cut path generation
- **QR Code Decoding:** Read embedded job ID / transformation data from QR marks
- **Perspective Correction:** Compensate for substrate skew and camera distortion
- **Multi-Mark Calibration:** Use 3+ marks for high-accuracy affine correction
- **Live Camera Preview:** Stream camera feed to PlotSync UI for operator verification
- **AI-Assisted Alignment:** ML model for mark detection in low-contrast or damaged prints

## Tech Stack

| Layer | Technology |
|---|---|
| Vision Core | `engines/plotvision-engine` (Rust + OpenCV) |
| Service Wrapper | Node.js + TypeScript |
| Camera | USB Video Class (UVC) — `v4l2` / `AVFoundation` bindings |
| IPC | gRPC (port 50054) with server-streaming for camera feed |

## Development

```bash
pnpm run build
See this package.json for supported local commands.
pnpm run test -- --testPathPatterns=services\plotvision
```
