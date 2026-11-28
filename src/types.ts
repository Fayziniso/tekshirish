export type ProjectSource = 'telegram' | 'admin' | 'web';
export type ProjectStatus = 'published' | 'hidden';
export type ProjectSort = 'newest' | 'oldest' | 'student_asc' | 'site_asc' | 'group_asc';

export interface StudentProject {
  id: number;
  group_name: string;
  student_name: string;
  site_name: string;
  site_url: string;
  description: string;
  source: ProjectSource;
  telegram_username: string;
  telegram_chat_id: string;
  status: ProjectStatus;
  featured: boolean;
  created_at: string;
  updated_at: string;
}

export interface GroupSummary {
  group_name: string;
  count: number;
}

export interface PortalStats {
  totalProjects: number;
  publishedProjects: number;
  hiddenProjects: number;
  totalGroups: number;
  totalStudents: number;
  telegramSubmissions: number;
  groups: GroupSummary[];
}

export interface BotStatusInfo {
  configured: boolean;
  connected: boolean;
  botUsername: string | null;
  botName: string | null;
  lastPollAt: string | null;
  processedCount: number;
  error: string | null;
  mode?: 'polling' | 'webhook';
  webhookUrl?: string | null;
}

export interface PublicProjectsResponse {
  projects: StudentProject[];
  stats: PortalStats;
  botUsername: string | null;
  botConnected: boolean;
}

export interface AdminProjectsResponse {
  projects: StudentProject[];
  stats: PortalStats;
}

export interface AuthStatusResponse {
  authenticated: boolean;
  needsSetup: boolean;
  usingEnvPasscode: boolean;
}
