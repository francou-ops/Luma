export interface FieldDef {
  key: string;
  label: string;
  placeholder?: string;
  kind: 'text' | 'password' | 'select' | 'number';
  required?: boolean;
  secret?: boolean;
  help?: string;
  options?: { value: string; label: string }[];
}

export interface IntegrationMeta {
  type: string;
  label: string;
  category: string;
  description: string;
  defaultIcon: string;
  defaultColor: string;
  hasActions?: boolean;
  fields: FieldDef[];
}

export interface TrackerRule {
  name: string;
  hosts: string[];
  minRatio: number;
  minSeedDays: number;
  mode: 'any' | 'all';
}

export interface CleanupRule {
  id: string;
  name: string;
  enabled: boolean;
  libraryId: string;
  mediaType: 'movie' | 'show';
  minUnwatchedAddedDays: number;
  minDaysSinceLastView: number;
  requireNoNewEpDays: number;
  minSizeGB?: number;
  maxSizeGB?: number;
  watchScope: 'any_user' | 'owner';
  respectShowAddedDate: boolean;
  protectMonitored: boolean;
  arrServiceId?: string;
}

export interface CleanupExclusion {
  mediaServerId: string;
  mediaType: 'movie' | 'show';
  title: string;
  ruleId?: string;
  reason?: string;
  addedAt: number;
}

export interface CleanupRulesConfig {
  enabled: boolean;
  useTautulliHistory: boolean;
  cacheMinutes: number;
  rules: CleanupRule[];
  exclusions: CleanupExclusion[];
}

export interface PlexLibrary {
  id: string;
  title: string;
  type: 'movie' | 'show';
}

export interface CleanupProposalItem {
  mediaServerId: string;
  libraryId: string;
  ruleId: string;
  ruleName: string;
  mediaType: 'movie' | 'show';
  title: string;
  year?: number;
  tmdbId?: number;
  tvdbId?: number;
  sizeBytes: number;
  sizeGB: number;
  addedAt?: number;
  lastViewedAt?: number;
  lastEpisodeAddedAt?: number;
  daysSinceAdded: number;
  daysSinceLastView: number;
  daysSinceLastEpAdd: number;
  effectiveViews: number;
  episodeCount?: number;
  viewedEpisodeCount?: number;
  matched: boolean;
  excluded: boolean;
  exclusionRuleId?: string;
  matchReasonCode: 'never_watched' | 'stale_view' | 'both' | 'excluded' | 'monitored' | '';
  matchReason: string;
  arrServiceId?: string;
  arrType?: 'radarr' | 'sonarr';
  arrId?: number;
  arrMonitored?: boolean;
  canDelete: boolean;
}

export interface CleanupSummary {
  totalProposals: number;
  neverWatched: number;
  staleView: number;
  excluded: number;
  totalSizeBytes: number;
  totalSizeGB: number;
  evaluatedAt: number;
  cached: boolean;
}

export interface CleanupProposalsResponse {
  items: CleanupProposalItem[];
  summary: CleanupSummary;
  warnings?: string[];
  rules: CleanupRule[];
}

export interface QBitRulesConfig {
  minRatio: number;
  minSeedDays: number;
  mode: 'any' | 'all';
  warnProgressPct: number;
  trackerRules: TrackerRule[];
}

export type ThemeId = 'obsidian' | 'aurora' | 'nordic' | 'bento' | 'terminal' | 'daylight';
export type CardStyle = 'glass' | 'solid' | 'minimal' | 'bento';
export type LayoutMode = 'classic' | 'tiles' | 'command';
export type Density = 'compact' | 'comfortable' | 'spacious';
export type FontScale = 'sm' | 'md' | 'lg' | 'xl';
export type IconSize = 'sm' | 'md' | 'lg';
export type RadiusStyle = 'sharp' | 'rounded' | 'pill';
export type HeaderStyle = 'full' | 'compact';

export interface SidebarConfig {
  showNowPlaying?: boolean;
  hideEmptyStream?: boolean;
  showDisks?: boolean;
  showActions?: boolean;
}

export interface CustomTheme {
  bg?: string;
  surface?: string;
  accent?: string;
  accent2?: string;
  text?: string;
}

export type Lang = 'en' | 'es';

export interface Settings {
  title: string;
  locale: string;
  lang?: Lang;
  theme: ThemeId | string;
  accent?: string;
  customTheme?: CustomTheme;
  cardStyle?: CardStyle;
  layoutMode?: LayoutMode;
  sidebar?: SidebarConfig;
  density?: Density;
  fontScale?: FontScale;
  iconSize?: IconSize;
  radius?: RadiusStyle;
  headerStyle?: HeaderStyle;
  showPingMs?: boolean;
  showDescriptions?: boolean;
  showGlow?: boolean;
  pingIntervalSec: number;
  statsIntervalSec: number;
  qbittorrentRules: QBitRulesConfig;
  cleanupRules?: CleanupRulesConfig;
}

export interface Tab {
  id: string;
  name: string;
  icon?: string;
  order: number;
}

export interface Group {
  id: string;
  tabId: string;
  name: string;
  columns: number;
  order: number;
}

export interface Service {
  id: string;
  name: string;
  description?: string;
  url: string;
  pingHost?: string;
  icon?: string;
  color?: string;
  tabId: string;
  groupId: string;
  order: number;
  enabled: boolean;
  type: string;
  showInHeader?: boolean;
  highlight?: boolean;
  options: Record<string, string>;
  hasSecrets?: Record<string, boolean>;
}

export interface AppConfig {
  settings: Settings;
  tabs: Tab[];
  groups: Group[];
  services: Service[];
}

export interface PingResult {
  online: boolean;
  latencyMs: number;
}

export interface Metric {
  label: string;
  value: string;
  accent?: string;
}

export interface StreamItem {
  title: string;
  subtitle?: string;
  user?: string;
  player?: string;
  thumb?: string;
  progressPct: number;
  elapsedSec?: number;
  durationSec?: number;
  state?: string;
  decision?: string;
  quality?: string;
  bandwidthMbps?: number;
  mediaType?: string;
}

export interface ToggleItem {
  key: string;
  label: string;
  enabled: boolean;
}

export interface ServiceStats {
  metrics?: Metric[];
  streams?: StreamItem[];
  toggles?: ToggleItem[];
  error?: string;
}

export interface DiskMetric {
  mount: string;
  percent: number;
  usedGB: number;
  sizeGB: number;
}

export interface ContainerInfo {
  name: string;
  status: string;
  image?: string;
  memoryMB?: number;
}

export interface GlancesSnapshot {
  version: string;
  cpuPercent: number;
  cpuHistory?: number[];
  memPercent: number;
  memUsedGB: number;
  memTotalGB: number;
  memHistory?: number[];
  tempC: number;
  tempLabel?: string;
  tempHistory?: number[];
  uptime?: string;
  netRxBps: number;
  netTxBps: number;
  netIface?: string;
  netRxHistory?: number[];
  netTxHistory?: number[];
  disks?: DiskMetric[];
  containers?: ContainerInfo[];
  error?: string;
}

export interface ServiceStatus {
  id: string;
  ping: PingResult;
  stats?: ServiceStats;
  glances?: GlancesSnapshot;
}

export interface StatusResponse {
  services: Record<string, ServiceStatus>;
  timestamp: number;
}

export type TorrentStatusGroup = 'ready' | 'progress' | 'early' | 'downloading' | 'paused' | 'error';

export interface EvaluatedTorrent {
  hash: string;
  name: string;
  sizeBytes: number;
  sizeGB: number;
  ratio: number;
  seedDays: number;
  seedingSeconds: number;
  progress: number;
  state: string;
  category: string;
  trackerHost: string;
  trackerAlias: string;
  addedOn: number;
  completionOn: number;
  dlSpeed: number;
  upSpeed: number;
  numSeeds: number;
  numLeechs: number;
  statusGroup: TorrentStatusGroup;
  ruleName: string;
  ruleMode: 'any' | 'all';
  minRatio: number;
  minSeedDays: number;
  ratioMet: boolean;
  timeMet: boolean;
  ready: boolean;
  ratioProgress: number;
  timeProgress: number;
  overallProgress: number;
}

export interface TorrentSummary {
  total: number;
  ready: number;
  progress: number;
  early: number;
  downloading: number;
  paused: number;
  error: number;
  totalSizeBytes: number;
  readySizeBytes: number;
  readySizeGB: number;
  downloadSpeed: number;
  uploadSpeed: number;
}

export interface TorrentsResponse {
  serviceId: string;
  serviceName: string;
  torrents: EvaluatedTorrent[];
  summary: TorrentSummary;
  categories: string[];
  trackers: string[];
  rules: QBitRulesConfig;
}
