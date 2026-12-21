/**
- Entry Point của ứng dụng - Điều phối trạng thái, xác thực, chuyển trang & đồng bộ dữ liệu thời gian thực.
- - Tự động đăng xuất và xóa cache ngay lập tức khi tài khoản bị Admin xóa hoặc khóa duyệt.
- - Chỉ tài khoản Admin (admin = 1) mới truy cập được mục Đăng ký ra ngoài / Nghỉ phép.
 */
import { APP_CONFIG } from './config/app.config.js';
import { COLLECTIONS } from './models/schema.js';
import { dbAdapter } from './services/storage.adapter.js';
import { ensureDemoSeedData } from './utils/seed.util.js';
import { authService } from './services/auth.service.js';
import { userService } from './services/user.service.js';
import { taskService } from './services/task.service.js';
import { eventService } from './services/event.service.js';
import { leaveService } from './services/leave.service.js';
import { violationService } from './services/violation.service.js';
import { notificationService } from './services/notification.service.js';

import { renderSidebar } from './components/sidebar.component.js';
import { renderHeader, renderPushToggleButtonHtml } from './components/header.component.js';

import { renderAuthPage } from './pages/auth.page.js';
import { renderDashboardPage } from './pages/dashboard.page.js';
import { renderTasksPage } from './pages/tasks.page.js';
import { renderEventsPage } from './pages/events.page.js';
import { renderLeavesPage } from './pages/leaves.page.js';
import { renderViolationsPage } from './pages/violations.page.js';
import { renderProfilePage } from './pages/profile.page.js';
import { renderUsersPage } from './pages/users.page.js';
import { showToast } from './utils/toast.util.js';

const appRoot = document.getElementById('app');
const USERS_COLLECTION = COLLECTIONS.USERS || 'users';
const CACHE_PREFIX = 'qldq_state_cache_v1_';

const state = {
  activePage: 'dashboard',
  currentUser: null,
  users: [],
  tasks: [],
  events: [],
  leaves: [],
  violations: [],
};

let realtimeUnsubs = [];
let realtimeSyncTimer = null;
let isSyncingRealtime = false;
let pendingRenderAfterEdit = false;
let isForcingLogout = false;

function isAdminUser(user) {
  return Number(user?.admin) === 1;
}

function isDeletedUserRecord(record) {
  if (!record) return true;
  return (
    record.deleted === true ||
    Number(record.deleted) === 1 ||
    record.is_deleted === true ||
    Number(record.is_deleted) === 1 ||
    record.disabled === true ||
    record.active === 0 ||
    record.active === false ||
    record.status === 'deleted'
  );
}

function isBlockedApprovalRecord(record) {
  if (!record) return false;
  return (
    record.status === 'pending' ||
    record.status === 'rejected' ||
    record.approved === 0 ||
    record.approved === false
  );
}

function isPermissionDeniedError(err) {
  const code = String(err?.code || '').toLowerCase();
  const msg = String(err?.message || '').toLowerCase();
  return code.includes('permission-denied') || msg.includes('insufficient permissions');
}

function readCachedState(uid) {
  if (!uid) return null;
  try {
    const raw = localStorage.getItem(`${CACHE_PREFIX}${uid}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed?.currentUser || !Array.isArray(parsed?.users)) return null;
    return parsed;
  } catch (_) {
    return null;
  }
}

function writeCachedState(uid, payload) {
  if (!uid || !payload?.currentUser) return;
  try {
    localStorage.setItem(`${CACHE_PREFIX}${uid}`, JSON.stringify(payload));
  } catch (_) {
    try {
      const compactUsers = (payload.users || []).map((u) => ({
        ...u,
        profile: u.profile ? { ...u.profile, avatar: '' } : u.profile,
      }));
      localStorage.setItem(
        `${CACHE_PREFIX}${uid}`,
        JSON.stringify({
          ...payload,
          users: compactUsers,
        })
      );
    } catch (_) { }
  }
}

function hydrateState(data) {
  state.currentUser = data.currentUser;
  state.users = data.users || [];
  state.tasks = data.tasks || [];
  state.events = data.events || [];
  state.leaves = data.leaves || [];
  state.violations = data.violations || [];
}

function refreshPushButton(isOn) {
  const slot = document.getElementById('push-toggle-slot');
  if (slot) {
    slot.innerHTML = renderPushToggleButtonHtml(isOn);
  }
}

notificationService.onSubscriptionChange(refreshPushButton);

function isUserBusyEditing() {
  const modalRoot = document.getElementById('modal-root');
  if (modalRoot && modalRoot.innerHTML.trim() !== '') {
    return true;
  }
  const active = document.activeElement;
  const pageContainer = document.getElementById('page-content');
  if (
    active &&
    pageContainer &&
    pageContainer.contains(active) &&
    ['INPUT', 'TEXTAREA', 'SELECT'].includes(active.tagName)
  ) {
    return true;
  }
  return false;
}

function applyRealtimeUpdateSafely() {
  if (!state.currentUser) return;
  if (isUserBusyEditing()) {
    pendingRenderAfterEdit = true;
    return;
  }
  pendingRenderAfterEdit = false;
  renderShell();
}

document.addEventListener('focusout', () => {
  if (!pendingRenderAfterEdit) return;
  setTimeout(() => {
    if (pendingRenderAfterEdit && !isUserBusyEditing() && state.currentUser) {
      pendingRenderAfterEdit = false;
      renderShell();
    }
  }, 150);
});

const modalRootEl = document.getElementById('modal-root');
if (modalRootEl) {
  const modalObserver = new MutationObserver(() => {
    if (pendingRenderAfterEdit && !isUserBusyEditing() && state.currentUser) {
      pendingRenderAfterEdit = false;
      renderShell();
    }
  });
  modalObserver.observe(modalRootEl, { childList: true });
}

function stopRealtimeSync() {
  clearTimeout(realtimeSyncTimer);
  realtimeSyncTimer = null;
  realtimeUnsubs.forEach((unsub) => {
    try {
      unsub();
    } catch (_) { }
  });
  realtimeUnsubs = [];
}

async function forceLogoutDeletedUser(uid, message) {
  if (isForcingLogout) return;
  isForcingLogout = true;
  try {
    stopRealtimeSync();
    if (uid) {
      localStorage.removeItem(`${CACHE_PREFIX}${uid}`);
    }
    pendingRenderAfterEdit = false;
    state.currentUser = null;
    state.activePage = 'dashboard';
    notificationService.logout();
    try {
      await authService.logout();
    } catch (_) { }
    showToast(message || 'Tài khoản này đã bị xóa khỏi hệ thống.', 'error');
    renderAuthPage(appRoot, bootstrap);
  } finally {
    isForcingLogout = false;
  }
}

async function syncRealtimeNow(uid) {
  if (!uid || !state.currentUser || isSyncingRealtime) return;
  isSyncingRealtime = true;
  try {
    const ok = await loadAllData(uid);
    if (!ok) return;
    applyRealtimeUpdateSafely();
  } catch (err) {
    if (isPermissionDeniedError(err)) {
      await forceLogoutDeletedUser(uid, 'Tài khoản này đã bị xóa hoặc không có quyền truy cập.');
      return;
    }
    console.warn('Lỗi làm mới dữ liệu thời gian thực:', err);
  } finally {
    isSyncingRealtime = false;
  }
}

function scheduleRealtimeSync(uid) {
  clearTimeout(realtimeSyncTimer);
  realtimeSyncTimer = setTimeout(() => {
    syncRealtimeNow(uid);
  }, 300);
}

function startRealtimeSync(uid) {
  stopRealtimeSync();
  if (!uid) return;

  const watchedCollections = [
    USERS_COLLECTION,
    COLLECTIONS.PROFILES || 'profiles',
    COLLECTIONS.TASKS || 'tasks',
    COLLECTIONS.EVENTS || 'events',
    COLLECTIONS.LEAVES || 'leaves',
    COLLECTIONS.VIOLATIONS || 'violations',
  ];

  realtimeUnsubs = watchedCollections.map((colName) =>
    dbAdapter.subscribeAll(colName, (_docs, meta) => {
      if (meta?.isInitial || meta?.hasPendingWrites) return;
      scheduleRealtimeSync(uid);
    })
  );
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && state.currentUser?.uid) {
    scheduleRealtimeSync(state.currentUser.uid);
  }
});

window.addEventListener('online', () => {
  if (state.currentUser?.uid) {
    scheduleRealtimeSync(state.currentUser.uid);
  }
});

async function loadAllData(uid) {
  let directUser = null;
  try {
    directUser = await dbAdapter.getById(USERS_COLLECTION, uid, 'uid');
  } catch (err) {
    if (isPermissionDeniedError(err)) {
      await forceLogoutDeletedUser(uid, 'Tài khoản này đã bị xóa hoặc không có quyền truy cập.');
      return false;
    }
    throw err;
  }

  if (isDeletedUserRecord(directUser)) {
    await forceLogoutDeletedUser(uid, 'Tài khoản này đã bị xóa khỏi hệ thống.');
    return false;
  }

  if (isBlockedApprovalRecord(directUser)) {
    await forceLogoutDeletedUser(uid, 'Tài khoản đang chờ Admin duyệt hoặc đã bị khóa.');
    return false;
  }

  const [users, tasks, events, leaves, violations] = await Promise.all([
    userService.getAllUsersWithProfiles(),
    taskService.getAll(),
    eventService.getAll(),
    leaveService.getAll(),
    violationService.getAll(),
  ]);

  const currentUser = users.find((u) => u.uid === uid || u._docId === uid) || null;
  if (!currentUser || isDeletedUserRecord(currentUser)) {
    await forceLogoutDeletedUser(uid, 'Tài khoản này đã bị xóa khỏi hệ thống.');
    return false;
  }

  if (isBlockedApprovalRecord(currentUser)) {
    await forceLogoutDeletedUser(uid, 'Tài khoản đang chờ Admin duyệt hoặc đã bị khóa.');
    return false;
  }

  const nextData = {
    currentUser,
    users,
    tasks,
    events,
    leaves,
    violations,
  };

  hydrateState(nextData);
  writeCachedState(uid, nextData);

  leaveService.syncExpiredLeaves(users, leaves, currentUser).catch((err) => {
    console.warn('Đồng bộ nghỉ phép nền:', err);
  });

  return true;
}

function navigate(pageId) {
  if (pageId === 'leaves' && !isAdminUser(state.currentUser)) {
    showToast('Chỉ tài khoản Admin mới có quyền truy cập mục Đăng ký ra ngoài / Nghỉ phép.', 'error');
    state.activePage = 'dashboard';
    pendingRenderAfterEdit = false;
    renderShell();
    return;
  }
  state.activePage = pageId;
  pendingRenderAfterEdit = false;
  renderShell();
}

function renderActivePage() {
  const pageContainer = document.getElementById('page-content');
  if (!pageContainer) return;

  const reloadApp = async () => {
    const ok = await loadAllData(state.currentUser.uid);
    if (!ok) return;
    renderShell();
  };

  switch (state.activePage) {
    case 'tasks':
      renderTasksPage(pageContainer, state, reloadApp);
      break;
    case 'events':
      renderEventsPage(pageContainer, state, reloadApp);
      break;
    case 'leaves':
      if (!isAdminUser(state.currentUser)) {
        state.activePage = 'dashboard';
        renderDashboardPage(pageContainer, state, navigate);
        break;
      }
      renderLeavesPage(pageContainer, state, reloadApp);
      break;
    case 'violations':
      renderViolationsPage(pageContainer, state, reloadApp);
      break;
    case 'profile':
      renderProfilePage(pageContainer, state, reloadApp);
      break;
    case 'users':
      renderUsersPage(pageContainer, state, reloadApp);
      break;
    default:
      renderDashboardPage(pageContainer, state, navigate);
      break;
  }
}

function renderDashboardSkeleton() {
  const pageContainer = document.getElementById('page-content');
  if (!pageContainer) return;
  pageContainer.innerHTML = `
    <div class="space-y-6 animate-pulse">
      <div class="h-32 rounded-2xl bg-emerald-900/15"></div>
      <div class="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div class="h-24 rounded-2xl bg-slate-200/70"></div>
        <div class="h-24 rounded-2xl bg-slate-200/70"></div>
        <div class="h-24 rounded-2xl bg-slate-200/70"></div>
        <div class="h-24 rounded-2xl bg-slate-200/70"></div>
      </div>
      <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div class="h-44 rounded-2xl bg-slate-200/70"></div>
        <div class="h-44 rounded-2xl bg-slate-200/70"></div>
      </div>
    </div>
  `;
}

function bindShellEvents() {
  document.querySelectorAll('[data-nav]').forEach((btn) => {
    btn.addEventListener('click', () => {
      navigate(btn.getAttribute('data-nav'));
    });
  });

  const sidebar = document.getElementById('app-sidebar');
  const overlay = document.getElementById('sidebar-overlay');
  const openSidebar = () => {
    sidebar?.classList.remove('-translate-x-full');
    overlay?.classList.remove('hidden');
  };
  const closeSidebar = () => {
    sidebar?.classList.add('-translate-x-full');
    overlay?.classList.add('hidden');
  };

  document.getElementById('open-sidebar-btn')?.addEventListener('click', openSidebar);
  document.getElementById('close-sidebar-btn')?.addEventListener('click', closeSidebar);
  overlay?.addEventListener('click', closeSidebar);

  document.getElementById('push-toggle-slot')?.addEventListener('click', async (e) => {
    const btn = e.target.closest('#push-toggle-btn');
    if (!btn || !state.currentUser) return;
    try {
      const nextState = await notificationService.toggleSubscription(state.currentUser.uid);
      refreshPushButton(nextState);
      showToast(
        nextState
          ? 'Đã bật nhận thông báo trên thiết bị này!'
          : 'Đã tắt thông báo trên thiết bị này.',
        nextState ? 'success' : 'info'
      );
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  document.getElementById('logout-btn')?.addEventListener('click', async () => {
    const oldUid = state.currentUser?.uid;
    stopRealtimeSync();
    if (oldUid) {
      localStorage.removeItem(`${CACHE_PREFIX}${oldUid}`);
    }
    notificationService.logout();
    await authService.logout();
    state.currentUser = null;
    state.activePage = 'dashboard';
    showToast('Đã đăng xuất khỏi hệ thống.', 'info');
    bootstrap();
  });
}

function renderShell({ skipPageContent = false } = {}) {
  if (state.activePage === 'leaves' && !isAdminUser(state.currentUser)) {
    state.activePage = 'dashboard';
  }

  appRoot.innerHTML = `
    <div class="min-h-screen flex bg-slate-50">
      ${renderSidebar(state.currentUser, state.activePage)}
      <div class="flex-1 flex flex-col min-w-0">
        ${renderHeader(state.currentUser, state.activePage)}
        <main id="page-content" class="flex-1 p-4 lg:p-8 max-w-7xl w-full mx-auto"></main>
      </div>
    </div>
  `;

  bindShellEvents();
  if (skipPageContent) {
    renderDashboardSkeleton();
  } else {
    renderActivePage();
  }
}

async function bootstrap() {
  stopRealtimeSync();

  if (!APP_CONFIG.USE_FIREBASE) {
    ensureDemoSeedData();
  }

  appRoot.innerHTML = `
    <div class="min-h-screen flex items-center justify-center bg-slate-50">
      <div class="text-center space-y-2">
        <i class="fa-solid fa-circle-notch fa-spin text-3xl text-emerald-600"></i>
        <p class="text-xs font-medium text-slate-500">Đang kết nối dữ liệu đơn vị...</p>
      </div>
    </div>
  `;

  try {
    const uid = await authService.getCurrentSessionUid();
    if (!uid) {
      renderAuthPage(appRoot, bootstrap);
      return;
    }

    const cached = readCachedState(uid);
    if (cached) {
      hydrateState(cached);
      notificationService.init(uid);
      renderShell();
      startRealtimeSync(uid);

      loadAllData(uid)
        .then((ok) => {
          if (!ok) return;
          applyRealtimeUpdateSafely();
        })
        .catch(async (err) => {
          if (isPermissionDeniedError(err)) {
            await forceLogoutDeletedUser(uid, 'Tài khoản này đã bị xóa hoặc không có quyền truy cập.');
            return;
          }
          console.warn('Làm mới dữ liệu nền:', err);
        });
      return;
    }

    let directUser = null;
    try {
      directUser = await dbAdapter.getById(USERS_COLLECTION, uid, 'uid');
    } catch (err) {
      if (isPermissionDeniedError(err)) {
        await forceLogoutDeletedUser(uid, 'Tài khoản này đã bị xóa hoặc không có quyền truy cập.');
        return;
      }
      throw err;
    }

    if (isDeletedUserRecord(directUser)) {
      await forceLogoutDeletedUser(uid, 'Tài khoản này đã bị xóa khỏi hệ thống.');
      return;
    }

    if (isBlockedApprovalRecord(directUser)) {
      await forceLogoutDeletedUser(uid, 'Tài khoản đang chờ Admin duyệt hoặc đã bị khóa.');
      return;
    }

    const firstUser = await userService.getFullUser(uid);
    if (!firstUser || isDeletedUserRecord(firstUser)) {
      await forceLogoutDeletedUser(uid, 'Tài khoản này đã bị xóa khỏi hệ thống.');
      return;
    }

    state.currentUser = firstUser;
    notificationService.init(uid);
    renderShell({ skipPageContent: true });

    const ok = await loadAllData(uid);
    if (!ok) return;

    startRealtimeSync(uid);
    applyRealtimeUpdateSafely();
  } catch (err) {
    console.error(err);
    showToast('Lỗi khởi động ứng dụng: ' + err.message, 'error');
    renderAuthPage(appRoot, bootstrap);
  }
}

bootstrap();