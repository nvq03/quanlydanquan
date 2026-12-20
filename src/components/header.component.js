/**
- Thanh tiêu đề Header + Nút bật/tắt thông báo đẩy bên cạnh nhãn quyền hạn.
 */
import { escapeHtml } from '../utils/format.util.js';
import { notificationService } from '../services/notification.service.js';

const PAGE_TITLES = {
  dashboard: {
    title: 'Tổng quan đơn vị',
    subtitle: 'Theo dõi nhanh quân số, công việc và lịch nhiệm vụ',
  },
  tasks: {
    title: 'Quản lý Công việc',
    subtitle: 'Giao việc, theo dõi tiến độ và xác nhận hoàn thành',
  },
  events: {
    title: 'Nhiệm vụ & Sự kiện',
    subtitle: 'Lịch công tác, hội họp và huấn luyện định kỳ',
  },
  leaves: {
    title: 'Quản lý Nghỉ phép / Đăng ký ra ngoài',
    subtitle: 'Đăng ký và phê duyệt thời gian nghỉ phép hoặc ra ngoài',
  },
  violations: {
    title: 'Quản lý Lỗi vi phạm',
    subtitle: 'Ghi nhận kỷ luật và theo dõi khắc phục',
  },
  profile: {
    title: 'Thông tin cá nhân',
    subtitle: 'Cập nhật hồ sơ lý lịch và thông tin liên hệ',
  },
  users: {
    title: 'Quản lý Lực Lượng',
    subtitle: 'Danh sách quân số, duyệt tài khoản và phân quyền hệ thống',
  },
};

export function renderPushToggleButtonHtml(isOn) {
  if (isOn) {
    return `
      <button
        id="push-toggle-btn"
        type="button"
        title="Đang bật thông báo đẩy trên thiết bị (Nhấn để tắt)"
        class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 transition whitespace-nowrap"
      >
        <span class="relative flex h-2 w-2">
          <span class="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
          <span class="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
        </span>
        <i class="fa-solid fa-bell"></i>
        <span class="hidden sm:inline">Thông báo: Bật</span>
      </button>
    `;
  }

  return `
    <button
      id="push-toggle-btn"
      type="button"
      title="Nhấn để bật nhận thông báo trên điện thoại / trình duyệt"
      class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold bg-slate-100 hover:bg-amber-50 text-slate-600 hover:text-amber-700 border border-slate-200 hover:border-amber-200 transition whitespace-nowrap"
    >
      <i class="fa-regular fa-bell-slash"></i>
      <span class="hidden sm:inline">Bật thông báo</span>
    </button>
  `;
}

export function renderHeader(currentUser, activePage) {
  const info = PAGE_TITLES[activePage] || PAGE_TITLES.dashboard;
  const isAdmin = currentUser.admin === 1;
  const isPushOn = notificationService.isOptedIn();

  return `
    <header class="sticky top-0 z-20 bg-white/90 backdrop-blur border-b border-slate-200/80 px-4 lg:px-8 py-4">
      <div class="max-w-7xl mx-auto flex items-center justify-between gap-3">
        <div class="flex items-center gap-3 min-w-0">
          <button
            id="open-sidebar-btn"
            type="button"
            aria-label="Mở menu"
            class="lg:hidden w-10 h-10 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 flex items-center justify-center shrink-0"
          >
            <i class="fa-solid fa-bars"></i>
          </button>
          <div class="min-w-0">
            <h2 class="text-lg sm:text-xl font-extrabold text-slate-900 truncate">${escapeHtml(info.title)}</h2>
            <p class="text-xs text-slate-500 truncate hidden sm:block">${escapeHtml(info.subtitle)}</p>
          </div>
        </div>

        <div class="flex items-center gap-2 sm:gap-2.5 shrink-0">
          <div id="push-toggle-slot">
            ${renderPushToggleButtonHtml(isPushOn)}
          </div>

          ${isAdmin
      ? `<span class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-extrabold bg-amber-100 text-amber-800 border border-amber-200/80 whitespace-nowrap">
                  <i class="fa-solid fa-crown text-amber-600"></i>ADMIN (1)
                </span>`
      : `<span class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold bg-slate-100 text-slate-700 border border-slate-200 whitespace-nowrap">
                  <i class="fa-solid fa-user text-slate-500"></i>USER (0)
                </span>`
    }
        </div>
      </div>
    </header>
  `;
}