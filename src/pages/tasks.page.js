/**
 * Trang Quản lý Công việc.
 * - Admin: Tạo công việc, tìm kiếm & chọn user để giao việc, xóa/đổi trạng thái.
 * - User: Xem tiến trình công việc được giao, nhấn "Hoàn thành" hoặc "Đang xử lý".
 */
import { taskService } from '../services/task.service.js';
import { WORK_STATUS } from '../models/schema.js';
import { mountUserPicker } from '../components/userPicker.component.js';
import { escapeHtml, formatDateTime, renderWorkStatusBadge } from '../utils/format.util.js';
import { showToast } from '../utils/toast.util.js';

export function renderTasksPage(container, state, reloadApp) {
  const { currentUser, users, tasks } = state;
  const isAdmin = currentUser.admin === 1;
  let filterStatus = 'all';

  function render() {
    const baseList = isAdmin ? tasks : tasks.filter((t) => t.uid === currentUser.uid);
    const filtered = filterStatus === 'all' ? baseList : baseList.filter((t) => t.status === filterStatus);

    container.innerHTML = `
      <div class="space-y-6 animate-fade-in">
        ${
          isAdmin
            ? `
          <!-- Admin: Giao công việc -->
          <div class="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
            <h3 class="text-base font-bold text-slate-900 mb-4 flex items-center gap-2">
              <span class="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center text-sm"><i class="fa-solid fa-plus"></i></span>
              Giao công việc mới cho nhân sự
            </h3>
            <form id="create-task-form" class="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label class="block text-xs font-semibold text-slate-600 mb-1.5">Tên công việc *</label>
                <input name="title" type="text" required placeholder="VD: Trực ban cổng chính ca sáng" class="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 outline-none" />
              </div>
              <div>
                <label class="block text-xs font-semibold text-slate-600 mb-1.5">Tìm kiếm & Chọn nhân sự *</label>
                <div id="task-user-picker"></div>
              </div>
              <div>
                <label class="block text-xs font-semibold text-slate-600 mb-1.5">Hạn hoàn thành</label>
                <input name="deadline" type="datetime-local" class="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 outline-none" />
              </div>
              <div>
                <label class="block text-xs font-semibold text-slate-600 mb-1.5">Mô tả chi tiết</label>
                <input name="description" type="text" placeholder="Ghi chú yêu cầu cụ thể..." class="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 outline-none" />
              </div>
              <div class="md:col-span-2 flex justify-end">
                <button type="submit" class="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold shadow-sm transition">
                  <i class="fa-solid fa-paper-plane mr-1.5"></i>Giao công việc
                </button>
              </div>
            </form>
          </div>
        `
            : ''
        }

        <!-- Danh sách công việc -->
        <div class="bg-white rounded-2xl border border-slate-200 p-6">
          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
            <h3 class="text-base font-bold text-slate-900">
              ${isAdmin ? 'Danh sách công việc toàn đơn vị' : 'Tiến trình công việc của tôi'} (${filtered.length})
            </h3>
            <div class="flex flex-wrap gap-1.5">
              ${[
                { id: 'all', label: 'Tất cả' },
                { id: WORK_STATUS.IN_PROGRESS, label: 'Đang xử lý' },
                { id: WORK_STATUS.DONE, label: 'Hoàn thành' },
              ]
                .map(
                  (f) => `
                <button type="button" data-filter="${f.id}" class="px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                    filterStatus === f.id ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }">${f.label}</button>
              `
                )
                .join('')}
            </div>
          </div>

          ${
            filtered.length === 0
              ? '<div class="py-12 text-center text-slate-400 text-sm"><i class="fa-regular fa-folder-open text-3xl mb-2 block"></i>Chưa có công việc nào trong mục này.</div>'
              : `<div class="space-y-3">
                ${filtered
                  .map((t) => {
                    const assignee = users.find((u) => u.uid === t.uid);
                    const isDone = t.status === WORK_STATUS.DONE;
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
                          <span><i class="fa-regular fa-clock mr-1 text-amber-600"></i>Hạn: ${formatDateTime(t.deadline)}</span>
                        </div>
                      </div>

                      <div class="flex items-center gap-2 shrink-0">
                        ${
                          !isDone
                            ? `
                          <button type="button" data-complete="${t.id}" data-uid="${t.uid}" class="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition">
                            <i class="fa-solid fa-check mr-1"></i>Hoàn thành
                          </button>
                        `
                            : `
                          <button type="button" data-reopen="${t.id}" data-uid="${t.uid}" class="px-3 py-2 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-800 text-xs font-semibold transition">
                            <i class="fa-solid fa-rotate-left mr-1"></i>Mở lại
                          </button>
                        `
                        }
                        ${
                          isAdmin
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
              </div>`
          }
        </div>
      </div>
    `;

    // Mount picker cho Admin
    let picker = null;
    if (isAdmin) {
      picker = mountUserPicker('task-user-picker', users, {
        placeholder: 'Gõ tên hoặc chức vụ để tìm người nhận việc...',
      });

      document.getElementById('create-task-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        try {
          await taskService.createTask({
            uid: picker.getSelectedUid(),
            title: fd.get('title'),
            description: fd.get('description'),
            deadline: fd.get('deadline'),
            assigned_by: currentUser.uid,
          });
          showToast('Đã giao công việc thành công!', 'success');
          await reloadApp();
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    }

    // Filter buttons
    container.querySelectorAll('[data-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        filterStatus = btn.getAttribute('data-filter');
        render();
      });
    });

    // Complete task
    container.querySelectorAll('[data-complete]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          await taskService.updateTaskStatus(btn.dataset.complete, btn.dataset.uid, WORK_STATUS.DONE);
          showToast('Đã xác nhận hoàn thành công việc!', 'success');
          await reloadApp();
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });

    // Reopen task
    container.querySelectorAll('[data-reopen]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          await taskService.updateTaskStatus(btn.dataset.reopen, btn.dataset.uid, WORK_STATUS.IN_PROGRESS);
          showToast('Đã chuyển công việc về trạng thái Đang xử lý.', 'info');
          await reloadApp();
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });

    // Delete task
    container.querySelectorAll('[data-delete]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!confirm('Bạn có chắc muốn xóa công việc này?')) return;
        try {
          await taskService.deleteTask(btn.dataset.delete, btn.dataset.uid);
          showToast('Đã xóa công việc.', 'info');
          await reloadApp();
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });
  }

  render();
}
