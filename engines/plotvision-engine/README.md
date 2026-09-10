# PlotVision™ Engine

> Computer vision core — registration mark detection and contour matching in Rust.

## Overview

PlotVision Engine processes camera frames to detect registration marks and printed contours on the cutting table. It computes affine correction transforms that the PlotVision service applies to cut paths, enabling sub-millimetre accuracy in print-then-cut workflows.

## Capabilities

- **Mark Detection** (`detect.rs`, `mark_profiles.rs`) — cross, circle, and QR registration-mark detection via template matching + blob analysis.
- **QR Decoding** — decode embedded job metadata from QR fiducials.
- **Contour Tracing** (`contour.rs`) — edge detection and contour extraction from printed outlines.
- **Homography Estimation** (`homography.rs`) — perspective transform from ≥4 detected marks.
- **Affine Correction** — fit optimal affine transform for 2-point and 3-point alignments.
- **Camera Calibration** (`calibrate.rs`) — lens distortion correction via chessboard calibration target.
- **Signal Processing** — PSF deconvolution, vision decomposition, resolution matrix, underwhite choke.
- **Closed-Loop / Kalman** (`closed_loop.rs`) — iterative refinement of mark position estimates.
- **ML Mark Detector** — deep-learning enhancement for low-contrast marks (roadmap; not on-device today).

## Tech Stack

- **Language:** Rust (workspace-managed edition) with `nalgebra` for linear algebra.
- **No OpenCV dependency** — all vision primitives are pure Rust in this crate.

## Building

```bash
pnpm nx run plotvision-engine:build
pnpm nx run plotvision-engine:test
```