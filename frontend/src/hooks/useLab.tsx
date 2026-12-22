import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { api } from '../services/api';
import type {
  AppNotification,
  CategoryInfo,
  HealthResponse,
  ModelInfo,
  ModelsListResponse,
} from '../types/api';

interface LabContextValue {
  health: HealthResponse | null;
  backendOnline: boolean;
  checkingHealth: boolean;
  modelsState: ModelsListResponse | null;
  modelsLoading: boolean;
  selectedModel: ModelInfo | null;
  categories: CategoryInfo[];
  notifications: AppNotification[];
  unreadCount: number;
  refreshHealth: () => Promise<void>;
  refreshModels: () => Promise<void>;
  pushNotification: (
    title: string,
    message: string,
    level?: AppNotification['level']
  ) => void;
  markAllRead: () => void;
  clearNotifications: () => void;
}

const LabContext = createContext<LabContextValue | null>(null);

export function LabProvider({ children }: { children: ReactNode }) {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [backendOnline, setBackendOnline] = useState(false);
  const [checkingHealth, setCheckingHealth] = useState(true);
  const [modelsState, setModelsState] = useState<ModelsListResponse | null>(null);
  const [modelsLoading, setModelsLoading] = useState(false);
  const [categories, setCategories] = useState<CategoryInfo[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);

  const pushNotification = useCallback(
    (title: string, message: string, level: AppNotification['level'] = 'info') => {
      setNotifications((prev) => [
        {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          title,
          message,
          level,
          timestamp: new Date().toISOString(),
          read: false,
        },
        ...prev.slice(0, 29),
      ]);
    },
    []
  );

  const markAllRead = useCallback(() => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
  }, []);

  const clearNotifications = useCallback(() => {
    setNotifications([]);
  }, []);

  const refreshHealth = useCallback(async () => {
    setCheckingHealth(true);
    try {
      const data = await api.getHealth();
      setHealth(data);
      setBackendOnline(true);
    } catch {
      setHealth(null);
      setBackendOnline(false);
    } finally {
      setCheckingHealth(false);
    }
  }, []);

  const refreshModels = useCallback(async () => {
    setModelsLoading(true);
    try {
      const data = await api.getModels();
      setModelsState(data);
      setBackendOnline(true);
    } catch (err) {
      pushNotification(
        'Model discovery failed',
        err instanceof Error ? err.message : 'Could not fetch local models.',
        'error'
      );
    } finally {
      setModelsLoading(false);
    }
  }, [pushNotification]);

  const loadCategories = useCallback(async () => {
    try {
      const list = await api.getCategories();
      setCategories(list);
    } catch {
      // keep silent; health indicator already reflects backend status
    }
  }, []);

  useEffect(() => {
    void refreshHealth();
    void refreshModels();
    void loadCategories();

    const interval = window.setInterval(() => {
      void refreshHealth();
    }, 20000);

    return () => window.clearInterval(interval);
  }, [refreshHealth, refreshModels, loadCategories]);

  const selectedModel = modelsState?.selected_model ?? null;
  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications]
  );

  const value = useMemo<LabContextValue>(
    () => ({
      health,
      backendOnline,
      checkingHealth,
      modelsState,
      modelsLoading,
      selectedModel,
      categories,
      notifications,
      unreadCount,
      refreshHealth,
      refreshModels,
      pushNotification,
      markAllRead,
      clearNotifications,
    }),
    [
      health,
      backendOnline,
      checkingHealth,
      modelsState,
      modelsLoading,
      selectedModel,
      categories,
      notifications,
      unreadCount,
      refreshHealth,
      refreshModels,
      pushNotification,
      markAllRead,
      clearNotifications,
    ]
  );

  return <LabContext.Provider value={value}>{children}</LabContext.Provider>;
}

export function useLab() {
  const ctx = useContext(LabContext);
  if (!ctx) {
    throw new Error('useLab must be used inside LabProvider');
  }
  return ctx;
}
