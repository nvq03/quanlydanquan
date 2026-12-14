/**
- Trang Nhiệm vụ & Sự kiện (Định dạng ngày dd/mm/yyyy & giờ 24h Việt Nam).
- Thời gian bắt đầu có thể chọn ngày giờ bất kỳ, nhưng phải nhỏ hơn thời gian kết thúc (nếu có).
 */
import { eventService } from '../services/event.service.js';
import { escapeHtml, formatDateTime } from '../utils/format.util.js';
import { showToast } from '../utils/toast.util.js';
import {
  getVNDateTimeValue,
  mountVNDateTimeControls,
  renderVNDateTimeField,
} from '../utils/vn-datetime.util.js';

export function renderEventsPage(container, state, reloadApp) {
  const { currentUser, events } = state;
  const isAdmin = currentUser.admin === 1;

  container.innerHTML = `
    <div class="space-y-6 animate-fade-in">
      ${isAdmin
      ? `
        <div class="bg-white rounded-2xl border border-slate-200 p-4 sm:p-6 shadow-sm">
          <h3 class="text-base font-bold text-slate-900 mb-4 flex items-center gap-2">
            <span class="w-8 h-8 rounded-lg bg-indigo-100 text-indigo-700 flex items-center justify-center text-sm shrink-0"><i class="fa-solid fa-calendar-plus"></i></span>
            <span>Tạo Nhiệm vụ / Sự kiện mới</span>
          </h3>
          <form id="create-event-form" class="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div>
              <label class="block text-xs font-semibold text-slate-600 mb-1.5">Tiêu đề *</label>
              <input name="title" type="text" required placeholder="VD: Tập huấn phòng cháy chữa cháy" class="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 outline-none" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-600 mb-1.5">Phân loại</label>
              <select name="type" class="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 bg-white focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 outline-none">
                <option value="Nhiệm vụ">Nhiệm vụ</option>
                <option value="Sự kiện">Sự kiện</option>
              </select>
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-600 mb-1.5">Thời gian bắt đầu (Giờ Việt Nam) *</label>
              ${renderVNDateTimeField({
        id: 'event-start',
        defaultToToday: true,
      })}
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-600 mb-1.5">Thời gian kết thúc (Giờ Việt Nam)</label>
              ${renderVNDateTimeField({
        id: 'event-end',
        defaultToToday: false,
        allowEmpty: true,
      })}
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-600 mb-1.5">Địa điểm</label>
              <input name="location" type="text" placeholder="VD: Hội trường UBND phường" class="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 outline-none" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-600 mb-1.5">Nội dung / Ghi chú</label>
              <input name="description" type="text" placeholder="Thành phần tham dự, trang phục..." class="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 outline-none" />
            </div>
            <div class="lg:col-span-2 flex justify-end">
              <button type="submit" class="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold shadow-sm transition">
                <i class="fa-solid fa-plus mr-1.5"></i>Tạo lịch ngay
              </button>
            </div>
          </form>
        </div>
      `
      : ''
    }

      <div class="bg-white rounded-2xl border border-slate-200 p-4 sm:p-6">
        <h3 class="text-base font-bold text-slate-900 mb-4">Lịch Nhiệm vụ & Sự kiện (${events.length})</h3>
        ${events.length === 0
      ? '<p class="py-10 text-center text-sm text-slate-400">Chưa có nhiệm vụ hay sự kiện nào.</p>'
      : `<div class="grid grid-cols-1 md:grid-cols-2 gap-4">
              ${events
        .map(
          (ev) => `
                <div class="p-5 rounded-2xl border border-slate-200 bg-slate-50/40 flex flex-col justify-between gap-3">
                  <div>
                    <div class="flex items-center justify-between gap-2 mb-2">
                      <span class="px-2.5 py-1 rounded-full text-xs font-bold whitespace-nowrap ${ev.type === 'Nhiệm vụ' ? 'bg-amber-100 text-amber-800' : 'bg-indigo-100 text-indigo-700'
            }">
                        <i class="fa-solid ${ev.type === 'Nhiệm vụ' ? 'fa-bullseye' : 'fa-calendar-star'} mr-1"></i>${escapeHtml(ev.type)}
                      </span>
                      ${isAdmin
              ? `<button type="button" data-delete-event="${ev.id}" class="text-rose-500 hover:text-rose-700 text-xs px-2 py-1 rounded-lg hover:bg-rose-50 transition"><i class="fa-solid fa-trash-can"></i></button>`
              : ''
            }
                    </div>
                    <h4 class="font-bold text-slate-900 text-base">${escapeHtml(ev.title)}</h4>
                    ${ev.description ? `<p class="text-xs text-slate-600 mt-1.5 leading-relaxed">${escapeHtml(ev.description)}</p>` : ''}
                  </div>
                  <div class="pt-3 border-t border-slate-200/70 space-y-1 text-xs text-slate-600">
                    <p><i class="fa-regular fa-clock text-emerald-600 w-4"></i> <strong>Bắt đầu:</strong> ${formatDateTime(ev.start_time)}</p>
                    ${ev.end_time ? `<p><i class="fa-solid fa-hourglass-end text-amber-600 w-4"></i> <strong>Kết thúc:</strong> ${formatDateTime(ev.end_time)}</p>` : ''}
                    ${ev.location ? `<p><i class="fa-solid fa-location-dot text-rose-500 w-4"></i> <strong>Địa điểm:</strong> ${escapeHtml(ev.location)}</p>` : ''}
                  </div>
                </div>
              `
        )
        .join('')}
            </div>`
    }
      </div>
    </div>
  `;

  mountVNDateTimeControls(container);

  document.getElementById('create-event-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);

    const startTime = getVNDateTimeValue('event-start');
    if (!startTime) {
      showToast('Thời gian bắt đầu không hợp lệ. Vui lòng nhập đúng định dạng dd/mm/yyyy.', 'error');
      return;
    }

    const endTime = getVNDateTimeValue('event-end');
    if (endTime === null) {
      showToast('Thời gian kết thúc không hợp lệ. Vui lòng nhập đúng định dạng dd/mm/yyyy.', 'error');
      return;
    }

    // Cho phép chọn thời gian bắt đầu bất kỳ, chỉ yêu cầu nhỏ hơn thời gian kết thúc
    if (endTime && startTime >= endTime) {
      showToast('Thời gian bắt đầu phải nhỏ hơn thời gian kết thúc.', 'error');
      return;
    }

    try {
      await eventService.createEvent({
        title: fd.get('title'),
        type: fd.get('type'),
        start_time: startTime,
        end_time: endTime,
        location: fd.get('location'),
        description: fd.get('description'),
        created_by: currentUser.uid,
      });
      showToast('Đã tạo nhiệm vụ / sự kiện thành công!', 'success');
      await reloadApp();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  container.querySelectorAll('[data-delete-event]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!confirm('Xóa nhiệm vụ / sự kiện này?')) return;
      try {
        await eventService.deleteEvent(btn.dataset.deleteEvent);
        showToast('Đã xóa thành công.', 'info');
        await reloadApp();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });
}