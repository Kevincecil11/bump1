

export interface CsvRow {
  timestamp: Date;
  zMps2: number;
  zG: number;
  speedKmh: number;
  latitude: number | null;
  longitude: number | null;
  zDetrended?: number;
  robustZ?: number;
}

export interface Settings {
  zScoreThreshold: number;
  amplitudeThreshold: number;
  localWindow: number;
}

export interface Bump {
  index: number;
  timestamp: Date;
  severityG: number;
  speedKmh: number;
  latitude: number;
  longitude: number;
  zMps2: number;
  zDetrendedMps2: number;
  zRobustZ: number;
}

export interface AnalysisSummary {
  fileName: string;
  rowCount: number;
  durationSeconds: number;
  samplingRateHz: number;
  bumpsDetected: number;
}

export interface AnalysisResult {
  summary: AnalysisSummary;
  bumps: Bump[];
  tripCoordinates: [number, number][];
  allRows: CsvRow[];
}

export interface SavedRoute {
  id: string;
  name: string;
  createdAt: string;
  data: {
    bumps: Bump[];
    tripCoordinates: [number, number][];
  };
}

export type RecordedRow = {
    timestamp: number;
    xMps2: number;
    yMps2: number;
    zMps2: number;
    speedKmh: number | null;
    latitude: number | null;
    longitude: number | null;
};

export interface SavedRecording {
    id: string;
    name: string;
    createdAt: string;
    data: RecordedRow[];
}

export interface RecordingMetadata {
    id: string;
    name: string;
    createdAt: string;
    pointCount: number;
}

// --- NEW: Analytics Types ---

export interface PageViewEvent {
    id: string;
    timestamp: number;
    path: string; // e.g., '/admin', '/user', '/recorder'
    userId: string;
}

export interface DeploymentEvent {
    id:string;
    timestamp: number;
    version: string;
    description: string;
}

export interface AnalyticsData {
    totalVisitors: number;
    totalPageViews: number;
    avgSessionDurationMinutes: number;
    viewsByPath: { path: string, count: number }[];
    pageViewsOverTime: { time: string, count: number }[];
    deployments: DeploymentEvent[];
}