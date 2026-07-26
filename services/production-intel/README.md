# Production Intelligence™ Service

> Analytics, ML-driven optimization, and production reporting.

## Overview

Production Intelligence aggregates telemetry from all Titan services to deliver actionable insights: nesting efficiency scores, predictive maintenance alerts, ink usage forecasts, throughput bottleneck detection, and AI-driven layout recommendations.

## Key Features

- **Throughput Analytics:** Jobs per hour, m² output, and efficiency trends over time
- **Ink Cost Analytics:** Per-job and per-substrate ink consumption reporting
- **Waste Analysis:** Nesting efficiency tracking and waste-reduction recommendations
- **Predictive Maintenance:** ML model predicts cutter blade and printer head replacement
- **Bottleneck Detection:** Identify queue or device bottlenecks limiting output
- **Layout Optimization Hints:** Suggest better nesting arrangements for common job types
- **Custom Reports:** Configurable report builder for Production Manager dashboards

## Tech Stack

| Layer | Technology |
|---|---|
| Runtime | Node.js 20 + TypeScript (API) + Python 3.12 (ML models) |
| ML Framework | PyTorch (served via ONNX Runtime for production) |
| Data Store | ClickHouse (time-series analytics) |
| IPC | gRPC (port 50057) + REST for Production Manager |

## Development

```bash
See this package.json for supported local commands.
pnpm run test -- --testPathPatterns=services\production-intel

# Train or retrain ML models (requires Python environment)
cd src/ml && pip install -r requirements.txt
python train.py --model maintenance-predictor
```
