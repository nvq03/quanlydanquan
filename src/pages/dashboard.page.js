/**
 * Trang Tổng quan (Dashboard).
 */
import { escapeHtml, formatDateTime, renderWorkStatusBadge, renderLeaveFlagBadge } from '../utils/format.util.js';

export function renderDashboardPage(container, state, navigate) {
  const { currentUser, users, tasks, events, leaves, violations } = state;
  const isAdmin = currentUser.admin === 1;

  const myTasks = isAdmin ? tasks : tasks.filter((t) => t.uid === currentUser.uid);
  const inProgressTasks = myTasks.filter((t) => t.status === 'đang xử lý');
  const pendingLeaves = isAdmin
    ? leaves.filter((l) => l.status === 'pending')
    : leaves.filter((l) => l.uid === currentUser.uid && l.status === 'pending');
  const myViolations = isAdmin ? violations : violations.filter((v) => v.uid === currentUser.uid);
  const upcomingEvents = events.slice(0, 4);

  const cards = [
    {
      label: isAdmin ? 'Tổng quân số' : 'Trạng thái công tác',
      value: isAdmin ? `${users.length} người` : currentUser.nghi_phep === 1 ? 'Nghỉ phép' : 'Đang trực',
      sub: isAdmin ? `${users.filter((u) => u.nghi_phep === 1).length} đang nghỉ phép` : `Mã: ${currentUser.nghi_phep}`,
      icon: 'fa-users',
      color: 'from-emerald-500 to-teal-600',
      nav: isAdmin ? 'users' : 'profile',
    },
    {
      label: isAdmin ? 'Công việc đang xử lý' : 'Việc cần làm của tôi',
      value: `${inProgressTasks.length} việc`,
      sub: `Tổng cộng ${myTasks.length} công việc`,
      icon: 'fa-list-check',
      color: 'from-amber-500 to-orange-500',
      nav: 'tasks',
    },
    {
      label: 'Đơn nghỉ phép chờ duyệt',
      value: `${pendingLeaves.length} đơn`,
      sub: isAdmin ? 'Cần chỉ huy xét duyệt' : 'Đơn của bạn đang chờ',
      icon: 'fa-plane-departure',
      color: 'from-sky-500 to-blue-600',
      nav: 'leaves',
    },
    {
      label: isAdmin ? 'Lỗi vi phạm đã ghi' : 'Lỗi vi phạm cá nhân',
      value: `${myViolations.length} lượt`,
      sub: 'Theo dõi kỷ luật đơn vị',
      icon: 'fa-triangle-exclamation',
      color: 'from-rose-500 to-red-600',
      nav: 'violations',
    },
  ];

  container.innerHTML = `
    <div class="space-y-6 animate-fade-in">
      <!-- Welcome Banner -->
      <div class="rounded-2xl bg-gradient-to-r from-slate-900 via-emerald-900 to-teal-800 text-white p-6 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-sm">
        <div>
          <p class="text-xs font-semibold uppercase tracking-wider text-emerald-300">Xin chào, ${escapeHtml(currentUser.profile.chuc_vu || 'Thành viên')}</p>
          <h3 class="text-2xl font-bold mt-1">${escapeHtml(currentUser.profile.ho_ten || currentUser.email)}</h3>
          <div class="flex flex-wrap items-center gap-2 mt-3">
            ${renderLeaveFlagBadge(currentUser.nghi_phep)}
            ${renderWorkStatusBadge(currentUser.cong_viec)}
          </div>
        </div>
        <div class="flex flex-wrap gap-2">
          <button data-go="tasks" class="px-4 py-2.5 rounded-xl bg-white text-slate-900 font-semibold text-xs hover:bg-emerald-50 transition">
            <i class="fa-solid fa-list-check mr-1.5 text-emerald-600"></i>${isAdmin ? 'Giao công việc' : 'Xem việc của tôi'}
          </button>
          <button data-go="events" class="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white font-semibold text-xs border border-white/15 transition">
            <i class="fa-solid fa-calendar-days mr-1.5"></i>Lịch nhiệm vụ
          </button>
        </div>
      </div>

      <!-- KPI Cards -->
      <div class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        ${cards
          .map(
            (c) => `
          <button data-go="${c.nav}" class="text-left bg-white rounded-2xl p-5 border border-slate-200 hover:border-emerald-300 hover:shadow-md transition group">
            <div class="flex items-start justify-between">
              <div>
                <p class="text-xs font-medium text-slate-500">${c.label}</p>
                <p class="text-2xl font-extrabold text-slate-900 mt-1.5">${c.value}</p>
                <p class="text-xs text-slate-400 mt-1">${c.sub}</p>
              </div>
              <div class="w-11 h-11 rounded-xl bg-gradient-to-br ${c.color} text-white flex items-center justify-center shadow-sm group-hover:scale-105 transition">
                <i class="fa-solid ${c.icon}"></i>
              </div>
            </div>
          </button>
        `
          )
          .join('')}
      </div>

      <!-- Two Column Overview -->
      <div class="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <!-- Upcoming Events -->
        <div class="bg-white rounded-2xl border border-slate-200 p-5">
          <div class="flex items-center justify-between mb-4">
            <h4 class="font-bold text-slate-900"><i class="fa-solid fa-calendar-check text-emerald-600 mr-2"></i>Nhiệm vụ & Sự kiện sắp tới</h4>
            <button data-go="events" class="text-xs font-semibold text-emerald-600 hover:underline">Xem tất cả</button>
          </div>
          ${
            upcomingEvents.length === 0
              ? '<p class="text-sm text-slate-400 py-8 text-center">Chưa có nhiệm vụ hoặc sự kiện nào.</p>'
              : `<div class="space-y-3">
                ${upcomingEvents
                  .map(
                    (ev) => `
                  <div class="p-3.5 rounded-xl bg-slate-50 border border-slate-100 flex items-start justify-between gap-3">
                    <div>
                      <span class="inline-block text-[11px] font-bold px-2 py-0.5 rounded-md mb-1 ${
                        ev.type === 'Nhiệm vụ' ? 'bg-amber-100 text-amber-800' : 'bg-indigo-100 text-indigo-700'
                      }">${escapeHtml(ev.type)}</span>
                      <p class="text-sm font-semibold text-slate-800">${escapeHtml(ev.title)}</p>
                      <p class="text-xs text-slate-500 mt-1"><i class="fa-regular fa-clock mr-1"></i>${formatDateTime(ev.start_time)}${
                        ev.location ? ` • <i class="fa-solid fa-location-dot ml-1 mr-1"></i>${escapeHtml(ev.location)}` : ''
                      }</p>
                    </div>
                  </div>
                `
                  )
                  .join('')}
              </div>`
          }
        </div>

        <!-- Recent Tasks -->
        <div class="bg-white rounded-2xl border border-slate-200 p-5">
          <div class="flex items-center justify-between mb-4">
            <h4 class="font-bold text-slate-900"><i class="fa-solid fa-clipboard-list text-amber-500 mr-2"></i>Công việc gần đây</h4>
            <button data-go="tasks" class="text-xs font-semibold text-emerald-600 hover:underline">Quản lý</button>
          </div>
          ${
            myTasks.length === 0
              ? '<p class="text-sm text-slate-400 py-8 text-center">Hiện chưa có công việc nào được giao.</p>'
              : `<div class="space-y-3">
                ${myTasks
                  .slice(0, 4)
                  .map((t) => {
                    const assignee = users.find((u) => u.uid === t.uid);
                    return `
                    <div class="p-3.5 rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-between gap-3">
                      <div class="min-w-0">
                        <p class="text-sm font-semibold text-slate-800 truncate">${escapeHtml(t.title)}</p>
                        <p class="text-xs text-slate-500 mt-0.5">
                          ${isAdmin ? `Giao cho: <strong>${escapeHtml(assignee?.profile.ho_ten || t.uid)}</strong> • ` : ''}
                          Hạn: ${formatDateTime(t.deadline)}
                        </p>
                      </div>
                      <div class="shrink-0">${renderWorkStatusBadge(t.status)}</div>
                    </div>
                  `;
                  })
                  .join('')}
              </div>`
          }
        </div>
      </div>
    </div>
  `;

  container.querySelectorAll('[data-go]').forEach((btn) => {
    btn.addEventListener('click', () => navigate(btn.getAttribute('data-go')));
  });
}
