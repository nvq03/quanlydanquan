/**
 * Component Tìm kiếm & Chọn nhân sự (User Search Picker).
 * Dùng chung trong trang Giao công việc và Ghi lỗi vi phạm.
 */
import { escapeHtml, getInitials } from '../utils/format.util.js';

export function mountUserPicker(containerId, users, { placeholder = 'Nhập tên, email hoặc chức vụ để tìm...', onChange = null } = {}) {
  const container = document.getElementById(containerId);
  if (!container) return { getSelectedUid: () => '' };

  let selectedUid = '';

  container.innerHTML = `
    <div class="relative" data-user-picker>
      <input type="hidden" name="selected_uid" value="" />
      <div class="relative">
        <i class="fa-solid fa-magnifying-glass absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 text-sm"></i>
        <input
          type="text"
          autocomplete="off"
          placeholder="${escapeHtml(placeholder)}"
          class="picker-input w-full pl-10 pr-9 py-2.5 text-sm rounded-xl border border-slate-200 bg-white focus:border-brand-500 focus:ring-2 focus:ring-brand-100 outline-none transition"
        />
        <button type="button" class="picker-clear hidden absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600">
          <i class="fa-solid fa-circle-xmark"></i>
        </button>
      </div>
      <div class="picker-dropdown hidden absolute left-0 right-0 mt-1.5 bg-white border border-slate-200 rounded-xl z-30 py-1"></div>
    </div>
  `;

  const input = container.querySelector('.picker-input');
  const hidden = container.querySelector('input[name="selected_uid"]');
  const dropdown = container.querySelector('.picker-dropdown');
  const clearBtn = container.querySelector('.picker-clear');

  function renderOptions(keyword = '') {
    const q = keyword.trim().toLowerCase();
    const filtered = users.filter((u) => {
      const text = `${u.profile.ho_ten} ${u.email} ${u.profile.chuc_vu} ${u.profile.sdt}`.toLowerCase();
      return text.includes(q);
    });

    if (filtered.length === 0) {
      dropdown.innerHTML = `<div class="px-4 py-3 text-xs text-slate-500 text-center">Không tìm thấy nhân sự phù hợp</div>`;
      return;
    }

    dropdown.innerHTML = filtered
      .map(
        (u) => `
        <button type="button" data-uid="${escapeHtml(u.uid)}" class="w-full px-3.5 py-2.5 flex items-center gap-3 text-left hover:bg-brand-50 transition ${
          u.uid === selectedUid ? 'bg-brand-50/70' : ''
        }">
          <div class="w-8 h-8 rounded-full bg-brand-100 text-brand-700 font-bold text-xs flex items-center justify-center shrink-0">
            ${escapeHtml(getInitials(u.profile.ho_ten || u.email))}
          </div>
          <div class="min-w-0 flex-1">
            <p class="text-sm font-semibold text-slate-800 truncate">${escapeHtml(u.profile.ho_ten || 'Chưa cập nhật tên')}</p>
            <p class="text-xs text-slate-500 truncate">${escapeHtml(u.profile.chuc_vu || 'Thành viên')} • ${escapeHtml(u.email)}</p>
          </div>
          ${u.admin === 1 ? '<span class="text-[10px] font-bold px-2 py-0.5 rounded bg-amber-100 text-amber-700">Admin</span>' : ''}
        </button>
      `
      )
      .join('');

    dropdown.querySelectorAll('button[data-uid]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const uid = btn.getAttribute('data-uid');
        const user = users.find((u) => u.uid === uid);
        if (!user) return;
        selectedUid = uid;
        hidden.value = uid;
        input.value = `${user.profile.ho_ten || user.email} (${user.profile.chuc_vu || 'Thành viên'})`;
        clearBtn.classList.remove('hidden');
        dropdown.classList.add('hidden');
        if (onChange) onChange(user);
      });
    });
  }

  input.addEventListener('focus', () => {
    renderOptions(selectedUid ? '' : input.value);
    dropdown.classList.remove('hidden');
  });

  input.addEventListener('input', () => {
    selectedUid = '';
    hidden.value = '';
    clearBtn.classList.toggle('hidden', !input.value);
    renderOptions(input.value);
    dropdown.classList.remove('hidden');
  });

  clearBtn.addEventListener('click', () => {
    selectedUid = '';
    hidden.value = '';
    input.value = '';
    clearBtn.classList.add('hidden');
    input.focus();
  });

  document.addEventListener('click', (e) => {
    if (!container.contains(e.target)) {
      dropdown.classList.add('hidden');
    }
  });

  return {
    getSelectedUid: () => selectedUid,
    reset: () => {
      selectedUid = '';
      hidden.value = '';
      input.value = '';
      clearBtn.classList.add('hidden');
    },
  };
}
