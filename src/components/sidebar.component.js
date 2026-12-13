/**
- Thanh điều hướng Sidebar (hỗ trợ Desktop & Mobile Drawer).
 */
import { APP_CONFIG } from '../config/app.config.js';
import { escapeHtml, getInitials } from '../utils/format.util.js';

export function renderSidebar(currentUser, activePage) {
  const isAdmin = currentUser.admin === 1;

  const menuItems = [
    { id: 'dashboard', label: 'Trang chủ', icon: 'fa-chart-pie' },
    { id: 'tasks', label: 'Công việc', icon: 'fa-list-check' },
    { id: 'events', label: 'Nhiệm vụ / Sự kiện', icon: 'fa-calendar-days' },
    { id: 'leaves', label: 'Nghỉ phép', icon: 'fa-plane-departure' },
    { id: 'violations', label: 'Lỗi vi phạm', icon: 'fa-triangle-exclamation' },
    { id: 'profile', label: 'Thông tin cá nhân', icon: 'fa-id-card' },
  ];

  if (isAdmin) {
    menuItems.push({ id: 'users', label: 'Quản lý Lực Lượng', icon: 'fa-users-gear' });
  }

  return `
    <!-- Mobile Overlay -->
    <div id="sidebar-overlay" class="fixed inset-0 bg-slate-900/50 z-30 hidden lg:hidden"></div>

    <aside id="app-sidebar" class="fixed lg:sticky top-0 left-0 z-40 h-screen w-[268px] bg-slate-900 text-slate-200 flex flex-col shrink-0 -translate-x-full lg:translate-x-0 transition-transform duration-200">
      <!-- Brand Logo -->
      <div class="px-5 py-5 border-b border-slate-800 flex items-center justify-between">
        <div class="flex items-center gap-3">
        <img
          src="./assets/image/icon.jpg"
          alt="Logo đơn vị"
          class="w-10 h-10 rounded-full object-cover shrink-0 border border-emerald-500/40 shadow-lg shadow-emerald-900/40"
        />
          <div>
            <h1 class="font-bold text-white text-base leading-tight">${escapeHtml(APP_CONFIG.APP_NAME)}</h1>
            <p class="text-[11px] text-slate-400">${escapeHtml(APP_CONFIG.UNIT_NAME)}</p>
          </div>
        </div>
        <button id="close-sidebar-btn" class="lg:hidden text-slate-400 hover:text-white p-1">
          <i class="fa-solid fa-xmark text-lg"></i>
        </button>
      </div>

      <!-- Navigation -->
      <nav class="flex-1 py-4 px-3 space-y-1 overflow-y-auto">
        ${menuItems
      .map(
        (item) => `
          <button
            type="button"
            data-nav="${item.id}"
            class="nav-item w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium text-slate-300 hover:bg-slate-800/80 hover:text-white transition ${activePage === item.id ? 'active' : ''
          }"
          >
            <i class="fa-solid ${item.icon} w-5 text-center"></i>
            <span>${item.label}</span>
          </button>
        `
      )
      .join('')}
      </nav>

      <!-- Mode Indicator -->
      <div class="px-4 pb-3">
        <div class="px-3 py-2 rounded-xl bg-slate-800/80 border border-slate-700/70 flex items-center gap-2 text-xs">
          <span class="w-2 h-2 rounded-full ${APP_CONFIG.USE_FIREBASE ? 'bg-emerald-400' : 'bg-amber-400'}"></span>
          <span class="text-slate-300 font-medium">${APP_CONFIG.USE_FIREBASE ? 'Firebase Cloud' : 'Chế độ Local Demo'}</span>
        </div>
      </div>

      <!-- User Footer -->
      <div class="p-4 border-t border-slate-800 bg-slate-950/40">
        <div class="flex items-center gap-3 mb-3">
          <div class="w-9 h-9 rounded-full bg-emerald-600/20 border border-emerald-500/40 text-emerald-400 font-bold text-xs flex items-center justify-center shrink-0">
            ${escapeHtml(getInitials(currentUser.profile.ho_ten || currentUser.email))}
          </div>
          <div class="min-w-0 flex-1">
            <p class="text-sm font-semibold text-white truncate">${escapeHtml(currentUser.profile.ho_ten || 'Chưa cập nhật')}</p>
            <p class="text-xs text-slate-400 truncate">${isAdmin ? 'Quản trị viên (Admin)' : escapeHtml(currentUser.profile.chuc_vu || 'Thành viên')}</p>
          </div>
        </div>
        <button
          id="logout-btn"
          type="button"
          class="w-full flex items-center justify-center gap-2 py-2 px-3 rounded-xl bg-slate-800 hover:bg-rose-600/90 text-slate-200 hover:text-white text-xs font-semibold transition"
        >
          <i class="fa-solid fa-right-from-bracket"></i>
          <span>Đăng xuất</span>
        </button>
      </div>
    </aside>
  `;
}