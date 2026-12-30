/**
- Trang Quản lý Công việc (Định dạng ngày dd/mm/yyyy & giờ 24h Việt Nam).
- - Tối ưu dung lượng Firebase Spark: Nén ảnh 800px (JPEG 0.6) + công cụ dọn ảnh công việc đã hoàn thành.
- - Thông báo đẩy: Báo ngay khi giao việc + hẹn giờ tự động báo lúc công việc bắt đầu (và hủy/hẹn lại khi sửa, xóa, hoàn thành, làm lại).
- - Công việc chưa đến giờ bắt đầu hiển thị nhãn "Chưa đến giờ" và không tính nhân sự vào trạng thái "Đang làm".
- - Admin: Tạo công việc (kèm 0/1/nhiều ảnh), chỉnh sửa công việc, yêu cầu "Làm lại" (gửi thông báo đẩy cho User), lọc & xóa công việc.
- - User & Admin: Nhấn vào công việc để xem chi tiết đầy đủ kèm hình ảnh phóng to; nhấn "Hoàn thành" công việc.
 */
import { COLLECTIONS, WORK_STATUS } from '../models/schema.js';
import { dbAdapter } from '../services/storage.adapter.js';
import {
  getTaskAssigneeUids,
  hasTaskStarted,
  isTaskUpcoming,
  taskService,
} from '../services/task.service.js';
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

const TASK_IMAGE_MAX_DIM = 800;
const TASK_IMAGE_QUALITY = 0.6;
const MAX_IMAGES_PER_TASK = 6;
const MAX_IMAGES_PAYLOAD_CHARS = 650000;
const OLD_COMPLETED_DAYS = 30;

function normalizeSearchText(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim();
}

function formatStartDateTimeDisplay(rawVal) {
  const str = String(rawVal || '').trim();
  if (!str) return '';
  if (str.includes('T')) return formatDateTime(str);
  return formatISOToVNDate(str);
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

function formatBytesLabel(bytes) {
  const num = Number(bytes) || 0;
  if (num < 1024) return `${num} B`;
  if (num < 1024 * 1024) return `${(num / 1024).toFixed(1)} KB`;
  return `${(num / (1024 * 1024)).toFixed(2)} MB`;
}

function getTaskImages(task) {
  if (!Array.isArray(task?.images)) return [];
  return task.images.filter((src) => typeof src === 'string' && src.trim().length > 0);
}

function getTaskImagesBytes(task) {
  return getTaskImages(task).reduce((sum, src) => sum + src.length, 0);
}

function getTaskReferenceTimestamp(task) {
  const candidates = [task?.updated_at, task?.assigned_date, task?.created_at];
  for (const raw of candidates) {
    if (!raw) continue;
    const parsed = Date.parse(String(raw));
    if (!Number.isNaN(parsed)) return parsed;
  }
  return 0;
}

function estimateTasksImageStats(tasks = []) {
  const cutoffMs = Date.now() - OLD_COMPLETED_DAYS * 24 * 60 * 60 * 1000;
  let totalImagesCount = 0;
  let totalBytes = 0;
  const tasksWithImages = [];
  const completedTasksWithImages = [];
  const oldCompletedTasksWithImages = [];

  for (const t of tasks) {
    const imgs = getTaskImages(t);
    if (imgs.length === 0) continue;

    const bytes = imgs.reduce((sum, s) => sum + s.length, 0);
    totalImagesCount += imgs.length;
    totalBytes += bytes;
    tasksWithImages.push(t);

    if (t.status === WORK_STATUS.DONE) {
      completedTasksWithImages.push(t);
      const refTs = getTaskReferenceTimestamp(t);
      if (refTs > 0 && refTs <= cutoffMs) {
        oldCompletedTasksWithImages.push(t);
      }
    }
  }

  return {
    totalImagesCount,
    totalBytes,
    tasksWithImages,
    completedTasksWithImages,
    oldCompletedTasksWithImages,
  };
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

function resolveAssignerName(task, users, fallbackUser) {
  if (task?.assigned_by_name) return task.assigned_by_name;
  if (task?.assigned_by) {
    const found = (users || []).find((u) => u.uid === task.assigned_by);
    if (found) return found.profile?.ho_ten || found.email;
  }
  return fallbackUser?.profile?.ho_ten || fallbackUser?.email || 'Chỉ huy';
}

function compressTaskImage(file, maxDimension = TASK_IMAGE_MAX_DIM, quality = TASK_IMAGE_QUALITY) {
  return new Promise((resolve, reject) => {
    if (!file || !file.type.startsWith('image/')) {
      reject(new Error(`Tệp "${file?.name || ''}" không phải là hình ảnh hợp lệ.`));
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      reject(new Error(`Ảnh "${file.name}" vượt quá 15MB.`));
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDimension || height > maxDimension) {
          if (width >= height) {
            height = Math.round((height * maxDimension) / width);
            width = maxDimension;
          } else {
            width = Math.round((width * maxDimension) / height);
            height = maxDimension;
          }
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');

        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);

        let dataUrl = canvas.toDataURL('image/jpeg', quality);
        if (dataUrl.length > 140000) {
          dataUrl = canvas.toDataURL('image/jpeg', 0.48);
        }
        resolve(dataUrl);
      };
      img.onerror = () => reject(new Error(`Không thể đọc ảnh "${file.name}".`));
      img.src = reader.result;
    };
    reader.onerror = () => reject(new Error(`Lỗi tải tệp "${file.name}".`));
    reader.readAsDataURL(file);
  });
}

async function processSelectedImageFiles(fileList, existingImages = []) {
  const files = Array.from(fileList || []).filter((f) => f.type.startsWith('image/'));
  if (files.length === 0) {
    showToast('Vui lòng chọn tệp hình ảnh (JPG, PNG, WEBP...).', 'error');
    return existingImages;
  }

  if (existingImages.length >= MAX_IMAGES_PER_TASK) {
    showToast(`Mỗi công việc chỉ đính kèm tối đa ${MAX_IMAGES_PER_TASK} ảnh để tiết kiệm dung lượng.`, 'warning');
    return existingImages;
  }

  const nextImages = [...existingImages];
  let currentTotalChars = nextImages.reduce((sum, item) => sum + item.length, 0);
  let addedCount = 0;

  for (const file of files) {
    if (nextImages.length >= MAX_IMAGES_PER_TASK) {
      showToast(`Đã đạt tối đa ${MAX_IMAGES_PER_TASK} ảnh cho mỗi công việc.`, 'warning');
      break;
    }

    try {
      const dataUrl = await compressTaskImage(file, TASK_IMAGE_MAX_DIM, TASK_IMAGE_QUALITY);
      if (currentTotalChars + dataUrl.length > MAX_IMAGES_PAYLOAD_CHARS) {
        showToast(
          `Đã đạt giới hạn dung lượng an toàn (đã thêm ${addedCount}/${files.length} ảnh).`,
          'warning'
        );
        break;
      }
      nextImages.push(dataUrl);
      currentTotalChars += dataUrl.length;
      addedCount += 1;
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  return nextImages;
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
  const nowMs = Date.now();

  let nextWorkStatus = WORK_STATUS.NONE;
  if (userTasks.some((t) => hasTaskStarted(t, nowMs))) {
    nextWorkStatus = WORK_STATUS.IN_PROGRESS;
  } else if (userTasks.some((t) => t.status === WORK_STATUS.DONE)) {
    nextWorkStatus = WORK_STATUS.DONE;
  }

  await dbAdapter.updateById(COLLECTIONS.USERS, uid, { cong_viec: nextWorkStatus }, 'uid');
}

/**
- Xác nhận hoàn thành công việc (dùng được cho cả User được giao việc và Admin)
 */
async function markTaskCompleted(task, currentUser) {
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

  const isAdmin = Number(currentUser?.admin) === 1;
  const uidsToSync = isAdmin
    ? assigneeUids
    : assigneeUids.filter((uid) => uid === currentUser.uid);

  await Promise.all(
    uidsToSync.map((uid) => syncUserWorkStatusByUid(uid).catch(() => { }))
  );
}

/**
- Chuyển công việc về Đang xử lý (Làm lại)
 */
async function reopenTaskForRedo(task, currentUser, users = []) {
  const assigneeUids = getTaskAssigneeUids(task);
  const docId = task._docId || task.id;
  const isAdmin = Number(currentUser?.admin) === 1;
  const assignerName = resolveAssignerName(task, users, currentUser);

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

  await dbAdapter.updateById(
    COLLECTIONS.TASKS,
    docId,
    {
      status: WORK_STATUS.IN_PROGRESS,
      start_notification_id: nextStartNotificationId,
      updated_at: new Date().toISOString(),
    },
    'id'
  );

  const uidsToSync = isAdmin
    ? assigneeUids
    : assigneeUids.filter((uid) => uid === currentUser.uid);

  await Promise.all(
    uidsToSync.map((uid) => syncUserWorkStatusByUid(uid).catch(() => { }))
  );

  if (isAdmin) {
    await notificationService.notifyTaskRedo({
      recipientUids: assigneeUids,
      taskTitle: task.title || '',
      reviewerName: currentUser.profile?.ho_ten || currentUser.email,
    });
  }
}

export function renderTasksPage(container, state, reloadApp) {
  const { currentUser, users, tasks } = state;
  const isAdmin = Number(currentUser.admin) === 1;
  const baseList = isAdmin
    ? tasks
    : tasks.filter((t) => getTaskAssigneeUids(t).includes(currentUser.uid));
  const imageStats = isAdmin ? estimateTasksImageStats(tasks) : null;
  let filterStatus = 'all';
  let createImages = [];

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
                <label class="block text-xs font-semibold text-slate-600 mb-1.5">Thời gian bắt đầu công việc (Giờ Việt Nam) *</label>
                ${renderVNDateTimeField({
        id: 'task-assigned-datetime',
        defaultToToday: true,
      })}
                <p class="text-[11px] text-slate-400 mt-1">
                  <i class="fa-regular fa-bell mr-1 text-emerald-600"></i>Nếu đặt ở tương lai, nhân sự vẫn ở trạng thái chờ đến giờ mới chuyển sang đang làm và hệ thống tự hẹn giờ nhắc.
                </p>
              </div>

              <div>
                <label class="block text-xs font-semibold text-slate-600 mb-1.5">Mô tả chi tiết</label>
                <textarea
                  name="description"
                  rows="2"
                  placeholder="Ghi chú yêu cầu cụ thể..."
                  class="w-full px-3.5 py-2 text-sm rounded-xl border border-slate-200 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 outline-none resize-y"
                ></textarea>
              </div>
            </div>

            <!-- Upload hình ảnh minh họa -->
            <div>
              <div class="flex items-center justify-between gap-2 mb-1.5">
                <label class="block text-xs font-semibold text-slate-600">
                  Hình ảnh minh họa nhiệm vụ <span class="font-normal text-slate-400">(Tùy chọn • Tối đa ${MAX_IMAGES_PER_TASK} ảnh, tự động nén nhẹ)</span>
                </label>
                <button
                  type="button"
                  id="create-task-clear-images"
                  class="hidden text-xs font-semibold text-rose-600 hover:text-rose-700 transition"
                >
                  <i class="fa-solid fa-trash-can mr-1"></i>Xóa tất cả ảnh
                </button>
              </div>

              <div
                id="create-task-dropzone"
                class="rounded-xl border border-dashed border-slate-300 hover:border-emerald-500 bg-slate-50/60 hover:bg-emerald-50/30 p-3.5 transition cursor-pointer"
              >
                <input
                  id="create-task-images-input"
                  type="file"
                  accept="image/*"
                  multiple
                  class="hidden"
                />
                <div class="flex flex-wrap items-center justify-between gap-3">
                  <div class="flex items-center gap-3">
                    <span class="w-9 h-9 rounded-xl bg-white border border-slate-200 text-emerald-600 flex items-center justify-center shrink-0">
                      <i class="fa-regular fa-images"></i>
                    </span>
                    <div>
                      <p class="text-xs font-semibold text-slate-700">Bấm để chọn ảnh hoặc kéo thả ảnh vào đây</p>
                      <p class="text-[11px] text-slate-400">Hỗ trợ chọn 1 hoặc nhiều ảnh (tự nén ~80–110 KB/ảnh) hoặc bỏ trống</p>
                    </div>
                  </div>
                  <span
                    id="create-task-pick-label"
                    class="px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-semibold text-slate-700 shrink-0"
                  >
                    <i class="fa-solid fa-upload mr-1 text-emerald-600"></i>Chọn ảnh
                  </span>
                </div>
              </div>

              <div id="create-task-images-preview" class="hidden grid grid-cols-3 sm:grid-cols-5 md:grid-cols-6 gap-2.5 mt-3"></div>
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
        <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-3 mb-4">
          <div>
            <h3 class="text-base font-bold text-slate-900">
              ${isAdmin ? 'Danh sách công việc toàn đơn vị' : 'Tiến trình công việc của tôi'}
              <span id="task-list-count" class="text-slate-500 font-semibold">(${baseList.length})</span>
            </h3>
            <p class="text-[11px] text-slate-400 mt-0.5">Nhấn vào công việc bất kỳ để xem chi tiết nội dung và hình ảnh đính kèm</p>
          </div>

          <div class="flex flex-wrap items-center gap-2">
            ${isAdmin && imageStats
      ? `
              <button
                type="button"
                id="open-cleanup-images-btn"
                title="Dọn bớt hình ảnh của công việc đã hoàn thành để tiết kiệm dung lượng Firebase miễn phí"
                class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200/80 transition"
              >
                <i class="fa-solid fa-broom text-amber-600"></i>
                <span>Dọn ảnh cũ (${formatBytesLabel(imageStats.totalBytes)})</span>
              </button>
            `
      : ''
    }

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
        </div>

        <!-- Thanh tìm kiếm theo tên, ngày bắt đầu và nội dung công việc -->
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
                placeholder="Bắt đầu: dd/mm/yyyy"
                title="Lọc theo ngày bắt đầu công việc (dd/mm/yyyy)"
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

  function openCleanupImagesModal() {
    const stats = estimateTasksImageStats(tasks);
    const oldBytes = stats.oldCompletedTasksWithImages.reduce(
      (sum, t) => sum + getTaskImagesBytes(t),
      0
    );
    const allCompletedBytes = stats.completedTasksWithImages.reduce(
      (sum, t) => sum + getTaskImagesBytes(t),
      0
    );

    const modal = openModal({
      title: 'Dọn dẹp ảnh đính kèm để tiết kiệm dung lượng',
      bodyHtml: `
        <div class="space-y-4">
          <div class="p-4 rounded-xl bg-slate-50 border border-slate-200/80 space-y-2">
            <div class="flex items-center justify-between text-xs">
              <span class="text-slate-500 font-medium">Dung lượng ảnh công việc hiện tại:</span>
              <span class="font-extrabold text-slate-900">${formatBytesLabel(stats.totalBytes)} / 1.024 MB</span>
            </div>
            <div class="w-full h-2 rounded-full bg-slate-200 overflow-hidden">
              <div
                class="h-full bg-emerald-500 rounded-full transition-all"
                style="width: ${Math.min(100, Math.max(2, (stats.totalBytes / (1024 * 1024 * 1024)) * 100)).toFixed(2)}%"
              ></div>
            </div>
            <p class="text-[11px] text-slate-500">
              Đang lưu <strong>${stats.totalImagesCount} ảnh</strong> trên <strong>${stats.tasksWithImages.length} công việc</strong>. Việc dọn ảnh chỉ xóa tệp hình ảnh, toàn bộ tiêu đề và lịch sử công việc vẫn giữ nguyên.
            </p>
          </div>

          <div class="space-y-2.5">
            <div class="p-3.5 rounded-xl border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p class="text-sm font-bold text-slate-800">1. Việc đã hoàn thành trên ${OLD_COMPLETED_DAYS} ngày</p>
                <p class="text-xs text-slate-500 mt-0.5">
                  Tìm thấy <strong>${stats.oldCompletedTasksWithImages.length} công việc</strong> • Giải phóng <strong>${formatBytesLabel(oldBytes)}</strong>
                </p>
              </div>
              <button
                type="button"
                id="cleanup-old-completed-btn"
                ${stats.oldCompletedTasksWithImages.length === 0 ? 'disabled' : ''}
                class="px-3.5 py-2 rounded-xl text-xs font-semibold transition whitespace-nowrap ${stats.oldCompletedTasksWithImages.length === 0
          ? 'bg-slate-100 text-slate-400 cursor-not-allowed'
          : 'bg-amber-600 hover:bg-amber-700 text-white shadow-sm'
        }"
              >
                <i class="fa-solid fa-broom mr-1"></i>Dọn ảnh trên ${OLD_COMPLETED_DAYS} ngày
              </button>
            </div>

            <div class="p-3.5 rounded-xl border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p class="text-sm font-bold text-slate-800">2. Tất cả việc đã hoàn thành</p>
                <p class="text-xs text-slate-500 mt-0.5">
                  Tìm thấy <strong>${stats.completedTasksWithImages.length} công việc</strong> • Giải phóng <strong>${formatBytesLabel(allCompletedBytes)}</strong>
                </p>
              </div>
              <button
                type="button"
                id="cleanup-all-completed-btn"
                ${stats.completedTasksWithImages.length === 0 ? 'disabled' : ''}
                class="px-3.5 py-2 rounded-xl text-xs font-semibold transition whitespace-nowrap ${stats.completedTasksWithImages.length === 0
          ? 'bg-slate-100 text-slate-400 cursor-not-allowed'
          : 'bg-rose-600 hover:bg-rose-700 text-white shadow-sm'
        }"
              >
                <i class="fa-solid fa-trash-can mr-1"></i>Dọn tất cả việc đã xong
              </button>
            </div>
          </div>

          <div class="flex justify-end pt-2 border-t border-slate-200">
            <button
              type="button"
              id="close-cleanup-modal-btn"
              class="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition"
            >
              Đóng
            </button>
          </div>
        </div>
      `,
    });

    async function runCleanup(targetTasks, freedBytes) {
      if (!targetTasks || targetTasks.length === 0) return;
      if (
        !confirm(
          `Xóa toàn bộ ảnh đính kèm của ${targetTasks.length} công việc đã hoàn thành (giải phóng ${formatBytesLabel(freedBytes)})? Nội dung chữ của công việc vẫn được giữ nguyên.`
        )
      ) {
        return;
      }

      try {
        await Promise.all(
          targetTasks.map((t) =>
            dbAdapter.updateById(
              COLLECTIONS.TASKS,
              t._docId || t.id,
              {
                images: [],
                images_cleaned_at: new Date().toISOString(),
              },
              'id'
            )
          )
        );
        showToast(
          `Đã dọn ảnh của ${targetTasks.length} công việc, giải phóng ${formatBytesLabel(freedBytes)}!`,
          'success'
        );
        modal.close();
        await reloadApp();
      } catch (err) {
        showToast(err.message || 'Không thể dọn ảnh công việc.', 'error');
      }
    }

    document.getElementById('cleanup-old-completed-btn')?.addEventListener('click', () => {
      runCleanup(stats.oldCompletedTasksWithImages, oldBytes);
    });

    document.getElementById('cleanup-all-completed-btn')?.addEventListener('click', () => {
      runCleanup(stats.completedTasksWithImages, allCompletedBytes);
    });

    document.getElementById('close-cleanup-modal-btn')?.addEventListener('click', () => {
      modal.close();
    });
  }

  document.getElementById('open-cleanup-images-btn')?.addEventListener('click', openCleanupImagesModal);

  if (isAdmin) {
    const picker = mountUserPicker('task-user-picker', users, {
      placeholder: 'Gõ tên hoặc chức vụ để tìm người nhận việc...',
      multiple: true,
    });

    const dropzone = document.getElementById('create-task-dropzone');
    const fileInput = document.getElementById('create-task-images-input');
    const previewContainer = document.getElementById('create-task-images-preview');
    const clearAllImagesBtn = document.getElementById('create-task-clear-images');
    const pickLabel = document.getElementById('create-task-pick-label');

    function renderCreateImagePreviews() {
      if (!previewContainer) return;
      clearAllImagesBtn?.classList.toggle('hidden', createImages.length === 0);
      if (pickLabel) {
        pickLabel.innerHTML =
          createImages.length > 0
            ? `<i class="fa-solid fa-plus mr-1 text-emerald-600"></i>Thêm ảnh (${createImages.length}/${MAX_IMAGES_PER_TASK})`
            : `<i class="fa-solid fa-upload mr-1 text-emerald-600"></i>Chọn ảnh`;
      }

      if (createImages.length === 0) {
        previewContainer.classList.add('hidden');
        previewContainer.innerHTML = '';
        return;
      }

      previewContainer.classList.remove('hidden');
      previewContainer.innerHTML = createImages
        .map(
          (src, idx) => `
          <div class="relative group aspect-square rounded-xl overflow-hidden border border-slate-200 bg-slate-100">
            <img
              src="${escapeHtml(src)}"
              alt="Ảnh xem trước ${idx + 1}"
              data-preview-create-img="${idx}"
              class="w-full h-full object-cover cursor-zoom-in"
            />
            <button
              type="button"
              data-remove-create-img="${idx}"
              title="Xóa ảnh này"
              class="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-rose-600 hover:bg-rose-700 text-white text-xs flex items-center justify-center shadow transition"
            >
              <i class="fa-solid fa-xmark"></i>
            </button>
          </div>
        `
        )
        .join('');
    }

    async function handleCreateFiles(files) {
      if (!files || files.length === 0) return;
      if (pickLabel) {
        pickLabel.innerHTML = `<i class="fa-solid fa-circle-notch fa-spin mr-1 text-emerald-600"></i>Đang nén ảnh...`;
      }
      createImages = await processSelectedImageFiles(files, createImages);
      renderCreateImagePreviews();
    }

    dropzone?.addEventListener('click', () => fileInput?.click());
    dropzone?.addEventListener('dragover', (e) => {
      e.preventDefault();
      dropzone.classList.add('border-emerald-500', 'bg-emerald-50/50');
    });
    dropzone?.addEventListener('dragleave', () => {
      dropzone.classList.remove('border-emerald-500', 'bg-emerald-50/50');
    });
    dropzone?.addEventListener('drop', async (e) => {
      e.preventDefault();
      dropzone.classList.remove('border-emerald-500', 'bg-emerald-50/50');
      await handleCreateFiles(e.dataTransfer?.files);
    });

    fileInput?.addEventListener('change', async (e) => {
      await handleCreateFiles(e.target.files);
      fileInput.value = '';
    });

    clearAllImagesBtn?.addEventListener('click', () => {
      createImages = [];
      renderCreateImagePreviews();
    });

    previewContainer?.addEventListener('click', (e) => {
      const removeBtn = e.target.closest('[data-remove-create-img]');
      if (removeBtn) {
        const idx = Number(removeBtn.dataset.removeCreateImg);
        createImages.splice(idx, 1);
        renderCreateImagePreviews();
        return;
      }

      const zoomImg = e.target.closest('[data-preview-create-img]');
      if (zoomImg) {
        openImageLightbox(createImages, Number(zoomImg.dataset.previewCreateImg));
      }
    });

    document.getElementById('create-task-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const selectedUids = [...new Set(picker.getSelectedUids())];

      if (selectedUids.length === 0) {
        showToast('Vui lòng chọn ít nhất một nhân sự nhận việc.', 'error');
        return;
      }

      const startDateTime = getVNDateTimeValue('task-assigned-datetime');
      if (!startDateTime) {
        showToast('Thời gian bắt đầu công việc không hợp lệ. Vui lòng nhập đúng định dạng dd/mm/yyyy.', 'error');
        return;
      }

      const titleVal = String(fd.get('title') || '').trim();
      const descVal = String(fd.get('description') || '').trim();
      const imagesPayload = [...createImages];
      const assignerName = currentUser.profile?.ho_ten || currentUser.email;

      try {
        const created = await taskService.createTask({
          uid: selectedUids[0],
          uids: selectedUids,
          title: titleVal,
          description: descVal,
          images: imagesPayload,
          assigned_date: startDateTime,
          deadline: '',
          assigned_by: currentUser.uid,
          assigned_by_name: assignerName,
          start_notification_id: '',
        });

        let createdId = typeof created === 'string' ? created : (created?._docId || created?.id);
        if (!createdId) {
          const latestTasks = await dbAdapter.getAll(COLLECTIONS.TASKS);
          const matched = [...latestTasks]
            .reverse()
            .find((t) => t.uid === selectedUids[0] && String(t.title || '') === titleVal);
          createdId = matched?._docId || matched?.id;
        }

        // 1. Thông báo ngay khi giao công việc mới
        await notificationService.notifyJobAssigned({
          recipientUids: selectedUids,
          taskTitle: titleVal,
          deadline: '',
          assignerName,
        });

        // 2. Hẹn giờ thông báo thứ 2 đúng lúc thời gian công việc bắt đầu
        const startPush = await notificationService.notifyTaskStartScheduled({
          recipientUids: selectedUids,
          taskTitle: titleVal,
          assignerName,
          startTime: startDateTime,
        });

        if (createdId && startPush?.notificationId) {
          await dbAdapter.updateById(
            COLLECTIONS.TASKS,
            createdId,
            {
              start_notification_id: startPush.notificationId,
            },
            'id'
          );
        }

        if (startPush?.ok && !startPush?.skipped) {
          showToast('Đã giao công việc và hẹn giờ thông báo lúc bắt đầu!', 'success');
        } else if (startPush?.error) {
          showToast(
            `Đã giao công việc, nhưng chưa hẹn giờ thông báo bắt đầu: ${startPush.error}`,
            'warning'
          );
        } else {
          showToast('Đã giao công việc thành công!', 'success');
        }

        await reloadApp();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  }

  function openTaskDetailModal(task) {
    const assigneeUids = getTaskAssigneeUids(task);
    const assigneesLabel = formatAssigneesSummary(assigneeUids, users);
    const taskImages = getTaskImages(task);
    const isDone = task.status === WORK_STATUS.DONE;
    const canAction = isAdmin || assigneeUids.includes(currentUser.uid);
    const startDateLabel = task.assigned_date
      ? formatStartDateTimeDisplay(task.assigned_date)
      : task.created_at
        ? formatISOToVNDate(task.created_at)
        : '—';

    const modal = openModal({
      title: 'Chi tiết công việc',
      bodyHtml: `
        <div class="space-y-4">
          <div class="space-y-2">
            <div class="flex flex-wrap items-center gap-2">
              <h4 class="text-base sm:text-lg font-extrabold text-slate-900">${escapeHtml(task.title || '')}</h4>
              ${renderTaskStatusBadge(task, Date.now())}
            </div>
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
              <div id="detail-task-images-grid" class="grid grid-cols-2 sm:grid-cols-3 gap-3">
                ${taskImages
            .map(
              (src, idx) => `
                  <button
                    type="button"
                    data-zoom-detail-img="${idx}"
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
            <div>
              ${isAdmin
          ? `
                <button
                  type="button"
                  id="detail-edit-task-btn"
                  class="px-3.5 py-2 rounded-xl bg-sky-50 hover:bg-sky-100 text-sky-700 text-xs font-semibold transition"
                >
                  <i class="fa-solid fa-pen-to-square mr-1"></i>Chỉnh sửa
                </button>
              `
          : ''
        }
            </div>

            <div class="flex items-center gap-2">
              ${canAction && !isDone
          ? `
                <button
                  type="button"
                  id="detail-complete-task-btn"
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
                  id="detail-reopen-task-btn"
                  class="px-4 py-2 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-800 text-xs font-semibold transition"
                >
                  <i class="fa-solid fa-rotate-left mr-1"></i>Làm lại
                </button>
              `
          : ''
        }
              <button
                type="button"
                id="detail-close-task-btn"
                class="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition"
              >
                Đóng
              </button>
            </div>
          </div>
        </div>
      `,
    });

    document.getElementById('detail-task-images-grid')?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-zoom-detail-img]');
      if (btn) {
        openImageLightbox(taskImages, Number(btn.dataset.zoomDetailImg));
      }
    });

    document.getElementById('detail-close-task-btn')?.addEventListener('click', () => {
      modal.close();
    });

    document.getElementById('detail-edit-task-btn')?.addEventListener('click', () => {
      modal.close();
      openEditTaskModal(task);
    });

    document.getElementById('detail-complete-task-btn')?.addEventListener('click', async () => {
      try {
        await markTaskCompleted(task, currentUser);
        showToast('Đã xác nhận hoàn thành công việc!', 'success');
        modal.close();
        await reloadApp();
      } catch (err) {
        showToast(err.message || 'Không thể cập nhật trạng thái công việc.', 'error');
      }
    });

    document.getElementById('detail-reopen-task-btn')?.addEventListener('click', async () => {
      try {
        await reopenTaskForRedo(task, currentUser, users);
        showToast(
          isAdmin ? 'Đã yêu cầu làm lại công việc!' : 'Đã chuyển công việc về trạng thái Đang xử lý.',
          'info'
        );
        modal.close();
        await reloadApp();
      } catch (err) {
        showToast(err.message || 'Không thể cập nhật trạng thái công việc.', 'error');
      }
    });
  }

  function openEditTaskModal(task) {
    const initialUids = getTaskAssigneeUids(task);
    let editImages = [...getTaskImages(task)];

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
            <label class="block text-xs font-semibold text-slate-600 mb-1.5">Thời gian bắt đầu công việc (Giờ Việt Nam) *</label>
            ${renderVNDateTimeField({
        id: 'edit-task-assigned',
        defaultToToday: false,
      })}
          </div>

          <div>
            <label class="block text-xs font-semibold text-slate-600 mb-1.5">Mô tả chi tiết</label>
            <textarea
              name="description"
              rows="2"
              placeholder="Ghi chú yêu cầu cụ thể..."
              class="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 outline-none resize-y"
            >${escapeHtml(task.description || '')}</textarea>
          </div>

          <!-- Quản lý hình ảnh trong mục chỉnh sửa -->
          <div>
            <div class="flex flex-wrap items-center justify-between gap-2 mb-2">
              <label class="block text-xs font-semibold text-slate-600">
                Hình ảnh đính kèm (<span id="edit-task-images-count">${editImages.length}</span>/${MAX_IMAGES_PER_TASK})
              </label>
              <div class="flex items-center gap-2">
                <button
                  type="button"
                  id="edit-task-clear-images-btn"
                  class="${editImages.length === 0 ? 'hidden' : ''} px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 text-xs font-semibold transition"
                >
                  <i class="fa-solid fa-trash-can mr-1"></i>Xóa tất cả
                </button>
                <button
                  type="button"
                  id="edit-task-add-images-btn"
                  class="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-xs font-semibold transition"
                >
                  <i class="fa-solid fa-plus mr-1"></i>Thêm ảnh
                </button>
              </div>
              <input id="edit-task-images-input" type="file" accept="image/*" multiple class="hidden" />
            </div>

            <div id="edit-task-images-preview"></div>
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

    const editPreviewEl = document.getElementById('edit-task-images-preview');
    const editCountEl = document.getElementById('edit-task-images-count');
    const editClearBtn = document.getElementById('edit-task-clear-images-btn');
    const editAddBtn = document.getElementById('edit-task-add-images-btn');
    const editFileInput = document.getElementById('edit-task-images-input');

    function renderEditImagesGrid() {
      if (editCountEl) editCountEl.textContent = String(editImages.length);
      editClearBtn?.classList.toggle('hidden', editImages.length === 0);

      if (!editPreviewEl) return;
      if (editImages.length === 0) {
        editPreviewEl.innerHTML = `
          <div class="p-3.5 rounded-xl border border-dashed border-slate-200 text-center text-xs text-slate-400">
            Chưa có ảnh đính kèm. Bấm <strong>+ Thêm ảnh</strong> nếu muốn bổ sung.
          </div>
        `;
        return;
      }

      editPreviewEl.innerHTML = `
        <div class="grid grid-cols-3 sm:grid-cols-4 gap-2.5">
          ${editImages
          .map(
            (src, idx) => `
            <div class="relative group aspect-square rounded-xl overflow-hidden border border-slate-200 bg-slate-100">
              <img
                src="${escapeHtml(src)}"
                alt="Ảnh công việc ${idx + 1}"
                data-zoom-edit-img="${idx}"
                class="w-full h-full object-cover cursor-zoom-in"
              />
              <button
                type="button"
                data-remove-edit-img="${idx}"
                title="Xóa ảnh này"
                class="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-rose-600 hover:bg-rose-700 text-white text-xs flex items-center justify-center shadow transition"
              >
                <i class="fa-solid fa-xmark"></i>
              </button>
            </div>
          `
          )
          .join('')}
        </div>
      `;
    }

    renderEditImagesGrid();

    editAddBtn?.addEventListener('click', () => editFileInput?.click());

    editFileInput?.addEventListener('change', async (e) => {
      const files = e.target.files;
      if (!files || files.length === 0) return;
      if (editAddBtn) {
        editAddBtn.innerHTML = `<i class="fa-solid fa-circle-notch fa-spin mr-1"></i>Đang nén...`;
      }
      editImages = await processSelectedImageFiles(files, editImages);
      if (editAddBtn) {
        editAddBtn.innerHTML = `<i class="fa-solid fa-plus mr-1"></i>Thêm ảnh`;
      }
      editFileInput.value = '';
      renderEditImagesGrid();
    });

    editClearBtn?.addEventListener('click', () => {
      editImages = [];
      renderEditImagesGrid();
    });

    editPreviewEl?.addEventListener('click', (e) => {
      const removeBtn = e.target.closest('[data-remove-edit-img]');
      if (removeBtn) {
        const idx = Number(removeBtn.dataset.removeEditImg);
        editImages.splice(idx, 1);
        renderEditImagesGrid();
        return;
      }

      const zoomImg = e.target.closest('[data-zoom-edit-img]');
      if (zoomImg) {
        openImageLightbox(editImages, Number(zoomImg.dataset.zoomEditImg));
      }
    });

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

      const startDateTime = getVNDateTimeValue('edit-task-assigned');
      if (!startDateTime) {
        showToast('Thời gian bắt đầu công việc không hợp lệ. Vui lòng nhập đúng định dạng dd/mm/yyyy.', 'error');
        return;
      }

      const docId = task._docId || task.id;
      const assignerName = resolveAssignerName(task, users, currentUser);

      try {
        if (task.start_notification_id) {
          await notificationService.cancelScheduledNotification(task.start_notification_id);
        }

        let nextStartNotificationId = '';
        let startPush = null;
        if (nextStatus !== WORK_STATUS.DONE) {
          startPush = await notificationService.notifyTaskStartScheduled({
            recipientUids: selectedUids,
            taskTitle: title,
            assignerName,
            startTime: startDateTime,
          });
          nextStartNotificationId = startPush?.notificationId || '';
        }

        await dbAdapter.updateById(
          COLLECTIONS.TASKS,
          docId,
          {
            title,
            uid: selectedUids[0],
            uids: selectedUids,
            status: nextStatus,
            assigned_date: startDateTime,
            deadline: '',
            description,
            images: [...editImages],
            assigned_by_name: assignerName,
            start_notification_id: nextStartNotificationId,
            updated_at: new Date().toISOString(),
          },
          'id'
        );

        const allAffectedUids = new Set([...initialUids, ...selectedUids]);
        await Promise.all([...allAffectedUids].map((uid) => syncUserWorkStatusByUid(uid).catch(() => { })));

        const addedUids = selectedUids.filter((uid) => !initialUids.includes(uid));
        if (addedUids.length > 0) {
          await notificationService.notifyJobAssigned({
            recipientUids: addedUids,
            taskTitle: title,
            deadline: '',
            assignerName,
          });
        }

        if (startPush?.error) {
          showToast(
            `Đã lưu thay đổi, nhưng chưa hẹn giờ thông báo bắt đầu: ${startPush.error}`,
            'warning'
          );
        } else {
          showToast('Đã lưu thay đổi công việc!', 'success');
        }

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
      filterStatus === 'all'
        ? baseList
        : filterStatus === WORK_STATUS.IN_PROGRESS
          ? baseList.filter((t) => t.status !== WORK_STATUS.DONE)
          : baseList.filter((t) => t.status === filterStatus);

    const nameQuery = normalizeSearchText(nameInput?.value);
    const contentQuery = normalizeSearchText(contentInput?.value);
    const rawDateFilter = dateInput?.value?.trim() || '';
    const isoDateFilter = parseVNDateToISO(rawDateFilter);
    const isSearching = Boolean(nameQuery || contentQuery || rawDateFilter);
    const nowMs = Date.now();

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
        const startStr = String(t.assigned_date || t.created_at || '');
        const startVN = formatISOToVNDate(startStr);

        if (isoDateFilter) {
          if (!startStr.startsWith(isoDateFilter) && !startVN.includes(rawDateFilter)) {
            return false;
          }
        } else if (!startVN.includes(rawDateFilter)) {
          return false;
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
          const taskImages = getTaskImages(t);
          const isDone = t.status === WORK_STATUS.DONE;
          const canAction = isAdmin || assigneeUids.includes(currentUser.uid);
          const startDateLabel = t.assigned_date
            ? formatStartDateTimeDisplay(t.assigned_date)
            : t.created_at
              ? formatISOToVNDate(t.created_at)
              : '';

          return `
            <div
              data-view-task="${t.id}"
              class="p-4 rounded-xl border border-slate-200 hover:border-emerald-300 bg-slate-50/40 hover:bg-emerald-50/20 flex flex-col md:flex-row md:items-center justify-between gap-4 transition cursor-pointer"
            >
              <div class="space-y-1 min-w-0 flex-1">
                <div class="flex flex-wrap items-center gap-2">
                  <h4 class="font-bold text-slate-900 text-sm ${isDone ? 'line-through text-slate-500' : ''}">${escapeHtml(t.title)}</h4>
                  ${renderTaskStatusBadge(t, nowMs)}
                  ${taskImages.length > 0
              ? `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-sky-50 text-sky-700 border border-sky-200/80 whitespace-nowrap">
                          <i class="fa-regular fa-images"></i>${taskImages.length} ảnh
                        </span>`
              : ''
            }
                </div>
                ${t.description ? `<p class="text-xs text-slate-600 line-clamp-2">${escapeHtml(t.description)}</p>` : ''}
                <div class="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 pt-1">
                  <span><i class="fa-solid ${assigneeUids.length > 1 ? 'fa-users' : 'fa-user'} mr-1 text-emerald-600"></i>${escapeHtml(assigneesLabel)}</span>
                  ${startDateLabel
              ? `<span><i class="fa-regular fa-calendar-check mr-1 text-sky-600"></i>Bắt đầu: ${escapeHtml(startDateLabel)}</span>`
              : ''
            }
                </div>
              </div>

              <div class="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  data-view-btn="${t.id}"
                  title="Xem chi tiết công việc"
                  class="px-2.5 py-2 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-slate-600 text-xs font-semibold transition whitespace-nowrap"
                >
                  <i class="fa-regular fa-eye mr-1"></i>Chi tiết
                </button>
                ${canAction && !isDone
              ? `
                  <button type="button" data-complete="${t.id}" class="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition whitespace-nowrap">
                    <i class="fa-solid fa-check mr-1"></i>Hoàn thành
                  </button>
                `
              : ''
            }
                ${canAction && isDone
              ? `
                  <button type="button" data-reopen="${t.id}" class="px-3 py-2 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-800 text-xs font-semibold transition whitespace-nowrap">
                    <i class="fa-solid fa-rotate-left mr-1"></i>Làm lại
                  </button>
                `
              : ''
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
      const targetTask = tasks.find((t) => String(t.id) === String(editBtn.dataset.edit));
      if (targetTask) {
        openEditTaskModal(targetTask);
      }
      return;
    }

    const completeBtn = e.target.closest('[data-complete]');
    if (completeBtn) {
      const targetTask = tasks.find((t) => String(t.id) === String(completeBtn.dataset.complete));
      if (!targetTask) return;
      try {
        await markTaskCompleted(targetTask, currentUser);
        showToast('Đã xác nhận hoàn thành công việc!', 'success');
        await reloadApp();
      } catch (err) {
        showToast(err.message || 'Không thể cập nhật trạng thái công việc.', 'error');
      }
      return;
    }

    const reopenBtn = e.target.closest('[data-reopen]');
    if (reopenBtn) {
      const targetTask = tasks.find((t) => String(t.id) === String(reopenBtn.dataset.reopen));
      if (!targetTask) return;
      try {
        await reopenTaskForRedo(targetTask, currentUser, users);
        showToast(
          isAdmin ? 'Đã yêu cầu làm lại công việc!' : 'Đã chuyển công việc về trạng thái Đang xử lý.',
          'info'
        );
        await reloadApp();
      } catch (err) {
        showToast(err.message || 'Không thể cập nhật trạng thái công việc.', 'error');
      }
      return;
    }

    const deleteBtn = e.target.closest('[data-delete]');
    if (deleteBtn) {
      if (!confirm('Bạn có chắc muốn xóa công việc này?')) return;
      const targetTask = tasks.find((t) => String(t.id) === String(deleteBtn.dataset.delete));
      const affectedUids = targetTask ? getTaskAssigneeUids(targetTask) : [deleteBtn.dataset.uid];
      try {
        if (targetTask?.start_notification_id) {
          await notificationService.cancelScheduledNotification(targetTask.start_notification_id);
        }
        await taskService.deleteTask(deleteBtn.dataset.delete, deleteBtn.dataset.uid);
        await Promise.all(affectedUids.map((uid) => syncUserWorkStatusByUid(uid).catch(() => { })));
        showToast('Đã xóa công việc.', 'info');
        await reloadApp();
      } catch (err) {
        showToast(err.message, 'error');
      }
      return;
    }

    const viewCard = e.target.closest('[data-view-task]');
    if (viewCard) {
      const targetTask = tasks.find((t) => String(t.id) === String(viewCard.dataset.viewTask));
      if (targetTask) {
        openTaskDetailModal(targetTask);
      }
    }
  });
}