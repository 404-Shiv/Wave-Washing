import type { ReactNode } from 'react';
import {
  FileText,
  History,
  Layers,
  LayoutGrid,
  Settings,
  Shield,
} from 'lucide-react';

export interface NavItem {
  id: string;
  label: string;
  path: string;
  icon: ReactNode;
  matchPaths?: string[];
}

export const PRIMARY_NAV_ITEMS: NavItem[] = [
  {
    id: 'dashboard',
    label: 'Overview',
    path: '/',
    icon: <LayoutGrid className="h-[15px] w-[15px]" strokeWidth={1.75} />,
  },
  {
    id: 'red-team',
    label: 'Assessments',
    path: '/red-team',
    icon: <Shield className="h-[15px] w-[15px]" strokeWidth={1.75} />,
    matchPaths: ['/red-team', '/testing'],
  },
  {
    id: 'suites',
    label: 'Test Suites',
    path: '/suites',
    icon: <Layers className="h-[15px] w-[15px]" strokeWidth={1.75} />,
    matchPaths: [
      '/suites',
      '/prompt-injection',
      '/jailbreak',
      '/privacy',
      '/system-prompt',
      '/rag-security',
      '/tool-abuse',
    ],
  },
  {
    id: 'history',
    label: 'History',
    path: '/history',
    icon: <History className="h-[15px] w-[15px]" strokeWidth={1.75} />,
  },
  {
    id: 'reports',
    label: 'Reports',
    path: '/reports',
    icon: <FileText className="h-[15px] w-[15px]" strokeWidth={1.75} />,
  },
];

export const SETTINGS_NAV_ITEM: NavItem = {
  id: 'settings',
  label: 'Settings',
  path: '/settings',
  icon: <Settings className="h-[15px] w-[15px]" strokeWidth={1.75} />,
};

export const NAV_ITEMS: NavItem[] = [...PRIMARY_NAV_ITEMS, SETTINGS_NAV_ITEM];
