/**
- Trang Tổng quan (Dashboard).
 */
import { escapeHtml, formatDateTime, renderWorkStatusBadge, renderLeaveFlagBadge } from '../utils/format.util.js';

function getVietnamTodayISO() {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());

  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return `${map.year}-${map.month}-${map.day}`;
}

function parseVNDateToISO(vnDateStr) {
  const match = String(vnDateStr || '')
    .trim()
    .match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!match) return null;

  const day = Number(match[1]);
  const month = Number(match[2]);
  const year = Number(match[3]);

  if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1) {
    return null;
  }

  const maxDay = new Date(year, month, 0).getDate();
  if (day > maxDay) return null;

  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function formatISOToVNDate(isoStr) {
  const m = String(isoStr || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return String(isoStr || '');
  return `${m[3]}/${m[2]}/${m[1]}`;
}

function getTaskAssignedISO(task) {
  if (task?.assigned_date) {
    const raw = String(task.assigned_date).trim();
    const isoMatch = raw.match(/^(\d{4}-\d{2}-\d{2})/);
    if (isoMatch) return isoMatch[1];

    const vnMatch = raw.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    if (vnMatch) return `${vnMatch[3]}-${vnMatch[2]}-${vnMatch[1]}`;
  }

  if (task?.created_at) {
    const d = new Date(task.created_at);
    if (!Number.isNaN(d.getTime())) {
      const parts = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Ho_Chi_Minh',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).formatToParts(d);
      const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
      return `${map.year}-${map.month}-${map.day}`;
    }
  }

  return '';
}

function bindVNDateInput(textInput, nativePickerInput, onChangeCallback) {
  if (!textInput) return;

  textInput.addEventListener('input', () => {
    const digits = textInput.value.replace(/\D/g, '').slice(0, 8);
    let formatted = digits;
    if (digits.length > 4) {
      formatted = `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
    } else if (digits.length > 2) {
      formatted = `${digits.slice(0, 2)}/${digits.slice(2)}`;
    }
    textInput.value = formatted;

    if (nativePickerInput) {
      const iso = parseVNDateToISO(formatted);
      nativePickerInput.value = iso || '';
    }
    onChangeCallback?.();
  });

  if (nativePickerInput) {
    nativePickerInput.addEventListener('change', () => {
      if (nativePickerInput.value) {
        textInput.value = formatISOToVNDate(nativePickerInput.value);
      } else {
        textInput.value = '';
      }
      onChangeCallback?.();
    });
  }
}

export function renderDashboardPage(container, state, navigate) {
  const { currentUser, users, tasks, events, leaves, violations } = state;
  const isAdmin = currentUser.admin === 1;
  const todayISO = getVietnamTodayISO();
  const todayVN = formatISOToVNDate(todayISO);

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
          ${upcomingEvents.length === 0
      ? '<p class="text-sm text-slate-400 py-8 text-center">Chưa có nhiệm vụ hoặc sự kiện nào.</p>'
      : `<div class="space-y-3">
                ${upcomingEvents
        .map(
          (ev) => `
                  <div class="p-3.5 rounded-xl bg-slate-50 border border-slate-100 flex items-start justify-between gap-3">
                    <div>
                      <span class="inline-block text-[11px] font-bold px-2 py-0.5 rounded-md mb-1 ${ev.type === 'Nhiệm vụ' ? 'bg-amber-100 text-amber-800' : 'bg-indigo-100 text-indigo-700'
            }">${escapeHtml(ev.type)}</span>
                      <p class="text-sm font-semibold text-slate-800">${escapeHtml(ev.title)}</p>
                      <p class="text-xs text-slate-500 mt-1"><i class="fa-regular fa-clock mr-1"></i>${formatDateTime(ev.start_time)}${ev.location ? ` • <i class="fa-solid fa-location-dot ml-1 mr-1"></i>${escapeHtml(ev.location)}` : ''
            }</p>
                    </div>
                  </div>
                `
        )
        .join('')}
              </div>`
    }
        </div>

        <!-- Tasks by Date (Default: Today) -->
        <div class="bg-white rounded-2xl border border-slate-200 p-5">
          <div class="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div class="flex items-center gap-2">
              <h4 class="font-bold text-slate-900">
                <i class="fa-solid fa-clipboard-list text-amber-500 mr-2"></i><span id="dashboard-tasks-title">Công việc hôm nay</span>
              </h4>
              <span id="dashboard-tasks-count" class="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">0</span>
            </div>
            <button data-go="tasks" class="text-xs font-semibold text-emerald-600 hover:underline shrink-0">Quản lý</button>
          </div>

          <!-- Thanh chọn / tìm kiếm công việc theo ngày tháng năm -->
          <div class="flex flex-wrap items-center gap-2 mb-4 p-2.5 rounded-xl bg-slate-50 border border-slate-200/80">
            <label for="dashboard-task-date" class="text-xs font-medium text-slate-500 whitespace-nowrap">
              <i class="fa-regular fa-calendar mr-1 text-emerald-600"></i>Ngày giao:
            </label>
            <div class="relative flex-1 min-w-[135px] max-w-[165px]">
              <input
                id="dashboard-task-date"
                type="text"
                inputmode="numeric"
                maxlength="10"
                value="${todayVN}"
                placeholder="dd/mm/yyyy"
                title="Nhập hoặc chọn ngày giao việc (dd/mm/yyyy)"
                class="w-full pl-3 pr-8 py-1.5 text-xs font-semibold text-slate-700 rounded-lg border border-slate-200 bg-white focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 outline-none"
              />
              <input id="dashboard-task-date-picker" type="date" value="${todayISO}" tabindex="-1" class="sr-only" />
              <button
                type="button"
                data-open-picker="dashboard-task-date-picker"
                title="Mở lịch chọn ngày"
                class="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-emerald-600 transition"
              >
                <i class="fa-regular fa-calendar-days text-xs"></i>
              </button>
            </div>
            <button
              type="button"
              id="dashboard-task-today-btn"
              class="hidden px-2.5 py-1.5 rounded-lg bg-emerald-100 hover:bg-emerald-200 text-emerald-800 text-xs font-semibold transition"
            >
              Hôm nay
            </button>
          </div>

          <div id="dashboard-tasks-list"></div>
        </div>
      </div>
    </div>
  `;

  const titleEl = document.getElementById('dashboard-tasks-title');
  const countEl = document.getElementById('dashboard-tasks-count');
  const dateInput = document.getElementById('dashboard-task-date');
  const datePickerInput = document.getElementById('dashboard-task-date-picker');
  const todayBtn = document.getElementById('dashboard-task-today-btn');
  const tasksListEl = document.getElementById('dashboard-tasks-list');

  function renderTasksByDate() {
    const rawDate = dateInput?.value?.trim() || '';
    const isoDate = parseVNDateToISO(rawDate);
    const isToday = isoDate === todayISO;

    todayBtn?.classList.toggle('hidden', isToday);

    let filteredTasks = [];
    if (!rawDate) {
      if (titleEl) titleEl.textContent = 'Tất cả công việc';
      filteredTasks = myTasks;
    } else if (isoDate) {
      if (titleEl) {
        titleEl.textContent = isToday ? 'Công việc hôm nay' : `Công việc ngày ${rawDate}`;
      }
      filteredTasks = myTasks.filter((t) => getTaskAssignedISO(t) === isoDate);
    } else {
      if (titleEl) titleEl.textContent = `Công việc ngày ${rawDate}`;
      filteredTasks = myTasks.filter((t) =>
        formatISOToVNDate(getTaskAssignedISO(t)).includes(rawDate)
      );
    }

    if (countEl) {
      countEl.textContent = `${filteredTasks.length}`;
    }

    if (filteredTasks.length === 0) {
      const emptyMsg = !rawDate
        ? 'Hiện chưa có công việc nào được giao.'
        : isToday
          ? `Hôm nay (${todayVN}) chưa có công việc nào được giao.`
          : `Không có công việc nào được giao vào ngày ${rawDate}.`;
      tasksListEl.innerHTML = `<p class="text-sm text-slate-400 py-8 text-center">${escapeHtml(emptyMsg)}</p>`;
      return;
    }

    tasksListEl.innerHTML = `
      <div class="space-y-3 max-h-[340px] overflow-y-auto pr-0.5">
        ${filteredTasks
        .map((t) => {
          const assignee = users.find((u) => u.uid === t.uid);
          const assignedISO = getTaskAssignedISO(t);
          const assignedDateLabel = assignedISO ? formatISOToVNDate(assignedISO) : todayVN;
          return `
              <div class="p-3.5 rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-between gap-3">
                <div class="min-w-0">
                  <p class="text-sm font-semibold text-slate-800 truncate">${escapeHtml(t.title)}</p>
                  <p class="text-xs text-slate-500 mt-0.5">
                    ${isAdmin ? `Giao cho: <strong>${escapeHtml(assignee?.profile.ho_ten || t.uid)}</strong> • ` : ''}
                    Ngày giao: <strong>${escapeHtml(assignedDateLabel)}</strong>${t.deadline ? ` • Hạn: ${formatDateTime(t.deadline)}` : ''}
                  </p>
                </div>
                <div class="shrink-0">${renderWorkStatusBadge(t.status)}</div>
              </div>
            `;
        })
        .join('')}
      </div>
    `;
  }

  renderTasksByDate();

  container.querySelectorAll('[data-open-picker]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const picker = document.getElementById(btn.dataset.openPicker);
      if (!picker) return;
      if (typeof picker.showPicker === 'function') {
        picker.showPicker();
      } else {
        picker.focus();
        picker.click();
      }
    });
  });

  bindVNDateInput(dateInput, datePickerInput, renderTasksByDate);

  todayBtn?.addEventListener('click', () => {
    if (dateInput) dateInput.value = todayVN;
    if (datePickerInput) datePickerInput.value = todayISO;
    renderTasksByDate();
  });

  container.querySelectorAll('[data-go]').forEach((btn) => {
    btn.addEventListener('click', () => navigate(btn.getAttribute('data-go')));
  });
}