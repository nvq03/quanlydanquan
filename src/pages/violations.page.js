/**
- Trang Lỗi vi phạm (Định dạng ngày dd/mm/yyyy theo giờ Việt Nam).
- - Admin: Tìm kiếm user & ghi nhận lỗi vi phạm, xóa lỗi.
- - User: Xem các lỗi vi phạm của bản thân.
 */
import { violationService } from '../services/violation.service.js';
import { notificationService } from '../services/notification.service.js';
import { mountUserPicker } from '../components/userPicker.component.js';
import { escapeHtml, formatDate, renderSeverityBadge } from '../utils/format.util.js';
import { showToast } from '../utils/toast.util.js';
import {
  formatISOToVNDate,
  getVNDateValue,
  mountVNDateTimeControls,
  renderVNDateField,
} from '../utils/vn-datetime.util.js';

export function renderViolationsPage(container, state, reloadApp) {
  const { currentUser, users, violations } = state;
  const isAdmin = currentUser.admin === 1;
  const list = isAdmin ? violations : violations.filter((v) => v.uid === currentUser.uid);

  container.innerHTML = `
    <div class="space-y-6 animate-fade-in"> 
      ${isAdmin
      ? `
        <div class="bg-white rounded-2xl border border-slate-200 p-4 sm:p-6 shadow-sm">
          <h3 class="text-base font-bold text-slate-900 mb-4 flex items-center gap-2">
            <span class="w-8 h-8 rounded-lg bg-rose-100 text-rose-700 flex items-center justify-center text-sm shrink-0"><i class="fa-solid fa-triangle-exclamation"></i></span>
            <span>Ghi nhận lỗi vi phạm mới</span>
          </h3>
          <form id="create-violation-form" class="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label class="block text-xs font-semibold text-slate-600 mb-1.5">Tìm kiếm & Chọn lực lượng *</label>
              <div id="violation-user-picker"></div>
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label class="block text-xs font-semibold text-slate-600 mb-1.5">Ngày vi phạm *</label>
                ${renderVNDateField({
        id: 'violation-date',
        defaultToToday: true,
        required: true,
      })}
              </div>
              <div>
                <label class="block text-xs font-semibold text-slate-600 mb-1.5">Mức độ</label>
                <select name="severity" class="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 bg-white focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 outline-none">
                  <option value="Nhắc nhở">Nhắc nhở</option>
                  <option value="Trung bình">Trung bình</option>
                  <option value="Nghiêm trọng">Nghiêm trọng</option>
                </select>
              </div>
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-600 mb-1.5">Nội dung vi phạm *</label>
              <input name="content" type="text" required placeholder="VD: Vắng mặt không phép buổi tập huấn..." class="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 outline-none" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-600 mb-1.5">Hình thức xử lý</label>
              <input name="action" type="text" placeholder="VD: Kiểm điểm trước tiểu đội" class="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 outline-none" />
            </div>
            <div class="md:col-span-2 flex justify-end">
              <button type="submit" class="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold shadow-sm transition">
                <i class="fa-solid fa-pen-to-square mr-1.5"></i>Ghi nhận vi phạm
              </button>
            </div>
          </form>
        </div>
      `
      : ''
    }

      <div class="bg-white rounded-2xl border border-slate-200 p-4 sm:p-6">
        <h3 class="text-base font-bold text-slate-900 mb-4">${isAdmin ? 'Danh sách lỗi vi phạm toàn đơn vị' : 'Lỗi vi phạm cá nhân'} (${list.length})</h3>
        ${list.length === 0
      ? '<p class="py-10 text-center text-sm text-emerald-600 font-medium"><i class="fa-solid fa-award mr-1.5"></i>Không có lỗi vi phạm nào được ghi nhận.</p>'
      : `<div class="space-y-3">
              ${list
        .map((v) => {
          const u = users.find((x) => x.uid === v.uid);
          return `
                  <div class="p-4 rounded-xl border border-rose-100 bg-rose-50/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div class="space-y-1">
                      <div class="flex flex-wrap items-center gap-2">
                        <span class="font-bold text-sm text-slate-900">${escapeHtml(u?.profile.ho_ten || u?.email || v.uid)}</span>
                        ${renderSeverityBadge(v.severity)}
                        <span class="text-xs text-slate-500 whitespace-nowrap"><i class="fa-regular fa-calendar mr-1"></i>${formatDate(v.date)}</span>
                      </div>
                      <p class="text-sm text-slate-700">${escapeHtml(v.content)}</p>
                      ${v.action ? `<p class="text-xs text-slate-500"><strong>Xử lý:</strong> ${escapeHtml(v.action)}</p>` : ''}
                    </div>
                    ${isAdmin
              ? `<button type="button" data-delete-vio="${v.id}" class="self-start sm:self-center w-8 h-8 rounded-xl bg-white border border-rose-200 hover:bg-rose-100 text-rose-600 flex items-center justify-center transition"><i class="fa-solid fa-trash-can text-xs"></i></button>`
              : ''
            }
                  </div>
                `;
        })
        .join('')}
            </div>`
    }
      </div>
    </div>
  `;

  mountVNDateTimeControls(container);

  if (isAdmin) {
    const picker = mountUserPicker('violation-user-picker', users, {
      placeholder: 'Gõ tên hoặc email để chọn lực lượng...',
    });

    document.getElementById('create-violation-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);

      const violatorUid = picker.getSelectedUid();
      if (!violatorUid) {
        showToast('Vui lòng chọn lực lượng vi phạm.', 'error');
        return;
      }

      const violationDate = getVNDateValue('violation-date');
      if (!violationDate) {
        showToast('Ngày vi phạm không hợp lệ. Vui lòng nhập đúng định dạng dd/mm/yyyy.', 'error');
        return;
      }

      try {
        await violationService.createViolation({
          uid: violatorUid,
          date: violationDate,
          severity: fd.get('severity'),
          content: fd.get('content'),
          action: fd.get('action'),
          recorded_by: currentUser.uid,
        });

        // Gửi thông báo đẩy OneSignal cho Admin khi có lỗi vi phạm mới
        const violator = users.find((u) => u.uid === violatorUid);
        await notificationService.notifyViolationToAdmins({
          users,
          violatorName: violator?.profile?.ho_ten || violator?.email || 'Nhân sự',
          severity: fd.get('severity'),
          content: fd.get('content'),
          dateVN: formatISOToVNDate(violationDate),
          recorderUid: currentUser.uid,
        });

        showToast('Đã ghi nhận lỗi vi phạm.', 'warning');
        await reloadApp();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  }

  container.querySelectorAll('[data-delete-vio]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!confirm('Xóa bản ghi lỗi vi phạm này?')) return;
      try {
        await violationService.deleteViolation(btn.dataset.deleteVio);
        showToast('Đã xóa bản ghi vi phạm.', 'info');
        await reloadApp();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });
}