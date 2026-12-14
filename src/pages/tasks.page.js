/**
- Trang Quản lý Công việc (Định dạng ngày dd/mm/yyyy & giờ 24h Việt Nam).
- Ngày giờ giao việc có thể chọn bất kỳ, nhưng phải nhỏ hơn hạn hoàn thành (nếu có nhập hạn).
 */
import { COLLECTIONS, WORK_STATUS } from '../models/schema.js';
import { dbAdapter } from '../services/storage.adapter.js';
import { taskService } from '../services/task.service.js';
import { mountUserPicker } from '../components/userPicker.component.js';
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

export function renderTasksPage(container, state, reloadApp) {
  const { currentUser, users, tasks } = state;
  const isAdmin = currentUser.admin === 1;
  const baseList = isAdmin ? tasks : tasks.filter((t) => t.uid === currentUser.uid);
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
      const selectedUids = picker.getSelectedUids();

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

      // Cho phép chọn thời gian giao việc bất kỳ, chỉ yêu cầu nhỏ hơn hạn hoàn thành
      if (deadlineVal && assignedDateTime >= deadlineVal) {
        showToast('Thời gian giao việc phải nhỏ hơn hạn hoàn thành.', 'error');
        return;
      }

      try {
        await Promise.all(
          selectedUids.map(async (uid) => {
            const created = await taskService.createTask({
              uid,
              title: fd.get('title'),
              description: fd.get('description'),
              assigned_date: assignedDateTime,
              deadline: deadlineVal,
              assigned_by: currentUser.uid,
            });
            if (created?.id && !created.assigned_date) {
              await dbAdapter.updateById(
                COLLECTIONS.TASKS,
                created.id,
                { assigned_date: assignedDateTime },
                'id'
              );
            }
          })
        );
        showToast(
          selectedUids.length === 1
            ? 'Đã giao công việc thành công!'
            : `Đã giao công việc cho ${selectedUids.length} nhân sự thành công!`,
          'success'
        );
        await reloadApp();
      } catch (err) {
        showToast(err.message, 'error');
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
        const assignee = users.find((u) => u.uid === t.uid);
        const assigneeText = normalizeSearchText(
          `${assignee?.profile?.ho_ten || ''} ${assignee?.email || ''} ${t.uid}`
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
          const assignee = users.find((u) => u.uid === t.uid);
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
                  <span><i class="fa-solid fa-user mr-1 text-emerald-600"></i>${escapeHtml(assignee?.profile.ho_ten || assignee?.email || t.uid)}</span>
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
    const completeBtn = e.target.closest('[data-complete]');
    if (completeBtn) {
      try {
        await taskService.updateTaskStatus(
          completeBtn.dataset.complete,
          completeBtn.dataset.uid,
          WORK_STATUS.DONE
        );
        showToast('Đã xác nhận hoàn thành công việc!', 'success');
        await reloadApp();
      } catch (err) {
        showToast(err.message, 'error');
      }
      return;
    }

    const reopenBtn = e.target.closest('[data-reopen]');
    if (reopenBtn) {
      try {
        await taskService.updateTaskStatus(
          reopenBtn.dataset.reopen,
          reopenBtn.dataset.uid,
          WORK_STATUS.IN_PROGRESS
        );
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
      try {
        await taskService.deleteTask(deleteBtn.dataset.delete, deleteBtn.dataset.uid);
        showToast('Đã xóa công việc.', 'info');
        await reloadApp();
      } catch (err) {
        showToast(err.message, 'error');
      }
    }
  });
}