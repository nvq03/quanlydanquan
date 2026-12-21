/**
- Trang Quản lý Lực Lượng (Dành cho Admin).
- - Hiển thị danh sách quân số kèm ảnh đại diện cá nhân, chức vụ, đơn vị (tiểu đội), trạng thái duyệt, phân quyền & nghỉ phép.
- - Hỗ trợ tìm kiếm nhanh (tên, email, SĐT, chức vụ, tiểu đội), xem chi tiết hồ sơ, chỉnh sửa chức vụ & đơn vị nhân sự, duyệt/khóa tài khoản, phân quyền Admin/User và xóa nhân sự.
 */
import { COLLECTIONS } from '../models/schema.js';
import { dbAdapter } from '../services/storage.adapter.js';
import { userService } from '../services/user.service.js';
import { openModal } from '../components/modal.component.js';
import {
  escapeHtml,
  formatDate,
  getInitials,
  renderLeaveFlagBadge,
} from '../utils/format.util.js';
import { showToast } from '../utils/toast.util.js';

const USERS_COLLECTION = COLLECTIONS.USERS || 'users';
const PROFILES_COLLECTION = COLLECTIONS.PROFILES || 'profiles';
const DEFAULT_ROLE = 'Chiến sĩ dân quân';

function normalizeSearchText(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim();
}

function getUserUnit(user) {
  return String(user?.profile?.don_vi || user?.don_vi || '').trim();
}

function isUserApproved(u) {
  if (u?.status === 'pending' || u?.status === 'rejected') return false;
  if (u?.approved === 0 || u?.approved === false) return false;
  return true;
}

function renderUserAvatarHtml(user, sizeClass = 'w-9 h-9', textClass = 'text-xs') {
  const p = user?.profile || {};
  const avatarSrc = p.avatar || user?.avatar || '';
  const displayName = p.ho_ten || user?.email || '';
  const initials = escapeHtml(getInitials(displayName));

  if (avatarSrc) {
    return `
      <div class="${sizeClass} rounded-full overflow-hidden border border-emerald-200 bg-emerald-50 flex items-center justify-center shrink-0">
        <img
          src="${escapeHtml(avatarSrc)}"
          alt="${escapeHtml(displayName)}"
          class="w-full h-full object-cover"
          onerror="this.style.display='none'; this.nextElementSibling.style.display='flex';"
        />
        <span style="display:none" class="w-full h-full items-center justify-center bg-emerald-100 text-emerald-700 font-bold ${textClass}">
          ${initials}
        </span>
      </div>
    `;
  }

  return `
    <div class="${sizeClass} rounded-full bg-emerald-100 text-emerald-700 font-bold ${textClass} flex items-center justify-center shrink-0">
      ${initials}
    </div>
  `;
}

export function renderUsersPage(container, state, reloadApp) {
  const { currentUser, users = [] } = state;
  const isAdmin = Number(currentUser?.admin) === 1;

  if (!isAdmin) {
    container.innerHTML = `
      <div class="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-500">
        Bạn không có quyền truy cập trang Quản lý Lực Lượng.
      </div>
    `;
    return;
  }

  container.innerHTML = `
    <div class="space-y-5 animate-fade-in">
      <!-- Thanh tìm kiếm & thống kê số lượng hiển thị -->
      <div class="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div class="relative flex-1 max-w-md">
          <i class="fa-solid fa-magnifying-glass text-xs text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"></i>
          <input
            id="users-search-input"
            type="text"
            placeholder="Tìm theo tên, email, SĐT, chức vụ, tiểu đội..."
            class="w-full pl-9 pr-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 outline-none"
          />
        </div>
        <p id="users-count-label" class="text-xs sm:text-sm font-medium text-slate-500 shrink-0">
          Hiển thị ${users.length} / ${users.length} nhân sự
        </p>
      </div>

      <!-- Danh sách lực lượng -->
      <div id="users-list-wrapper"></div>
    </div>
  `;

  const searchInput = document.getElementById('users-search-input');
  const countLabel = document.getElementById('users-count-label');
  const listWrapper = document.getElementById('users-list-wrapper');

  async function handleDeleteUser(targetUser) {
    if (!targetUser || targetUser.uid === currentUser.uid) return;
    const name = targetUser.profile?.ho_ten || targetUser.email || targetUser.uid;
    if (!confirm(`Bạn có chắc muốn xóa tài khoản "${name}" khỏi danh sách lực lượng?`)) return;

    try {
      if (typeof userService.deleteUser === 'function') {
        await userService.deleteUser(targetUser.uid);
      } else {
        await dbAdapter.deleteById(USERS_COLLECTION, targetUser.uid, 'uid');
        try {
          await dbAdapter.deleteById(PROFILES_COLLECTION, targetUser.uid, 'uid');
        } catch (_) { }
      }
      showToast(`Đã xóa nhân sự "${name}".`, 'info');
      await reloadApp();
    } catch (err) {
      showToast(err.message || 'Không thể xóa nhân sự.', 'error');
    }
  }

  function openUserDetailModal(u) {
    const p = u.profile || {};
    const approved = isUserApproved(u);
    const targetIsAdmin = Number(u.admin) === 1;
    const isSelf = u.uid === currentUser.uid;
    const currentRole = String(p.chuc_vu || '').trim() || DEFAULT_ROLE;
    const currentUnit = getUserUnit(u);

    const modal = openModal({
      title: 'Thông tin chi tiết nhân sự',
      bodyHtml: `
        <div class="space-y-4">
          <!-- Đầu thẻ hồ sơ kèm ảnh đại diện -->
          <div class="flex flex-col sm:flex-row items-center gap-4 p-4 rounded-2xl bg-slate-50 border border-slate-200/80">
            ${renderUserAvatarHtml(u, 'w-16 h-16', 'text-lg')}
            <div class="text-center sm:text-left min-w-0 flex-1">
              <h4 class="text-base sm:text-lg font-extrabold text-slate-900 break-words">
                ${escapeHtml(p.ho_ten || 'Chưa cập nhật họ tên')}
              </h4>
              <p class="text-xs text-slate-500 break-all mt-0.5">${escapeHtml(u.email || '')}</p>
              <div class="flex flex-wrap justify-center sm:justify-start items-center gap-1.5 mt-2.5">
                ${approved
          ? '<span class="px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">Đã duyệt</span>'
          : '<span class="px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-50 text-amber-700 border border-amber-200">Chờ duyệt</span>'
        }
                ${targetIsAdmin
          ? '<span class="px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-100 text-amber-800">Admin (1)</span>'
          : '<span class="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-200/80 text-slate-700">User (0)</span>'
        }
                ${renderLeaveFlagBadge(u.nghi_phep)}
              </div>
            </div>
          </div>

          <!-- Thông tin lý lịch -->
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <!-- Admin chỉnh sửa Chức vụ & Đơn vị (Tiểu đội) -->
            <div class="p-3.5 rounded-xl border border-slate-200/80 bg-white sm:col-span-2 space-y-3">
              <div class="flex flex-wrap items-center justify-between gap-1">
                <span class="font-semibold text-slate-600">Chức vụ & Đơn vị</span>
                <span class="text-[11px] text-slate-400">Chỉ Admin được thay đổi</span>
              </div>

              <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label for="modal-chuc-vu-input" class="text-[11px] text-slate-400 block mb-1">Chức vụ</label>
                  <input
                    id="modal-chuc-vu-input"
                    type="text"
                    list="modal-chuc-vu-suggestions"
                    value="${escapeHtml(currentRole)}"
                    placeholder="Nhập chức vụ..."
                    class="w-full px-3 py-2 text-sm font-semibold text-slate-800 rounded-xl border border-slate-200 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 outline-none"
                  />
                  <datalist id="modal-chuc-vu-suggestions">
                    <option value="Chiến sĩ dân quân"></option>
                    <option value="Tiểu đội trưởng"></option>
                    <option value="Trung đội trưởng"></option>
                    <option value="Phó chỉ huy trưởng"></option>
                    <option value="Chỉ huy trưởng"></option>
                  </datalist>
                </div>

                <div>
                  <label for="modal-don-vi-input" class="text-[11px] text-slate-400 block mb-1">Đơn vị (Tiểu đội)</label>
                  <input
                    id="modal-don-vi-input"
                    type="text"
                    list="modal-don-vi-suggestions"
                    value="${escapeHtml(currentUnit)}"
                    placeholder="VD: Tiểu đội 1, Tiểu đội 2..."
                    class="w-full px-3 py-2 text-sm font-semibold text-slate-800 rounded-xl border border-slate-200 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 outline-none"
                  />
                  <datalist id="modal-don-vi-suggestions">
                    <option value="Tiểu đội 1"></option>
                    <option value="Tiểu đội 2"></option>
                    <option value="Tiểu đội 3"></option>
                    <option value="Tiểu đội 4"></option>
                    <option value="Tiểu đội cơ động"></option>
                    <option value="Ban Chỉ huy"></option>
                  </datalist>
                </div>
              </div>

              <div class="flex justify-end">
                <button
                  type="button"
                  id="modal-save-org-btn"
                  class="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition whitespace-nowrap"
                >
                  <i class="fa-solid fa-floppy-disk mr-1"></i>Lưu chức vụ & đơn vị
                </button>
              </div>
            </div>

            <div class="p-3 rounded-xl border border-slate-200/80 bg-white">
              <span class="text-slate-400 block mb-0.5">Số điện thoại</span>
              <span class="font-bold text-slate-800 text-sm">${escapeHtml(p.sdt || '—')}</span>
            </div>
            <div class="p-3 rounded-xl border border-slate-200/80 bg-white">
              <span class="text-slate-400 block mb-0.5">Ngày tháng năm sinh</span>
              <span class="font-bold text-slate-800 text-sm">${p.ngay_sinh ? escapeHtml(formatDate(p.ngay_sinh)) : '—'}</span>
            </div>
            <div class="p-3 rounded-xl border border-slate-200/80 bg-white">
              <span class="text-slate-400 block mb-0.5">Ngày nhập ngũ</span>
              <span class="font-bold text-slate-800 text-sm">${p.ngay_nhap_ngu ? escapeHtml(formatDate(p.ngay_nhap_ngu)) : '—'}</span>
            </div>
            <div class="p-3 rounded-xl border border-slate-200/80 bg-white">
              <span class="text-slate-400 block mb-0.5">Trình độ học vấn / chuyên môn</span>
              <span class="font-bold text-slate-800 text-sm">${escapeHtml(p.trinh_do || '—')}</span>
            </div>
            <div class="p-3 rounded-xl border border-slate-200/80 bg-white sm:col-span-2">
              <span class="text-slate-400 block mb-0.5">Địa chỉ thường trú</span>
              <span class="font-bold text-slate-800 text-sm">${escapeHtml(p.dia_chi || '—')}</span>
            </div>
          </div>

          <!-- Thao tác quản trị -->
          <div class="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-200">
            <div class="flex flex-wrap items-center gap-2">
              ${!isSelf
          ? `
                <button
                  type="button"
                  id="modal-toggle-approve-btn"
                  class="px-3 py-2 rounded-xl text-xs font-semibold transition ${approved
            ? 'bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200'
            : 'bg-emerald-600 hover:bg-emerald-700 text-white'
          }"
                >
                  <i class="fa-solid ${approved ? 'fa-user-lock' : 'fa-user-check'} mr-1"></i>
                  ${approved ? 'Khóa duyệt' : 'Duyệt tài khoản'}
                </button>

                <button
                  type="button"
                  id="modal-toggle-role-btn"
                  class="px-3 py-2 rounded-xl bg-sky-50 hover:bg-sky-100 text-sky-700 border border-sky-200 text-xs font-semibold transition"
                >
                  <i class="fa-solid fa-shield-halved mr-1"></i>
                  ${targetIsAdmin ? 'Chuyển thành User (0)' : 'Cấp quyền Admin (1)'}
                </button>
              `
          : '<span class="text-xs text-slate-400 italic">Tài khoản quản trị đang đăng nhập</span>'
        }
            </div>

            <button
              type="button"
              id="modal-close-user-btn"
              class="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition"
            >
              Đóng
            </button>
          </div>
        </div>
      `,
    });

    const roleInput = document.getElementById('modal-chuc-vu-input');
    const unitInput = document.getElementById('modal-don-vi-input');
    const saveOrgBtn = document.getElementById('modal-save-org-btn');

    async function saveUserOrgInfo() {
      const nextRole = String(roleInput?.value || '').trim();
      const nextUnit = String(unitInput?.value || '').trim();

      if (!nextRole) {
        showToast('Vui lòng nhập chức vụ.', 'error');
        roleInput?.focus();
        return;
      }

      if (nextRole === currentRole && nextUnit === currentUnit) {
        showToast('Chức vụ và đơn vị không thay đổi.', 'info');
        return;
      }

      if (saveOrgBtn) {
        saveOrgBtn.disabled = true;
        saveOrgBtn.classList.add('opacity-60');
        saveOrgBtn.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin mr-1"></i>Đang lưu...';
      }

      try {
        await userService.updateProfile(u.uid, {
          ho_ten: p.ho_ten || '',
          chuc_vu: nextRole,
          don_vi: nextUnit,
          sdt: p.sdt || '',
          ngay_sinh: p.ngay_sinh || '',
          ngay_nhap_ngu: p.ngay_nhap_ngu || '',
          trinh_do: p.trinh_do || '',
          dia_chi: p.dia_chi || '',
          avatar: p.avatar || u.avatar || '',
        });

        try {
          await dbAdapter.updateById(
            PROFILES_COLLECTION,
            u.uid,
            { chuc_vu: nextRole, don_vi: nextUnit },
            'uid'
          );
        } catch (_) {
          // Bỏ qua nếu dữ liệu profile lưu lồng bên trong bảng users
        }

        const unitSummary = nextUnit ? ` • ${nextUnit}` : '';
        showToast(`Đã cập nhật: "${nextRole}${unitSummary}"!`, 'success');
        modal.close();
        await reloadApp();
      } catch (err) {
        showToast(err.message || 'Không thể cập nhật chức vụ & đơn vị.', 'error');
        if (saveOrgBtn) {
          saveOrgBtn.disabled = false;
          saveOrgBtn.classList.remove('opacity-60');
          saveOrgBtn.innerHTML = '<i class="fa-solid fa-floppy-disk mr-1"></i>Lưu chức vụ & đơn vị';
        }
      }
    }

    saveOrgBtn?.addEventListener('click', saveUserOrgInfo);
    [roleInput, unitInput].forEach((inputEl) => {
      inputEl?.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          saveUserOrgInfo();
        }
      });
    });

    document.getElementById('modal-close-user-btn')?.addEventListener('click', () => {
      modal.close();
    });

    document.getElementById('modal-toggle-approve-btn')?.addEventListener('click', async () => {
      const nextApproved = approved ? 0 : 1;
      try {
        await dbAdapter.updateById(
          USERS_COLLECTION,
          u.uid,
          { approved: nextApproved, status: nextApproved === 1 ? 'approved' : 'pending' },
          'uid'
        );
        showToast(
          nextApproved === 1 ? 'Đã duyệt tài khoản nhân sự!' : 'Đã chuyển tài khoản về Chờ duyệt.',
          'success'
        );
        modal.close();
        await reloadApp();
      } catch (err) {
        showToast(err.message || 'Không thể cập nhật trạng thái tài khoản.', 'error');
      }
    });

    document.getElementById('modal-toggle-role-btn')?.addEventListener('click', async () => {
      const nextAdmin = targetIsAdmin ? 0 : 1;
      try {
        await dbAdapter.updateById(USERS_COLLECTION, u.uid, { admin: nextAdmin }, 'uid');
        showToast(
          nextAdmin === 1 ? 'Đã cấp quyền Admin (1)!' : 'Đã chuyển về quyền User (0).',
          'success'
        );
        modal.close();
        await reloadApp();
      } catch (err) {
        showToast(err.message || 'Không thể thay đổi quyền hạn.', 'error');
      }
    });
  }

  function renderUsersList() {
    const q = normalizeSearchText(searchInput?.value);
    const filtered = users.filter((u) => {
      if (!q) return true;
      const p = u.profile || {};
      const haystack = normalizeSearchText(
        `${p.ho_ten || ''} ${u.email || ''} ${p.sdt || ''} ${p.chuc_vu || ''} ${getUserUnit(u)}`
      );
      return haystack.includes(q);
    });

    if (countLabel) {
      countLabel.textContent = `Hiển thị ${filtered.length} / ${users.length} nhân sự`;
    }

    if (filtered.length === 0) {
      listWrapper.innerHTML = `
        <div class="bg-white rounded-2xl border border-slate-200 py-12 text-center text-sm text-slate-400">
          Không tìm thấy nhân sự nào phù hợp.
        </div>
      `;
      return;
    }

    listWrapper.innerHTML = `
      <!-- Mobile Card View -->
      <div class="md:hidden space-y-3">
        ${filtered
        .map((u) => {
          const p = u.profile || {};
          const unitText = getUserUnit(u);
          const approved = isUserApproved(u);
          const targetIsAdmin = Number(u.admin) === 1;
          const isSelf = u.uid === currentUser.uid;

          return `
              <div class="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
                <div class="flex items-center gap-3">
                  ${renderUserAvatarHtml(u, 'w-11 h-11', 'text-sm')}
                  <div class="min-w-0 flex-1">
                    <p class="font-bold text-sm text-slate-900 truncate">${escapeHtml(p.ho_ten || 'Chưa cập nhật')}</p>
                    <p class="text-xs text-slate-500 truncate">${escapeHtml(u.email || '')}</p>
                    <p class="text-xs text-slate-600 mt-0.5">${escapeHtml(p.chuc_vu || DEFAULT_ROLE)} • ${unitText ? escapeHtml(unitText) : 'Chưa phân đơn vị'}</p>
                  </div>
                </div>

                <div class="flex flex-wrap items-center gap-1.5">
                  ${approved
              ? '<span class="px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">Đã duyệt</span>'
              : '<span class="px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-50 text-amber-700 border border-amber-200">Chờ duyệt</span>'
            }
                  ${targetIsAdmin
              ? '<span class="px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-100 text-amber-800">Admin (1)</span>'
              : '<span class="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-600">User (0)</span>'
            }
                  ${renderLeaveFlagBadge(u.nghi_phep)}
                </div>

                <div class="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    data-user-detail="${u.uid}"
                    class="px-3.5 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition inline-flex items-center gap-1.5"
                  >
                    <i class="fa-regular fa-eye"></i><span>Chi tiết</span>
                  </button>
                  ${!isSelf
              ? `
                    <button
                      type="button"
                      data-user-delete="${u.uid}"
                      class="px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 text-xs font-semibold transition inline-flex items-center gap-1.5"
                    >
                      <i class="fa-solid fa-trash-can"></i><span>Xóa</span>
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

      <!-- Desktop Table View -->
      <div class="hidden md:block bg-white rounded-2xl border border-slate-200 overflow-x-auto">
        <table class="w-full min-w-[780px] text-sm text-left">
          <thead class="text-xs uppercase bg-slate-50/80 text-slate-500 border-b border-slate-200">
            <tr>
              <th class="py-3.5 px-5 whitespace-nowrap">Nhân sự</th>
              <th class="py-3.5 px-4 whitespace-nowrap">Chức vụ & Đơn vị</th>
              <th class="py-3.5 px-4 whitespace-nowrap">Trạng thái</th>
              <th class="py-3.5 px-4 whitespace-nowrap">Quyền</th>
              <th class="py-3.5 px-4 whitespace-nowrap">Nghỉ phép</th>
              <th class="py-3.5 px-5 text-right whitespace-nowrap">Thao tác</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100">
            ${filtered
        .map((u) => {
          const p = u.profile || {};
          const unitText = getUserUnit(u);
          const approved = isUserApproved(u);
          const targetIsAdmin = Number(u.admin) === 1;
          const isSelf = u.uid === currentUser.uid;

          return `
                  <tr class="hover:bg-slate-50/70 transition">
                    <td class="py-3.5 px-5 whitespace-nowrap">
                      <div class="flex items-center gap-3">
                        ${renderUserAvatarHtml(u, 'w-9 h-9', 'text-xs')}
                        <div class="min-w-0">
                          <p class="font-bold text-slate-900 leading-snug">${escapeHtml(p.ho_ten || 'Chưa cập nhật')}</p>
                          <p class="text-xs text-slate-500">${escapeHtml(u.email || '')}</p>
                        </div>
                      </div>
                    </td>
                    <td class="py-3.5 px-4 whitespace-nowrap">
                      <p class="font-semibold text-slate-800">${escapeHtml(p.chuc_vu || DEFAULT_ROLE)}</p>
                      <p class="text-xs text-slate-500">${unitText ? escapeHtml(unitText) : '—'}</p>
                    </td>
                    <td class="py-3.5 px-4 whitespace-nowrap">
                      ${approved
              ? '<span class="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200/80">Đã duyệt</span>'
              : '<span class="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-bold bg-amber-50 text-amber-700 border border-amber-200/80">Chờ duyệt</span>'
            }
                    </td>
                    <td class="py-3.5 px-4 whitespace-nowrap">
                      ${targetIsAdmin
              ? '<span class="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-bold bg-amber-100/80 text-amber-800 border border-amber-200">Admin (1)</span>'
              : '<span class="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold bg-slate-100 text-slate-600 border border-slate-200">User (0)</span>'
            }
                    </td>
                    <td class="py-3.5 px-4 whitespace-nowrap">
                      ${renderLeaveFlagBadge(u.nghi_phep)}
                    </td>
                    <td class="py-3.5 px-5 text-right whitespace-nowrap">
                      <div class="inline-flex items-center justify-end gap-2">
                        <button
                          type="button"
                          data-user-detail="${u.uid}"
                          class="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition inline-flex items-center gap-1.5"
                        >
                          <i class="fa-regular fa-eye"></i><span>Chi tiết</span>
                        </button>
                        ${!isSelf
              ? `
                          <button
                            type="button"
                            data-user-delete="${u.uid}"
                            class="px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200/60 text-xs font-semibold transition inline-flex items-center gap-1.5"
                          >
                            <i class="fa-solid fa-trash-can"></i><span>Xóa</span>
                          </button>
                        `
              : ''
            }
                      </div>
                    </td>
                  </tr>
                `;
        })
        .join('')}
          </tbody>
        </table>
      </div>
    `;
  }

  renderUsersList();

  searchInput?.addEventListener('input', renderUsersList);

  listWrapper?.addEventListener('click', async (e) => {
    const detailBtn = e.target.closest('[data-user-detail]');
    if (detailBtn) {
      const targetUser = users.find((u) => String(u.uid) === String(detailBtn.dataset.userDetail));
      if (targetUser) {
        openUserDetailModal(targetUser);
      }
      return;
    }

    const deleteBtn = e.target.closest('[data-user-delete]');
    if (deleteBtn) {
      const targetUser = users.find((u) => String(u.uid) === String(deleteBtn.dataset.userDelete));
      if (targetUser) {
        await handleDeleteUser(targetUser);
      }
    }
  });
}