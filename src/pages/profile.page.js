/**
- Trang Thông tin cá nhân (bảng `profiles`: uid, ho_ten, dia_chi, ngay_nhap_ngu, sdt, ngay_sinh, trinh_do, chuc_vu, don_vi, avatar).
- Chức vụ mặc định "Chiến sĩ dân quân"; Chức vụ và Đơn vị (Tiểu đội) đều khóa với User, chỉ Admin mới có quyền thay đổi.
 */
import { COLLECTIONS } from '../models/schema.js';
import { dbAdapter } from '../services/storage.adapter.js';
import { userService } from '../services/user.service.js';
import { escapeHtml, getInitials, renderLeaveFlagBadge, renderWorkStatusBadge } from '../utils/format.util.js';
import { showToast } from '../utils/toast.util.js';
import {
  formatISOToVNDate,
  getVNDateValue,
  mountVNDateTimeControls,
  parseVNDateToISO,
  renderVNDateField,
} from '../utils/vn-datetime.util.js';

const DEFAULT_ROLE = 'Chiến sĩ dân quân';

function fillInitialVNDate(id, rawVal) {
  const str = String(rawVal || '').trim();
  if (!str) return;

  const textInput = document.getElementById(id);
  const pickerInput = document.getElementById(`${id}-picker`);

  const isoFromVN = parseVNDateToISO(str);
  if (isoFromVN) {
    if (textInput) textInput.value = str;
    if (pickerInput) pickerInput.value = isoFromVN;
    return;
  }

  const vnFromISO = formatISOToVNDate(str);
  const validISO = parseVNDateToISO(vnFromISO);
  if (validISO) {
    if (textInput) textInput.value = vnFromISO;
    if (pickerInput) pickerInput.value = validISO;
  }
}

/**
- Cắt vuông giữa ảnh và nén về kích thước nhỏ JPEG để lưu nhanh lên Firebase
 */
function compressAvatarImage(file, size = 160, quality = 0.72) {
  return new Promise((resolve, reject) => {
    if (!file || !file.type.startsWith('image/')) {
      reject(new Error('Vui lòng chọn tệp hình ảnh hợp lệ (JPG, PNG, WEBP).'));
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      reject(new Error('Dung lượng ảnh tối đa 10MB.'));
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');

        const minSide = Math.min(img.width, img.height);
        const sx = (img.width - minSide) / 2;
        const sy = (img.height - minSide) / 2;

        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.onerror = () => reject(new Error('Không thể đọc tệp ảnh này.'));
      img.src = reader.result;
    };
    reader.onerror = () => reject(new Error('Lỗi khi tải tệp ảnh lên.'));
    reader.readAsDataURL(file);
  });
}

export function renderProfilePage(container, state, reloadApp) {
  const { currentUser } = state;
  const p = currentUser.profile || {};
  const isAdmin = Number(currentUser.admin) === 1;
  const currentRole = String(p.chuc_vu || '').trim() || DEFAULT_ROLE;
  const currentUnit = String(p.don_vi || currentUser.don_vi || '').trim();
  let currentAvatar = p.avatar || currentUser.avatar || '';

  async function saveAvatarToCloud(nextAvatar) {
    await userService.updateProfile(currentUser.uid, {
      ho_ten: p.ho_ten || '',
      chuc_vu: currentRole,
      don_vi: currentUnit,
      sdt: p.sdt || '',
      ngay_sinh: p.ngay_sinh || '',
      ngay_nhap_ngu: p.ngay_nhap_ngu || '',
      trinh_do: p.trinh_do || '',
      dia_chi: p.dia_chi || '',
      avatar: nextAvatar,
    });

    try {
      await dbAdapter.updateById(
        COLLECTIONS.PROFILES,
        currentUser.uid,
        { avatar: nextAvatar },
        'uid'
      );
    } catch (_) {
      // Bỏ qua nếu dữ liệu profile lưu lồng bên trong bảng users
    }
  }

  container.innerHTML = `
    <div class="max-w-3xl mx-auto space-y-6 animate-fade-in">
      <!-- Header Card -->
      <div class="bg-white rounded-2xl border border-slate-200 p-6 flex flex-col sm:flex-row items-center gap-5">
        <div class="relative group shrink-0">
          <button
            type="button"
            id="avatar-pick-trigger"
            title="Nhấn để chọn ảnh đại diện"
            class="w-20 h-20 rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-700 text-white text-2xl font-extrabold flex items-center justify-center shadow-md overflow-hidden relative focus:outline-none focus:ring-2 focus:ring-emerald-400"
          >
            ${currentAvatar
      ? `<img id="profile-avatar-img" src="${escapeHtml(currentAvatar)}" alt="Ảnh đại diện" class="w-full h-full object-cover" />`
      : `<span id="profile-avatar-initials">${escapeHtml(getInitials(p.ho_ten || currentUser.email))}</span>`
    }
            <span class="absolute inset-0 bg-slate-900/45 text-white text-xs font-semibold flex items-center justify-center opacity-0 group-hover:opacity-100 transition">
              <i class="fa-solid fa-camera text-base"></i>
            </span>
          </button>
          <span class="w-7 h-7 rounded-full bg-white border border-slate-200 text-emerald-700 shadow-sm flex items-center justify-center text-xs absolute -bottom-1.5 -right-1.5 pointer-events-none">
            <i class="fa-solid fa-camera"></i>
          </span>
          <input id="avatar-file-input" type="file" accept="image/*" class="hidden" />
        </div>

        <div class="text-center sm:text-left flex-1 min-w-0">
          <h3 class="text-xl font-bold text-slate-900">${escapeHtml(p.ho_ten || 'Chưa cập nhật họ tên')}</h3>
          <p class="text-sm text-slate-500 break-all">${escapeHtml(currentUser.email)}</p>
          <p class="text-xs font-semibold text-emerald-700 mt-1">
            ${escapeHtml(currentRole)}${currentUnit ? ` • ${escapeHtml(currentUnit)}` : ''}
          </p>
          <div class="flex flex-wrap justify-center sm:justify-start items-center gap-2 mt-3">
            ${renderLeaveFlagBadge(currentUser.nghi_phep)}
            ${renderWorkStatusBadge(currentUser.cong_viec)}
            <button
              type="button"
              id="avatar-change-btn"
              class="px-2.5 py-1 rounded-full text-xs font-semibold bg-slate-100 hover:bg-emerald-50 text-slate-700 hover:text-emerald-700 border border-slate-200 transition"
            >
              <i class="fa-solid fa-image mr-1"></i>${currentAvatar ? 'Đổi ảnh' : 'Thêm ảnh đại diện'}
            </button>
            ${currentAvatar
      ? `<button
                    type="button"
                    id="avatar-remove-btn"
                    class="px-2.5 py-1 rounded-full text-xs font-semibold bg-rose-50 hover:bg-rose-100 text-rose-600 transition"
                  >
                    <i class="fa-solid fa-trash-can mr-1"></i>Xóa ảnh
                  </button>`
      : ''
    }
          </div>
        </div>
      </div>

      <!-- Profile Edit Form -->
      <div class="bg-white rounded-2xl border border-slate-200 p-6">
        <h4 class="text-base font-bold text-slate-900 mb-5 flex items-center gap-2">
          <i class="fa-solid fa-id-card text-emerald-600"></i> Chỉnh sửa hồ sơ cá nhân
        </h4>
        <form id="profile-form" class="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div class="md:col-span-2">
            <label class="block text-xs font-semibold text-slate-600 mb-1.5">Họ và tên *</label>
            <input name="ho_ten" type="text" required value="${escapeHtml(p.ho_ten)}" class="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 outline-none" />
          </div>

          <div>
            <label class="block text-xs font-semibold text-slate-600 mb-1.5">
              Chức vụ ${isAdmin ? '' : '<span class="font-normal text-slate-400">(Chỉ Admin được thay đổi)</span>'}
            </label>
            ${isAdmin
      ? `
              <input
                name="chuc_vu"
                type="text"
                list="profile-role-suggestions"
                value="${escapeHtml(currentRole)}"
                placeholder="VD: Tiểu đội trưởng, Trung đội trưởng..."
                class="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 outline-none"
              />
              <datalist id="profile-role-suggestions">
                <option value="Chiến sĩ dân quân"></option>
                <option value="Tiểu đội trưởng"></option>
                <option value="Trung đội trưởng"></option>
                <option value="Phó chỉ huy trưởng"></option>
                <option value="Chỉ huy trưởng"></option>
              </datalist>
            `
      : `
              <div class="relative">
                <input
                  type="text"
                  value="${escapeHtml(currentRole)}"
                  readonly
                  disabled
                  class="w-full pl-3.5 pr-8 py-2.5 text-sm rounded-xl border border-slate-200 bg-slate-100 text-slate-500 cursor-not-allowed outline-none"
                />
                <i class="fa-solid fa-lock text-xs text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none"></i>
              </div>
            `
    }
          </div>

          <div>
            <label class="block text-xs font-semibold text-slate-600 mb-1.5">
              Đơn vị (Tiểu đội) ${isAdmin ? '' : '<span class="font-normal text-slate-400">(Chỉ Admin được thay đổi)</span>'}
            </label>
            ${isAdmin
      ? `
              <input
                name="don_vi"
                type="text"
                list="profile-unit-suggestions"
                value="${escapeHtml(currentUnit)}"
                placeholder="VD: Tiểu đội 1, Tiểu đội 2..."
                class="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 outline-none"
              />
              <datalist id="profile-unit-suggestions">
                <option value="Tiểu đội 1"></option>
                <option value="Tiểu đội 2"></option>
                <option value="Tiểu đội 3"></option>
                <option value="Tiểu đội 4"></option>
                <option value="Tiểu đội cơ động"></option>
                <option value="Ban Chỉ huy"></option>
              </datalist>
            `
      : `
              <div class="relative">
                <input
                  type="text"
                  value="${escapeHtml(currentUnit || 'Chưa phân đơn vị')}"
                  readonly
                  disabled
                  class="w-full pl-3.5 pr-8 py-2.5 text-sm rounded-xl border border-slate-200 bg-slate-100 text-slate-500 cursor-not-allowed outline-none"
                />
                <i class="fa-solid fa-lock text-xs text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none"></i>
              </div>
            `
    }
          </div>

          <div>
            <label class="block text-xs font-semibold text-slate-600 mb-1.5">Số điện thoại</label>
            <input name="sdt" type="tel" value="${escapeHtml(p.sdt)}" placeholder="0905..." class="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 outline-none" />
          </div>
          <div>
            <label class="block text-xs font-semibold text-slate-600 mb-1.5">Ngày tháng năm sinh</label>
            ${renderVNDateField({
      id: 'profile-ngay-sinh',
      defaultToToday: false,
    })}
          </div>
          <div>
            <label class="block text-xs font-semibold text-slate-600 mb-1.5">Ngày nhập ngũ</label>
            ${renderVNDateField({
      id: 'profile-ngay-nhap-ngu',
      defaultToToday: false,
    })}
          </div>
          <div>
            <label class="block text-xs font-semibold text-slate-600 mb-1.5">Trình độ học vấn / chuyên môn</label>
            <input name="trinh_do" type="text" value="${escapeHtml(p.trinh_do)}" placeholder="VD: 12/12, Cao đẳng, Đại học..." class="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 outline-none" />
          </div>
          <div class="md:col-span-2">
            <label class="block text-xs font-semibold text-slate-600 mb-1.5">Địa chỉ thường trú</label>
            <input name="dia_chi" type="text" value="${escapeHtml(p.dia_chi)}" placeholder="Số nhà, khối phố, phường/xã..." class="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 outline-none" />
          </div>
          <div class="md:col-span-2 flex justify-end pt-2">
            <button type="submit" class="px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold shadow-sm transition">
              <i class="fa-solid fa-floppy-disk mr-1.5"></i>Lưu thay đổi
            </button>
          </div>
        </form>
      </div>
    </div>
  `;

  mountVNDateTimeControls(container);
  fillInitialVNDate('profile-ngay-sinh', p.ngay_sinh);
  fillInitialVNDate('profile-ngay-nhap-ngu', p.ngay_nhap_ngu);

  const fileInput = document.getElementById('avatar-file-input');
  const openFilePicker = () => fileInput?.click();

  document.getElementById('avatar-pick-trigger')?.addEventListener('click', openFilePicker);
  document.getElementById('avatar-change-btn')?.addEventListener('click', openFilePicker);

  fileInput?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const compressedDataUrl = await compressAvatarImage(file, 256, 0.82);
      currentAvatar = compressedDataUrl;
      await saveAvatarToCloud(compressedDataUrl);
      showToast('Đã cập nhật ảnh đại diện!', 'success');
      await reloadApp();
    } catch (err) {
      showToast(err.message || 'Không thể tải ảnh đại diện lên.', 'error');
    } finally {
      fileInput.value = '';
    }
  });

  document.getElementById('avatar-remove-btn')?.addEventListener('click', async () => {
    if (!confirm('Xóa ảnh đại diện hiện tại?')) return;
    try {
      currentAvatar = '';
      await saveAvatarToCloud('');
      showToast('Đã xóa ảnh đại diện.', 'info');
      await reloadApp();
    } catch (err) {
      showToast(err.message || 'Không thể xóa ảnh đại diện.', 'error');
    }
  });

  document.getElementById('profile-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);

    const ngaySinh = getVNDateValue('profile-ngay-sinh');
    if (ngaySinh === null) {
      showToast('Ngày tháng năm sinh không hợp lệ. Vui lòng nhập đúng định dạng dd/mm/yyyy.', 'error');
      return;
    }

    const ngayNhapNgu = getVNDateValue('profile-ngay-nhap-ngu');
    if (ngayNhapNgu === null) {
      showToast('Ngày nhập ngũ không hợp lệ. Vui lòng nhập đúng định dạng dd/mm/yyyy.', 'error');
      return;
    }

    const nextRole = isAdmin
      ? String(fd.get('chuc_vu') || '').trim() || currentRole
      : currentRole;
    const nextUnit = isAdmin
      ? String(fd.get('don_vi') || '').trim()
      : currentUnit;

    try {
      await userService.updateProfile(currentUser.uid, {
        ho_ten: fd.get('ho_ten'),
        chuc_vu: nextRole,
        don_vi: nextUnit,
        sdt: fd.get('sdt'),
        ngay_sinh: ngaySinh,
        ngay_nhap_ngu: ngayNhapNgu,
        trinh_do: fd.get('trinh_do'),
        dia_chi: fd.get('dia_chi'),
        avatar: currentAvatar,
      });

      if (isAdmin) {
        try {
          await dbAdapter.updateById(
            COLLECTIONS.PROFILES,
            currentUser.uid,
            { chuc_vu: nextRole, don_vi: nextUnit },
            'uid'
          );
        } catch (_) {
          // Bỏ qua nếu dữ liệu profile lưu lồng bên trong bảng users
        }
      }

      showToast('Đã cập nhật thông tin cá nhân!', 'success');
      await reloadApp();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });
}