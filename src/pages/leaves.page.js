/**
- Trang Nghỉ phép hoặc đăng ký ra ngoài (Định dạng ngày dd/mm/yyyy & giờ 24h Việt Nam).
- Phân quyền:
- - Chỉ tài khoản Admin (admin = 1) mới truy cập được trang này.
- - Admin giữ chức vụ "Tiểu đội trưởng" hoặc "Chiến sĩ dân quân" chỉ có quyền xem (không gửi đơn, không duyệt / không cho nghỉ phép hoặc ra ngoài).
 */
import { COLLECTIONS } from '../models/schema.js';
import { dbAdapter } from '../services/storage.adapter.js';
import {
  formatISOToVNDate,
  getVietnamNow,
  leaveService,
  parseVNDateToISO,
} from '../services/leave.service.js';
import { userService } from '../services/user.service.js';
import { notificationService } from '../services/notification.service.js';
import { escapeHtml, renderLeaveFlagBadge, renderLeaveRequestBadge } from '../utils/format.util.js';
import { showToast } from '../utils/toast.util.js';

const LEAVES_COLLECTION = COLLECTIONS.LEAVES || 'leaves';
const REQUEST_TYPE_LEAVE = 'Nghỉ phép';
const REQUEST_TYPE_OUT = 'Đăng ký ra ngoài';

const RESTRICTED_LEAVE_APPROVER_ROLES = new Set([
  'tiểu đội trưởng',
  'chiến sĩ dân quân',
]);

function normalizeRoleText(str) {
  return String(str || '')
    .normalize('NFC')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

function canApproveLeave(user) {
  if (Number(user?.admin) !== 1) return false;
  const rawRole = user?.profile?.chuc_vu || user?.chuc_vu || '';
  return !RESTRICTED_LEAVE_APPROVER_ROLES.has(normalizeRoleText(rawRole));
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
    return `<span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200/80 whitespace-nowrap"><i class="fa-solid fa-door-open text-[10px]"></i>${REQUEST_TYPE_OUT}</span>`;
  }
  return `<span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-sky-50 text-sky-700 border border-sky-200/80 whitespace-nowrap"><i class="fa-solid fa-plane-departure text-[10px]"></i>${REQUEST_TYPE_LEAVE}</span>`;
}

function normalizeSearchText(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim();
}

function buildNumberOptions(max, defaultVal) {
  return Array.from({ length: max }, (_, i) => {
    const val = String(i).padStart(2, '0');
    return `<option value="${val}" ${val === defaultVal ? 'selected' : ''}>${val}</option>`;
  }).join('');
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

export function renderLeavesPage(container, state, reloadApp) {
  const { currentUser, users, leaves } = state;
  const isAdmin = Number(currentUser?.admin) === 1;

  // Chặn hoàn toàn tài khoản không phải Admin
  if (!isAdmin) {
    container.innerHTML = `
      <div class="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-500">
        <i class="fa-solid fa-lock text-2xl text-slate-300 mb-2 block"></i>
        Chỉ tài khoản Admin mới có quyền truy cập mục Đăng ký ra ngoài / Nghỉ phép.
      </div>
    `;
    return;
  }

  const hasLeaveApprovalRight = canApproveLeave(currentUser);
  const currentRoleLabel = String(
    currentUser?.profile?.chuc_vu || currentUser?.chuc_vu || ''
  ).trim();
  const baseLeaves = leaves;
  const nowVN = getVietnamNow();

  container.innerHTML = `
    <div class="space-y-6 animate-fade-in">
      ${hasLeaveApprovalRight
      ? `
        <!-- Form gửi đơn nghỉ phép hoặc đăng ký ra ngoài -->
        <div class="bg-white rounded-2xl border border-slate-200 p-4 sm:p-6 shadow-sm">
          <div class="flex flex-wrap items-center justify-between gap-2 mb-4">
            <h3 class="text-base font-bold text-slate-900 flex items-center gap-2">
              <span class="w-8 h-8 rounded-lg bg-sky-100 text-sky-700 flex items-center justify-center text-sm shrink-0"><i class="fa-solid fa-paper-plane"></i></span>
              <span>Gửi đơn nghỉ phép hoặc đăng ký ra ngoài</span>
            </h3>
            ${renderLeaveFlagBadge(currentUser.nghi_phep)}
          </div>

          <form id="leave-request-form" class="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <!-- Chọn loại đơn -->
            <div class="lg:col-span-2 space-y-1.5">
              <label class="block text-xs font-semibold text-slate-600">Loại đơn *</label>
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <label
                  data-request-type-card="${REQUEST_TYPE_LEAVE}"
                  class="flex items-center gap-2.5 p-3 rounded-xl border border-sky-500 bg-sky-50/70 ring-2 ring-sky-100 cursor-pointer transition"
                >
                  <input
                    type="radio"
                    name="request_type"
                    value="${REQUEST_TYPE_LEAVE}"
                    checked
                    class="accent-sky-600 w-4 h-4 shrink-0"
                  />
                  <span class="w-7 h-7 rounded-lg bg-sky-100 text-sky-700 flex items-center justify-center text-xs shrink-0">
                    <i class="fa-solid fa-plane-departure"></i>
                  </span>
                  <span class="text-sm font-semibold text-slate-800">${REQUEST_TYPE_LEAVE}</span>
                </label>

                <label
                  data-request-type-card="${REQUEST_TYPE_OUT}"
                  class="flex items-center gap-2.5 p-3 rounded-xl border border-slate-200 bg-slate-50/50 hover:border-indigo-300 cursor-pointer transition"
                >
                  <input
                    type="radio"
                    name="request_type"
                    value="${REQUEST_TYPE_OUT}"
                    class="accent-indigo-600 w-4 h-4 shrink-0"
                  />
                  <span class="w-7 h-7 rounded-lg bg-indigo-100 text-indigo-700 flex items-center justify-center text-xs shrink-0">
                    <i class="fa-solid fa-door-open"></i>
                  </span>
                  <span class="text-sm font-semibold text-slate-800">${REQUEST_TYPE_OUT}</span>
                </label>
              </div>
            </div>

            <!-- Thời gian bắt đầu -->
            <div class="p-3.5 rounded-xl border border-slate-200 bg-slate-50/50 space-y-2">
              <label class="block text-xs font-bold text-slate-700">Thời gian bắt đầu (Giờ Việt Nam) *</label>
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div class="relative">
                  <input
                    id="from-date-vn"
                    name="from_date_vn"
                    type="text"
                    inputmode="numeric"
                    maxlength="10"
                    required
                    value="${nowVN.displayDate}"
                    placeholder="dd/mm/yyyy"
                    class="w-full pl-3.5 pr-9 py-2.5 text-sm rounded-xl border border-slate-200 bg-white focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 outline-none"
                  />
                  <input id="from-date-picker" type="date" value="${nowVN.date}" tabindex="-1" class="sr-only" />
                  <button
                    type="button"
                    data-open-picker="from-date-picker"
                    title="Chọn ngày trên lịch"
                    class="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-emerald-600 transition"
                  >
                    <i class="fa-regular fa-calendar"></i>
                  </button>
                </div>
                <div class="flex items-center gap-1.5">
                  <select
                    name="from_hour"
                    aria-label="Giờ bắt đầu"
                    class="flex-1 px-2.5 py-2.5 text-sm rounded-xl border border-slate-200 bg-white focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 outline-none"
                  >
                    ${buildNumberOptions(24, '07')}
                  </select>
                  <span class="text-xs font-bold text-slate-500">giờ</span>
                  <select
                    name="from_minute"
                    aria-label="Phút bắt đầu"
                    class="flex-1 px-2.5 py-2.5 text-sm rounded-xl border border-slate-200 bg-white focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 outline-none"
                  >
                    ${buildNumberOptions(60, '30')}
                  </select>
                  <span class="text-xs font-bold text-slate-500">phút</span>
                </div>
              </div>
            </div>

            <!-- Thời gian kết thúc -->
            <div class="p-3.5 rounded-xl border border-slate-200 bg-slate-50/50 space-y-2">
              <label class="block text-xs font-bold text-slate-700">Thời gian kết thúc (Giờ Việt Nam) *</label>
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div class="relative">
                  <input
                    id="to-date-vn"
                    name="to_date_vn"
                    type="text"
                    inputmode="numeric"
                    maxlength="10"
                    required
                    value="${nowVN.displayDate}"
                    placeholder="dd/mm/yyyy"
                    class="w-full pl-3.5 pr-9 py-2.5 text-sm rounded-xl border border-slate-200 bg-white focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 outline-none"
                  />
                  <input id="to-date-picker" type="date" value="${nowVN.date}" tabindex="-1" class="sr-only" />
                  <button
                    type="button"
                    data-open-picker="to-date-picker"
                    title="Chọn ngày trên lịch"
                    class="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-emerald-600 transition"
                  >
                    <i class="fa-regular fa-calendar"></i>
                  </button>
                </div>
                <div class="flex items-center gap-1.5">
                  <select
                    name="to_hour"
                    aria-label="Giờ kết thúc"
                    class="flex-1 px-2.5 py-2.5 text-sm rounded-xl border border-slate-200 bg-white focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 outline-none"
                  >
                    ${buildNumberOptions(24, '17')}
                  </select>
                  <span class="text-xs font-bold text-slate-500">giờ</span>
                  <select
                    name="to_minute"
                    aria-label="Phút kết thúc"
                    class="flex-1 px-2.5 py-2.5 text-sm rounded-xl border border-slate-200 bg-white focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 outline-none"
                  >
                    ${buildNumberOptions(60, '00')}
                  </select>
                  <span class="text-xs font-bold text-slate-500">phút</span>
                </div>
              </div>
            </div>

            <!-- Lý do -->
            <div class="lg:col-span-2">
              <label id="leave-reason-label" for="leave-reason-input" class="block text-xs font-semibold text-slate-600 mb-1.5">Lý do xin nghỉ phép *</label>
              <input
                id="leave-reason-input"
                name="reason"
                type="text"
                required
                placeholder="Nhập lý do cụ thể..."
                class="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 outline-none"
              />
            </div>

            <div class="lg:col-span-2 flex justify-end">
              <button type="submit" class="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold shadow-sm transition">
                <i class="fa-solid fa-file-signature mr-1.5"></i>Gửi đơn
              </button>
            </div>
          </form>
        </div>
      `
      : `
        <div class="px-4 py-3 rounded-2xl bg-amber-50 border border-amber-200/80 text-xs sm:text-sm text-amber-800 flex items-center gap-2.5">
          <i class="fa-solid fa-eye text-amber-600 shrink-0"></i>
          <span>Chế độ <strong>chỉ xem</strong>: Dù là Admin, chức vụ <strong>${escapeHtml(currentRoleLabel)}</strong> không có quyền gửi đơn, duyệt hoặc cho nghỉ phép / ra ngoài.</span>
        </div>
      `
    }

      <!-- Danh sách đơn -->
      <div class="bg-white rounded-2xl border border-slate-200 p-4 sm:p-6">
        <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-3 mb-4">
          <h3 class="text-base font-bold text-slate-900">
            Danh sách đơn nghỉ phép / đăng ký ra ngoài của đơn vị
            <span id="leave-list-count" class="text-slate-500 font-semibold">(${baseLeaves.length})</span>
          </h3>

          <!-- Thanh tìm kiếm theo họ tên & ngày bắt đầu (dd/mm/yyyy) -->
          <div class="flex flex-wrap items-center gap-2">
            <div class="relative flex-1 sm:flex-initial min-w-[200px]">
              <i class="fa-solid fa-magnifying-glass text-xs text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"></i>
              <input
                id="leave-filter-name"
                type="text"
                placeholder="Tìm theo họ tên..."
                class="w-full pl-8 pr-3 py-2 text-xs rounded-xl border border-slate-200 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 outline-none"
              />
            </div>
            <div class="flex items-center gap-1.5">
              <label for="leave-filter-date" class="text-xs text-slate-500 whitespace-nowrap">Ngày bắt đầu:</label>
              <div class="relative">
                <input
                  id="leave-filter-date"
                  type="text"
                  inputmode="numeric"
                  maxlength="10"
                  placeholder="dd/mm/yyyy"
                  title="Lọc theo ngày bắt đầu (dd/mm/yyyy)"
                  class="w-[125px] pl-3 pr-8 py-2 text-xs rounded-xl border border-slate-200 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 outline-none"
                />
                <input id="leave-filter-date-picker" type="date" tabindex="-1" class="sr-only" />
                <button
                  type="button"
                  data-open-picker="leave-filter-date-picker"
                  title="Chọn ngày bắt đầu"
                  class="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-emerald-600 transition"
                >
                  <i class="fa-regular fa-calendar text-xs"></i>
                </button>
              </div>
            </div>
            <button
              type="button"
              id="leave-filter-reset"
              class="hidden px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 text-xs font-semibold transition"
            >
              <i class="fa-solid fa-rotate-left mr-1"></i>Xóa lọc
            </button>
          </div>
        </div>

        <div id="leave-list-container"></div>
      </div>

      <!-- Admin: Điều chỉnh nhanh trạng thái nghi_phep (0/1) -->
      <div class="bg-white rounded-2xl border border-slate-200 p-4 sm:p-6">
        <div class="flex flex-wrap items-center justify-between gap-2 mb-4">
          <h3 class="text-base font-bold text-slate-900">Điều chỉnh nhanh trạng thái nghỉ phép (0 / 1)</h3>
          ${!hasLeaveApprovalRight
      ? `<span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200/80"><i class="fa-solid fa-lock text-[10px]"></i>Chỉ xem (${escapeHtml(currentRoleLabel)})</span>`
      : ''
    }
        </div>

        <!-- Mobile Card View -->
        <div class="md:hidden space-y-3">
          ${users
      .map((u) => {
        const isOnLeave = Number(u.nghi_phep) === 1;
        const granter =
          isOnLeave && u.nghi_phep_by
            ? users.find((x) => x.uid === u.nghi_phep_by)
            : null;
        const granterName =
          isOnLeave && u.nghi_phep_by
            ? granter?.profile?.ho_ten || granter?.email || u.nghi_phep_by
            : '';

        return `
                <div class="p-3.5 rounded-xl border border-slate-200 bg-slate-50/50 space-y-2.5">
                  <div class="flex items-start justify-between gap-2">
                    <div class="min-w-0">
                      <p class="font-bold text-sm text-slate-900 break-words">${escapeHtml(u.profile?.ho_ten || u.email)}</p>
                      <p class="text-xs text-slate-500 mt-0.5">${escapeHtml(u.profile?.chuc_vu || 'Chiến sĩ dân quân')}</p>
                    </div>
                    <div class="shrink-0">${renderLeaveFlagBadge(u.nghi_phep)}</div>
                  </div>
                  ${granterName
            ? `<p class="text-xs text-emerald-700"><i class="fa-solid fa-user-check mr-1"></i>Người cho nghỉ: <strong>${escapeHtml(granterName)}</strong></p>`
            : ''
          }
                  ${hasLeaveApprovalRight
            ? `
                    <button
                      type="button"
                      data-toggle-leave="${u.uid}"
                      data-next="${isOnLeave ? 0 : 1}"
                      class="w-full py-2 px-3 rounded-xl text-xs font-semibold transition whitespace-nowrap ${isOnLeave
              ? 'bg-emerald-100 hover:bg-emerald-200 text-emerald-800'
              : 'bg-sky-100 hover:bg-sky-200 text-sky-800'
            }"
                    >
                      ${isOnLeave ? 'Kết thúc nghỉ phép (→ 0)' : 'Cho nghỉ phép (→ 1)'}
                    </button>
                  `
            : `
                    <div class="w-full py-2 px-3 rounded-xl text-xs font-semibold bg-slate-100 text-slate-400 border border-slate-200 text-center">
                      <i class="fa-solid fa-lock mr-1 text-[10px]"></i>Không có quyền cho nghỉ phép
                    </div>
                  `
          }
                </div>
              `;
      })
      .join('')}
        </div>

        <!-- Desktop Table View -->
        <div class="hidden md:block overflow-x-auto">
          <table class="w-full min-w-[680px] text-sm text-left">
            <thead class="text-xs uppercase bg-slate-50 text-slate-500 border-b border-slate-200">
              <tr>
                <th class="py-3 px-4 whitespace-nowrap">Họ tên</th>
                <th class="py-3 px-4 whitespace-nowrap">Chức vụ</th>
                <th class="py-3 px-4 whitespace-nowrap">Trạng thái hiện tại</th>
                <th class="py-3 px-4 whitespace-nowrap">Người cho nghỉ</th>
                <th class="py-3 px-4 text-right whitespace-nowrap">Thao tác nhanh</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100">
              ${users
      .map((u) => {
        const isOnLeave = Number(u.nghi_phep) === 1;
        const granter =
          isOnLeave && u.nghi_phep_by
            ? users.find((x) => x.uid === u.nghi_phep_by)
            : null;
        const granterName =
          isOnLeave && u.nghi_phep_by
            ? granter?.profile?.ho_ten || granter?.email || u.nghi_phep_by
            : '—';

        return `
                <tr class="hover:bg-slate-50/70">
                  <td class="py-3 px-4 font-semibold text-slate-800 whitespace-nowrap">${escapeHtml(u.profile?.ho_ten || u.email)}</td>
                  <td class="py-3 px-4 text-slate-600 whitespace-nowrap">${escapeHtml(u.profile?.chuc_vu || '—')}</td>
                  <td class="py-3 px-4 whitespace-nowrap">${renderLeaveFlagBadge(u.nghi_phep)}</td>
                  <td class="py-3 px-4 text-slate-600 whitespace-nowrap">${escapeHtml(granterName)}</td>
                  <td class="py-3 px-4 text-right whitespace-nowrap">
                    ${hasLeaveApprovalRight
            ? `
                      <button type="button" data-toggle-leave="${u.uid}" data-next="${isOnLeave ? 0 : 1}" class="px-3 py-1.5 rounded-lg text-xs font-semibold transition whitespace-nowrap ${isOnLeave
              ? 'bg-emerald-100 hover:bg-emerald-200 text-emerald-800'
              : 'bg-sky-100 hover:bg-sky-200 text-sky-800'
            }">
                        ${isOnLeave ? 'Kết thúc nghỉ phép (→ 0)' : 'Cho nghỉ phép (→ 1)'}
                      </button>
                    `
            : `
                      <span class="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-100 text-slate-400 border border-slate-200 cursor-not-allowed whitespace-nowrap">
                        <i class="fa-solid fa-lock text-[10px]"></i>Không có quyền
                      </span>
                    `
          }
                  </td>
                </tr>
              `;
      })
      .join('')}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `;

  // Đồng bộ giao diện khi chọn loại đơn: Nghỉ phép / Đăng ký ra ngoài
  const typeCards = container.querySelectorAll('[data-request-type-card]');
  const typeRadios = container.querySelectorAll('input[name="request_type"]');
  const reasonLabelEl = document.getElementById('leave-reason-label');
  const reasonInputEl = document.getElementById('leave-reason-input');

  function syncRequestTypeUI() {
    if (typeRadios.length === 0) return;
    const checked = container.querySelector('input[name="request_type"]:checked');
    const selectedType = normalizeRequestType(checked?.value);
    const isOut = selectedType === REQUEST_TYPE_OUT;

    typeCards.forEach((card) => {
      const cardType = card.dataset.requestTypeCard;
      const isSelected = cardType === selectedType;
      if (cardType === REQUEST_TYPE_OUT) {
        card.className = isSelected
          ? 'flex items-center gap-2.5 p-3 rounded-xl border border-indigo-500 bg-indigo-50/70 ring-2 ring-indigo-100 cursor-pointer transition'
          : 'flex items-center gap-2.5 p-3 rounded-xl border border-slate-200 bg-slate-50/50 hover:border-indigo-300 cursor-pointer transition';
      } else {
        card.className = isSelected
          ? 'flex items-center gap-2.5 p-3 rounded-xl border border-sky-500 bg-sky-50/70 ring-2 ring-sky-100 cursor-pointer transition'
          : 'flex items-center gap-2.5 p-3 rounded-xl border border-slate-200 bg-slate-50/50 hover:border-sky-300 cursor-pointer transition';
      }
    });

    if (reasonLabelEl) {
      reasonLabelEl.textContent = isOut ? 'Lý do đăng ký ra ngoài *' : 'Lý do xin nghỉ phép *';
    }
    if (reasonInputEl) {
      reasonInputEl.placeholder = isOut
        ? 'Nhập lý do ra ngoài cụ thể...'
        : 'Nhập lý do xin nghỉ cụ thể...';
    }
  }

  typeRadios.forEach((radio) => radio.addEventListener('change', syncRequestTypeUI));
  syncRequestTypeUI();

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

  bindVNDateInput(
    document.getElementById('from-date-vn'),
    document.getElementById('from-date-picker')
  );
  bindVNDateInput(
    document.getElementById('to-date-vn'),
    document.getElementById('to-date-picker')
  );

  const listContainer = document.getElementById('leave-list-container');
  const countEl = document.getElementById('leave-list-count');
  const nameInput = document.getElementById('leave-filter-name');
  const dateInput = document.getElementById('leave-filter-date');
  const datePickerInput = document.getElementById('leave-filter-date-picker');
  const resetBtn = document.getElementById('leave-filter-reset');

  function renderFilteredLeaves() {
    const nameQuery = normalizeSearchText(nameInput?.value);
    const rawDateFilter = dateInput?.value?.trim() || '';
    const isoDateFilter = parseVNDateToISO(rawDateFilter);
    const isFiltering = Boolean(nameQuery || rawDateFilter);

    resetBtn?.classList.toggle('hidden', !isFiltering);

    const displayLeaves = baseLeaves.filter((item) => {
      if (rawDateFilter) {
        if (isoDateFilter) {
          if (item.from_date !== isoDateFilter) return false;
        } else {
          if (!formatISOToVNDate(item.from_date).includes(rawDateFilter)) return false;
        }
      }
      if (nameQuery) {
        const u = users.find((x) => x.uid === item.uid);
        const fullName = normalizeSearchText(u?.profile?.ho_ten || u?.email || item.uid);
        if (!fullName.includes(nameQuery)) {
          return false;
        }
      }
      return true;
    });

    if (countEl) {
      countEl.textContent = isFiltering
        ? `(${displayLeaves.length}/${baseLeaves.length})`
        : `(${baseLeaves.length})`;
    }

    if (baseLeaves.length === 0) {
      listContainer.innerHTML =
        '<p class="py-10 text-center text-sm text-slate-400">Chưa có đơn nghỉ phép hoặc đăng ký ra ngoài nào.</p>';
      return;
    }

    if (displayLeaves.length === 0) {
      listContainer.innerHTML =
        '<p class="py-10 text-center text-sm text-slate-400">Không tìm thấy đơn nào phù hợp.</p>';
      return;
    }

    const currentVN = getVietnamNow();

    listContainer.innerHTML = `
      <div class="space-y-3">
        ${displayLeaves
        .map((item) => {
          const u = users.find((x) => x.uid === item.uid);
          const reviewer = item.reviewed_by
            ? users.find((x) => x.uid === item.reviewed_by)
            : null;
          const reviewerName = item.reviewed_by
            ? reviewer?.profile?.ho_ten || reviewer?.email || item.reviewed_by
            : '';
          const requestType = normalizeRequestType(item.type);
          const isOut = requestType === REQUEST_TYPE_OUT;
          const endDT = `${item.to_date} ${item.to_time || '23:59'}`;
          const isExpired = item.status === 'approved' && endDT < currentVN.dateTime;
          const isPending = !item.status || item.status === 'pending';

          const fromDisplay = `${item.from_time ? `<span class="font-bold text-slate-800">${escapeHtml(item.from_time)}</span> - ` : ''}<strong>${formatISOToVNDate(item.from_date)}</strong>`;
          const toDisplay = `${item.to_time ? `<span class="font-bold text-slate-800">${escapeHtml(item.to_time)}</span> - ` : ''}<strong>${formatISOToVNDate(item.to_date)}</strong>`;

          const reviewerLabel =
            item.status === 'rejected'
              ? 'Người không duyệt:'
              : isOut
                ? 'Người duyệt ra ngoài:'
                : 'Người cho nghỉ phép:';

          return `
            <div class="p-4 rounded-xl border border-slate-200 bg-slate-50/40 flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div class="space-y-1">
                <div class="flex flex-wrap items-center gap-2">
                  <span class="font-bold text-sm text-slate-900">${escapeHtml(u?.profile?.ho_ten || u?.email || item.uid)}</span>
                  ${renderRequestTypeBadge(requestType)}
                  ${renderLeaveRequestBadge(item.status)}
                  ${isExpired
              ? `<span class="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-200 text-slate-700 whitespace-nowrap">${isOut ? 'Đã kết thúc thời gian' : 'Đã kết thúc kỳ nghỉ'
              }</span>`
              : ''
            }
                </div>
                <p class="text-xs text-slate-600">
                  <i class="fa-regular fa-clock mr-1 text-sky-600"></i>Từ ${fromDisplay} đến ${toDisplay}
                </p>
                <p class="text-xs text-slate-500"><strong>Lý do:</strong> ${escapeHtml(item.reason)}</p>
                ${reviewerName
              ? `<p class="text-xs ${item.status === 'rejected' ? 'text-rose-600' : 'text-emerald-700'}"><i class="fa-solid fa-user-check mr-1"></i><strong>${reviewerLabel}</strong> ${escapeHtml(reviewerName)}</p>`
              : ''
            }
              </div>
              ${hasLeaveApprovalRight
              ? `
                <div class="flex flex-wrap items-center gap-2 shrink-0">
                  ${isPending
                ? `
                    <button type="button" data-approve="${item.id}" data-uid="${item.uid}" class="flex-1 sm:flex-initial px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition whitespace-nowrap">
                      <i class="fa-solid fa-check mr-1"></i>${isOut ? 'Cho ra ngoài (1)' : 'Cho nghỉ (1)'}
                    </button>
                    <button type="button" data-reject="${item.id}" data-uid="${item.uid}" class="flex-1 sm:flex-initial px-3 py-2 rounded-xl bg-rose-100 hover:bg-rose-200 text-rose-700 text-xs font-semibold transition whitespace-nowrap">
                      <i class="fa-solid fa-xmark mr-1"></i>Không duyệt (0)
                    </button>
                  `
                : ''
              }
                  <button
                    type="button"
                    data-delete-leave="${item.id}"
                    data-uid="${item.uid}"
                    title="Xóa đơn"
                    class="w-8 h-8 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 flex items-center justify-center transition shrink-0"
                  >
                    <i class="fa-solid fa-trash-can text-xs"></i>
                  </button>
                </div>
              `
              : isPending
                ? `
                <span class="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-100 text-slate-400 border border-slate-200 text-xs font-semibold shrink-0 whitespace-nowrap">
                  <i class="fa-solid fa-lock text-[10px]"></i>Không có quyền duyệt
                </span>
              `
                : ''
            }
            </div>
          `;
        })
        .join('')}
      </div>
    `;
  }

  renderFilteredLeaves();
  nameInput?.addEventListener('input', renderFilteredLeaves);
  bindVNDateInput(dateInput, datePickerInput, renderFilteredLeaves);
  resetBtn?.addEventListener('click', () => {
    if (nameInput) nameInput.value = '';
    if (dateInput) dateInput.value = '';
    if (datePickerInput) datePickerInput.value = '';
    renderFilteredLeaves();
  });

  // Sự kiện duyệt / không duyệt / xóa đơn
  listContainer?.addEventListener('click', async (e) => {
    const approveBtn = e.target.closest('[data-approve]');
    if (approveBtn) {
      if (!hasLeaveApprovalRight) {
        showToast('Chức vụ Tiểu đội trưởng và Chiến sĩ dân quân không có quyền cho nghỉ phép / ra ngoài.', 'error');
        return;
      }

      const targetItem = leaves.find(
        (l) =>
          String(l.id) === String(approveBtn.dataset.approve) ||
          String(l._docId) === String(approveBtn.dataset.approve)
      );
      const requestType = normalizeRequestType(targetItem?.type);

      try {
        await leaveService.reviewRequest(
          approveBtn.dataset.approve,
          approveBtn.dataset.uid,
          'approved',
          currentUser.uid
        );

        await notificationService.notifyLeaveReviewedToUser({
          recipientUid: approveBtn.dataset.uid,
          requestType,
          approved: true,
          reviewerName: currentUser.profile?.ho_ten || currentUser.email,
        });

        showToast(`Đã duyệt đơn ${requestType.toLowerCase()} (nghi_phep = 1).`, 'success');
        await reloadApp();
      } catch (err) {
        showToast(err.message, 'error');
      }
      return;
    }

    const rejectBtn = e.target.closest('[data-reject]');
    if (rejectBtn) {
      if (!hasLeaveApprovalRight) {
        showToast('Chức vụ Tiểu đội trưởng và Chiến sĩ dân quân không có quyền duyệt đơn nghỉ phép / ra ngoài.', 'error');
        return;
      }

      const targetItem = leaves.find(
        (l) =>
          String(l.id) === String(rejectBtn.dataset.reject) ||
          String(l._docId) === String(rejectBtn.dataset.reject)
      );
      const requestType = normalizeRequestType(targetItem?.type);

      try {
        await leaveService.reviewRequest(
          rejectBtn.dataset.reject,
          rejectBtn.dataset.uid,
          'rejected',
          currentUser.uid
        );

        await notificationService.notifyLeaveReviewedToUser({
          recipientUid: rejectBtn.dataset.uid,
          requestType,
          approved: false,
          reviewerName: currentUser.profile?.ho_ten || currentUser.email,
        });

        showToast(`Đã từ chối đơn ${requestType.toLowerCase()} (nghi_phep = 0).`, 'info');
        await reloadApp();
      } catch (err) {
        showToast(err.message, 'error');
      }
      return;
    }

    const deleteBtn = e.target.closest('[data-delete-leave]');
    if (deleteBtn) {
      if (!hasLeaveApprovalRight) {
        showToast('Chức vụ Tiểu đội trưởng và Chiến sĩ dân quân không có quyền xóa đơn nghỉ phép / ra ngoài.', 'error');
        return;
      }
      if (!confirm('Bạn có chắc muốn xóa đơn này?')) return;

      const leaveId = deleteBtn.dataset.deleteLeave;
      const targetUid = deleteBtn.dataset.uid;
      const targetItem = leaves.find(
        (l) => String(l.id) === String(leaveId) || String(l._docId) === String(leaveId)
      );
      const docKey = targetItem?._docId || leaveId;

      try {
        if (typeof leaveService.deleteRequest === 'function') {
          await leaveService.deleteRequest(leaveId, targetUid);
        } else if (typeof leaveService.deleteLeave === 'function') {
          await leaveService.deleteLeave(leaveId, targetUid);
        } else {
          await dbAdapter.deleteById(LEAVES_COLLECTION, docKey, 'id');
          if (docKey !== leaveId) {
            await dbAdapter.deleteById(LEAVES_COLLECTION, leaveId, 'id');
          }
        }

        if (targetItem?.status === 'approved' && targetUid) {
          const vnNow = getVietnamNow();
          const hasOtherActiveLeave = leaves.some((l) => {
            if (String(l.id) === String(leaveId) || l.uid !== targetUid || l.status !== 'approved') {
              return false;
            }
            const endDT = `${l.to_date} ${l.to_time || '23:59'}`;
            return endDT >= vnNow.dateTime;
          });
          if (!hasOtherActiveLeave) {
            await userService.setLeaveFlag(targetUid, 0, currentUser.uid);
          }
        }

        showToast('Đã xóa đơn.', 'info');
        await reloadApp();
      } catch (err) {
        showToast(err.message || 'Không thể xóa đơn.', 'error');
      }
    }
  });

  // Gửi đơn nghỉ phép hoặc đăng ký ra ngoài mới
  document.getElementById('leave-request-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!hasLeaveApprovalRight) {
      showToast('Chức vụ Tiểu đội trưởng và Chiến sĩ dân quân không có quyền gửi đơn tại đây.', 'error');
      return;
    }

    const fd = new FormData(e.target);

    const requestType = normalizeRequestType(fd.get('request_type'));
    const fromDateISO = parseVNDateToISO(fd.get('from_date_vn'));
    const toDateISO = parseVNDateToISO(fd.get('to_date_vn'));
    const reason = String(fd.get('reason') || '').trim();

    if (!fromDateISO) {
      showToast('Ngày bắt đầu không hợp lệ. Vui lòng nhập đúng định dạng dd/mm/yyyy.', 'error');
      return;
    }
    if (!toDateISO) {
      showToast('Ngày kết thúc không hợp lệ. Vui lòng nhập đúng định dạng dd/mm/yyyy.', 'error');
      return;
    }
    if (!reason) {
      showToast('Vui lòng nhập lý do cụ thể.', 'error');
      return;
    }

    const fromTime = `${fd.get('from_hour')}:${fd.get('from_minute')}`;
    const toTime = `${fd.get('to_hour')}:${fd.get('to_minute')}`;

    try {
      await leaveService.createRequest({
        uid: currentUser.uid,
        type: requestType,
        from_date: fromDateISO,
        from_time: fromTime,
        to_date: toDateISO,
        to_time: toTime,
        reason,
      });

      await notificationService.notifyLeaveSubmittedToAdmins({
        users,
        senderUser: currentUser,
        requestType,
        fromDateVN: formatISOToVNDate(fromDateISO),
        fromTime,
        toDateVN: formatISOToVNDate(toDateISO),
        toTime,
        reason,
      });

      showToast(`Đã gửi đơn ${requestType}!`, 'success');
      await reloadApp();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  // Bật/tắt nhanh trạng thái nghỉ phép
  container.querySelectorAll('[data-toggle-leave]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!hasLeaveApprovalRight) {
        showToast('Chức vụ Tiểu đội trưởng và Chiến sĩ dân quân không có quyền cho nghỉ phép / ra ngoài.', 'error');
        return;
      }

      try {
        await userService.setLeaveFlag(
          btn.dataset.toggleLeave,
          Number(btn.dataset.next),
          currentUser.uid
        );
        showToast('Đã cập nhật trạng thái nghỉ phép!', 'success');
        await reloadApp();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });
}