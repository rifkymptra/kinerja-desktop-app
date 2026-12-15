export type Priority = 'low' | 'medium' | 'high';

export interface TodoItem {
  id: string;
  title: string;
  team: string;
  priority: Priority;
  dueDate: string | null;
  completed: boolean;
  completedAt: string | null;
  linkedActivityId: string | null;
  createdAt: string;
}

export interface ActivityItem {
  id: string;
  date: string; // YYYY-MM-DD
  title: string;
  team: string;
  description: string;
  evidenceFiles: string[];
  fromTodoId: string | null;
  createdAt: string;
  updatedAt: string;
}

export type DockEdge = 'todoLeft' | 'todoRight' | 'todoTop' | 'todoBottom';

export interface DockStatePayload {
  dockedEdge: DockEdge | null;
  previewEdge: DockEdge | null;
}

export interface WindowBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type PetCharacterId =
  | 'orange-cat'
  | 'black-cat'
  | 'white-cat'
  | 'spotted-cat'
  | 'capybara';

export type PetRoastLevel = 'polite' | 'chill' | 'savage' | 'orator';
export type PetRoamMode = 'active' | 'periodic' | 'still';

export interface AppSettings {
  theme: 'dark' | 'light';
  opacity: number;
  accent: 'cyan' | 'indigo' | 'emerald' | 'amber';
  evidenceRootDir: string;
  teams: string[];
  shortcut: string;
  autoPromoteTodo: boolean;
  autoStart: boolean;
  locked: boolean;
  pinMode: 'desktop' | 'top';
  dockedEdge: DockEdge | null;
  dockAlignOffset: number;
  windowBounds: Record<string, WindowBounds>;
  googleClientId: string;
  googleClientSecret: string;
  autoUploadDrive: boolean;
  autoShareDriveLink: boolean;
  petEnabled: boolean;
  petCharacter: PetCharacterId;
  petRoastLevel: PetRoastLevel;
  petPinMode: 'top' | 'desktop';
  petRoam: boolean;
  petRoamMode: PetRoamMode;
  petRoamIntervalMinutes: number;
  petRemindMinutes: number;
}

export interface DriveStatus {
  connected: boolean;
  email: string | null;
  hasClientConfig: boolean;
  usesEmbeddedClient: boolean;
}

export interface DriveFileRecord {
  fileId: string;
  fileUrl: string;
  sizeBytes: number;
}

export interface DateDriveRecord {
  date: string;
  folderId: string;
  folderUrl: string;
  shared: boolean;
  files: Record<string, DriveFileRecord>;
}

export interface DriveSyncResult {
  date: string;
  folderUrl: string;
  uploadedCount: number;
  skippedCount: number;
  totalFiles: number;
}

export interface EvidenceFileInfo {
  name: string;
  path: string;
  sizeBytes: number;
  extension: string;
  modifiedAt: string;
}

export interface DateFolderInfo {
  date: string;
  folderPath: string;
  exists: boolean;
  files: EvidenceFileInfo[];
}

export interface ExportRequest {
  startDate: string;
  endDate: string;
  team: string | null;
  search: string | null;
  outputPath: string;
}

export interface ExportResult {
  outputPath: string;
  totalRows: number;
  activeDays: number;
}

export interface PetMoveResult {
  hitX: boolean;
  hitY: boolean;
  atLeft: boolean;
  atRight: boolean;
  atTop: boolean;
  atBottom: boolean;
}
