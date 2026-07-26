# Titan Production Manager™

> Enterprise workflow management — from order intake to shipping.

## Overview

Production Manager is Titan's enterprise operations hub. It tracks every job from order receipt through production, finishing, and shipping — managing materials, scheduling tasks, controlling costs, and delivering rich analytics. It connects with TitanFlow for rules-based routing and integrates color verification (G7/ColorCheck) for quality assurance.

## Key Features

- **Job Lifecycle Tracking:** Order → Prepress → Print → Finishing → QC → Shipping
- **Material & Inventory Management:** Substrate rolls, ink levels, consumables
- **Scheduling:** Visual production calendar with device capacity planning
- **Task Management:** Assign tasks to operators, track completion
- **Cost Reporting:** Per-job material cost, ink cost (from PrintSync), and labor cost
- **Quality Control:** G7 color verification integration, defect logging
- **Analytics Dashboard:** Throughput, efficiency, waste, and revenue reports
- **TitanFlow Integration:** Automate job routing based on rules and capacity
- **Web-Based UI:** Accessible from any browser — no desktop install required for supervisors

## Tech Stack

| Layer | Technology |
|---|---|
| Desktop | Electron 30 (optional shell) |
| Web UI | React 18 + TypeScript (served via CloudSync) |
| Backend | Node.js (via `services/production-intel`) |
| Database | PostgreSQL via `libs/database` |
| Charts | Recharts / D3 |
| Design System | `libs/ui` |

## Development

```bash
pnpm --filter @titan/titan-production-manager start
pnpm --filter @titan/titan-production-manager build
pnpm --filter @titan/titan-production-manager test
```

## Dependencies

- `services/titanflow` — Workflow automation
- `services/production-intel` — Analytics & AI
- `services/colorvision` — Color QC
- `libs/database`, `libs/ui`, `libs/common`, `libs/networking`
