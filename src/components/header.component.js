/**
 * Thanh Header trên cùng.
 */
import { escapeHtml } from '../utils/format.util.js';

const PAGE_TITLES = {
  dashboard: { title: 'Tổng quan đơn vị', sub: 'Theo dõi nhanh quân số, công việc và lịch nhiệm vụ' },
  tasks: { title: 'Quản lý Công việc', sub: 'Giao việc, theo dõi tiến độ và xác nhận hoàn thành' },
  events: { title: 'Nhiệm vụ & Sự kiện', sub: 'Lịch công tác, hội họp và huấn luyện định kỳ' },
  leaves: { title: 'Quản lý Nghỉ phép', sub: 'Đăng ký, xét duyệt và quản lý trạng thái quân số' },
  violations: { title: 'Quản lý Lỗi vi phạm', sub: 'Ghi nhận kỷ luật và theo dõi khắc phục' },
  profile: { title: 'Thông tin cá nhân', sub: 'Cập nhật hồ sơ lý lịch và thông tin liên hệ' },
  users: { title: 'Quản lý Lực Lượng', sub: 'Danh sách quân số, phân quyền và hồ sơ chi tiết' },
};

export function renderHeader(currentUser, activePage) {
  const meta = PAGE_TITLES[activePage] || PAGE_TITLES.dashboard;
  const isAdmin = currentUser.admin === 1;

  return `
    <header class="sticky top-0 z-20 bg-white/85 backdrop-blur-md border-b border-slate-200 px-4 lg:px-8 py-4 flex items-center justify-between gap-4">
      <div class="flex items-center gap-3 min-w-0">
        <button id="open-sidebar-btn" type="button" class="lg:hidden w-10 h-10 rounded-xl border border-slate-200 flex items-center justify-center text-slate-700 hover:bg-slate-100">
          <i class="fa-solid fa-bars"></i>
        </button>
        <div class="min-w-0">
          <h2 class="text-lg lg:text-xl font-bold text-slate-900 truncate">${escapeHtml(meta.title)}</h2>
          <p class="text-xs text-slate-500 hidden sm:block truncate">${escapeHtml(meta.sub)}</p>
        </div>
      </div>

      <div class="flex items-center gap-2.5 shrink-0">
        <span class="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold ${isAdmin ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800'
    }">
          <i class="fa-solid ${isAdmin ? 'fa-crown' : 'fa-user-shield'}"></i>
          ${isAdmin ? 'ADMIN (1)' : 'USER (0)'}
        </span>
      </div>
    </header>
  `;
}
