export {
  CUTTER_DRIVER_REGISTRY,
  getBrandNames,
  findProfileByModel,
  toDispatchProtocol,
} from './drivers/cutter-registry.js';
export type { CutterDriverProfile, CutterCommandLanguage } from './drivers/cutter-registry.js';

export {
  PRINTER_PROFILES,
  getExtendedPrinterProfileByModel,
  getExtendedPrinterProfileById,
  findExtendedPrinterProfileByUsbId,
  getAllExtendedPrinterProfiles,
} from './drivers/printer-profiles.js';
export type {
  DropVolumeSpec,
  PrintheadSpec,
  PrinterUsbPinning,
  PrinterWireProtocol,
  ExtendedPrinterProfile,
} from './drivers/printer-profiles.js';

export {
  EXTENDED_CUTTER_PROFILES,
  getExtendedProfileByModel,
  getExtendedProfileById,
  getAllExtendedProfiles,
  findExtendedProfileByUsbId,
  matchExtendedModel,
} from './drivers/cutter-profiles.js';
export type {
  CutterArmsConfig,
  CutterCapabilities,
  ExtendedCutterProfile,
} from './drivers/cutter-profiles.js';

export {
  TITAN_CUTTER_CATALOG,
  CATALOG_FAMILY_DEFAULTS,
  CATALOG_BRAND_ALIASES,
  countCatalogModels,
  findCatalogEntry,
  inferModelBedWidthMm,
} from './drivers/cutter-catalog.js';
export type { CutterCatalogEntry, CutterFamily } from './drivers/cutter-catalog.js';

export {
  resolveArmsMarkSpec,
  getArmsMarkSpec,
  listArmsMarkStyles,
  generateArmsMarkLayout,
  armsLayoutToSvgPathData,
  armsLayoutToHpgl2,
  armsLayoutToGpgl,
  armsLayoutToGcode,
} from './drivers/arms-marks.js';
export type {
  ArmsCornerId,
  ArmsMarkKind,
  ArmsMarkStyle,
  ArmsMarkSpec,
  ArmsBounds,
  ArmsLayoutOptions,
  ArmsMarkPrimitive,
  ArmsPlacedMark,
  ArmsMarkLayout,
  PointMm,
} from './drivers/arms-marks.js';

export {
  computeBladeOffsetPath,
  flattenCompensatedSegments,
  compensatedPathLength,
} from './kinematics/blade-offset.js';
export type {
  BladeOffsetConfig,
  BladeOffsetOptions,
  CompensatedSegment,
  Point2,
} from './kinematics/blade-offset.js';

export {
  buildSpoolStream,
  writeSpoolStream,
  chunkCommands,
  canvasToMachine,
  artworkMmToMachine,
  HPGL_UNITS_PER_MM,
  GPGL_UNITS_PER_MM,
  RML1_UNITS_PER_MM,
  DMPL_UNITS_PER_MM,
} from './spooler/spooler.js';
export type {
  SpoolerFormat,
  SpoolerOriginPosition,
  SpoolerContour,
  SpoolJobInput,
  SpoolSettings,
  SpoolStream,
} from './spooler/spooler.js';

export {
  STANDARD_ROLL_WIDTHS_MM,
  computeRollEfficiency,
} from './nesting/roll-efficiency.js';
export type {
  NestableShape,
  PlacedShape,
  RollEfficiencyConfig,
  RollEfficiencyReport,
} from './nesting/roll-efficiency.js';

export {
  computeMatrixPlacements,
  computeMatrixWeedLines,
} from './nesting/matrix-array.js';
export type {
  MatrixOptions,
  MatrixPlacement,
  MatrixPlan,
  SegmentMm,
} from './nesting/matrix-array.js';

export {
  computeTilePlan,
  assignItemsToTiles,
  computeTileTicks,
} from './nesting/job-tiling.js';
export type {
  TileDirection,
  TilePlanOptions,
  TilePlan,
  Tile,
} from './nesting/job-tiling.js';

export {
  planColorStages,
} from './separation/color-separation.js';
export type {
  ColorStrategy,
  ColorItem,
  ColorStage,
} from './separation/color-separation.js';

export {
  computeWeedBorder,
  computeWeedSplitLines,
  computeInnerWeedSlits,
  weedGeometryToSegments,
} from './weeding/weeding.js';
export type {
  BoundsMm,
  ItemBounds,
  WeedLine,
  WeedSplitOptions,
  InnerSlitOptions,
  InnerSlit,
} from './weeding/weeding.js';

export {
  computeScaleCorrection,
  computeAxisCalibrationReport,
  generateBladeOffsetTestPattern,
  BLADE_OFFSET_PATTERN_DEFAULTS,
} from './calibration/calibration.js';
export type {
  ScaleCorrection,
  AxisCalibrationOptions,
  ReferenceMeasurement,
  BladeOffsetPatternOptions,
  BladeOffsetTestBox,
  BladeOffsetTestPattern,
} from './calibration/calibration.js';

export {
  encodeBMP,
  encodeTIFF,
} from './export/encoders.js';
export type { ImageBuffer } from './export/encoders.js';

export {
  PX_PER_MM,
  renderHighResArtworkStream,
  computePrintDimensions,
  buildImagePdf,
} from './export/image-export.js';
export type {
  HighResExportFormat,
  PrintDpi,
  PrintPath,
  HighResExportOptions,
  PrintDimensions,
} from './export/image-export.js';

export { assemblePdf } from './export/pdf-core.js';
export type { PdfObjectBody, AssembledPdf } from './export/pdf-core.js';

export {
  generatePureVectorPdf,
  buildVectorPdfContent,
  hexToRgb,
} from './export/vector-pdf.js';
export type {
  VectorPdfPath,
  VectorPdfAnchor,
  VectorPdfCurve,
  VectorPdfItem,
} from './export/vector-pdf.js';

export {
  convertCanvasShapeToVectorPdfItem,
  convertEllipseToVectorPdfCurve,
  convertRectToVectorPdfCurve,
} from './export/shape-to-pdf-curve.js';
export type { CanvasShapeLike, CanvasPathPoint } from './export/shape-to-pdf-curve.js';

export {
  layoutLine,
  alignShiftMm,
  quadToCubicControls,
  glyphCommandsToCurves,
  convertTextToVectorCurves,
} from './typography/text-to-vector.js';
export type { TypographyOptions, TextAlign, LineLayout, RenderedLine } from './typography/text-to-vector.js';
export {
  weldScriptGlyphCurves,
  flattenCurveAnchors,
  ringsToPolygons,
  unionRings,
} from './typography/script-weld.js';
export type { ScriptWeldOptions, ScriptWeldResult } from './typography/script-weld.js';

export {
  offsetPolylineMm,
  signedAreaMm,
} from './contour/offset-engine.js';
export type {
  OffsetPoint,
  OffsetJoinType,
  OffsetOptions,
  OffsetResult,
} from './contour/offset-engine.js';
export {
  extractRasterContours,
  simplifyRDP,
} from './contour/raster-contour.js';
export type {
  AlphaGrid,
  RasterContourOptions,
  TracedContour,
} from './contour/raster-contour.js';
export { generateRegistrationMarks } from './registration/registration-marks.js';
export type {
  RegistrationBoundsMm,
  RegistrationMarkStyle,
  RegistrationCorner,
  RegistrationMarkConfig,
  RegistrationMark,
  RegistrationLayout,
} from './registration/registration-marks.js';
