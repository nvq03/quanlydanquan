/**
- Trang Nhiệm vụ & Sự kiện (Định dạng ngày dd/mm/yyyy & giờ 24h Việt Nam).
- Admin tạo & chỉnh sửa lịch nhiệm vụ/sự kiện kèm lực lượng tham gia & liên kết (tùy chọn).
- Thông báo đẩy: Báo ngay khi tạo/cập nhật + hẹn giờ tự động báo đến toàn bộ nhân sự khi bắt đầu.
 */
import { COLLECTIONS } from '../models/schema.js';
import { dbAdapter } from '../services/storage.adapter.js';
import { eventService } from '../services/event.service.js';
import { notificationService } from '../services/notification.service.js';
import { mountUserPicker } from '../components/userPicker.component.js';
import { openModal } from '../components/modal.component.js';
import { escapeHtml, formatDateTime } from '../utils/format.util.js';
import { showToast } from '../utils/toast.util.js';
import {
  formatISOToVNDate,
  getVNDateTimeValue,
  mountVNDateTimeControls,
  renderVNDateTimeField,
} from '../utils/vn-datetime.util.js';

function normalizeEventLink(rawVal) {
  const str = String(rawVal || '').trim();
  if (!str) {
    return { valid: true, url: '' };
  }

  if (/\s/.test(str)) {
    return { valid: false, url: '' };
  }

  let candidate = str;
  if (!/^https?:\/\//i.test(candidate)) {
    if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(candidate)) {
      return { valid: false, url: '' };
    }
    if (!candidate.includes('.')) {
      return { valid: false, url: '' };
    }
    candidate = `https://${candidate}`;
  }

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return { valid: false, url: '' };
    }
    if (!parsed.hostname.includes('.') && parsed.hostname !== 'localhost') {
      return { valid: false, url: '' };
    }
    return { valid: true, url: parsed.href };
  } catch (_) {
    return { valid: false, url: '' };
  }
}

function getSafeDisplayLink(rawLink) {
  const res = normalizeEventLink(rawLink);
  return res.valid ? res.url : '';
}

function getEventParticipantUids(ev) {
  const raw = Array.isArray(ev?.participants)
    ? ev.participants
    : Array.isArray(ev?.participant_uids)
      ? ev.participant_uids
      : [];
  return [...new Set(raw.filter(Boolean))];
}

function formatParticipantsSummary(participantUids, users) {
  const uids = Array.isArray(participantUids) ? participantUids.filter(Boolean) : [];
  if (uids.length === 0) return '';

  const names = uids.map((uid) => {
    const found = users.find((u) => u.uid === uid);
    return found?.profile?.ho_ten || found?.email || uid;
  });

  if (users.length > 1 && names.length >= users.length) {
    return `Tất cả lực lượng (${names.length} đồng chí)`;
  }

  if (names.length <= 5) {
    return names.map(escapeHtml).join(', ');
  }

  const head = names.slice(0, 4).map(escapeHtml).join(', ');
  return `${head} và ${names.length - 4} đồng chí khác`;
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

export function renderEventsPage(container, state, reloadApp) {
  const { currentUser, users = [], events = [] } = state;
  const isAdmin = Number(currentUser?.admin) === 1;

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
              <p class="text-[11px] text-slate-400 mt-1">
                <i class="fa-regular fa-bell mr-1 text-emerald-600"></i>Nếu đặt ở tương lai (trong 30 ngày), hệ thống tự hẹn giờ thông báo lúc bắt đầu.
              </p>
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-600 mb-1.5">Lực lượng tham gia</label>
              <div id="event-participants-picker"></div>
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-600 mb-1.5">Địa điểm</label>
              <input name="location" type="text" placeholder="VD: Hội trường UBND phường" class="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 outline-none" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-600 mb-1.5">Nội dung / Ghi chú</label>
              <input name="description" type="text" placeholder="Thành phần tham dự, trang phục..." class="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 outline-none" />
            </div>
            <div class="lg:col-span-2">
              <label class="block text-xs font-semibold text-slate-600 mb-1.5">
                Liên kết <span class="font-normal text-slate-400">(Nếu có • VD: link họp, nhóm Zalo, tài liệu, bản đồ...)</span>
              </label>
              <div class="relative">
                <i class="fa-solid fa-link text-xs text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"></i>
                <input
                  name="link"
                  type="text"
                  placeholder="https://..."
                  class="w-full pl-9 pr-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 outline-none"
                />
              </div>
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
        .map((ev) => {
          const participantsText = formatParticipantsSummary(
            getEventParticipantUids(ev),
            users
          );
          const safeLink = getSafeDisplayLink(ev.link);
          return `
                <div class="p-5 rounded-2xl border border-slate-200 bg-slate-50/40 flex flex-col justify-between gap-3">
                  <div>
                    <div class="flex items-center justify-between gap-2 mb-2">
                      <span class="px-2.5 py-1 rounded-full text-xs font-bold whitespace-nowrap ${ev.type === 'Nhiệm vụ' ? 'bg-amber-100 text-amber-800' : 'bg-indigo-100 text-indigo-700'
            }">
                        <i class="fa-solid ${ev.type === 'Nhiệm vụ' ? 'fa-bullseye' : 'fa-calendar-star'} mr-1"></i>${escapeHtml(ev.type)}
                      </span>
                      ${isAdmin
              ? `<div class="flex items-center gap-1.5">
                              <button type="button" data-edit-event="${ev.id}" title="Chỉnh sửa nhiệm vụ / sự kiện" class="w-7 h-7 rounded-lg bg-sky-50 hover:bg-sky-100 text-sky-600 flex items-center justify-center transition">
                                <i class="fa-solid fa-pen-to-square text-xs"></i>
                              </button>
                              <button type="button" data-delete-event="${ev.id}" title="Xóa nhiệm vụ / sự kiện" class="w-7 h-7 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 flex items-center justify-center transition">
                                <i class="fa-solid fa-trash-can text-xs"></i>
                              </button>
                            </div>`
              : ''
            }
                    </div>
                    <h4 class="font-bold text-slate-900 text-base">${escapeHtml(ev.title)}</h4>
                    ${ev.description ? `<p class="text-xs text-slate-600 mt-1.5 leading-relaxed">${escapeHtml(ev.description)}</p>` : ''}
                  </div>
                  <div class="pt-3 border-t border-slate-200/70 space-y-1 text-xs text-slate-600">
                    <p><i class="fa-regular fa-clock text-emerald-600 w-4 text-center"></i> <strong>Bắt đầu:</strong> ${formatDateTime(ev.start_time)}</p>
                    ${participantsText ? `<p><i class="fa-solid fa-users text-indigo-600 w-4 text-center"></i> <strong>Người tham gia:</strong> ${participantsText}</p>` : ''}
                    ${ev.location ? `<p><i class="fa-solid fa-location-dot text-rose-500 w-4 text-center"></i> <strong>Địa điểm:</strong> ${escapeHtml(ev.location)}</p>` : ''}
                    ${safeLink
              ? `<p class="flex items-center gap-1.5 min-w-0">
                          <i class="fa-solid fa-link text-sky-600 w-4 text-center shrink-0"></i>
                          <strong class="shrink-0">Liên kết:</strong>
                          <a
                            href="${escapeHtml(safeLink)}"
                            target="_blank"
                            rel="noopener noreferrer"
                            class="text-sky-600 hover:text-sky-700 hover:underline truncate"
                          >${escapeHtml(safeLink)}</a>
                        </p>`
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

  mountVNDateTimeControls(container);

  let participantPicker = null;
  if (isAdmin) {
    participantPicker = mountUserPicker('event-participants-picker', users, {
      placeholder: 'Gõ tên hoặc chức vụ để chọn lực lượng (tùy chọn)...',
      multiple: true,
    });
  }

  function openEditEventModal(ev) {
    const initialUids = getEventParticipantUids(ev);

    const modal = openModal({
      title: 'Chỉnh sửa Nhiệm vụ / Sự kiện',
      bodyHtml: `
        <form id="edit-event-form" class="space-y-4">
          <div class="grid grid-cols-1 sm:grid-cols-12 gap-4">
            <div class="sm:col-span-8">
              <label class="block text-xs font-semibold text-slate-600 mb-1.5">Tiêu đề *</label>
              <input
                name="title"
                type="text"
                required
                value="${escapeHtml(ev.title || '')}"
                placeholder="VD: Tập huấn phòng cháy chữa cháy"
                class="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 outline-none"
              />
            </div>

            <div class="sm:col-span-4">
              <label class="block text-xs font-semibold text-slate-600 mb-1.5">Phân loại</label>
              <select
                name="type"
                class="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 bg-white focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 outline-none"
              >
                <option value="Nhiệm vụ" ${ev.type === 'Nhiệm vụ' ? 'selected' : ''}>Nhiệm vụ</option>
                <option value="Sự kiện" ${ev.type !== 'Nhiệm vụ' ? 'selected' : ''}>Sự kiện</option>
              </select>
            </div>
          </div>

          <div>
            <label class="block text-xs font-semibold text-slate-600 mb-1.5">Thời gian bắt đầu (Giờ Việt Nam) *</label>
            ${renderVNDateTimeField({
        id: 'edit-event-start',
        defaultToToday: false,
      })}
          </div>

          <div>
            <div class="flex items-center justify-between gap-2 mb-1.5">
              <label class="block text-xs font-semibold text-slate-600">Lực lượng tham gia</label>
              <span class="text-[11px] text-slate-400">Bấm × để xóa bớt hoặc chọn thêm người (tùy chọn)</span>
            </div>
            <div id="edit-event-participants-picker"></div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label class="block text-xs font-semibold text-slate-600 mb-1.5">Địa điểm</label>
              <input
                name="location"
                type="text"
                value="${escapeHtml(ev.location || '')}"
                placeholder="VD: Hội trường UBND phường"
                class="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 outline-none"
              />
            </div>

            <div>
              <label class="block text-xs font-semibold text-slate-600 mb-1.5">Nội dung / Ghi chú</label>
              <input
                name="description"
                type="text"
                value="${escapeHtml(ev.description || '')}"
                placeholder="Thành phần tham dự, trang phục..."
                class="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 outline-none"
              />
            </div>
          </div>

          <div>
            <label class="block text-xs font-semibold text-slate-600 mb-1.5">
              Liên kết <span class="font-normal text-slate-400">(Nếu có)</span>
            </label>
            <div class="relative">
              <i class="fa-solid fa-link text-xs text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"></i>
              <input
                name="link"
                type="text"
                value="${escapeHtml(ev.link || '')}"
                placeholder="https://..."
                class="w-full pl-9 pr-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 outline-none"
              />
            </div>
          </div>

          <div class="flex items-center justify-end gap-2 pt-3 border-t border-slate-200">
            <button
              type="button"
              id="cancel-edit-event-btn"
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

    const editParticipantsPicker = mountUserPicker('edit-event-participants-picker', users, {
      placeholder: 'Gõ tên hoặc chức vụ để thêm/bớt lực lượng (tùy chọn)...',
      multiple: true,
      initialSelected: initialUids,
    });

    mountVNDateTimeControls(document);
    fillVNDateTimeField('edit-event-start', ev.start_time);

    document.getElementById('cancel-edit-event-btn')?.addEventListener('click', () => {
      modal.close();
    });

    document.getElementById('edit-event-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);

      const title = String(fd.get('title') || '').trim();
      const type = String(fd.get('type') || 'Nhiệm vụ').trim();
      const location = String(fd.get('location') || '').trim();
      const description = String(fd.get('description') || '').trim();

      if (!title) {
        showToast('Vui lòng nhập tiêu đề nhiệm vụ / sự kiện.', 'error');
        return;
      }

      const startTime = getVNDateTimeValue('edit-event-start');
      if (!startTime) {
        showToast('Thời gian bắt đầu không hợp lệ. Vui lòng nhập đúng định dạng dd/mm/yyyy.', 'error');
        return;
      }

      const linkCheck = normalizeEventLink(fd.get('link'));
      if (!linkCheck.valid) {
        showToast('Liên kết không hợp lệ. Hãy nhập URL hợp lệ (VD: https://... hoặc zalo.me/...).', 'error');
        return;
      }
      const normalizedLink = linkCheck.url;

      const participantUids = [...new Set(editParticipantsPicker.getSelectedUids())];
      const docId = ev._docId || ev.id;

      try {
        if (ev.start_notification_id) {
          await notificationService.cancelScheduledNotification(ev.start_notification_id);
        }

        const startPush = await notificationService.notifyEventStartScheduled({
          users,
          participantUids,
          eventTitle: title,
          eventType: type,
          startTime,
          location,
          link: normalizedLink,
        });

        await dbAdapter.updateById(
          COLLECTIONS.EVENTS,
          docId,
          {
            title,
            type,
            start_time: startTime,
            end_time: '',
            participants: participantUids,
            location,
            description,
            link: normalizedLink,
            start_notification_id: startPush?.notificationId || '',
            updated_at: new Date().toISOString(),
          },
          'id'
        );

        const updatePush = await notificationService.notifyEventUpdated({
          users,
          participantUids,
          eventTitle: title,
          eventType: type,
          startTime,
          location,
          link: normalizedLink,
        });

        if (updatePush && updatePush.ok === false) {
          showToast(`Đã lưu thay đổi nhưng gửi thông báo cập nhật lỗi: ${updatePush.error}`, 'error');
        } else if (startPush?.error) {
          showToast(`Đã lưu thay đổi, nhưng chưa hẹn giờ thông báo bắt đầu: ${startPush.error}`, 'warning');
        } else if (startPush?.ok && !startPush?.skipped) {
          showToast('Đã lưu thay đổi, thông báo ngay và hẹn giờ nhắc lúc bắt đầu!', 'success');
        } else {
          showToast('Đã lưu thay đổi và thông báo đến tất cả mọi người!', 'success');
        }

        modal.close();
        await reloadApp();
      } catch (err) {
        showToast(err.message || 'Không thể cập nhật nhiệm vụ / sự kiện.', 'error');
      }
    });
  }

  document.getElementById('create-event-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);

    const title = String(fd.get('title') || '').trim();
    const type = String(fd.get('type') || 'Nhiệm vụ').trim();
    const location = String(fd.get('location') || '').trim();
    const description = String(fd.get('description') || '').trim();

    if (!title) {
      showToast('Vui lòng nhập tiêu đề nhiệm vụ / sự kiện.', 'error');
      return;
    }

    const startTime = getVNDateTimeValue('event-start');
    if (!startTime) {
      showToast('Thời gian bắt đầu không hợp lệ. Vui lòng nhập đúng định dạng dd/mm/yyyy.', 'error');
      return;
    }

    const linkCheck = normalizeEventLink(fd.get('link'));
    if (!linkCheck.valid) {
      showToast('Liên kết không hợp lệ. Hãy nhập URL hợp lệ (VD: https://... hoặc zalo.me/...).', 'error');
      return;
    }
    const normalizedLink = linkCheck.url;

    const participantUids = participantPicker ? participantPicker.getSelectedUids() : [];

    try {
      const created = await eventService.createEvent({
        title,
        type,
        start_time: startTime,
        end_time: '',
        participants: participantUids,
        location,
        description,
        link: normalizedLink,
        start_notification_id: '',
        created_by: currentUser.uid,
      });

      let createdId = typeof created === 'string' ? created : (created?._docId || created?.id);
      if (!createdId) {
        const latestEvents = await dbAdapter.getAll(COLLECTIONS.EVENTS);
        const matched = [...latestEvents]
          .reverse()
          .find((ev) => String(ev.title || '').trim() === title && ev.start_time === startTime);
        createdId = matched?._docId || matched?.id;
      }

      // Thông báo 1: gửi ngay khi vừa tạo nhiệm vụ / sự kiện
      const createPush = await notificationService.notifyEventCreated({
        users,
        participantUids,
        eventTitle: title,
        eventType: type,
        startTime,
        location,
        link: normalizedLink,
      });

      // Thông báo 2: hẹn giờ gửi đến toàn bộ người dùng đúng thời gian bắt đầu
      const startPush = await notificationService.notifyEventStartScheduled({
        users,
        participantUids,
        eventTitle: title,
        eventType: type,
        startTime,
        location,
        link: normalizedLink,
      });

      if (createdId) {
        await dbAdapter.updateById(
          COLLECTIONS.EVENTS,
          createdId,
          {
            participants: participantUids,
            link: normalizedLink,
            start_notification_id: startPush?.notificationId || '',
          },
          'id'
        );
      }

      if (createPush && createPush.ok === false) {
        showToast(`Đã tạo lịch nhưng gửi thông báo lỗi: ${createPush.error}`, 'error');
      } else if (startPush?.error) {
        showToast(
          `Đã tạo lịch và báo ngay, nhưng chưa hẹn giờ lúc bắt đầu: ${startPush.error}`,
          'warning'
        );
      } else if (startPush?.ok && !startPush?.skipped) {
        showToast('Đã tạo lịch, gửi thông báo ngay và hẹn giờ nhắc lúc bắt đầu!', 'success');
      } else {
        showToast('Đã tạo nhiệm vụ / sự kiện và gửi thông báo đến tất cả mọi người!', 'success');
      }

      await reloadApp();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  container.querySelectorAll('[data-edit-event]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const targetEvent = events.find((ev) => String(ev.id) === String(btn.dataset.editEvent));
      if (targetEvent) {
        openEditEventModal(targetEvent);
      }
    });
  });

  container.querySelectorAll('[data-delete-event]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!confirm('Xóa nhiệm vụ / sự kiện này?')) return;
      const targetEvent = events.find((ev) => String(ev.id) === String(btn.dataset.deleteEvent));
      try {
        if (targetEvent?.start_notification_id) {
          await notificationService.cancelScheduledNotification(targetEvent.start_notification_id);
        }
        await eventService.deleteEvent(btn.dataset.deleteEvent);
        showToast('Đã xóa thành công.', 'info');
        await reloadApp();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });
}