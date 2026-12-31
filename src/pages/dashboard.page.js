/**
- Trang Tổng quan đơn vị (Dashboard)
- - Tổng quân số: tính cả đơn vị; Đang làm và Chờ giao nhiệm vụ chỉ tính "Chiến sĩ dân quân" và "Tiểu đội trưởng".
- - Việc chưa đến giờ bắt đầu không tính là "Đang làm" -> nhân sự vẫn ở "Đang chờ làm" đến khi chạm giờ bắt đầu.
- - Tổng công việc: 3 mục bấm ("Đang xử lý", "Chuẩn bị làm", "Đã hoàn thành") mở cửa sổ 3 tab, dữ liệu mới luôn lên đầu.
- - Tổng đơn nghỉ phép: 2 mục bấm ("Chưa duyệt", "Đã duyệt") mở cửa sổ 2 tab, dữ liệu mới luôn lên đầu.
- - Hỗ trợ cả User và Admin nhấn "Hoàn thành" trực tiếp tại mục "Công việc hôm nay" hoặc mở xem chi tiết hình ảnh.
 */
import { COLLECTIONS, WORK_STATUS } from '../models/schema.js';
import { dbAdapter } from '../services/storage.adapter.js';
import {
  getTaskAssigneeUids,
  hasTaskStarted,
  isTaskUpcoming,
  parseTaskStartTimestamp,
} from '../services/task.service.js';
import { notificationService } from '../services/notification.service.js';
import { openModal } from '../components/modal.component.js';
import {
  escapeHtml,
  formatDateTime,
  getInitials,
  renderLeaveFlagBadge,
  renderLeaveRequestBadge,
  renderWorkStatusBadge,
} from '../utils/format.util.js';
import { showToast } from '../utils/toast.util.js';
import {
  formatISOToVNDate,
  mountVNDateTimeControls,
  parseVNDateToISO,
  renderVNDateField,
} from '../utils/vn-datetime.util.js';

const ASSIGNABLE_ROLES = new Set([
  'chiến sĩ dân quân',
  'tiểu đội trưởng',
]);

const REQUEST_TYPE_LEAVE = 'Nghỉ phép';
const REQUEST_TYPE_OUT = 'Đăng ký ra ngoài';

let nextStartRefreshTimer = null;

function clearDashboardAutoRefresh() {
  if (nextStartRefreshTimer) {
    clearTimeout(nextStartRefreshTimer);
    nextStartRefreshTimer = null;
  }
}

function normalizeRoleText(str) {
  return String(str || '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

function isAssignableRole(user) {
  const rawRole = user?.profile?.chuc_vu || user?.chuc_vu || '';
  return ASSIGNABLE_ROLES.has(normalizeRoleText(rawRole));
}

function normalizeRequestType(rawType) {
  const str = String(rawType || '').trim().toLowerCase();
  if (str === 'ra_ngoai' || str === 'đăng ký ra ngoài' || str === 'ra ngoài') {
    return REQUEST_TYPE_OUT;
  }
  return REQUEST_TYPE_LEAVE;
}

function renderRequestTypeBadge(rawType) {
  const typeLabel = normalizeRequestType(rawType);
  if (typeLabel === REQUEST_TYPE_OUT) {
    return `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200/80 whitespace-nowrap"><i class="fa-solid fa-door-open text-[9px]"></i>${REQUEST_TYPE_OUT}</span>`;
  }
  return `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-sky-50 text-sky-700 border border-sky-200/80 whitespace-nowrap"><i class="fa-solid fa-plane-departure text-[9px]"></i>${REQUEST_TYPE_LEAVE}</span>`;
}

function getTodayVNInfo() {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(new Date());

  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  const hour = map.hour === '24' ? '00' : map.hour;
  const isoDate = `${map.year}-${map.month}-${map.day}`;
  return {
    isoDate,
    vnDate: `${map.day}/${map.month}/${map.year}`,
    isoDateTime: `${isoDate}T${hour}:${map.minute}`,
  };
}

function getTaskImages(task) {
  if (!Array.isArray(task?.images)) return [];
  return task.images.filter((src) => typeof src === 'string' && src.trim().length > 0);
}

function formatAssigneesSummary(assigneeUids, users) {
  if (!assigneeUids || assigneeUids.length === 0) return 'Chưa phân công';
  const names = assigneeUids.map((uid) => {
    const u = users.find((x) => x.uid === uid);
    return u?.profile?.ho_ten || u?.email || uid;
  });

  if (users.length > 1 && names.length >= users.length) {
    return `Tất cả lực lượng (${names.length} đồng chí)`;
  }

  return names.join(', ');
}

function formatStartDateTime(rawVal) {
  const str = String(rawVal || '').trim();
  if (!str) return '';
  if (str.includes('T')) return formatDateTime(str);
  return formatISOToVNDate(str);
}

function getTaskTimestamp(rawVal) {
  const str = String(rawVal || '').trim();
  if (!str) return 0;
  const parsed = parseTaskStartTimestamp(str);
  if (parsed !== null) return parsed;
  const ms = Date.parse(str);
  return Number.isNaN(ms) ? 0 : ms;
}

function sortTasksNewestFirst(list, useCompletedTime = false) {
  return [...list].sort((a, b) => {
    const bTime = useCompletedTime
      ? getTaskTimestamp(b.completed_at || b.updated_at || b.created_at || b.assigned_date)
      : getTaskTimestamp(b.created_at || b.assigned_date || b.updated_at);
    const aTime = useCompletedTime
      ? getTaskTimestamp(a.completed_at || a.updated_at || a.created_at || a.assigned_date)
      : getTaskTimestamp(a.created_at || a.assigned_date || a.updated_at);
    if (bTime !== aTime) return bTime - aTime;

    const bStart = parseTaskStartTimestamp(b.assigned_date) ?? 0;
    const aStart = parseTaskStartTimestamp(a.assigned_date) ?? 0;
    if (bStart !== aStart) return bStart - aStart;

    return String(b.id || '').localeCompare(String(a.id || ''));
  });
}

function getLeaveSortTimestamp(item, preferReviewed = false) {
  const candidates = preferReviewed
    ? [item?.reviewed_at, item?.updated_at, item?.created_at]
    : [item?.created_at, item?.updated_at];
  for (const raw of candidates) {
    const ts = getTaskTimestamp(raw);
    if (ts > 0) return ts;
  }
  const fromCombined = item?.from_date
    ? `${item.from_date}${item.from_time ? `T${item.from_time}` : ''}`
    : '';
  return getTaskTimestamp(fromCombined);
}

function sortLeavesNewestFirst(list, preferReviewed = false) {
  return [...list].sort((a, b) => {
    const bTime = getLeaveSortTimestamp(b, preferReviewed);
    const aTime = getLeaveSortTimestamp(a, preferReviewed);
    if (bTime !== aTime) return bTime - aTime;
    return String(b.id || '').localeCompare(String(a.id || ''));
  });
}

function renderTaskStatusBadge(task, nowMs = Date.now()) {
  if (task?.status === WORK_STATUS.DONE) {
    return renderWorkStatusBadge(WORK_STATUS.DONE);
  }
  if (isTaskUpcoming(task, nowMs)) {
    return `
      <span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-sky-50 text-sky-700 border border-sky-200/80 whitespace-nowrap">
        <i class="fa-regular fa-clock text-[10px]"></i>Chưa đến giờ
      </span>
    `;
  }
  return renderWorkStatusBadge(WORK_STATUS.IN_PROGRESS);
}

function getEffectiveUserWorkStatus(uid, tasksList, nowMs = Date.now()) {
  const userTasks = (tasksList || []).filter((t) => getTaskAssigneeUids(t).includes(uid));
  if (userTasks.some((t) => hasTaskStarted(t, nowMs))) {
    return WORK_STATUS.IN_PROGRESS;
  }
  if (userTasks.some((t) => t.status === WORK_STATUS.DONE)) {
    return WORK_STATUS.DONE;
  }
  return WORK_STATUS.NONE;
}

function renderMiniUserAvatar(user) {
  const p = user?.profile || {};
  const avatarSrc = p.avatar || user?.avatar || '';
  const displayName = p.ho_ten || user?.email || '';
  const initials = escapeHtml(getInitials(displayName));

  if (avatarSrc) {
    return `
      <div class="w-9 h-9 rounded-full overflow-hidden border border-emerald-200 bg-emerald-50 flex items-center justify-center shrink-0">
        <img
          src="${escapeHtml(avatarSrc)}"
          alt="${escapeHtml(displayName)}"
          class="w-full h-full object-cover"
          onerror="this.style.display='none'; this.nextElementSibling.style.display='flex';"
        />
        <span style="display:none" class="w-full h-full items-center justify-center bg-emerald-100 text-emerald-700 font-bold text-xs">
          ${initials}
        </span>
      </div>
    `;
  }

  return `
    <div class="w-9 h-9 rounded-full bg-emerald-100 text-emerald-700 font-bold text-xs flex items-center justify-center shrink-0">
      ${initials}
    </div>
  `;
}

async function syncUserWorkStatusByUid(uid, state) {
  if (!uid) return;
  const allTasks = await dbAdapter.getAll(COLLECTIONS.TASKS);
  const userTasks = allTasks.filter((t) => getTaskAssigneeUids(t).includes(uid));
  const nowMs = Date.now();

  let nextWorkStatus = WORK_STATUS.NONE;
  if (userTasks.some((t) => hasTaskStarted(t, nowMs))) {
    nextWorkStatus = WORK_STATUS.IN_PROGRESS;
  } else if (userTasks.some((t) => t.status === WORK_STATUS.DONE)) {
    nextWorkStatus = WORK_STATUS.DONE;
  }

  await dbAdapter.updateById(COLLECTIONS.USERS, uid, { cong_viec: nextWorkStatus }, 'uid');

  if (state?.currentUser?.uid === uid) {
    state.currentUser.cong_viec = nextWorkStatus;
  }
  const targetUser = (state?.users || []).find((u) => u.uid === uid);
  if (targetUser) {
    targetUser.cong_viec = nextWorkStatus;
  }
}

async function markTaskCompleted(task, state) {
  const currentUser = state.currentUser;
  const assigneeUids = getTaskAssigneeUids(task);
  const docId = task._docId || task.id;
  const completedAt = new Date().toISOString();

  if (task.start_notification_id) {
    await notificationService.cancelScheduledNotification(task.start_notification_id);
  }

  await dbAdapter.updateById(
    COLLECTIONS.TASKS,
    docId,
    {
      status: WORK_STATUS.DONE,
      start_notification_id: '',
      completed_by: currentUser.uid,
      completed_at: completedAt,
      updated_at: completedAt,
    },
    'id'
  );

  task.status = WORK_STATUS.DONE;
  task.start_notification_id = '';
  task.completed_by = currentUser.uid;
  task.completed_at = completedAt;
  task.updated_at = completedAt;

  const isAdmin = Number(currentUser?.admin) === 1;
  const uidsToSync = isAdmin
    ? assigneeUids
    : assigneeUids.filter((uid) => uid === currentUser.uid);

  await Promise.all(
    uidsToSync.map((uid) => syncUserWorkStatusByUid(uid, state).catch(() => { }))
  );
}

async function reopenTaskForRedo(task, state) {
  const currentUser = state.currentUser;
  const assigneeUids = getTaskAssigneeUids(task);
  const docId = task._docId || task.id;
  const isAdmin = Number(currentUser?.admin) === 1;
  const users = state?.users || [];
  const assignerName =
    task.assigned_by_name ||
    users.find((u) => u.uid === task.assigned_by)?.profile?.ho_ten ||
    users.find((u) => u.uid === task.assigned_by)?.email ||
    currentUser.profile?.ho_ten ||
    currentUser.email;

  if (task.start_notification_id) {
    await notificationService.cancelScheduledNotification(task.start_notification_id);
  }

  let nextStartNotificationId = '';
  if (isAdmin && task.assigned_date) {
    const startPush = await notificationService.notifyTaskStartScheduled({
      recipientUids: assigneeUids,
      taskTitle: task.title || '',
      assignerName,
      startTime: task.assigned_date,
    });
    nextStartNotificationId = startPush?.notificationId || '';
  }

  const updatedAt = new Date().toISOString();

  await dbAdapter.updateById(
    COLLECTIONS.TASKS,
    docId,
    {
      status: WORK_STATUS.IN_PROGRESS,
      start_notification_id: nextStartNotificationId,
      completed_at: null,
      updated_at: updatedAt,
    },
    'id'
  );

  task.status = WORK_STATUS.IN_PROGRESS;
  task.start_notification_id = nextStartNotificationId;
  task.completed_at = null;
  task.updated_at = updatedAt;

  const uidsToSync = isAdmin
    ? assigneeUids
    : assigneeUids.filter((uid) => uid === currentUser.uid);

  await Promise.all(
    uidsToSync.map((uid) => syncUserWorkStatusByUid(uid, state).catch(() => { }))
  );

  if (isAdmin) {
    await notificationService.notifyTaskRedo({
      recipientUids: assigneeUids,
      taskTitle: task.title || '',
      reviewerName: currentUser.profile?.ho_ten || currentUser.email,
    });
  }
}

function openImageLightbox(images, startIndex = 0) {
  if (!Array.isArray(images) || images.length === 0) return;
  let currentIndex = Math.max(0, Math.min(startIndex, images.length - 1));

  const overlay = document.createElement('div');
  overlay.className =
    'fixed inset-0 z-[130] bg-slate-950/90 backdrop-blur-sm flex flex-col items-center justify-center p-4 select-none';

  const renderViewer = () => {
    overlay.innerHTML = `
      <div class="w-full max-w-5xl flex items-center justify-between text-white mb-3 px-1">
        <span class="text-xs font-semibold bg-white/10 px-3 py-1.5 rounded-full">
          Ảnh ${currentIndex + 1} / ${images.length}
        </span>
        <button
          type="button"
          data-lightbox-close
          class="w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center transition"
          title="Đóng xem ảnh"
        >
          <i class="fa-solid fa-xmark text-base"></i>
        </button>
      </div>

      <div class="relative flex-1 w-full max-w-5xl flex items-center justify-center min-h-0">
        ${images.length > 1
        ? `
          <button
            type="button"
            data-lightbox-prev
            class="absolute left-2 sm:left-4 z-10 w-10 h-10 rounded-full bg-white/15 hover:bg-white/30 text-white flex items-center justify-center transition"
            title="Ảnh trước"
          >
            <i class="fa-solid fa-chevron-left"></i>
          </button>
        `
        : ''
      }

        <img
          src="${escapeHtml(images[currentIndex])}"
          alt="Ảnh chi tiết công việc ${currentIndex + 1}"
          class="max-h-[82vh] max-w-full object-contain rounded-xl shadow-2xl"
        />

        ${images.length > 1
        ? `
          <button
            type="button"
            data-lightbox-next
            class="absolute right-2 sm:right-4 z-10 w-10 h-10 rounded-full bg-white/15 hover:bg-white/30 text-white flex items-center justify-center transition"
            title="Ảnh tiếp theo"
          >
            <i class="fa-solid fa-chevron-right"></i>
          </button>
        `
        : ''
      }
      </div>
    `;
  };

  const cleanup = () => {
    document.removeEventListener('keydown', onKeyDown);
    overlay.remove();
  };

  const onKeyDown = (e) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      cleanup();
    } else if (e.key === 'ArrowLeft' && images.length > 1) {
      currentIndex = (currentIndex - 1 + images.length) % images.length;
      renderViewer();
    } else if (e.key === 'ArrowRight' && images.length > 1) {
      currentIndex = (currentIndex + 1) % images.length;
      renderViewer();
    }
  };

  overlay.addEventListener('click', (e) => {
    e.stopPropagation();
    if (e.target === overlay || e.target.closest('[data-lightbox-close]')) {
      cleanup();
      return;
    }
    if (e.target.closest('[data-lightbox-prev]')) {
      currentIndex = (currentIndex - 1 + images.length) % images.length;
      renderViewer();
      return;
    }
    if (e.target.closest('[data-lightbox-next]')) {
      currentIndex = (currentIndex + 1) % images.length;
      renderViewer();
    }
  });

  document.addEventListener('keydown', onKeyDown);
  renderViewer();
  document.body.appendChild(overlay);
}

export function renderDashboardPage(container, state, navigate) {
  clearDashboardAutoRefresh();

  const { currentUser, users = [], tasks = [], events = [], leaves = [], violations = [] } = state;
  const isAdmin = Number(currentUser.admin) === 1;
  const todayVN = getTodayVNInfo();
  const nowMs = Date.now();

  const visibleTasks = isAdmin
    ? tasks
    : tasks.filter((t) => getTaskAssigneeUids(t).includes(currentUser.uid));

  // Tổng quân số tính tất cả thành viên; chỉ chức vụ "Chiến sĩ dân quân" và "Tiểu đội trưởng" mới tính vào Đang làm & Chờ giao nhiệm vụ
  // Chỉ những công việc ĐÃ ĐẾN GIỜ BẮT ĐẦU mới tính nhân sự vào "Đang làm"
  const assignableUsers = users.filter((u) => isAssignableRole(u));
  const assignableUidSet = new Set(assignableUsers.map((u) => u.uid));
  const workingTasksByUid = new Map();
  const upcomingTasksByUid = new Map();

  tasks.forEach((t) => {
    if (t.status === WORK_STATUS.DONE) return;
    const started = hasTaskStarted(t, nowMs);
    getTaskAssigneeUids(t).forEach((uid) => {
      if (!assignableUidSet.has(uid)) return;
      const targetMap = started ? workingTasksByUid : upcomingTasksByUid;
      if (!targetMap.has(uid)) {
        targetMap.set(uid, []);
      }
      targetMap.get(uid).push(t);
    });
  });

  const workingUsers = assignableUsers.filter((u) => workingTasksByUid.has(u.uid));
  const onLeaveUsers = users.filter((u) => Number(u.nghi_phep) === 1);
  const waitingUsers = assignableUsers.filter(
    (u) => Number(u.nghi_phep) !== 1 && !workingTasksByUid.has(u.uid)
  );

  const workingCount = workingUsers.length;
  const onLeaveCount = onLeaveUsers.length;
  const waitingCount = waitingUsers.length;

  // Tách công việc thành 3 nhóm riêng biệt, tất cả đều xếp dữ liệu mới lên đầu:
  // - Đang xử lý: chưa xong VÀ đã đến giờ bắt đầu
  // - Chuẩn bị làm: chưa thực hiện (chưa đến giờ bắt đầu)
  // - Đã hoàn thành: đã hoàn thành (mới hoàn thành xếp trước)
  const inProgressTasks = sortTasksNewestFirst(
    visibleTasks.filter((t) => hasTaskStarted(t, nowMs)),
    false
  );
  const upcomingTasks = sortTasksNewestFirst(
    visibleTasks.filter((t) => isTaskUpcoming(t, nowMs)),
    false
  );
  const doneTasks = sortTasksNewestFirst(
    visibleTasks.filter((t) => t.status === WORK_STATUS.DONE),
    true
  );

  const currentEffectiveWorkStatus = getEffectiveUserWorkStatus(currentUser.uid, tasks, nowMs);

  // Tách đơn nghỉ phép / ra ngoài thành 2 nhóm (Chưa duyệt / Đã duyệt), dữ liệu mới xếp trước
  const visibleLeaves = isAdmin ? leaves : leaves.filter((l) => l.uid === currentUser.uid);
  const pendingLeaves = sortLeavesNewestFirst(
    visibleLeaves.filter((l) => !l.status || l.status === 'pending'),
    false
  );
  const approvedLeaves = sortLeavesNewestFirst(
    visibleLeaves.filter((l) => l.status === 'approved'),
    true
  );

  const visibleViolationsCount = (
    isAdmin ? violations : violations.filter((v) => v.uid === currentUser.uid)
  ).length;

  const upcomingEvents = [...events]
    .filter((ev) => !ev.start_time || String(ev.start_time) >= todayVN.isoDate)
    .sort((a, b) => String(a.start_time || '').localeCompare(String(b.start_time || '')))
    .slice(0, 4);

  const displayEvents = upcomingEvents.length > 0 ? upcomingEvents : events.slice(0, 4);

  container.innerHTML = `
    <div class="space-y-6 animate-fade-in">
      <!-- Banner chào mừng -->
      <div class="rounded-2xl bg-gradient-to-r from-emerald-900 via-emerald-800 to-teal-800 text-white p-5 sm:p-7 shadow-md">
        <div class="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div class="space-y-1.5">
            <p class="text-[11px] sm:text-xs font-bold uppercase tracking-wider text-emerald-200/90">
              XIN CHÀO, ${escapeHtml(currentUser.profile?.chuc_vu || (isAdmin ? 'CHỈ HUY ĐƠN VỊ' : 'CHIẾN SĨ DÂN QUÂN'))}
            </p>
            <h3 class="text-xl sm:text-2xl font-extrabold tracking-tight">
              ${escapeHtml(currentUser.profile?.ho_ten || currentUser.email)}
            </h3>
            <div class="flex flex-wrap items-center gap-2 pt-1.5">
              ${renderLeaveFlagBadge(currentUser.nghi_phep)}
              ${renderWorkStatusBadge(currentEffectiveWorkStatus)}
            </div>
          </div>

          <div class="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              data-dash-nav="tasks"
              class="px-4 py-2.5 rounded-xl bg-white hover:bg-emerald-50 text-emerald-950 text-xs sm:text-sm font-bold shadow-sm transition inline-flex items-center gap-2"
            >
              <i class="fa-solid fa-list-check text-emerald-700"></i>
              <span>${isAdmin ? 'Giao công việc' : 'Công việc của tôi'}</span>
            </button>
            <button
              type="button"
              data-dash-nav="events"
              class="px-4 py-2.5 rounded-xl bg-white/15 hover:bg-white/25 text-white border border-white/20 text-xs sm:text-sm font-semibold transition inline-flex items-center gap-2"
            >
              <i class="fa-solid fa-calendar-days"></i>
              <span>Lịch nhiệm vụ</span>
            </button>
          </div>
        </div>
      </div>

      <!-- 4 Thẻ thống kê tổng quan -->
      <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div class="bg-white rounded-2xl border border-slate-200 p-5 flex items-start justify-between gap-3">
          <div class="min-w-0 flex-1">
            <p class="text-xs font-medium text-slate-500">Tổng quân số</p>
            <p class="text-2xl font-extrabold text-slate-900 mt-1">${users.length} người</p>
            <div class="flex flex-wrap items-center gap-1.5 mt-2 text-[11px] font-semibold">
              <button
                type="button"
                data-open-manpower="working"
                title="Nhấn để xem danh sách nhân sự đang làm nhiệm vụ"
                class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 hover:bg-amber-100 text-amber-700 border border-amber-200/80 transition cursor-pointer whitespace-nowrap"
              >
                <span>Đang làm: ${workingCount}</span>
                <i class="fa-solid fa-chevron-right text-[9px] opacity-70"></i>
              </button>
              <button
                type="button"
                data-open-manpower="waiting"
                title="Nhấn để xem danh sách nhân sự đang chờ giao nhiệm vụ"
                class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200/80 transition cursor-pointer whitespace-nowrap"
              >
                <span>Đang chờ làm: ${waitingCount}</span>
                <i class="fa-solid fa-chevron-right text-[9px] opacity-70"></i>
              </button>
              <button
                type="button"
                data-open-manpower="leave"
                title="Nhấn để xem danh sách nhân sự đang nghỉ phép"
                class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-sky-50 hover:bg-sky-100 text-sky-700 border border-sky-200/80 transition cursor-pointer whitespace-nowrap"
              >
                <span>Nghỉ phép: ${onLeaveCount}</span>
                <i class="fa-solid fa-chevron-right text-[9px] opacity-70"></i>
              </button>
            </div>
          </div>
          <span class="w-11 h-11 rounded-xl bg-emerald-500 text-white flex items-center justify-center text-base shrink-0 shadow-sm">
            <i class="fa-solid fa-users"></i>
          </span>
        </div>

        <div class="bg-white rounded-2xl border border-slate-200 p-5 flex items-start justify-between gap-3">
          <div class="min-w-0 flex-1">
            <p class="text-xs font-medium text-slate-500">Tổng công việc</p>
            <p class="text-2xl font-extrabold text-slate-900 mt-1">${visibleTasks.length} việc</p>
            <div class="flex flex-wrap items-center gap-1.5 mt-2 text-[11px] font-semibold">
              <button
                type="button"
                data-open-tasks="in_progress"
                title="Nhấn để xem danh sách công việc đang xử lý"
                class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 hover:bg-amber-100 text-amber-700 border border-amber-200/80 transition cursor-pointer whitespace-nowrap"
              >
                <span>Đang xử lý: ${inProgressTasks.length}</span>
                <i class="fa-solid fa-chevron-right text-[9px] opacity-70"></i>
              </button>
              <button
                type="button"
                data-open-tasks="upcoming"
                title="Nhấn để xem danh sách công việc chuẩn bị làm (chưa đến giờ bắt đầu)"
                class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-sky-50 hover:bg-sky-100 text-sky-700 border border-sky-200/80 transition cursor-pointer whitespace-nowrap"
              >
                <span>Chuẩn bị làm: ${upcomingTasks.length}</span>
                <i class="fa-solid fa-chevron-right text-[9px] opacity-70"></i>
              </button>
              <button
                type="button"
                data-open-tasks="done"
                title="Nhấn để xem danh sách công việc đã hoàn thành"
                class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200/80 transition cursor-pointer whitespace-nowrap"
              >
                <span>Đã hoàn thành: ${doneTasks.length}</span>
                <i class="fa-solid fa-chevron-right text-[9px] opacity-70"></i>
              </button>
            </div>
          </div>
          <span class="w-11 h-11 rounded-xl bg-amber-500 text-white flex items-center justify-center text-base shrink-0 shadow-sm">
            <i class="fa-solid fa-list-check"></i>
          </span>
        </div>

        <div class="bg-white rounded-2xl border border-slate-200 p-5 flex items-start justify-between gap-3">
          <div class="min-w-0 flex-1">
            <p class="text-xs font-medium text-slate-500">Tổng đơn nghỉ phép</p>
            <p class="text-2xl font-extrabold text-slate-900 mt-1">${visibleLeaves.length} đơn</p>
            <div class="flex flex-wrap items-center gap-1.5 mt-2 text-[11px] font-semibold">
              <button
                type="button"
                data-open-leaves="pending"
                title="Nhấn để xem danh sách đơn chưa duyệt"
                class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 hover:bg-amber-100 text-amber-700 border border-amber-200/80 transition cursor-pointer whitespace-nowrap"
              >
                <span>Chưa duyệt: ${pendingLeaves.length}</span>
                <i class="fa-solid fa-chevron-right text-[9px] opacity-70"></i>
              </button>
              <button
                type="button"
                data-open-leaves="approved"
                title="Nhấn để xem danh sách đơn đã được duyệt"
                class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200/80 transition cursor-pointer whitespace-nowrap"
              >
                <span>Đã duyệt: ${approvedLeaves.length}</span>
                <i class="fa-solid fa-chevron-right text-[9px] opacity-70"></i>
              </button>
            </div>
          </div>
          <span class="w-11 h-11 rounded-xl bg-sky-500 text-white flex items-center justify-center text-base shrink-0 shadow-sm">
            <i class="fa-solid fa-plane-departure"></i>
          </span>
        </div>

        <div class="bg-white rounded-2xl border border-slate-200 p-5 flex items-start justify-between gap-3">
          <div>
            <p class="text-xs font-medium text-slate-500">Lỗi vi phạm đã ghi</p>
            <p class="text-2xl font-extrabold text-slate-900 mt-1">${visibleViolationsCount} lượt</p>
            <p class="text-xs text-slate-400 mt-1.5">Theo dõi kỷ luật đơn vị</p>
          </div>
          <span class="w-11 h-11 rounded-xl bg-rose-500 text-white flex items-center justify-center text-base shrink-0 shadow-sm">
            <i class="fa-solid fa-triangle-exclamation"></i>
          </span>
        </div>
      </div>

      <!-- Khối 2 cột: Nhiệm vụ & Sự kiện sắp tới + Công việc hôm nay -->
      <div class="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <!-- Cột trái: Nhiệm vụ & Sự kiện sắp tới -->
        <div class="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 flex flex-col">
          <div class="flex items-center justify-between gap-2 mb-4">
            <h4 class="text-base font-bold text-slate-900 flex items-center gap-2">
              <i class="fa-solid fa-calendar-days text-emerald-600"></i>
              <span>Nhiệm vụ & Sự kiện sắp tới</span>
            </h4>
            <button
              type="button"
              data-dash-nav="events"
              class="text-xs font-bold text-emerald-700 hover:text-emerald-800 transition"
            >
              Xem tất cả
            </button>
          </div>

          ${displayEvents.length === 0
      ? '<div class="flex-1 flex items-center justify-center py-10 text-sm text-slate-400">Chưa có nhiệm vụ hay sự kiện sắp tới.</div>'
      : `<div class="space-y-3">
                  ${displayEvents
        .map(
          (ev) => `
                    <div
                      data-dash-nav="events"
                      class="p-4 rounded-xl border border-slate-200/90 hover:border-emerald-300 bg-slate-50/50 hover:bg-emerald-50/20 transition cursor-pointer space-y-1.5"
                    >
                      <span class="inline-block px-2.5 py-0.5 rounded-full text-[11px] font-bold ${ev.type === 'Nhiệm vụ'
              ? 'bg-amber-100 text-amber-800'
              : 'bg-indigo-100 text-indigo-700'
            }">
                        ${escapeHtml(ev.type || 'Sự kiện')}
                      </span>
                      <p class="font-bold text-sm text-slate-900">${escapeHtml(ev.title)}</p>
                      <p class="text-xs text-slate-500 flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span><i class="fa-regular fa-clock mr-1 text-slate-400"></i>${formatDateTime(ev.start_time)}</span>
                        ${ev.location
              ? `<span>• <i class="fa-solid fa-location-dot mr-1 text-rose-400"></i>${escapeHtml(ev.location)}</span>`
              : ''
            }
                      </p>
                    </div>
                  `
        )
        .join('')}
                </div>`
    }
        </div>

        <!-- Cột phải: Công việc hôm nay -->
        <div class="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 flex flex-col">
          <div class="flex items-center justify-between gap-2 mb-4">
            <div class="flex items-center gap-2">
              <h4 class="text-base font-bold text-slate-900 flex items-center gap-2">
                <i class="fa-solid fa-clipboard-list text-amber-500"></i>
                <span>Công việc hôm nay</span>
              </h4>
              <span
                id="dash-today-tasks-badge"
                class="px-2 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800"
              >0</span>
            </div>
            <button
              type="button"
              data-dash-nav="tasks"
              class="text-xs font-bold text-emerald-700 hover:text-emerald-800 transition"
            >
              Quản lý
            </button>
          </div>

          <!-- Bộ lọc Ngày bắt đầu công việc -->
          <div class="p-3 rounded-xl bg-slate-50/80 border border-slate-200/80 flex flex-wrap items-center gap-2.5 mb-4">
            <label for="dash-task-date" class="text-xs font-semibold text-slate-600 flex items-center gap-1.5 whitespace-nowrap">
              <i class="fa-regular fa-calendar-check text-emerald-600"></i>
              <span>Ngày bắt đầu:</span>
            </label>
            <div class="w-40">
              ${renderVNDateField({
      id: 'dash-task-date',
      defaultToToday: true,
    })}
            </div>
            <span class="text-[11px] text-slate-400 ml-auto hidden sm:inline">Nhấn vào việc để xem chi tiết</span>
          </div>

          <div id="dash-today-tasks-list" class="space-y-3"></div>
        </div>
      </div>
    </div>
  `;

  mountVNDateTimeControls(container);

  /**
- Modal hiển thị danh sách nhân sự Đang làm / Chờ giao nhiệm vụ / Nghỉ phép
   */
  function openManpowerModal(initialTab = 'working') {
    let activeTab = ['working', 'waiting', 'leave'].includes(initialTab) ? initialTab : 'working';

    const modal = openModal({
      title: `Phân bổ quân số đơn vị (${users.length} người)`,
      bodyHtml: `
        <div class="space-y-4">
          <div class="flex flex-wrap gap-2">
            <button
              type="button"
              data-manpower-tab="working"
              class="px-3.5 py-2 rounded-xl text-xs font-bold border transition"
            >
              <i class="fa-solid fa-person-digging mr-1.5"></i>Đang làm (${workingCount})
            </button>
            <button
              type="button"
              data-manpower-tab="waiting"
              class="px-3.5 py-2 rounded-xl text-xs font-bold border transition"
            >
              <i class="fa-solid fa-user-clock mr-1.5"></i>Chờ giao nhiệm vụ (${waitingCount})
            </button>
            <button
              type="button"
              data-manpower-tab="leave"
              class="px-3.5 py-2 rounded-xl text-xs font-bold border transition"
            >
              <i class="fa-solid fa-plane-departure mr-1.5"></i>Nghỉ phép (${onLeaveCount})
            </button>
          </div>

          <div id="manpower-modal-body"></div>

          <div class="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-200">
            <div>
              ${isAdmin
          ? `
                <button
                  type="button"
                  id="manpower-goto-tasks-btn"
                  class="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition"
                >
                  <i class="fa-solid fa-plus mr-1"></i>Giao công việc
                </button>
              `
          : ''
        }
            </div>
            <button
              type="button"
              id="manpower-close-btn"
              class="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition"
            >
              Đóng
            </button>
          </div>
        </div>
      `,
    });

    const bodyEl = document.getElementById('manpower-modal-body');
    const tabButtons = document.querySelectorAll('[data-manpower-tab]');

    function renderManpowerTab() {
      tabButtons.forEach((btn) => {
        const isCurrent = btn.dataset.manpowerTab === activeTab;
        if (btn.dataset.manpowerTab === 'working') {
          btn.className = isCurrent
            ? 'px-3.5 py-2 rounded-xl text-xs font-bold border bg-amber-500 text-white border-amber-500 shadow-sm transition'
            : 'px-3.5 py-2 rounded-xl text-xs font-bold border bg-amber-50/70 hover:bg-amber-100 text-amber-800 border-amber-200 transition';
        } else if (btn.dataset.manpowerTab === 'waiting') {
          btn.className = isCurrent
            ? 'px-3.5 py-2 rounded-xl text-xs font-bold border bg-emerald-600 text-white border-emerald-600 shadow-sm transition'
            : 'px-3.5 py-2 rounded-xl text-xs font-bold border bg-emerald-50/70 hover:bg-emerald-100 text-emerald-800 border-emerald-200 transition';
        } else {
          btn.className = isCurrent
            ? 'px-3.5 py-2 rounded-xl text-xs font-bold border bg-sky-600 text-white border-sky-600 shadow-sm transition'
            : 'px-3.5 py-2 rounded-xl text-xs font-bold border bg-sky-50/70 hover:bg-sky-100 text-sky-800 border-sky-200 transition';
        }
      });

      if (!bodyEl) return;

      let targetList = workingUsers;
      let emptyText = 'Hiện không có chiến sĩ dân quân hay tiểu đội trưởng nào đang thực hiện công việc.';
      if (activeTab === 'waiting') {
        targetList = waitingUsers;
        emptyText = 'Tất cả chiến sĩ dân quân và tiểu đội trưởng đang công tác đều đã được giao việc đến giờ làm.';
      } else if (activeTab === 'leave') {
        targetList = onLeaveUsers;
        emptyText = 'Hiện không có nhân sự nào đang nghỉ phép.';
      }

      if (targetList.length === 0) {
        bodyEl.innerHTML = `
          <div class="py-10 text-center text-sm text-slate-400 rounded-xl border border-dashed border-slate-200">
            ${emptyText}
          </div>
        `;
        return;
      }

      bodyEl.innerHTML = `
        <div class="max-h-[55vh] overflow-y-auto divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
          ${targetList
          .map((u, index) => {
            const p = u.profile || {};
            const fullName = p.ho_ten || u.email || u.uid;
            const roleText = p.chuc_vu || 'Chiến sĩ dân quân';
            const phoneText = p.sdt || '';
            const activeTasks = sortTasksNewestFirst(workingTasksByUid.get(u.uid) || [], false);
            const pendingTasks = sortTasksNewestFirst(upcomingTasksByUid.get(u.uid) || [], false);

            return `
                <div class="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 hover:bg-slate-50/70 transition">
                  <div class="flex items-center gap-3 min-w-0">
                    <span class="w-5 text-xs font-bold text-slate-400 text-center shrink-0">${index + 1}</span>
                    ${renderMiniUserAvatar(u)}
                    <div class="min-w-0">
                      <p class="font-bold text-sm text-slate-900 truncate">${escapeHtml(fullName)}</p>
                      <p class="text-xs text-slate-500 truncate">
                        ${escapeHtml(roleText)}${phoneText ? ` • ${escapeHtml(phoneText)}` : ''}
                      </p>
                    </div>
                  </div>

                  <div class="sm:text-right pl-8 sm:pl-0 shrink-0 max-w-full sm:max-w-[52%]">
                    ${activeTab === 'working'
                ? `<div class="flex flex-wrap sm:justify-end gap-1">
                            ${activeTasks
                  .map(
                    (t) => `
                                <span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200/80">
                                  <i class="fa-solid fa-spinner text-[10px] text-amber-600"></i>
                                  <span class="truncate max-w-[200px]">${escapeHtml(t.title)}</span>
                                </span>
                              `
                  )
                  .join('')}
                          </div>`
                : activeTab === 'waiting'
                  ? `<div class="flex flex-col sm:items-end gap-1">
                            <span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200/80 whitespace-nowrap">
                              <i class="fa-regular fa-circle-check"></i>Sẵn sàng nhận việc
                            </span>
                            ${pendingTasks
                    .map((t) => {
                      const startLabel = formatStartDateTime(t.assigned_date);
                      return `
                                  <span
                                    title="Công việc đã giao nhưng chưa đến giờ bắt đầu"
                                    class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-medium bg-sky-50 text-sky-700 border border-sky-200/80"
                                  >
                                    <i class="fa-regular fa-clock text-[9px] shrink-0"></i>
                                    <span class="truncate max-w-[210px]">Hẹn ${escapeHtml(startLabel)}: ${escapeHtml(t.title)}</span>
                                  </span>
                                `;
                    })
                    .join('')}
                          </div>`
                  : `<span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-sky-50 text-sky-700 border border-sky-200/80 whitespace-nowrap">
                            <i class="fa-solid fa-plane"></i>Đang nghỉ phép
                          </span>`
              }
                  </div>
                </div>
              `;
          })
          .join('')}
        </div>
      `;
    }

    renderManpowerTab();

    tabButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        activeTab = btn.dataset.manpowerTab;
        renderManpowerTab();
      });
    });

    document.getElementById('manpower-goto-tasks-btn')?.addEventListener('click', () => {
      modal.close();
      navigate('tasks');
    });

    document.getElementById('manpower-close-btn')?.addEventListener('click', () => {
      modal.close();
    });
  }

  /**
- Modal hiển thị danh sách công việc Đang xử lý / Chuẩn bị làm / Đã hoàn thành
   */
  function openTasksSummaryModal(initialTab = 'in_progress') {
    let activeTab = ['in_progress', 'upcoming', 'done'].includes(initialTab)
      ? initialTab
      : 'in_progress';

    const modal = openModal({
      title: `Tổng hợp công việc (${visibleTasks.length} việc)`,
      bodyHtml: `
        <div class="space-y-4">
          <div class="flex flex-wrap gap-2">
            <button
              type="button"
              data-tasks-modal-tab="in_progress"
              class="px-3.5 py-2 rounded-xl text-xs font-bold border transition"
            >
              <i class="fa-solid fa-spinner mr-1.5"></i>Đang xử lý (${inProgressTasks.length})
            </button>
            <button
              type="button"
              data-tasks-modal-tab="upcoming"
              class="px-3.5 py-2 rounded-xl text-xs font-bold border transition"
            >
              <i class="fa-regular fa-clock mr-1.5"></i>Chuẩn bị làm (${upcomingTasks.length})
            </button>
            <button
              type="button"
              data-tasks-modal-tab="done"
              class="px-3.5 py-2 rounded-xl text-xs font-bold border transition"
            >
              <i class="fa-solid fa-circle-check mr-1.5"></i>Đã hoàn thành (${doneTasks.length})
            </button>
          </div>

          <div id="tasks-summary-modal-body"></div>

          <div class="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-200">
            <button
              type="button"
              id="tasks-summary-goto-btn"
              class="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition"
            >
              <i class="fa-solid fa-arrow-up-right-from-square mr-1"></i>Mở trang Công việc
            </button>
            <button
              type="button"
              id="tasks-summary-close-btn"
              class="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition"
            >
              Đóng
            </button>
          </div>
        </div>
      `,
    });

    const bodyEl = document.getElementById('tasks-summary-modal-body');
    const tabButtons = document.querySelectorAll('[data-tasks-modal-tab]');

    function renderTasksModalTab() {
      tabButtons.forEach((btn) => {
        const isCurrent = btn.dataset.tasksModalTab === activeTab;
        if (btn.dataset.tasksModalTab === 'in_progress') {
          btn.className = isCurrent
            ? 'px-3.5 py-2 rounded-xl text-xs font-bold border bg-amber-500 text-white border-amber-500 shadow-sm transition'
            : 'px-3.5 py-2 rounded-xl text-xs font-bold border bg-amber-50/70 hover:bg-amber-100 text-amber-800 border-amber-200 transition';
        } else if (btn.dataset.tasksModalTab === 'upcoming') {
          btn.className = isCurrent
            ? 'px-3.5 py-2 rounded-xl text-xs font-bold border bg-sky-600 text-white border-sky-600 shadow-sm transition'
            : 'px-3.5 py-2 rounded-xl text-xs font-bold border bg-sky-50/70 hover:bg-sky-100 text-sky-800 border-sky-200 transition';
        } else {
          btn.className = isCurrent
            ? 'px-3.5 py-2 rounded-xl text-xs font-bold border bg-emerald-600 text-white border-emerald-600 shadow-sm transition'
            : 'px-3.5 py-2 rounded-xl text-xs font-bold border bg-emerald-50/70 hover:bg-emerald-100 text-emerald-800 border-emerald-200 transition';
        }
      });

      if (!bodyEl) return;

      let targetList = inProgressTasks;
      let emptyText = 'Hiện không có công việc nào đang thực hiện.';
      if (activeTab === 'upcoming') {
        targetList = upcomingTasks;
        emptyText = 'Hiện không có công việc nào đang chuẩn bị làm (chưa đến giờ bắt đầu).';
      } else if (activeTab === 'done') {
        targetList = doneTasks;
        emptyText = 'Chưa có công việc nào được hoàn thành.';
      }

      if (targetList.length === 0) {
        bodyEl.innerHTML = `
          <div class="py-10 text-center text-sm text-slate-400 rounded-xl border border-dashed border-slate-200">
            ${emptyText}
          </div>
        `;
        return;
      }

      const currentMs = Date.now();
      bodyEl.innerHTML = `
        <div class="max-h-[55vh] overflow-y-auto divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
          ${targetList
          .map((t, index) => {
            const assigneeUids = getTaskAssigneeUids(t);
            const assigneesLabel = formatAssigneesSummary(assigneeUids, users);
            const taskImages = getTaskImages(t);
            const isDone = t.status === WORK_STATUS.DONE;
            const startDateLabel = formatStartDateTime(t.assigned_date || t.created_at);

            return `
                <div
                  data-modal-open-task="${escapeHtml(t.id)}"
                  role="button"
                  tabindex="0"
                  title="Nhấn để xem chi tiết công việc"
                  class="p-3.5 flex items-center justify-between gap-3 hover:bg-emerald-50/35 transition cursor-pointer group"
                >
                  <div class="flex items-start gap-3 min-w-0 flex-1">
                    <span class="w-5 text-xs font-bold text-slate-400 text-center shrink-0 mt-0.5">${index + 1}</span>
                    <div class="min-w-0 flex-1 space-y-1">
                      <div class="flex flex-wrap items-center gap-1.5">
                        <p class="font-bold text-sm text-slate-900 group-hover:text-emerald-900 transition ${isDone ? 'line-through text-slate-500' : ''}">
                          ${escapeHtml(t.title || '')}
                        </p>
                        ${taskImages.length > 0
                ? `<span class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-sky-50 text-sky-700 border border-sky-200/80 whitespace-nowrap">
                              <i class="fa-regular fa-images"></i>${taskImages.length}
                            </span>`
                : ''
              }
                      </div>
                      <p class="text-xs text-slate-500 leading-relaxed">
                        Giao cho: <strong class="font-semibold text-slate-700">${escapeHtml(assigneesLabel)}</strong>
                        ${startDateLabel ? ` • Bắt đầu: <strong class="font-semibold text-slate-700">${escapeHtml(startDateLabel)}</strong>` : ''}
                      </p>
                    </div>
                  </div>

                  <div class="flex items-center gap-2 shrink-0">
                    ${renderTaskStatusBadge(t, currentMs)}
                    <i class="fa-solid fa-chevron-right text-xs text-slate-300 group-hover:text-emerald-600 transition"></i>
                  </div>
                </div>
              `;
          })
          .join('')}
        </div>
      `;
    }

    renderTasksModalTab();

    tabButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        activeTab = btn.dataset.tasksModalTab;
        renderTasksModalTab();
      });
    });

    bodyEl?.addEventListener('click', (e) => {
      const row = e.target.closest('[data-modal-open-task]');
      if (!row) return;
      const targetTask = visibleTasks.find(
        (t) => String(t.id) === String(row.dataset.modalOpenTask)
      );
      if (targetTask) {
        modal.close();
        openTaskDetailModal(targetTask);
      }
    });

    bodyEl?.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      const row = e.target.closest('[data-modal-open-task]');
      if (!row) return;
      e.preventDefault();
      const targetTask = visibleTasks.find(
        (t) => String(t.id) === String(row.dataset.modalOpenTask)
      );
      if (targetTask) {
        modal.close();
        openTaskDetailModal(targetTask);
      }
    });

    document.getElementById('tasks-summary-goto-btn')?.addEventListener('click', () => {
      modal.close();
      navigate('tasks');
    });

    document.getElementById('tasks-summary-close-btn')?.addEventListener('click', () => {
      modal.close();
    });
  }

  /**
- Modal hiển thị danh sách đơn nghỉ phép / đăng ký ra ngoài: Đơn chưa duyệt / Đơn đã được duyệt
   */
  function openLeavesSummaryModal(initialTab = 'pending') {
    let activeTab = initialTab === 'approved' ? 'approved' : 'pending';

    const modal = openModal({
      title: `Tổng hợp đơn nghỉ phép / ra ngoài (${visibleLeaves.length} đơn)`,
      bodyHtml: `
        <div class="space-y-4">
          <div class="flex flex-wrap gap-2">
            <button
              type="button"
              data-leaves-modal-tab="pending"
              class="px-3.5 py-2 rounded-xl text-xs font-bold border transition"
            >
              <i class="fa-regular fa-hourglass-half mr-1.5"></i>Đơn chưa duyệt (${pendingLeaves.length})
            </button>
            <button
              type="button"
              data-leaves-modal-tab="approved"
              class="px-3.5 py-2 rounded-xl text-xs font-bold border transition"
            >
              <i class="fa-solid fa-circle-check mr-1.5"></i>Đơn đã được duyệt (${approvedLeaves.length})
            </button>
          </div>

          <div id="leaves-summary-modal-body"></div>

          <div class="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-200">
            <div>
              ${isAdmin
          ? `
                <button
                  type="button"
                  id="leaves-summary-goto-btn"
                  class="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition"
                >
                  <i class="fa-solid fa-arrow-up-right-from-square mr-1"></i>Mở trang Nghỉ phép / Ra ngoài
                </button>
              `
          : ''
        }
            </div>
            <button
              type="button"
              id="leaves-summary-close-btn"
              class="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition"
            >
              Đóng
            </button>
          </div>
        </div>
      `,
    });

    const bodyEl = document.getElementById('leaves-summary-modal-body');
    const tabButtons = document.querySelectorAll('[data-leaves-modal-tab]');

    function renderLeavesModalTab() {
      tabButtons.forEach((btn) => {
        const isCurrent = btn.dataset.leavesModalTab === activeTab;
        if (btn.dataset.leavesModalTab === 'pending') {
          btn.className = isCurrent
            ? 'px-3.5 py-2 rounded-xl text-xs font-bold border bg-amber-500 text-white border-amber-500 shadow-sm transition'
            : 'px-3.5 py-2 rounded-xl text-xs font-bold border bg-amber-50/70 hover:bg-amber-100 text-amber-800 border-amber-200 transition';
        } else {
          btn.className = isCurrent
            ? 'px-3.5 py-2 rounded-xl text-xs font-bold border bg-emerald-600 text-white border-emerald-600 shadow-sm transition'
            : 'px-3.5 py-2 rounded-xl text-xs font-bold border bg-emerald-50/70 hover:bg-emerald-100 text-emerald-800 border-emerald-200 transition';
        }
      });

      if (!bodyEl) return;

      const targetList = activeTab === 'approved' ? approvedLeaves : pendingLeaves;
      const emptyText =
        activeTab === 'approved'
          ? 'Chưa có đơn nghỉ phép hoặc đăng ký ra ngoài nào được duyệt.'
          : 'Hiện không có đơn nghỉ phép hoặc đăng ký ra ngoài nào đang chờ duyệt.';

      if (targetList.length === 0) {
        bodyEl.innerHTML = `
          <div class="py-10 text-center text-sm text-slate-400 rounded-xl border border-dashed border-slate-200">
            ${emptyText}
          </div>
        `;
        return;
      }

      const currentMs = Date.now();
      bodyEl.innerHTML = `
        <div class="max-h-[55vh] overflow-y-auto divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
          ${targetList
          .map((item, index) => {
            const u = users.find((x) => x.uid === item.uid);
            const fullName = u?.profile?.ho_ten || u?.email || item.uid;
            const requestType = normalizeRequestType(item.type);
            const isOut = requestType === REQUEST_TYPE_OUT;
            const reviewer = item.reviewed_by
              ? users.find((x) => x.uid === item.reviewed_by)
              : null;
            const reviewerName = item.reviewed_by
              ? reviewer?.profile?.ho_ten || reviewer?.email || item.reviewed_by
              : '';

            const fromDisplay = `${item.from_time ? `<strong>${escapeHtml(item.from_time)}</strong> - ` : ''}${item.from_date ? `<strong>${escapeHtml(formatISOToVNDate(item.from_date))}</strong>` : '—'}`;
            const toDisplay = `${item.to_time ? `<strong>${escapeHtml(item.to_time)}</strong> - ` : ''}${item.to_date ? `<strong>${escapeHtml(formatISOToVNDate(item.to_date))}</strong>` : '—'}`;

            const endMs = item.to_date
              ? parseTaskStartTimestamp(`${item.to_date}T${item.to_time || '23:59'}`)
              : null;
            const isExpired = item.status === 'approved' && endMs !== null && endMs < currentMs;

            return `
                <div class="p-3.5 flex items-start gap-3 hover:bg-slate-50/70 transition">
                  <span class="w-5 text-xs font-bold text-slate-400 text-center shrink-0 mt-2">${index + 1}</span>
                  ${u ? renderMiniUserAvatar(u) : `<div class="w-9 h-9 rounded-full bg-slate-100 text-slate-500 font-bold text-xs flex items-center justify-center shrink-0">${escapeHtml(getInitials(fullName))}</div>`}
                  <div class="min-w-0 flex-1 space-y-1">
                    <div class="flex flex-wrap items-center gap-1.5">
                      <p class="font-bold text-sm text-slate-900">${escapeHtml(fullName)}</p>
                      ${renderRequestTypeBadge(requestType)}
                      ${renderLeaveRequestBadge(item.status || 'pending')}
                      ${isExpired
                ? `<span class="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-200 text-slate-700 whitespace-nowrap">${isOut ? 'Đã kết thúc thời gian' : 'Đã kết thúc kỳ nghỉ'}</span>`
                : ''
              }
                    </div>
                    <p class="text-xs text-slate-600">
                      <i class="fa-regular fa-clock mr-1 text-sky-600"></i>Từ ${fromDisplay} đến ${toDisplay}
                    </p>
                    ${item.reason
                ? `<p class="text-xs text-slate-500 leading-relaxed"><strong>Lý do:</strong> ${escapeHtml(item.reason)}</p>`
                : ''
              }
                    ${reviewerName && activeTab === 'approved'
                ? `<p class="text-xs text-emerald-700"><i class="fa-solid fa-user-check mr-1"></i><strong>${isOut ? 'Người duyệt ra ngoài:' : 'Người cho nghỉ phép:'}</strong> ${escapeHtml(reviewerName)}</p>`
                : ''
              }
                  </div>
                </div>
              `;
          })
          .join('')}
        </div>
      `;
    }

    renderLeavesModalTab();

    tabButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        activeTab = btn.dataset.leavesModalTab;
        renderLeavesModalTab();
      });
    });

    document.getElementById('leaves-summary-goto-btn')?.addEventListener('click', () => {
      modal.close();
      navigate('leaves');
    });

    document.getElementById('leaves-summary-close-btn')?.addEventListener('click', () => {
      modal.close();
    });
  }

  container.querySelectorAll('[data-open-manpower]').forEach((btn) => {
    btn.addEventListener('click', () => {
      openManpowerModal(btn.dataset.openManpower);
    });
  });

  container.querySelectorAll('[data-open-tasks]').forEach((btn) => {
    btn.addEventListener('click', () => {
      openTasksSummaryModal(btn.dataset.openTasks);
    });
  });

  container.querySelectorAll('[data-open-leaves]').forEach((btn) => {
    btn.addEventListener('click', () => {
      openLeavesSummaryModal(btn.dataset.openLeaves);
    });
  });

  function openTaskDetailModal(task) {
    const assigneeUids = getTaskAssigneeUids(task);
    const assigneesLabel = formatAssigneesSummary(assigneeUids, users);
    const taskImages = getTaskImages(task);
    const isDone = task.status === WORK_STATUS.DONE;
    const canAction = isAdmin || assigneeUids.includes(currentUser.uid);
    const startDateLabel = task.assigned_date
      ? formatStartDateTime(task.assigned_date)
      : task.created_at
        ? formatISOToVNDate(task.created_at)
        : '—';

    const modal = openModal({
      title: 'Chi tiết công việc',
      bodyHtml: `
        <div class="space-y-4">
          <div class="flex flex-wrap items-center gap-2">
            <h4 class="text-base sm:text-lg font-extrabold text-slate-900">${escapeHtml(task.title || '')}</h4>
            ${renderTaskStatusBadge(task, Date.now())}
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 text-xs text-slate-600">
            <div>
              <span class="text-slate-400 block mb-0.5">Nhân sự thực hiện</span>
              <span class="font-semibold text-slate-800">
                <i class="fa-solid ${assigneeUids.length > 1 ? 'fa-users' : 'fa-user'} mr-1.5 text-emerald-600"></i>${escapeHtml(assigneesLabel)}
              </span>
            </div>
            <div>
              <span class="text-slate-400 block mb-0.5">Thời gian bắt đầu công việc</span>
              <span class="font-semibold text-slate-800">
                <i class="fa-regular fa-calendar-check mr-1.5 text-sky-600"></i>${escapeHtml(startDateLabel)}
              </span>
            </div>
          </div>

          <div>
            <label class="block text-xs font-bold text-slate-700 mb-1.5">Nội dung / Mô tả chi tiết</label>
            <div class="p-3.5 rounded-xl border border-slate-200 bg-white text-sm text-slate-700 leading-relaxed whitespace-pre-line">${task.description
          ? escapeHtml(task.description)
          : '<span class="text-slate-400 italic text-xs">Không có mô tả chi tiết cho công việc này.</span>'
        }</div>
          </div>

          <div>
            <div class="flex items-center justify-between gap-2 mb-2">
              <label class="block text-xs font-bold text-slate-700">
                Hình ảnh đính kèm (${taskImages.length})
              </label>
              ${taskImages.length > 0
          ? '<span class="text-[11px] text-slate-400">Nhấn vào ảnh để xem phóng to</span>'
          : ''
        }
            </div>
            ${taskImages.length > 0
          ? `
              <div id="dash-detail-images-grid" class="grid grid-cols-2 sm:grid-cols-3 gap-3">
                ${taskImages
            .map(
              (src, idx) => `
                  <button
                    type="button"
                    data-zoom-dash-img="${idx}"
                    class="group relative aspect-square rounded-xl overflow-hidden border border-slate-200 bg-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-400"
                  >
                    <img
                      src="${escapeHtml(src)}"
                      alt="Hình ảnh công việc ${idx + 1}"
                      class="w-full h-full object-cover group-hover:scale-105 transition duration-200"
                    />
                    <span class="absolute inset-0 bg-slate-900/35 text-white text-xs font-semibold flex items-center justify-center opacity-0 group-hover:opacity-100 transition">
                      <i class="fa-solid fa-magnifying-glass-plus mr-1"></i>Phóng to
                    </span>
                  </button>
                `
            )
            .join('')}
              </div>
            `
          : `
              <div class="p-4 rounded-xl border border-dashed border-slate-200 text-center text-xs text-slate-400">
                <i class="fa-regular fa-image text-lg mb-1 block"></i>
                Công việc này không có hình ảnh đính kèm.
              </div>
            `
        }
          </div>

          <div class="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-200">
            <button
              type="button"
              id="dash-detail-goto-tasks-btn"
              class="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition"
            >
              <i class="fa-solid fa-arrow-up-right-from-square mr-1"></i>Mở trang Công việc
            </button>

            <div class="flex items-center gap-2">
              ${canAction && !isDone
          ? `
                <button
                  type="button"
                  id="dash-detail-complete-btn"
                  class="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition"
                >
                  <i class="fa-solid fa-check mr-1"></i>Hoàn thành
                </button>
              `
          : ''
        }
              ${canAction && isDone
          ? `
                <button
                  type="button"
                  id="dash-detail-reopen-btn"
                  class="px-4 py-2 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-800 text-xs font-semibold transition"
                >
                  <i class="fa-solid fa-rotate-left mr-1"></i>Làm lại
                </button>
              `
          : ''
        }
              <button
                type="button"
                id="dash-detail-close-btn"
                class="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition"
              >
                Đóng
              </button>
            </div>
          </div>
        </div>
      `,
    });

    document.getElementById('dash-detail-images-grid')?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-zoom-dash-img]');
      if (btn) {
        openImageLightbox(taskImages, Number(btn.dataset.zoomDashImg));
      }
    });

    document.getElementById('dash-detail-goto-tasks-btn')?.addEventListener('click', () => {
      modal.close();
      navigate('tasks');
    });

    document.getElementById('dash-detail-close-btn')?.addEventListener('click', () => {
      modal.close();
    });

    document.getElementById('dash-detail-complete-btn')?.addEventListener('click', async () => {
      try {
        await markTaskCompleted(task, state);
        showToast('Đã xác nhận hoàn thành công việc!', 'success');
        modal.close();
        renderDashboardPage(container, state, navigate);
      } catch (err) {
        showToast(err.message || 'Không thể cập nhật trạng thái công việc.', 'error');
      }
    });

    document.getElementById('dash-detail-reopen-btn')?.addEventListener('click', async () => {
      try {
        await reopenTaskForRedo(task, state);
        showToast(
          isAdmin ? 'Đã yêu cầu làm lại công việc!' : 'Đã chuyển công việc về trạng thái Đang xử lý.',
          'info'
        );
        modal.close();
        renderDashboardPage(container, state, navigate);
      } catch (err) {
        showToast(err.message || 'Không thể cập nhật trạng thái công việc.', 'error');
      }
    });
  }

  const dateInput = document.getElementById('dash-task-date');
  const datePickerInput = document.getElementById('dash-task-date-picker');
  const tasksListEl = document.getElementById('dash-today-tasks-list');
  const tasksBadgeEl = document.getElementById('dash-today-tasks-badge');

  function renderTodayTasksList() {
    if (!tasksListEl) return;

    const rawDate = dateInput?.value?.trim() || '';
    const isoFilter = parseVNDateToISO(rawDate);
    const currentMs = Date.now();

    const matchedTasks = sortTasksNewestFirst(
      visibleTasks.filter((t) => {
        if (!rawDate) return true;
        const startRaw = String(t.assigned_date || t.created_at || '');
        const startVN = formatISOToVNDate(startRaw);
        if (isoFilter) {
          return startRaw.startsWith(isoFilter) || startVN.includes(rawDate);
        }
        return startVN.includes(rawDate);
      }),
      false
    );

    if (tasksBadgeEl) {
      tasksBadgeEl.textContent = String(matchedTasks.length);
    }

    if (matchedTasks.length === 0) {
      tasksListEl.innerHTML = `
        <div class="py-10 text-center text-sm text-slate-400">
          ${rawDate
          ? `Ngày ${escapeHtml(rawDate)} chưa có công việc nào bắt đầu.`
          : 'Chưa có công việc nào.'
        }
        </div>
      `;
      return;
    }

    tasksListEl.innerHTML = matchedTasks
      .map((t) => {
        const assigneeUids = getTaskAssigneeUids(t);
        const assigneesLabel = formatAssigneesSummary(assigneeUids, users);
        const taskImages = getTaskImages(t);
        const isDone = t.status === WORK_STATUS.DONE;
        const canAction = isAdmin || assigneeUids.includes(currentUser.uid);
        const startDateLabel = formatStartDateTime(t.assigned_date || t.created_at);

        return `
          <div
            data-dash-view-task="${escapeHtml(t.id)}"
            role="button"
            tabindex="0"
            title="Nhấn để xem chi tiết công việc"
            class="p-4 rounded-xl border border-slate-200/90 hover:border-emerald-300 bg-slate-50/50 hover:bg-emerald-50/25 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition cursor-pointer group"
          >
            <div class="min-w-0 flex-1 space-y-1">
              <div class="flex flex-wrap items-center gap-2">
                <p class="font-bold text-sm text-slate-900 group-hover:text-emerald-900 transition ${isDone ? 'line-through text-slate-500' : ''
          }">
                  ${escapeHtml(t.title)}
                </p>
                ${taskImages.length > 0
            ? `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-sky-50 text-sky-700 border border-sky-200/80 whitespace-nowrap">
                        <i class="fa-regular fa-images"></i>${taskImages.length} ảnh
                      </span>`
            : ''
          }
              </div>
              <p class="text-xs text-slate-500 leading-relaxed">
                Giao cho: <strong class="font-semibold text-slate-700">${escapeHtml(assigneesLabel)}</strong>
                ${startDateLabel ? ` • Bắt đầu: <strong class="font-semibold text-slate-700">${escapeHtml(startDateLabel)}</strong>` : ''}
              </p>
            </div>

            <div class="shrink-0 flex items-center gap-2 self-end sm:self-center">
              ${renderTaskStatusBadge(t, currentMs)}
              ${canAction && !isDone
            ? `
                <button
                  type="button"
                  data-dash-complete="${escapeHtml(t.id)}"
                  title="Xác nhận hoàn thành công việc"
                  class="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition whitespace-nowrap"
                >
                  <i class="fa-solid fa-check mr-1"></i>Hoàn thành
                </button>
              `
            : ''
          }
              <i class="fa-solid fa-chevron-right text-xs text-slate-300 group-hover:text-emerald-600 transition"></i>
            </div>
          </div>
        `;
      })
      .join('');
  }

  renderTodayTasksList();

  dateInput?.addEventListener('input', renderTodayTasksList);
  dateInput?.addEventListener('change', renderTodayTasksList);
  datePickerInput?.addEventListener('change', renderTodayTasksList);

  tasksListEl?.addEventListener('click', async (e) => {
    const completeBtn = e.target.closest('[data-dash-complete]');
    if (completeBtn) {
      e.stopPropagation();
      const targetTask = visibleTasks.find(
        (t) => String(t.id) === String(completeBtn.dataset.dashComplete)
      );
      if (!targetTask) return;
      try {
        await markTaskCompleted(targetTask, state);
        showToast('Đã xác nhận hoàn thành công việc!', 'success');
        renderDashboardPage(container, state, navigate);
      } catch (err) {
        showToast(err.message || 'Không thể cập nhật trạng thái công việc.', 'error');
      }
      return;
    }

    const card = e.target.closest('[data-dash-view-task]');
    if (!card) return;
    const targetTask = visibleTasks.find(
      (t) => String(t.id) === String(card.dataset.dashViewTask)
    );
    if (targetTask) {
      openTaskDetailModal(targetTask);
    }
  });

  tasksListEl?.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const card = e.target.closest('[data-dash-view-task]');
    if (!card) return;
    e.preventDefault();
    const targetTask = visibleTasks.find(
      (t) => String(t.id) === String(card.dataset.dashViewTask)
    );
    if (targetTask) {
      openTaskDetailModal(targetTask);
    }
  });

  container.querySelectorAll('[data-dash-nav]').forEach((el) => {
    el.addEventListener('click', () => {
      navigate(el.getAttribute('data-dash-nav'));
    });
  });

  // Tự động làm mới Dashboard đúng lúc công việc sắp tới chạm mốc giờ bắt đầu
  let earliestStartMs = Infinity;
  tasks.forEach((t) => {
    if (t.status === WORK_STATUS.DONE) return;
    const startMs = parseTaskStartTimestamp(t.assigned_date);
    if (startMs !== null && startMs > nowMs && startMs < earliestStartMs) {
      earliestStartMs = startMs;
    }
  });

  if (Number.isFinite(earliestStartMs)) {
    const delayMs = Math.min(earliestStartMs - nowMs + 1000, 60 * 60 * 1000);
    const scheduleRefresh = (waitMs) => {
      nextStartRefreshTimer = setTimeout(() => {
        if (!container.isConnected || !container.contains(tasksListEl)) return;
        const modalRoot = document.getElementById('modal-root');
        const hasOpenModal = Boolean(modalRoot && modalRoot.innerHTML.trim() !== '');
        const activeEl = document.activeElement;
        const isTypingHere = Boolean(
          activeEl &&
          container.contains(activeEl) &&
          ['INPUT', 'TEXTAREA', 'SELECT'].includes(activeEl.tagName)
        );
        if (hasOpenModal || isTypingHere) {
          scheduleRefresh(10000);
          return;
        }
        renderDashboardPage(container, state, navigate);
      }, Math.max(1000, waitMs));
    };
    scheduleRefresh(delayMs);
  }
}