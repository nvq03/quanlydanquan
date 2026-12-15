/**
 * Component Tìm kiếm & Chọn nhân sự (User Search Picker).
 * Dùng chung trong trang Giao công việc (thêm & chỉnh sửa), Lịch nhiệm vụ và Ghi lỗi vi phạm.
 */
import { escapeHtml, getInitials } from '../utils/format.util.js';

function normalizeSearch(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim();
}

export function mountUserPicker(
  containerId,
  users = [],
  {
    placeholder = 'Nhập tên, email hoặc chức vụ để tìm...',
    onChange = null,
    multiple = false,
    initialSelected = [],
  } = {}
) {
  const container = document.getElementById(containerId);
  if (!container) {
    return {
      getSelectedUid: () => '',
      getSelectedUids: () => [],
      setSelectedUids: () => { },
      reset: () => { },
    };
  }

  const initialList = Array.isArray(initialSelected)
    ? initialSelected
    : initialSelected
      ? [initialSelected]
      : [];

  let selectedUid = !multiple && initialList[0] ? initialList[0] : '';
  const selectedUids = new Set(
    multiple ? initialList.filter((id) => users.some((u) => u.uid === id)) : []
  );

  const notifyChange = () => {
    if (!onChange) return;
    if (multiple) {
      const selectedUsers = users.filter((u) => selectedUids.has(u.uid));
      onChange(selectedUsers);
    } else {
      const user = users.find((u) => u.uid === selectedUid) || null;
      onChange(user);
    }
  };

  container.innerHTML = `
    <div class="relative" data-user-picker>
      <input type="hidden" name="selected_uid" value="" />
      <div class="relative flex items-center">
        <i class="fa-solid fa-magnifying-glass absolute left-3.5 text-slate-400 text-sm pointer-events-none"></i>
        <input
          type="text"
          autocomplete="off"
          placeholder="${escapeHtml(placeholder)}"
          class="picker-input w-full pl-10 ${multiple ? 'pr-28' : 'pr-9'} py-2.5 text-sm rounded-xl border border-slate-200 bg-white focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 outline-none transition"
        />
        ${multiple && users.length > 0
      ? `<button
                type="button"
                class="picker-select-all-quick absolute right-2 px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-semibold transition"
              >
                Chọn tất cả
              </button>`
      : `<button type="button" class="picker-clear hidden absolute right-3 text-slate-400 hover:text-slate-600" title="Xóa chọn">
                <i class="fa-solid fa-circle-xmark"></i>
              </button>`
    }
      </div>
      <div class="picker-dropdown hidden absolute left-0 right-0 mt-1.5 bg-white border border-slate-200 rounded-xl shadow-lg z-30 overflow-hidden"></div>
      ${multiple ? '<div class="picker-chips flex flex-wrap items-center gap-1.5 mt-2"></div>' : ''}
    </div>
  `;

  const input = container.querySelector('.picker-input');
  const hidden = container.querySelector('input[name="selected_uid"]');
  const dropdown = container.querySelector('.picker-dropdown');
  const clearBtn = container.querySelector('.picker-clear');
  const quickAllBtn = container.querySelector('.picker-select-all-quick');
  const chipsContainer = container.querySelector('.picker-chips');

  if (!multiple && selectedUid) {
    const initialUser = users.find((u) => u.uid === selectedUid);
    if (initialUser) {
      hidden.value = selectedUid;
      input.value = `${initialUser.profile?.ho_ten || initialUser.email} (${initialUser.profile?.chuc_vu || 'Thành viên'})`;
      clearBtn?.classList.remove('hidden');
    }
  }

  function syncMultiState() {
    if (!multiple) return;
    const uidList = [...selectedUids];
    hidden.value = uidList.join(',');

    if (quickAllBtn) {
      const isAll = users.length > 0 && selectedUids.size === users.length;
      quickAllBtn.textContent = isAll ? 'Bỏ chọn hết' : 'Chọn tất cả';
    }

    if (!chipsContainer) return;

    if (selectedUids.size === 0) {
      chipsContainer.innerHTML = '';
      return;
    }

    if (users.length > 0 && selectedUids.size === users.length) {
      chipsContainer.innerHTML = `
        <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-100 text-emerald-800 text-xs font-semibold">
          <i class="fa-solid fa-users"></i>
          <span>Đã chọn tất cả (${users.length} nhân sự)</span>
          <button type="button" data-clear-all class="ml-1 text-emerald-700 hover:text-rose-600 transition" title="Bỏ chọn tất cả">
            <i class="fa-solid fa-xmark"></i>
          </button>
        </span>
      `;
      return;
    }

    chipsContainer.innerHTML = `
      ${uidList
        .map((uid) => {
          const u = users.find((x) => x.uid === uid);
          if (!u) return '';
          const name = u.profile?.ho_ten || u.email || uid;
          return `
            <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold">
              <span>${escapeHtml(name)}</span>
              <button type="button" data-remove-uid="${escapeHtml(uid)}" class="text-emerald-600 hover:text-rose-600 transition" title="Bỏ chọn">
                <i class="fa-solid fa-xmark"></i>
              </button>
            </span>
          `;
        })
        .join('')}
      ${uidList.length > 1
        ? `<button type="button" data-clear-all class="px-2 py-1 text-[11px] font-semibold text-slate-500 hover:text-rose-600 transition">Xóa hết</button>`
        : ''
      }
    `;
  }

  syncMultiState();

  function renderOptions(keyword = '') {
    const q = normalizeSearch(keyword);
    const filtered = users.filter((u) => {
      const text = normalizeSearch(
        `${u.profile?.ho_ten || ''} ${u.email || ''} ${u.profile?.chuc_vu || ''} ${u.profile?.sdt || ''}`
      );
      return text.includes(q);
    });

    if (filtered.length === 0) {
      dropdown.innerHTML = `<div class="px-4 py-3 text-xs text-slate-500 text-center">Không tìm thấy nhân sự phù hợp</div>`;
      return;
    }

    const allFilteredSelected =
      multiple && filtered.length > 0 && filtered.every((u) => selectedUids.has(u.uid));

    const selectAllRow = multiple
      ? `
        <button
          type="button"
          data-toggle-all
          class="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left bg-emerald-50/70 hover:bg-emerald-100/80 border-b border-slate-100 transition"
        >
          <div class="flex items-center gap-2.5">
            <span class="w-5 h-5 rounded-md flex items-center justify-center text-xs ${allFilteredSelected
        ? 'bg-emerald-600 text-white'
        : 'bg-white border border-slate-300 text-transparent'
      }">
              <i class="fa-solid fa-check"></i>
            </span>
            <span class="text-xs font-bold text-emerald-800">
              ${allFilteredSelected
        ? `Bỏ chọn tất cả (${filtered.length} nhân sự)`
        : `Chọn tất cả (${filtered.length} nhân sự)`
      }
            </span>
          </div>
          <span class="text-[11px] font-semibold text-emerald-700">
            Đã chọn: ${selectedUids.size}/${users.length}
          </span>
        </button>
      `
      : '';

    const itemsHtml = filtered
      .map((u) => {
        const isSelected = multiple ? selectedUids.has(u.uid) : u.uid === selectedUid;
        return `
          <button type="button" data-uid="${escapeHtml(u.uid)}" class="w-full px-3.5 py-2.5 flex items-center gap-3 text-left hover:bg-emerald-50/60 transition ${isSelected ? 'bg-emerald-50/50' : ''
          }">
            ${multiple
            ? `<span class="w-5 h-5 rounded-md flex items-center justify-center text-xs shrink-0 ${isSelected
              ? 'bg-emerald-600 text-white'
              : 'bg-white border border-slate-300 text-transparent'
            }">
                    <i class="fa-solid fa-check"></i>
                  </span>`
            : ''
          }
            <div class="w-8 h-8 rounded-full bg-emerald-100 text-emerald-700 font-bold text-xs flex items-center justify-center shrink-0">
              ${escapeHtml(getInitials(u.profile?.ho_ten || u.email))}
            </div>
            <div class="min-w-0 flex-1">
              <p class="text-sm font-semibold text-slate-800 truncate">${escapeHtml(u.profile?.ho_ten || 'Chưa cập nhật tên')}</p>
              <p class="text-xs text-slate-500 truncate">${escapeHtml(u.profile?.chuc_vu || 'Thành viên')} • ${escapeHtml(u.email)}</p>
            </div>
            ${u.admin === 1 ? '<span class="text-[10px] font-bold px-2 py-0.5 rounded bg-amber-100 text-amber-700">Admin</span>' : ''}
            ${!multiple && isSelected ? '<i class="fa-solid fa-check text-emerald-600 text-xs shrink-0"></i>' : ''}
          </button>
        `;
      })
      .join('');

    dropdown.innerHTML = `${selectAllRow}<div class="max-h-60 overflow-y-auto py-1">${itemsHtml}</div>`;

    dropdown.querySelector('[data-toggle-all]')?.addEventListener('click', () => {
      if (allFilteredSelected) {
        filtered.forEach((u) => selectedUids.delete(u.uid));
      } else {
        filtered.forEach((u) => selectedUids.add(u.uid));
      }
      syncMultiState();
      renderOptions(input.value);
      notifyChange();
      input.focus();
    });

    dropdown.querySelectorAll('button[data-uid]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const uid = btn.getAttribute('data-uid');
        const user = users.find((u) => u.uid === uid);
        if (!user) return;

        if (multiple) {
          if (selectedUids.has(uid)) {
            selectedUids.delete(uid);
          } else {
            selectedUids.add(uid);
          }
          syncMultiState();
          renderOptions(input.value);
          notifyChange();
          input.focus();
        } else {
          selectedUid = uid;
          hidden.value = uid;
          input.value = `${user.profile?.ho_ten || user.email} (${user.profile?.chuc_vu || 'Thành viên'})`;
          clearBtn?.classList.remove('hidden');
          dropdown.classList.add('hidden');
          notifyChange();
        }
      });
    });
  }

  quickAllBtn?.addEventListener('click', () => {
    if (selectedUids.size === users.length) {
      selectedUids.clear();
    } else {
      users.forEach((u) => selectedUids.add(u.uid));
    }
    syncMultiState();
    if (!dropdown.classList.contains('hidden')) {
      renderOptions(input.value);
    }
    notifyChange();
  });

  chipsContainer?.addEventListener('click', (e) => {
    const removeBtn = e.target.closest('[data-remove-uid]');
    if (removeBtn) {
      selectedUids.delete(removeBtn.dataset.removeUid);
      syncMultiState();
      if (!dropdown.classList.contains('hidden')) {
        renderOptions(input.value);
      }
      notifyChange();
      return;
    }

    if (e.target.closest('[data-clear-all]')) {
      selectedUids.clear();
      syncMultiState();
      if (!dropdown.classList.contains('hidden')) {
        renderOptions(input.value);
      }
      notifyChange();
    }
  });

  input.addEventListener('focus', () => {
    if (!multiple && selectedUid) {
      input.select();
    }
    renderOptions(!multiple && selectedUid ? '' : input.value);
    dropdown.classList.remove('hidden');
  });

  input.addEventListener('input', () => {
    if (!multiple) {
      selectedUid = '';
      hidden.value = '';
      clearBtn?.classList.toggle('hidden', !input.value);
    }
    renderOptions(input.value);
    dropdown.classList.remove('hidden');
  });

  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
    }
  });

  clearBtn?.addEventListener('click', () => {
    selectedUid = '';
    hidden.value = '';
    input.value = '';
    clearBtn.classList.add('hidden');
    renderOptions('');
    dropdown.classList.remove('hidden');
    input.focus();
  });

  if (container._outsideClickHandler) {
    document.removeEventListener('click', container._outsideClickHandler);
  }
  container._outsideClickHandler = (e) => {
    if (!container.contains(e.target)) {
      dropdown.classList.add('hidden');
    }
  };
  document.addEventListener('click', container._outsideClickHandler);

  return {
    getSelectedUid: () => (multiple ? [...selectedUids][0] || '' : selectedUid),
    getSelectedUids: () => (multiple ? [...selectedUids] : selectedUid ? [selectedUid] : []),
    setSelectedUids: (uids = []) => {
      selectedUids.clear();
      (Array.isArray(uids) ? uids : [uids]).forEach((id) => {
        if (users.some((u) => u.uid === id)) {
          selectedUids.add(id);
        }
      });
      syncMultiState();
      if (!dropdown.classList.contains('hidden')) {
        renderOptions(input.value);
      }
    },
    reset: () => {
      selectedUid = '';
      selectedUids.clear();
      hidden.value = '';
      input.value = '';
      clearBtn?.classList.add('hidden');
      syncMultiState();
    },
  };
}