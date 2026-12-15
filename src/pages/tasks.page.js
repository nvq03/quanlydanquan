/**
- Trang Quản lý Công việc (Định dạng ngày dd/mm/yyyy & giờ 24h Việt Nam).
- - Admin: Tạo công việc, chỉnh sửa công việc (thêm/bớt nhân sự trên cùng 1 công việc, không nhân bản), lọc & xóa công việc.
- - User: Xem tiến trình công việc được giao, tìm kiếm theo nội dung/ngày, nhấn "Hoàn thành" hoặc "Đang xử lý".
 */
import { COLLECTIONS, WORK_STATUS } from '../models/schema.js';
import { dbAdapter } from '../services/storage.adapter.js';
import { taskService } from '../services/task.service.js';
import { notificationService } from '../services/notification.service.js';
import { mountUserPicker } from '../components/userPicker.component.js';
import { openModal } from '../components/modal.component.js';
import { escapeHtml, formatDateTime, renderWorkStatusBadge } from '../utils/format.util.js';
import { showToast } from '../utils/toast.util.js';
import {
  formatISOToVNDate,
  getVNDateTimeValue,
  mountVNDateTimeControls,
  parseVNDateToISO,
  renderVNDateTimeField,
} from '../utils/vn-datetime.util.js';

function normalizeSearchText(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim();
}

function formatAssignedDisplay(rawVal) {
  const str = String(rawVal || '').trim();
  if (!str) return '';
  if (str.includes('T')) return formatDateTime(str);
  return formatISOToVNDate(str);
}

function getTaskAssigneeUids(task) {
  if (Array.isArray(task?.uids) && task.uids.length > 0) {
    return [...new Set(task.uids.filter(Boolean))];
  }
  return task?.uid ? [task.uid] : [];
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

function extractVNDateTimeParts(rawVal) {
  const str = String(rawVal || '').trim();
  if (!str) return null;

  const dtMatch = str.match(/^(\d{4}-\d{2}-\d{2})[T\s](\d{2}):(\d{2})/);
  if (dtMatch) {
    return {
      isoDate: dtMatch[1],
      vnDate: formatISOToVNDate(dtMatch[1]),
      hour: dtMatch[2],
      minute: dtMatch[3],
    };
  }

  const dateMatch = str.match(/^(\d{4}-\d{2}-\d{2})$/);
  if (dateMatch) {
    return {
      isoDate: dateMatch[1],
      vnDate: formatISOToVNDate(dateMatch[1]),
      hour: '07',
      minute: '30',
    };
  }

  const parsed = new Date(str);
  if (!Number.isNaN(parsed.getTime())) {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Ho_Chi_Minh',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(parsed);
    const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
    const isoDate = `${map.year}-${map.month}-${map.day}`;
    return {
      isoDate,
      vnDate: `${map.day}/${map.month}/${map.year}`,
      hour: map.hour === '24' ? '00' : map.hour,
      minute: map.minute,
    };
  }

  return null;
}

function fillVNDateTimeField(id, rawVal) {
  const parts = extractVNDateTimeParts(rawVal);
  if (!parts) return;

  const dateInput = document.getElementById(`${id}-date`);
  const pickerInput = document.getElementById(`${id}-picker`);
  const hourSelect = document.getElementById(`${id}-hour`);
  const minuteSelect = document.getElementById(`${id}-minute`);
  const clearBtn = document.querySelector(`[data-vn-clear-dt="${id}"]`);

  if (dateInput) dateInput.value = parts.vnDate;
  if (pickerInput) pickerInput.value = parts.isoDate;
  if (hourSelect) hourSelect.value = parts.hour;
  if (minuteSelect) minuteSelect.value = parts.minute;
  if (clearBtn) clearBtn.classList.remove('hidden');
}

async function syncUserWorkStatusByUid(uid) {
  if (!uid) return;
  const allTasks = await dbAdapter.getAll(COLLECTIONS.TASKS);
  const userTasks = allTasks.filter((t) => getTaskAssigneeUids(t).includes(uid));

  let nextWorkStatus = WORK_STATUS.NONE;
  if (userTasks.some((t) => t.status === WORK_STATUS.IN_PROGRESS)) {
    nextWorkStatus = WORK_STATUS.IN_PROGRESS;
  } else if (userTasks.some((t) => t.status === WORK_STATUS.DONE)) {
    nextWorkStatus = WORK_STATUS.DONE;
  }

  await dbAdapter.updateById(COLLECTIONS.USERS, uid, { cong_viec: nextWorkStatus }, 'uid');
}

export function renderTasksPage(container, state, reloadApp) {
  const { currentUser, users, tasks } = state;
  const isAdmin = currentUser.admin === 1;
  const baseList = isAdmin
    ? tasks
    : tasks.filter((t) => getTaskAssigneeUids(t).includes(currentUser.uid));
  let filterStatus = 'all';

  container.innerHTML = `
    <div class="space-y-6 animate-fade-in">
      ${isAdmin
      ? `
        <!-- Admin: Giao công việc -->
        <div class="bg-white rounded-2xl border border-slate-200 p-4 sm:p-6 shadow-sm">
          <h3 class="text-base font-bold text-slate-900 mb-4 flex items-center gap-2">
            <span class="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center text-sm shrink-0"><i class="fa-solid fa-plus"></i></span>
            <span>Giao công việc mới cho nhân sự</span>
          </h3>
          <form id="create-task-form" class="space-y-4">
            <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div>
                <label class="block text-xs font-semibold text-slate-600 mb-1.5">Tên công việc *</label>
                <input name="title" type="text" required placeholder="VD: Trực ban cổng chính ca sáng" class="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 outline-none" />
              </div>
              <div>
                <label class="block text-xs font-semibold text-slate-600 mb-1.5">Tìm kiếm & Chọn nhân sự *</label>
                <div id="task-user-picker"></div>
              </div>
            </div>

            <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div>
                <label class="block text-xs font-semibold text-slate-600 mb-1.5">Thời gian giao việc (Giờ Việt Nam) *</label>
                ${renderVNDateTimeField({
        id: 'task-assigned-datetime',
        defaultToToday: true,
      })}
              </div>

              <div>
                <label class="block text-xs font-semibold text-slate-600 mb-1.5">Hạn hoàn thành (Giờ Việt Nam)</label>
                ${renderVNDateTimeField({
        id: 'task-deadline',
        defaultToToday: false,
        defaultHour: '17',
        defaultMinute: '00',
        allowEmpty: true,
      })}
              </div>
            </div>

            <div>
              <label class="block text-xs font-semibold text-slate-600 mb-1.5">Mô tả chi tiết</label>
              <input name="description" type="text" placeholder="Ghi chú yêu cầu cụ thể..." class="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 outline-none" />
            </div>

            <div class="flex justify-end pt-1">
              <button type="submit" class="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold shadow-sm transition">
                <i class="fa-solid fa-paper-plane mr-1.5"></i>Giao công việc
              </button>
            </div>
          </form>
        </div>
      `
      : ''
    }

      <!-- Danh sách công việc -->
      <div class="bg-white rounded-2xl border border-slate-200 p-4 sm:p-6">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <h3 class="text-base font-bold text-slate-900">
            ${isAdmin ? 'Danh sách công việc toàn đơn vị' : 'Tiến trình công việc của tôi'}
            <span id="task-list-count" class="text-slate-500 font-semibold">(${baseList.length})</span>
          </h3>
          <div class="flex flex-wrap gap-1.5">
            ${[
      { id: 'all', label: 'Tất cả' },
      { id: WORK_STATUS.IN_PROGRESS, label: 'Đang xử lý' },
      { id: WORK_STATUS.DONE, label: 'Hoàn thành' },
    ]
      .map(
        (f) => `
              <button type="button" data-filter="${f.id}" class="px-3 py-1.5 rounded-lg text-xs font-semibold transition ${filterStatus === f.id ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
          }">${f.label}</button>
            `
      )
      .join('')}
          </div>
        </div>

        <!-- Thanh tìm kiếm theo tên, ngày tháng năm và nội dung công việc -->
        <div class="grid grid-cols-1 ${isAdmin ? 'md:grid-cols-12' : 'md:grid-cols-9'} gap-2.5 mb-5 p-3 rounded-xl bg-slate-50/80 border border-slate-200/80">
          ${isAdmin
      ? `
            <div class="relative md:col-span-4">
              <i class="fa-solid fa-user text-xs text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"></i>
              <input
                id="task-filter-name"
                type="text"
                placeholder="Tìm theo tên nhân sự..."
                class="w-full pl-8 pr-3 py-2 text-xs rounded-xl border border-slate-200 bg-white focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 outline-none"
              />
            </div>
          `
      : ''
    }
          <div class="relative ${isAdmin ? 'md:col-span-5' : 'md:col-span-6'}">
            <i class="fa-solid fa-magnifying-glass text-xs text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"></i>
            <input
              id="task-filter-content"
              type="text"
              placeholder="Tìm theo tiêu đề, nội dung công việc..."
              class="w-full pl-8 pr-3 py-2 text-xs rounded-xl border border-slate-200 bg-white focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 outline-none"
            />
          </div>
          <div class="md:col-span-3 flex items-center gap-1.5">
            <div class="relative flex-1" data-vn-date-field="task-filter-date">
              <input
                id="task-filter-date"
                type="text"
                inputmode="numeric"
                maxlength="10"
                placeholder="Ngày: dd/mm/yyyy"
                title="Lọc theo ngày giao hoặc hạn hoàn thành (dd/mm/yyyy)"
                class="w-full pl-3 pr-8 py-2 text-xs rounded-xl border border-slate-200 bg-white focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 outline-none"
              />
              <input id="task-filter-date-picker" type="date" tabindex="-1" class="sr-only" />
              <button
                type="button"
                data-vn-open-picker="task-filter-date-picker"
                title="Chọn ngày trên lịch"
                class="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-emerald-600 transition"
              >
                <i class="fa-regular fa-calendar text-xs"></i>
              </button>
            </div>
            <button
              type="button"
              id="task-filter-reset"
              class="hidden px-2.5 py-2 rounded-xl bg-slate-200/80 hover:bg-slate-300 text-slate-700 text-xs font-semibold transition shrink-0"
              title="Xóa bộ lọc tìm kiếm"
            >
              <i class="fa-solid fa-rotate-left"></i>
            </button>
          </div>
        </div>

        <div id="task-list-container"></div>
      </div>
    </div>
  `;

  mountVNDateTimeControls(container);

  if (isAdmin) {
    const picker = mountUserPicker('task-user-picker', users, {
      placeholder: 'Gõ tên hoặc chức vụ để tìm người nhận việc...',
      multiple: true,
    });

    document.getElementById('create-task-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const selectedUids = [...new Set(picker.getSelectedUids())];

      if (selectedUids.length === 0) {
        showToast('Vui lòng chọn ít nhất một nhân sự nhận việc.', 'error');
        return;
      }

      const assignedDateTime = getVNDateTimeValue('task-assigned-datetime');
      if (!assignedDateTime) {
        showToast('Thời gian giao việc không hợp lệ. Vui lòng nhập đúng định dạng dd/mm/yyyy.', 'error');
        return;
      }

      const deadlineVal = getVNDateTimeValue('task-deadline');
      if (deadlineVal === null) {
        showToast('Hạn hoàn thành không hợp lệ. Vui lòng nhập đúng định dạng dd/mm/yyyy.', 'error');
        return;
      }

      if (deadlineVal && assignedDateTime >= deadlineVal) {
        showToast('Thời gian giao việc phải nhỏ hơn hạn hoàn thành.', 'error');
        return;
      }

      const titleVal = String(fd.get('title') || '').trim();
      const descVal = String(fd.get('description') || '').trim();

      try {
        const created = await taskService.createTask({
          uid: selectedUids[0],
          uids: selectedUids,
          title: titleVal,
          description: descVal,
          assigned_date: assignedDateTime,
          deadline: deadlineVal,
          assigned_by: currentUser.uid,
        });

        let createdId = typeof created === 'string' ? created : created?.id;
        if (!createdId) {
          const latestTasks = await dbAdapter.getAll(COLLECTIONS.TASKS);
          const matched = [...latestTasks]
            .reverse()
            .find((t) => t.uid === selectedUids[0] && String(t.title || '') === titleVal);
          createdId = matched?.id;
        }

        if (createdId) {
          await dbAdapter.updateById(
            COLLECTIONS.TASKS,
            createdId,
            {
              uid: selectedUids[0],
              uids: selectedUids,
              assigned_date: assignedDateTime,
            },
            'id'
          );
        }

        await Promise.all(selectedUids.map((uid) => syncUserWorkStatusByUid(uid)));

        // Gửi thông báo đẩy OneSignal cho các nhân sự được giao việc
        await notificationService.notifyJobAssigned({
          recipientUids: selectedUids,
          taskTitle: titleVal,
          deadline: deadlineVal,
          assignerName: currentUser.profile?.ho_ten || currentUser.email,
        });

        showToast('Đã giao công việc thành công!', 'success');
        await reloadApp();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  }

  function openEditTaskModal(task) {
    const initialUids = getTaskAssigneeUids(task);

    const modal = openModal({
      title: 'Chỉnh sửa công việc',
      bodyHtml: `
        <form id="edit-task-form" class="space-y-4">
          <div class="grid grid-cols-1 sm:grid-cols-12 gap-4">
            <div class="sm:col-span-8">
              <label class="block text-xs font-semibold text-slate-600 mb-1.5">Tên công việc *</label>
              <input
                name="title"
                type="text"
                required
                value="${escapeHtml(task.title || '')}"
                class="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 outline-none"
              />
            </div>

            <div class="sm:col-span-4">
              <label class="block text-xs font-semibold text-slate-600 mb-1.5">Trạng thái</label>
              <select
                name="status"
                class="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 bg-white focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 outline-none"
              >
                <option value="${WORK_STATUS.IN_PROGRESS}" ${task.status !== WORK_STATUS.DONE ? 'selected' : ''}>Đang xử lý</option>
                <option value="${WORK_STATUS.DONE}" ${task.status === WORK_STATUS.DONE ? 'selected' : ''}>Hoàn thành</option>
              </select>
            </div>
          </div>

          <div>
            <div class="flex items-center justify-between gap-2 mb-1.5">
              <label class="block text-xs font-semibold text-slate-600">Tìm kiếm & Chọn nhân sự nhận việc *</label>
              <span class="text-[11px] text-slate-400">Bấm × để xóa bớt hoặc chọn thêm người</span>
            </div>
            <div id="edit-task-user-picker"></div>
          </div>

          <div>
            <label class="block text-xs font-semibold text-slate-600 mb-1.5">Thời gian giao việc (Giờ Việt Nam) *</label>
            ${renderVNDateTimeField({
        id: 'edit-task-assigned',
        defaultToToday: false,
      })}
          </div>

          <div>
            <label class="block text-xs font-semibold text-slate-600 mb-1.5">Hạn hoàn thành (Giờ Việt Nam)</label>
            ${renderVNDateTimeField({
        id: 'edit-task-deadline',
        defaultToToday: false,
        defaultHour: '17',
        defaultMinute: '00',
        allowEmpty: true,
      })}
          </div>

          <div>
            <label class="block text-xs font-semibold text-slate-600 mb-1.5">Mô tả chi tiết</label>
            <input
              name="description"
              type="text"
              value="${escapeHtml(task.description || '')}"
              placeholder="Ghi chú yêu cầu cụ thể..."
              class="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 outline-none"
            />
          </div>

          <div class="flex items-center justify-end gap-2 pt-3 border-t border-slate-200">
            <button
              type="button"
              id="cancel-edit-task-btn"
              class="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition"
            >
              Hủy
            </button>
            <button
              type="submit"
              class="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-sm transition"
            >
              <i class="fa-solid fa-floppy-disk mr-1.5"></i>Lưu thay đổi
            </button>
          </div>
        </form>
      `,
    });

    const editPicker = mountUserPicker('edit-task-user-picker', users, {
      placeholder: 'Gõ tên hoặc chức vụ để thêm/đổi người nhận việc...',
      multiple: true,
      initialSelected: initialUids,
    });

    mountVNDateTimeControls(document);
    fillVNDateTimeField('edit-task-assigned', task.assigned_date || task.created_at);
    if (task.deadline) {
      fillVNDateTimeField('edit-task-deadline', task.deadline);
    }

    document.getElementById('cancel-edit-task-btn')?.addEventListener('click', () => {
      modal.close();
    });

    document.getElementById('edit-task-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);

      const title = String(fd.get('title') || '').trim();
      const selectedUids = [...new Set(editPicker.getSelectedUids())];
      const nextStatus = String(fd.get('status') || WORK_STATUS.IN_PROGRESS);
      const description = String(fd.get('description') || '').trim();

      if (!title) {
        showToast('Vui lòng nhập tên công việc.', 'error');
        return;
      }

      if (selectedUids.length === 0) {
        showToast('Vui lòng chọn ít nhất một nhân sự nhận việc.', 'error');
        return;
      }

      const assignedDateTime = getVNDateTimeValue('edit-task-assigned');
      if (!assignedDateTime) {
        showToast('Thời gian giao việc không hợp lệ. Vui lòng nhập đúng định dạng dd/mm/yyyy.', 'error');
        return;
      }

      const deadlineVal = getVNDateTimeValue('edit-task-deadline');
      if (deadlineVal === null) {
        showToast('Hạn hoàn thành không hợp lệ. Vui lòng nhập đúng định dạng dd/mm/yyyy.', 'error');
        return;
      }

      if (deadlineVal && assignedDateTime >= deadlineVal) {
        showToast('Thời gian giao việc phải nhỏ hơn hạn hoàn thành.', 'error');
        return;
      }

      try {
        await dbAdapter.updateById(
          COLLECTIONS.TASKS,
          task.id,
          {
            title,
            uid: selectedUids[0],
            uids: selectedUids,
            status: nextStatus,
            assigned_date: assignedDateTime,
            deadline: deadlineVal,
            description,
            updated_at: new Date().toISOString(),
          },
          'id'
        );

        const allAffectedUids = new Set([...initialUids, ...selectedUids]);
        await Promise.all([...allAffectedUids].map((uid) => syncUserWorkStatusByUid(uid)));

        // Gửi thông báo đẩy nếu có nhân sự mới được thêm vào công việc
        const addedUids = selectedUids.filter((uid) => !initialUids.includes(uid));
        if (addedUids.length > 0) {
          await notificationService.notifyJobAssigned({
            recipientUids: addedUids,
            taskTitle: title,
            deadline: deadlineVal,
            assignerName: currentUser.profile?.ho_ten || currentUser.email,
          });
        }

        showToast('Đã lưu thay đổi công việc!', 'success');
        modal.close();
        await reloadApp();
      } catch (err) {
        showToast(err.message || 'Không thể cập nhật công việc.', 'error');
      }
    });
  }

  const listContainer = document.getElementById('task-list-container');
  const countEl = document.getElementById('task-list-count');
  const nameInput = document.getElementById('task-filter-name');
  const contentInput = document.getElementById('task-filter-content');
  const dateInput = document.getElementById('task-filter-date');
  const datePickerInput = document.getElementById('task-filter-date-picker');
  const resetBtn = document.getElementById('task-filter-reset');

  function renderTaskList() {
    const statusFiltered =
      filterStatus === 'all' ? baseList : baseList.filter((t) => t.status === filterStatus);

    const nameQuery = normalizeSearchText(nameInput?.value);
    const contentQuery = normalizeSearchText(contentInput?.value);
    const rawDateFilter = dateInput?.value?.trim() || '';
    const isoDateFilter = parseVNDateToISO(rawDateFilter);
    const isSearching = Boolean(nameQuery || contentQuery || rawDateFilter);

    resetBtn?.classList.toggle('hidden', !isSearching);

    const filtered = statusFiltered.filter((t) => {
      if (nameQuery) {
        const assigneeUids = getTaskAssigneeUids(t);
        const assigneeText = normalizeSearchText(
          assigneeUids
            .map((uid) => {
              const u = users.find((x) => x.uid === uid);
              return `${u?.profile?.ho_ten || ''} ${u?.email || ''} ${uid}`;
            })
            .join(' ')
        );
        if (!assigneeText.includes(nameQuery)) return false;
      }

      if (contentQuery) {
        const contentText = normalizeSearchText(`${t.title || ''} ${t.description || ''}`);
        if (!contentText.includes(contentQuery)) return false;
      }

      if (rawDateFilter) {
        const assignedStr = String(t.assigned_date || '');
        const assignedVN = formatISOToVNDate(assignedStr);
        const deadlineStr = String(t.deadline || '');
        const deadlineVN = formatISOToVNDate(deadlineStr);

        if (isoDateFilter) {
          const matchAssigned =
            assignedStr.startsWith(isoDateFilter) || assignedVN.includes(rawDateFilter);
          const matchDeadline =
            deadlineStr.startsWith(isoDateFilter) || deadlineVN.includes(rawDateFilter);
          if (!matchAssigned && !matchDeadline) return false;
        } else {
          if (!assignedVN.includes(rawDateFilter) && !deadlineVN.includes(rawDateFilter)) {
            return false;
          }
        }
      }

      return true;
    });

    if (countEl) {
      countEl.textContent = isSearching
        ? `(${filtered.length}/${statusFiltered.length})`
        : `(${statusFiltered.length})`;
    }

    if (filtered.length === 0) {
      listContainer.innerHTML = `<div class="py-12 text-center text-slate-400 text-sm"><i class="fa-regular fa-folder-open text-3xl mb-2 block"></i>${isSearching
          ? 'Không tìm thấy công việc nào phù hợp với điều kiện lọc.'
          : 'Chưa có công việc nào trong mục này.'
        }</div>`;
      return;
    }

    listContainer.innerHTML = `
      <div class="space-y-3">
        ${filtered
        .map((t) => {
          const assigneeUids = getTaskAssigneeUids(t);
          const assigneesLabel = formatAssigneesSummary(assigneeUids, users);
          const isDone = t.status === WORK_STATUS.DONE;
          const assignedDateLabel = t.assigned_date
            ? formatAssignedDisplay(t.assigned_date)
            : t.created_at
              ? formatISOToVNDate(t.created_at)
              : '';

          return `
            <div class="p-4 rounded-xl border border-slate-200 hover:border-slate-300 bg-slate-50/40 flex flex-col md:flex-row md:items-center justify-between gap-4 transition">
              <div class="space-y-1 min-w-0">
                <div class="flex flex-wrap items-center gap-2">
                  <h4 class="font-bold text-slate-900 text-sm ${isDone ? 'line-through text-slate-500' : ''}">${escapeHtml(t.title)}</h4>
                  ${renderWorkStatusBadge(t.status)}
                </div>
                ${t.description ? `<p class="text-xs text-slate-600">${escapeHtml(t.description)}</p>` : ''}
                <div class="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 pt-1">
                  <span><i class="fa-solid ${assigneeUids.length > 1 ? 'fa-users' : 'fa-user'} mr-1 text-emerald-600"></i>${escapeHtml(assigneesLabel)}</span>
                  ${assignedDateLabel
              ? `<span><i class="fa-regular fa-calendar-check mr-1 text-sky-600"></i>Ngày giao: ${escapeHtml(assignedDateLabel)}</span>`
              : ''
            }
                  <span><i class="fa-regular fa-clock mr-1 text-amber-600"></i>Hạn: ${formatDateTime(t.deadline)}</span>
                </div>
              </div>

              <div class="flex items-center gap-2 shrink-0">
                ${!isDone
              ? `
                  <button type="button" data-complete="${t.id}" data-uid="${t.uid}" class="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition whitespace-nowrap">
                    <i class="fa-solid fa-check mr-1"></i>Hoàn thành
                  </button>
                `
              : `
                  <button type="button" data-reopen="${t.id}" data-uid="${t.uid}" class="px-3 py-2 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-800 text-xs font-semibold transition whitespace-nowrap">
                    <i class="fa-solid fa-rotate-left mr-1"></i>Mở lại
                  </button>
                `
            }
                ${isAdmin
              ? `
                  <button type="button" data-edit="${t.id}" class="w-8 h-8 rounded-xl bg-sky-50 hover:bg-sky-100 text-sky-600 flex items-center justify-center transition" title="Chỉnh sửa công việc">
                    <i class="fa-solid fa-pen-to-square text-xs"></i>
                  </button>
                  <button type="button" data-delete="${t.id}" data-uid="${t.uid}" class="w-8 h-8 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 flex items-center justify-center transition" title="Xóa công việc">
                    <i class="fa-solid fa-trash-can text-xs"></i>
                  </button>
                `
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

  renderTaskList();

  nameInput?.addEventListener('input', renderTaskList);
  contentInput?.addEventListener('input', renderTaskList);
  dateInput?.addEventListener('input', renderTaskList);
  datePickerInput?.addEventListener('change', renderTaskList);
  resetBtn?.addEventListener('click', () => {
    if (nameInput) nameInput.value = '';
    if (contentInput) contentInput.value = '';
    if (dateInput) dateInput.value = '';
    if (datePickerInput) datePickerInput.value = '';
    renderTaskList();
  });

  const filterButtons = container.querySelectorAll('[data-filter]');
  filterButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      filterStatus = btn.getAttribute('data-filter');
      filterButtons.forEach((b) => {
        const active = b.getAttribute('data-filter') === filterStatus;
        b.className = `px-3 py-1.5 rounded-lg text-xs font-semibold transition ${active ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
          }`;
      });
      renderTaskList();
    });
  });

  listContainer?.addEventListener('click', async (e) => {
    const editBtn = e.target.closest('[data-edit]');
    if (editBtn) {
      const targetTask = tasks.find((t) => t.id === editBtn.dataset.edit);
      if (targetTask) {
        openEditTaskModal(targetTask);
      }
      return;
    }

    const completeBtn = e.target.closest('[data-complete]');
    if (completeBtn) {
      const targetTask = tasks.find((t) => t.id === completeBtn.dataset.complete);
      const affectedUids = targetTask ? getTaskAssigneeUids(targetTask) : [completeBtn.dataset.uid];
      try {
        await taskService.updateTaskStatus(
          completeBtn.dataset.complete,
          completeBtn.dataset.uid,
          WORK_STATUS.DONE
        );
        await Promise.all(affectedUids.map((uid) => syncUserWorkStatusByUid(uid)));
        showToast('Đã xác nhận hoàn thành công việc!', 'success');
        await reloadApp();
      } catch (err) {
        showToast(err.message, 'error');
      }
      return;
    }

    const reopenBtn = e.target.closest('[data-reopen]');
    if (reopenBtn) {
      const targetTask = tasks.find((t) => t.id === reopenBtn.dataset.reopen);
      const affectedUids = targetTask ? getTaskAssigneeUids(targetTask) : [reopenBtn.dataset.uid];
      try {
        await taskService.updateTaskStatus(
          reopenBtn.dataset.reopen,
          reopenBtn.dataset.uid,
          WORK_STATUS.IN_PROGRESS
        );
        await Promise.all(affectedUids.map((uid) => syncUserWorkStatusByUid(uid)));
        showToast('Đã chuyển công việc về trạng thái Đang xử lý.', 'info');
        await reloadApp();
      } catch (err) {
        showToast(err.message, 'error');
      }
      return;
    }

    const deleteBtn = e.target.closest('[data-delete]');
    if (deleteBtn) {
      if (!confirm('Bạn có chắc muốn xóa công việc này?')) return;
      const targetTask = tasks.find((t) => t.id === deleteBtn.dataset.delete);
      const affectedUids = targetTask ? getTaskAssigneeUids(targetTask) : [deleteBtn.dataset.uid];
      try {
        await taskService.deleteTask(deleteBtn.dataset.delete, deleteBtn.dataset.uid);
        await Promise.all(affectedUids.map((uid) => syncUserWorkStatusByUid(uid)));
        showToast('Đã xóa công việc.', 'info');
        await reloadApp();
      } catch (err) {
        showToast(err.message, 'error');
      }
    }
  });
}