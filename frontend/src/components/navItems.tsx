import type { ReactNode } from 'react';
import {
  Activity,
  Bot,
  Database,
  EyeOff,
  FileText,
  History,
  LayoutDashboard,
  Lock,
  Settings,
  ShieldAlert,
  Wrench,
  Crosshair,
} from 'lucide-react';

export interface NavItem {
  id: string;
  label: string;
  path: string;
  icon: ReactNode;
  group: 'overview' | 'suites' | 'records';
  phase: number;
}

export const NAV_ITEMS: NavItem[] = [
  {
    id: 'dashboard',
    label: 'Dashboard',
    path: '/',
    icon: <LayoutDashboard className="h-4 w-4" />,
    group: 'overview',
    phase: 5,
  },
  {
    id: 'security-testing',
    label: 'Security Testing',
    path: '/testing',
    icon: <Crosshair className="h-4 w-4" />,
    group: 'overview',
    phase: 3,
  },
  {
    id: 'prompt-injection',
    label: 'Prompt Injection',
    path: '/prompt-injection',
    icon: <ShieldAlert className="h-4 w-4" />,
    group: 'suites',
    phase: 3,
  },
  {
    id: 'jailbreak',
    label: 'Jailbreak Testing',
    path: '/jailbreak',
    icon: <Bot className="h-4 w-4" />,
    group: 'suites',
    phase: 4,
  },
  {
    id: 'privacy',
    label: 'Privacy & Data Leakage',
    path: '/privacy',
    icon: <Lock className="h-4 w-4" />,
    group: 'suites',
    phase: 4,
  },
  {
    id: 'system-prompt',
    label: 'System Prompt Leakage',
    path: '/system-prompt',
    icon: <EyeOff className="h-4 w-4" />,
    group: 'suites',
    phase: 4,
  },
  {
    id: 'rag-security',
    label: 'RAG Security',
    path: '/rag-security',
    icon: <Database className="h-4 w-4" />,
    group: 'suites',
    phase: 4,
  },
  {
    id: 'tool-abuse',
    label: 'Tool Abuse Testing',
    path: '/tool-abuse',
    icon: <Wrench className="h-4 w-4" />,
    group: 'suites',
    phase: 4,
  },
  {
    id: 'history',
    label: 'Attack History',
    path: '/history',
    icon: <History className="h-4 w-4" />,
    group: 'records',
    phase: 5,
  },
  {
    id: 'reports',
    label: 'Vulnerability Reports',
    path: '/reports',
    icon: <FileText className="h-4 w-4" />,
    group: 'records',
    phase: 5,
  },
  {
    id: 'settings',
    label: 'Settings',
    path: '/settings',
    icon: <Settings className="h-4 w-4" />,
    group: 'records',
    phase: 2,
  },
];

export const NAV_GROUPS: Array<{ key: NavItem['group']; title: string }> = [
  { key: 'overview', title: 'Control Center' },
  { key: 'suites', title: 'Attack Suites' },
  { key: 'records', title: 'Intelligence & System' },
];

export const GROUP_ICON = <Activity className="h-3.5 w-3.5" />;
