/**
- Trang Quản lý Lực Lượng (Chỉ dành cho Admin).
- Tìm kiếm nhân sự, duyệt tài khoản mới đăng ký, xem hồ sơ chi tiết, cấp/hạ quyền Admin, xóa tài khoản.
 */
import { COLLECTIONS } from '../models/schema.js';
import { dbAdapter } from '../services/storage.adapter.js';
import { userService } from '../services/user.service.js';
import { openModal } from '../components/modal.component.js';
import { escapeHtml, formatDate, getInitials, renderLeaveFlagBadge, renderWorkStatusBadge } from '../utils/format.util.js';
import { showToast } from '../utils/toast.util.js';

async function updateUserApproval(uid, approved) {
  if (typeof userService.setApprovalStatus === 'function') {
    await userService.setApprovalStatus(uid, approved);
  } else {
    await dbAdapter.updateById(
      COLLECTIONS.USERS,
      uid,
      {
        approved: Number(approved) === 1 ? 1 : 0,
        approved_at: Number(approved) === 1 ? new Date().toISOString() : null,
      },
      'uid'
    );
  }
}

export function renderUsersPage(container, state, reloadApp) {
  const { currentUser, users, tasks, violations } = state;
  if (currentUser.admin !== 1) {
    container.innerHTML = `<div class="p-8 bg-white rounded-2xl border border-slate-200 text-center text-rose-600 font-semibold">Bạn không có quyền truy cập trang này.</div>`;
    return;
  }

  let searchQuery = '';

  function render() {
    const q = searchQuery.trim().toLowerCase();
    const filtered = users
      .filter((u) => {
        const hay = `${u.profile.ho_ten} ${u.email} ${u.profile.sdt} ${u.profile.chuc_vu} ${u.profile.dia_chi}`.toLowerCase();
        return hay.includes(q);
      })
      .sort((a, b) => {
        const aPending = Number(a.approved) === 0 ? 0 : 1;
        const bPending = Number(b.approved) === 0 ? 0 : 1;
        return aPending - bPending;
      });

    const pendingCount = users.filter((u) => Number(u.approved) === 0).length;

    container.innerHTML = `
      <div class="space-y-5 animate-fade-in">
        <!-- Search Bar -->
        <div class="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div class="relative flex-1 max-w-md">
            <i class="fa-solid fa-magnifying-glass absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 text-sm"></i>
            <input id="user-search-input" type="text" value="${escapeHtml(searchQuery)}" placeholder="Tìm theo tên, email, SĐT, chức vụ..." class="w-full pl-10 pr-4 py-2.5 text-sm rounded-xl border border-slate-200 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 outline-none" />
          </div>
          <div class="flex flex-wrap items-center gap-2 sm:gap-3">
            ${pendingCount > 0
        ? `<span class="px-3 py-1 rounded-full text-xs font-bold bg-amber-100 text-amber-800 whitespace-nowrap"><i class="fa-solid fa-user-clock mr-1"></i>${pendingCount} tài khoản chờ duyệt</span>`
        : ''
      }
            <p class="text-xs font-semibold text-slate-500 whitespace-nowrap">Hiển thị ${filtered.length} / ${users.length} nhân sự</p>
          </div>
        </div>

        <!-- Mobile Card View -->
        <div class="md:hidden space-y-3">
          ${filtered.length === 0
        ? '<div class="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-400">Không tìm thấy nhân sự phù hợp.</div>'
        : filtered
          .map((u) => {
            const isPending = Number(u.approved) === 0;
            const isSelf = u.uid === currentUser.uid;
            return `
                      <div class="bg-white rounded-2xl border ${isPending ? 'border-amber-300 bg-amber-50/30' : 'border-slate-200'} p-4 space-y-3 shadow-sm">
                        <div class="flex items-start justify-between gap-3">
                          <div class="flex items-center gap-3 min-w-0">
                            <div class="w-10 h-10 rounded-full ${isPending ? 'bg-amber-100 text-amber-700' : 'bg-emerald-100 text-emerald-700'} font-bold text-xs flex items-center justify-center shrink-0">
                              ${escapeHtml(getInitials(u.profile.ho_ten || u.email))}
                            </div>
                            <div class="min-w-0">
                              <p class="font-bold text-sm text-slate-900 truncate">${escapeHtml(u.profile.ho_ten || 'Chưa cập nhật')}</p>
                              <p class="text-xs text-slate-500 truncate">${escapeHtml(u.email)}</p>
                            </div>
                          </div>
                          <div class="shrink-0">
                            ${u.admin === 1
                ? '<span class="px-2.5 py-1 rounded-full text-xs font-bold bg-amber-100 text-amber-800 whitespace-nowrap">Admin (1)</span>'
                : '<span class="px-2.5 py-1 rounded-full text-xs font-semibold bg-slate-100 text-slate-600 whitespace-nowrap">User (0)</span>'
              }
                          </div>
                        </div>

                        <div class="text-xs text-slate-600 flex flex-wrap items-center gap-x-3 gap-y-1">
                          <span><i class="fa-solid fa-user-tag mr-1 text-slate-400"></i>${escapeHtml(u.profile.chuc_vu || '—')}</span>
                          <span><i class="fa-solid fa-phone mr-1 text-slate-400"></i>${escapeHtml(u.profile.sdt || 'Chưa có SĐT')}</span>
                        </div>

                        <div class="flex flex-wrap items-center gap-2">
                          ${isPending
                ? '<span class="px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-100 text-amber-800 whitespace-nowrap">Chờ duyệt</span>'
                : '<span class="px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800 whitespace-nowrap">Đã duyệt</span>'
              }
                          ${renderLeaveFlagBadge(u.nghi_phep)}
                          ${renderWorkStatusBadge(u.cong_viec)}
                        </div>

                        <div class="pt-2 border-t border-slate-100 flex items-center gap-2">
                          ${isPending
                ? `<button type="button" data-approve-user="${u.uid}" class="flex-1 py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition whitespace-nowrap">
                                  <i class="fa-solid fa-check mr-1"></i>Duyệt
                                </button>`
                : ''
              }
                          <button type="button" data-view-user="${u.uid}" class="flex-1 py-2 px-3 rounded-xl bg-slate-900 hover:bg-emerald-700 text-white text-xs font-semibold transition whitespace-nowrap">
                            <i class="fa-regular fa-eye mr-1"></i>Chi tiết
                          </button>
                          ${!isSelf
                ? `<button type="button" data-delete-user="${u.uid}" class="py-2 px-3 rounded-xl bg-rose-50 hover:bg-rose-600 text-rose-600 hover:text-white border border-rose-200 hover:border-rose-600 text-xs font-semibold transition whitespace-nowrap" title="Xóa tài khoản">
                                  <i class="fa-solid fa-trash-can mr-1"></i>Xóa
                                </button>`
                : ''
              }
                        </div>
                      </div>
                    `;
          })
          .join('')
      }
        </div>

        <!-- Desktop Users Table -->
        <div class="hidden md:block bg-white rounded-2xl border border-slate-200 overflow-hidden">
          <div class="overflow-x-auto">
            <table class="w-full min-w-[820px] text-sm text-left">
              <thead class="text-xs uppercase bg-slate-50 text-slate-500 border-b border-slate-200">
                <tr>
                  <th class="py-3.5 px-4 whitespace-nowrap">Nhân sự</th>
                  <th class="py-3.5 px-4 whitespace-nowrap">Chức vụ & SĐT</th>
                  <th class="py-3.5 px-4 whitespace-nowrap">Trạng thái</th>
                  <th class="py-3.5 px-4 whitespace-nowrap">Quyền</th>
                  <th class="py-3.5 px-4 whitespace-nowrap">Nghỉ phép</th>
                  <th class="py-3.5 px-4 whitespace-nowrap">Công việc</th>
                  <th class="py-3.5 px-4 text-right whitespace-nowrap">Thao tác</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100">
                ${filtered
        .map((u) => {
          const isPending = Number(u.approved) === 0;
          const isSelf = u.uid === currentUser.uid;
          return `
                  <tr class="${isPending ? 'bg-amber-50/40 hover:bg-amber-50/70' : 'hover:bg-slate-50/70'} transition">
                    <td class="py-3.5 px-4">
                      <div class="flex items-center gap-3">
                        <div class="w-9 h-9 rounded-full ${isPending ? 'bg-amber-100 text-amber-700' : 'bg-emerald-100 text-emerald-700'} font-bold text-xs flex items-center justify-center shrink-0">
                          ${escapeHtml(getInitials(u.profile.ho_ten || u.email))}
                        </div>
                        <div>
                          <p class="font-bold text-slate-900 whitespace-nowrap">${escapeHtml(u.profile.ho_ten || 'Chưa cập nhật')}</p>
                          <p class="text-xs text-slate-500">${escapeHtml(u.email)}</p>
                        </div>
                      </div>
                    </td>
                    <td class="py-3.5 px-4 whitespace-nowrap">
                      <p class="text-slate-800 font-medium">${escapeHtml(u.profile.chuc_vu || '—')}</p>
                      <p class="text-xs text-slate-500">${escapeHtml(u.profile.sdt || 'Chưa có SĐT')}</p>
                    </td>
                    <td class="py-3.5 px-4 whitespace-nowrap">
                      ${isPending
              ? `<div class="inline-flex items-center gap-2">
                              <span class="px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-100 text-amber-800 whitespace-nowrap">Chờ duyệt</span>
                              <button type="button" data-approve-user="${u.uid}" class="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition whitespace-nowrap">
                                <i class="fa-solid fa-check mr-1"></i>Duyệt
                              </button>
                            </div>`
              : '<span class="px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800 whitespace-nowrap">Đã duyệt</span>'
            }
                    </td>
                    <td class="py-3.5 px-4 whitespace-nowrap">
                      ${u.admin === 1
              ? '<span class="px-2.5 py-1 rounded-full text-xs font-bold bg-amber-100 text-amber-800 whitespace-nowrap">Admin (1)</span>'
              : '<span class="px-2.5 py-1 rounded-full text-xs font-semibold bg-slate-100 text-slate-600 whitespace-nowrap">User (0)</span>'
            }
                    </td>
                    <td class="py-3.5 px-4 whitespace-nowrap">${renderLeaveFlagBadge(u.nghi_phep)}</td>
                    <td class="py-3.5 px-4 whitespace-nowrap">${renderWorkStatusBadge(u.cong_viec)}</td>
                    <td class="py-3.5 px-4 text-right whitespace-nowrap">
                      <div class="inline-flex items-center justify-end gap-2">
                        <button type="button" data-view-user="${u.uid}" class="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-emerald-700 text-white text-xs font-semibold transition whitespace-nowrap">
                          <i class="fa-regular fa-eye mr-1"></i>Chi tiết
                        </button>
                        ${!isSelf
              ? `<button type="button" data-delete-user="${u.uid}" class="px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-600 text-rose-600 hover:text-white border border-rose-200 hover:border-rose-600 text-xs font-semibold transition whitespace-nowrap" title="Xóa tài khoản">
                                <i class="fa-solid fa-trash-can mr-1"></i>Xóa
                              </button>`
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
        </div>
      </div>
    `;

    const searchInput = document.getElementById('user-search-input');
    searchInput?.addEventListener('input', (e) => {
      searchQuery = e.target.value;
      render();
      const el = document.getElementById('user-search-input');
      if (el) {
        el.focus();
        el.setSelectionRange(el.value.length, el.value.length);
      }
    });

    // Duyệt nhanh tài khoản
    container.querySelectorAll('[data-approve-user]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          await updateUserApproval(btn.dataset.approveUser, 1);
          showToast('Đã duyệt tài khoản! Nhân sự có thể đăng nhập ngay.', 'success');
          await reloadApp();
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });

    // Xóa tài khoản
    container.querySelectorAll('[data-delete-user]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const uid = btn.dataset.deleteUser;
        if (!uid || uid === currentUser.uid) return;

        const target = users.find((x) => x.uid === uid);
        const label = target?.profile?.ho_ten
          ? `${target.profile.ho_ten} (${target.email})`
          : target?.email || uid;

        if (!confirm(`Bạn có chắc chắn muốn xóa tài khoản "${label}" khỏi hệ thống?`)) {
          return;
        }

        try {
          await userService.deleteUser(uid);
          showToast('Đã xóa tài khoản thành công!', 'info');
          await reloadApp();
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });

    container.querySelectorAll('[data-view-user]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const uid = btn.dataset.viewUser;
        const u = users.find((x) => x.uid === uid);
        if (!u) return;

        const uTasks = tasks.filter((t) => t.uid === uid);
        const uVios = violations.filter((v) => v.uid === uid);
        const isSelf = uid === currentUser.uid;
        const isPending = Number(u.approved) === 0;

        const modal = openModal({
          title: `Hồ sơ nhân sự: ${u.profile.ho_ten || u.email}`,
          bodyHtml: `
            <div class="space-y-5">
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm bg-slate-50 p-4 rounded-xl border border-slate-200">
                <div><span class="text-slate-500 text-xs block">UID (Khóa chính)</span><code class="text-xs font-semibold text-slate-800 break-all">${escapeHtml(u.uid)}</code></div>
                <div><span class="text-slate-500 text-xs block">Email</span><span class="font-semibold break-all">${escapeHtml(u.email)}</span></div>
                <div><span class="text-slate-500 text-xs block">Họ và tên</span><span class="font-semibold">${escapeHtml(u.profile.ho_ten || '—')}</span></div>
                <div><span class="text-slate-500 text-xs block">Chức vụ</span><span class="font-semibold">${escapeHtml(u.profile.chuc_vu || '—')}</span></div>
                <div><span class="text-slate-500 text-xs block">Số điện thoại</span><span class="font-semibold">${escapeHtml(u.profile.sdt || '—')}</span></div>
                <div><span class="text-slate-500 text-xs block">Ngày sinh</span><span class="font-semibold">${formatDate(u.profile.ngay_sinh)}</span></div>
                <div><span class="text-slate-500 text-xs block">Ngày nhập ngũ</span><span class="font-semibold">${formatDate(u.profile.ngay_nhap_ngu)}</span></div>
                <div><span class="text-slate-500 text-xs block">Trình độ</span><span class="font-semibold">${escapeHtml(u.profile.trinh_do || '—')}</span></div>
                <div class="sm:col-span-2"><span class="text-slate-500 text-xs block">Địa chỉ</span><span class="font-semibold">${escapeHtml(u.profile.dia_chi || '—')}</span></div>
              </div>

              <div class="grid grid-cols-2 gap-3">
                <div class="p-3.5 rounded-xl border border-slate-200">
                  <p class="text-xs text-slate-500 mb-1">Công việc (${uTasks.length})</p>
                  ${renderWorkStatusBadge(u.cong_viec)}
                </div>
                <div class="p-3.5 rounded-xl border border-slate-200">
                  <p class="text-xs text-slate-500 mb-1">Lỗi vi phạm</p>
                  <p class="font-bold text-sm ${uVios.length > 0 ? 'text-rose-600' : 'text-emerald-600'}">${uVios.length} lượt ghi nhận</p>
                </div>
              </div>

              ${!isSelf
              ? `
                <div class="space-y-3 pt-3 border-t border-slate-200">
                  <div class="flex flex-wrap items-center justify-between gap-3">
                    <p class="text-xs text-slate-500">Trạng thái duyệt tài khoản:</p>
                    <button type="button" id="modal-toggle-approve" class="px-4 py-2 rounded-xl text-xs font-semibold transition whitespace-nowrap ${isPending
                ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                : 'bg-slate-200 hover:bg-slate-300 text-slate-700'
              }">
                      ${isPending ? 'Duyệt tài khoản ngay' : 'Chuyển về Chờ duyệt (Khóa)'}
                    </button>
                  </div>
                  <div class="flex flex-wrap items-center justify-between gap-3">
                    <p class="text-xs text-slate-500">Thay đổi quyền hạn truy cập hệ thống:</p>
                    <button type="button" id="modal-toggle-admin" class="px-4 py-2 rounded-xl text-xs font-semibold transition whitespace-nowrap ${u.admin === 1
                ? 'bg-rose-100 hover:bg-rose-200 text-rose-700'
                : 'bg-amber-100 hover:bg-amber-200 text-amber-800'
              }">
                      ${u.admin === 1 ? 'Hạ xuống User (0)' : 'Cấp quyền Admin (1)'}
                    </button>
                  </div>
                </div>
              `
              : ''
            }
            </div>
          `,
        });

        document.getElementById('modal-toggle-approve')?.addEventListener('click', async () => {
          try {
            const nextApproved = isPending ? 1 : 0;
            await updateUserApproval(u.uid, nextApproved);
            showToast(
              nextApproved === 1 ? 'Đã duyệt tài khoản!' : 'Đã khóa tài khoản về trạng thái chờ duyệt.',
              'success'
            );
            modal.close();
            await reloadApp();
          } catch (err) {
            showToast(err.message, 'error');
          }
        });

        document.getElementById('modal-toggle-admin')?.addEventListener('click', async () => {
          try {
            await userService.setAdminRole(u.uid, u.admin === 1 ? 0 : 1);
            showToast('Đã cập nhật quyền hạn thành công!', 'success');
            modal.close();
            await reloadApp();
          } catch (err) {
            showToast(err.message, 'error');
          }
        });
      });
    });
  }

  render();
}