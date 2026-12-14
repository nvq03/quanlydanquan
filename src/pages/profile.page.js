/**
- Trang Thông tin cá nhân (bảng `profiles`: uid, ho_ten, dia_chi, ngay_nhap_ngu, sdt, ngay_sinh, trinh_do, chuc_vu).
 */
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

export function renderProfilePage(container, state, reloadApp) {
  const { currentUser } = state;
  const p = currentUser.profile;

  container.innerHTML = `
    <div class="max-w-3xl mx-auto space-y-6 animate-fade-in">
      <!-- Header Card -->
      <div class="bg-white rounded-2xl border border-slate-200 p-6 flex flex-col sm:flex-row items-center gap-5">
        <div class="w-20 h-20 rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-700 text-white text-2xl font-extrabold flex items-center justify-center shadow-md shrink-0">
          ${escapeHtml(getInitials(p.ho_ten || currentUser.email))}
        </div>
        <div class="text-center sm:text-left flex-1">
          <h3 class="text-xl font-bold text-slate-900">${escapeHtml(p.ho_ten || 'Chưa cập nhật họ tên')}</h3>
          <p class="text-sm text-slate-500">${escapeHtml(currentUser.email)} • UID: <code class="text-xs bg-slate-100 px-1.5 py-0.5 rounded">${escapeHtml(currentUser.uid)}</code></p>
          <div class="flex flex-wrap justify-center sm:justify-start gap-2 mt-3">
            ${renderLeaveFlagBadge(currentUser.nghi_phep)}
            ${renderWorkStatusBadge(currentUser.cong_viec)}
          </div>
        </div>
      </div>

      <!-- Profile Edit Form -->
      <div class="bg-white rounded-2xl border border-slate-200 p-6">
        <h4 class="text-base font-bold text-slate-900 mb-5 flex items-center gap-2">
          <i class="fa-solid fa-id-card text-emerald-600"></i> Chỉnh sửa hồ sơ cá nhân
        </h4>
        <form id="profile-form" class="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label class="block text-xs font-semibold text-slate-600 mb-1.5">Họ và tên *</label>
            <input name="ho_ten" type="text" required value="${escapeHtml(p.ho_ten)}" class="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 outline-none" />
          </div>
          <div>
            <label class="block text-xs font-semibold text-slate-600 mb-1.5">Chức vụ</label>
            <input name="chuc_vu" type="text" value="${escapeHtml(p.chuc_vu)}" placeholder="VD: Tiểu đội trưởng, Chiến sĩ..." class="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 outline-none" />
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

    try {
      await userService.updateProfile(currentUser.uid, {
        ho_ten: fd.get('ho_ten'),
        chuc_vu: fd.get('chuc_vu'),
        sdt: fd.get('sdt'),
        ngay_sinh: ngaySinh,
        ngay_nhap_ngu: ngayNhapNgu,
        trinh_do: fd.get('trinh_do'),
        dia_chi: fd.get('dia_chi'),
      });
      showToast('Đã cập nhật thông tin cá nhân!', 'success');
      await reloadApp();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });
}