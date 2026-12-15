/**
- Entry Point của ứng dụng - Điều phối trạng thái, xác thực và chuyển trang (SPA Router).
 */
import { APP_CONFIG } from './config/app.config.js';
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

const state = {
  activePage: 'dashboard',
  currentUser: null,
  users: [],
  tasks: [],
  events: [],
  leaves: [],
  violations: [],
};

function refreshPushButton(isOn) {
  const slot = document.getElementById('push-toggle-slot');
  if (slot) {
    slot.innerHTML = renderPushToggleButtonHtml(isOn);
  }
}

notificationService.onSubscriptionChange(refreshPushButton);

async function loadAllData(uid) {
  const [currentUser, users, tasks, events, leaves, violations] = await Promise.all([
    userService.getFullUser(uid),
    userService.getAllUsersWithProfiles(),
    taskService.getAll(),
    eventService.getAll(),
    leaveService.getAll(),
    violationService.getAll(),
  ]);

  if (!currentUser) {
    await authService.logout();
    return false;
  }

  state.currentUser = currentUser;
  state.users = users;
  state.tasks = tasks;
  state.events = events;
  state.leaves = leaves;
  state.violations = violations;

  // Chạy đồng bộ đơn nghỉ phép hết hạn ở chế độ nền, không chặn hiển thị trang Tổng quan
  leaveService.syncExpiredLeaves(users, leaves, currentUser).catch((err) => {
    console.warn('Đồng bộ nghỉ phép nền:', err);
  });

  return true;
}

function navigate(pageId) {
  state.activePage = pageId;
  renderShell();
}

function renderActivePage() {
  const pageContainer = document.getElementById('page-content');
  if (!pageContainer) return;

  const reloadApp = async () => {
    await loadAllData(state.currentUser.uid);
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
    notificationService.logout();
    await authService.logout();
    state.currentUser = null;
    state.activePage = 'dashboard';
    showToast('Đã đăng xuất khỏi hệ thống.', 'info');
    bootstrap();
  });
}

function renderShell() {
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
  renderActivePage();
}

async function bootstrap() {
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

    const ok = await loadAllData(uid);
    if (!ok) {
      renderAuthPage(appRoot, bootstrap);
      return;
    }

    notificationService.init(uid);
    renderShell();
  } catch (err) {
    console.error(err);
    showToast('Lỗi khởi động ứng dụng: ' + err.message, 'error');
    renderAuthPage(appRoot, bootstrap);
  }
}

bootstrap();