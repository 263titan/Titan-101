# Titan Certified™ Program

## Overview

The Titan Certified™ program gives customers confidence that a device, color workflow, or cut process meets Titan's defined quality standards. Certification is available for hardware partners (device manufacturers), Titan's own software engines, and print service providers.

## Certification Tiers

### Titan Device Certified™ (Cut)
For cutter manufacturers whose devices are compatible with DeviceSync.

**Requirements:**
- Driver packaged as a `.ttd` (Titan Trusted Driver) signed WASM plugin
- Passes TruePath cut accuracy test suite (≤ 0.1mm positioning error on test patterns)
- Compatible with all TruePath path optimization modes
- Telemetry API implemented (status, blade condition, error codes)
- Security review by Titan Driver Authority team

**Process:**
1. Implement the C++ SDK `IDeviceDriver` interface
2. Submit driver package to `partners@titan-suite.com`
3. Titan runs automated hardware test suite on submitted device
4. Titan reviews driver source code for security compliance
5. Titan signs the `.ttd` package and adds device to the certified registry

---

### Titan Device Certified™ (Print)
For printer manufacturers whose devices are compatible with DeviceSync.

**Requirements:**
- DeviceSync driver implements full job streaming API
- ColorVision profiling workflow validated for this device
- ICC profiling achieves ΔE2000 ≤ 2.0 on Fogra Media Wedge v3
- Ink channel mapping (including white/varnish if applicable) verified

---

### Titan Print Certified™
For print service providers demonstrating color accuracy on Titan.

**Requirements:**
- G7 Master Colorspace or G7 Grayscale certification (via Idealliance workflow in ColorVision)
- Fogra 39 or Fogra 51 proof standard compliance verified
- ColorCheck baseline test passes on all production devices

---

### Titan Cut Certified™
For service providers demonstrating cutting precision on Titan.

**Requirements:**
- TruePath accuracy test: ISO standard test pattern cut with ≤ 0.15mm error
- PlotVision contour cut alignment test: ≤ 0.2mm registration error

---

## Certification Renewal

Certifications are valid for 12 months. Renewal requires:
- Re-running the relevant test suites with current Titan software
- Confirming no security vulnerabilities in driver packages (for device certs)

## Contact

For hardware partner certification enquiries: `partners@titan-suite.com`
For print/cut certification: `certification@titan-suite.com`
