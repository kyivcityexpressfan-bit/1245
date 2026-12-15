export type RelevanceLevel = 'critical' | 'high' | 'medium' | 'outdated';

export type TargetCategory =
  | 'energy'
  | 'heating'
  | 'fuel_gas'
  | 'logistics'
  | 'bridges'
  | 'railway'
  | 'military_industrial'
  | 'industry'
  | 'aviation'
  | 'hydro';

export type TargetStatus = 'new' | 'updated' | 'archived';

export interface TargetPoint {
  id: string;
  title: string;
  region: string;
  settlement: string;
  lat: number;
  lng: number;
  category: TargetCategory;
  relevance: RelevanceLevel;
  relevanceScore: number; // 0 - 100
  detectedAt: string; // ISO 8601
  updatedAt: string; // ISO 8601
  assessment: string;
  threatTypes: string[];
  signalsCount: number;
  commitSha: string;
  status: TargetStatus;
  shahedOverflight?: boolean;
  jetShahed?: boolean;
  overflightNote?: string;
}

export interface EngineCommit {
  sha: string;
  timestamp: string;
  message: string;
  added: number;
  updated: number;
  archived: number;
  mode: 'github-sync' | 'ai-scan' | 'manual-filter' | 'seed';
}

export interface GitHubSyncConfig {
  owner: string;
  repo: string;
  branch: string;
  filePath: string;
  lastSyncedAt: string | null;
}

export interface TargetRegistryState {
  version: number;
  lastUpdated: string;
  commits: EngineCommit[];
  githubConfig: GitHubSyncConfig;
  targets: TargetPoint[];
}

export interface AiFilterResult {
  isPlannedTarget: boolean;
  isActiveProjectileNoise: boolean;
  rejectionReason?: string;
  extractedTargets: Array<{
    title: string;
    region: string;
    settlement: string;
    lat: number;
    lng: number;
    category: TargetCategory;
    relevance: RelevanceLevel;
    relevanceScore: number;
    assessment: string;
    threatTypes: string[];
    shahedOverflight?: boolean;
    jetShahed?: boolean;
    overflightNote?: string;
  }>;
}
