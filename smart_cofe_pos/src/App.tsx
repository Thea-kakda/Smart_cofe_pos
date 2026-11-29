import React, { useState, useEffect, useCallback, useRef } from 'react';
import { ThemeProvider } from './contexts/ThemeContext';
import { LocaleProvider } from './lib/i18n/locale-provider';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { StoreProvider, useStore } from './contexts/StoreContext';
import { POSCartProvider } from './contexts/POSCartContext';
import { StaffHeader } from './components/layout/StaffHeader';
import { StaffSidebar, WorkspaceView } from './components/layout/StaffSidebar';
import { MobileStaffNavigation } from './components/layout/MobileStaffNavigation';
import { LoginView } from './components/auth/LoginView';
import { POSWorkspace } from './components/pos/POSWorkspace';
import { StationQueueView } from './components/production/StationQueueView';
import { ProductionMonitorDashboard } from './components/production/ProductionMonitorDashboard';
import { ReadyQueueBoard } from './components/production/ReadyQueueBoard';
import { ActiveOrdersView } from './components/production/ActiveOrdersView';
import { InventoryManagementView } from './components/inventory/InventoryManagementView';
import { StaffProfileView } from './components/profile/StaffProfileView';
import { NotificationDrawer } from './components/notifications/NotificationDrawer';
import { ToastProvider } from './contexts/ToastContext';
import { Toaster } from './components/common/Toaster';
import { notificationApi } from './lib/api/api-client';
import { NotificationPoller } from './lib/notifications/notification-poller';
import { Notification } from './types/notification';

const MainLayout: React.FC = () => {
  const { user } = useAuth();
  const [activeView, setActiveView] = useState<WorkspaceView>('pos');

  // Station queue badges are owned by Checkpoint 13 (KDS/BDS): they will be
  // driven by the production ticket endpoints, not by an order list the backend
  // does not expose. Until then they stay empty instead of pretending to poll.
  const badgeCounts: { barista?: number; kitchen?: number; bakery?: number; ready?: number } = {};

  // Real user notifications (GET /api/v1/notifications). The NotificationPoller
  // is the single canonical owner: one timer, one in-flight request, backoff
  // while the backend is down, pause on hidden tab/logout, no duplicate fetches
  // under StrictMode (the ref skips the remount's immediate fetch).
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const pollerRef = useRef<NotificationPoller | null>(null);
  const bootstrappedRef = useRef(false);

  useEffect(() => {
    const poller = new NotificationPoller({
      fetch: async () => {
        const res = await notificationApi.list({ retry: false });
        setNotifications(res.data);
      },
      intervalMs: 60_000,
    });
    pollerRef.current = poller;
    poller.start({ skipInitialFetch: bootstrappedRef.current });
    bootstrappedRef.current = true;
    return () => {
      poller.stop();
      pollerRef.current = null;
    };
  }, []);

  // Adjust default initial view based on role
  useEffect(() => {
    if (user) {
      if (user.role === 'BARISTA') setActiveView('barista');
      else if (user.role === 'KITCHEN_STAFF') setActiveView('kitchen');
      else if (user.role === 'BAKERY_STAFF') setActiveView('bakery');
      else if (user.role === 'INVENTORY_STAFF') setActiveView('inventory');
    }
  }, [user?.role]);

  const handleMarkNotifRead = async (id: string) => {
    await notificationApi.markRead(id);
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
  };

  const handleMarkAllNotifsRead = async () => {
    await notificationApi.markAllRead();
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
  };

  const unreadNotifCount = notifications.filter((n) => !n.isRead).length;

  return (
    <div className="min-h-screen bg-background flex flex-col text-foreground font-sans antialiased">
      {/* Fixed Staff Header */}
      <StaffHeader
        onOpenNotifications={() => setIsNotificationsOpen(true)}
        unreadCount={unreadNotifCount}
        onNavigateToWorkspace={(v) => setActiveView(v as WorkspaceView)}
      />

      {/* Main App Container */}
      <div className="flex-1 flex max-w-[1920px] w-full mx-auto">
        {/* Desktop Sidebar */}
        <StaffSidebar
          activeView={activeView}
          onSelectView={setActiveView}
          badgeCounts={badgeCounts}
        />

        {/* Dynamic Workspace Canvas */}
        <main className="flex-1 p-3.5 sm:p-5 lg:p-6 overflow-y-auto max-w-[1600px]">
          {activeView === 'pos' && <POSWorkspace />}
          {activeView === 'barista' && <StationQueueView stationType="BARISTA" />}
          {activeView === 'kitchen' && <StationQueueView stationType="KITCHEN" />}
          {activeView === 'bakery' && <StationQueueView stationType="BAKERY" />}
          {activeView === 'production' && <ProductionMonitorDashboard />}
          {activeView === 'ready' && <ReadyQueueBoard />}
          {activeView === 'orders' && <ActiveOrdersView />}
          {activeView === 'inventory' && <InventoryManagementView />}
          {activeView === 'profile' && <StaffProfileView />}
        </main>
      </div>

      {/* Mobile Touch Bottom Nav */}
      <MobileStaffNavigation
        activeView={activeView}
        onSelectView={setActiveView}
        badgeCounts={badgeCounts}
      />

      {/* Slide-over Notifications Center */}
      <NotificationDrawer
        isOpen={isNotificationsOpen}
        notifications={notifications}
        onClose={() => setIsNotificationsOpen(false)}
        onMarkRead={handleMarkNotifRead}
        onMarkAllRead={handleMarkAllNotifsRead}
      />
    </div>
  );
};

/**
 * Authentication gate: the POS workspace (and its branch/cart providers) only
 * mounts for a signed-in cashier whose session the backend accepted. Session
 * restore rides the httpOnly refresh cookie — nothing is read from localStorage.
 */
const AuthGate: React.FC = () => {
  const { isAuthenticated, isLoading } = useAuth();
  const { activeStore } = useStore();

  if (isLoading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="animate-pulse text-sm text-muted-foreground font-semibold">Loading session…</div>
      </div>
    );
  }
  if (!isAuthenticated) {
    return <LoginView />;
  }
  return (
    <POSCartProvider>
      <MainLayout key={activeStore.id} />
    </POSCartProvider>
  );
};

const AuthedApp: React.FC = () => {
  const { isAuthenticated, isLoading } = useAuth();
  if (isLoading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="animate-pulse text-sm text-muted-foreground font-semibold">Loading session…</div>
      </div>
    );
  }
  if (!isAuthenticated) {
    return <LoginView />;
  }
  return (
    <StoreProvider>
      <AuthGate />
    </StoreProvider>
  );
};

export default function App() {
  return (
    <ThemeProvider>
      <LocaleProvider>
        <ToastProvider>
          <AuthProvider>
            <AuthedApp />
          </AuthProvider>
          <Toaster />
        </ToastProvider>
      </LocaleProvider>
    </ThemeProvider>
  );
}
