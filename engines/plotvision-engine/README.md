# PlotVision™ Engine

> Computer vision — registration mark detection and contour matching (Rust + OpenCV).

## Overview

PlotVision Engine processes camera frames to detect registration marks and printed contours on the cutting table. It computes affine correction transforms that PlotVision service applies to cut paths, enabling sub-millimetre accuracy in print-then-cut workflows.

## Capabilities

- **Mark Detection:** Cross, circle, and QR registration mark detection via template matching + blob analysis
- **QR Decoding:** Decode embedded job metadata from QR fiducials
- **Contour Tracing:** Edge detection and contour extraction from printed outlines
- **Homography Estimation:** Compute perspective transform from ≥4 detected marks
- **Affine Correction:** Fit optimal affine transform for 2-point and 3-point alignments
- **Camera Calibration:** Lens distortion correction via chessboard calibration target
- **ML Mark Detector:** ONNX-deployed model for low-contrast mark detection

## Tech Stack

- **Language:** Rust 1.97+ with `opencv-rust` bindings
- **Vision:** OpenCV 4.9
- **ML Runtime:** ONNX Runtime (bundled)
- **Depends on:** `titangeometry`

## Building

```bash
# Requires OpenCV to be installed on the build machine
pnpm nx build plotvision-engine
pnpm nx test plotvision-engine
```
