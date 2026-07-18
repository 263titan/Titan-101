# Data Flow: Design File to Device Output

## System Data Flow Layers

```
┌─────────────────────────────────────────────────────────────────┐
│ 1. USER drops PDF / artwork into hot folder or opens in app     │
│ 2. FRAMEWORK validates document, applies plugin preflight       │
│ 3. AUTHORITIES scan (import, font, appearance, geometry)        │
│ 4. SERVICES route, RIP, optimize, color-manage                 │
│ 5. KERNEL manages GPU dispatch, memory buffers, I/O streams     │
│ 6. ENGINES compute (geometry, boolean, offset, color, RIP)      │
│ 7. HARDWARE layer sends to printer/cutter via DeviceSync        │
│ 8. DAEMON monitors health, spools jobs, watches hot folders     │
└─────────────────────────────────────────────────────────────────┘
```

## Print Job — Complete Flow

```
1. Operator drops PDF into PrintSync hot folder
         │
2. Import Authority
   ├── PDF structure check (no malicious actions)
   ├── Embedded font scan → Font Authority
   └── ICC profile check → Appearance Authority
         │ (validated job)
3. PrintSync renders soft-proof
   └── TitanColor applies source ICC → screen RGB transform
         │ (operator approves)
4. TitanFlow routes job
   ├── Checks routing rules (e.g. "A1 jobs → Printer 2")
   └── Assigns to print queue on DeviceSync
         │
5. TitanRIPpen rasterizes
   ├── PDF decode & transparency flatten
   ├── TitanColor: source → destination color space (ICC DeviceLink)
   ├── Halftone screening applied
   └── Raster tiles streamed to DeviceSync
         │
6. DeviceSync streams to printer
   ├── Load printer driver (verified by Driver Authority)
   ├── Stream raster data in printer protocol (ESC/P, HPGL, etc.)
   └── Report real-time progress to SyncTrace
         │
7. SyncTrace logs telemetry (ink used, time, errors)
8. Production Manager updates job status → "Printed"
```

## Contour Cut — Complete Flow

```
1. Operator opens printed graphic in PlotSync
         │
2. Contour auto-detection
   └── Geometry Authority validates detected contours
         │
3. PlotVision camera alignment (if print-then-cut)
   ├── Camera detects registration marks
   └── Returns affine correction transform
         │
4. TruePath optimizes cut paths
   ├── Blade offset compensation
   ├── Corner smoothing
   ├── Overcut injection
   └── Cut sequence optimisation (TSP heuristic)
         │
5. DeviceSync streams HPGL/2 to cutter
   └── Monitors for blade pressure errors, material jams
         │
6. SyncTrace logs cut telemetry
7. Production Manager updates job → "Cut"
```
