/**
 * Tiện ích nhập & định dạng Ngày/Tháng/Năm (dd/mm/yyyy) và Giờ 24h theo múi giờ Việt Nam (Asia/Ho_Chi_Minh).
 */

function escAttr(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Lấy ngày & giờ hiện tại theo múi giờ Việt Nam (Asia/Ho_Chi_Minh - UTC+7)
 */
export function getVietnamNowParts() {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(new Date());

  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  const hour = map.hour === '24' ? '00' : map.hour;
  const minute = map.minute;
  const isoDate = `${map.year}-${map.month}-${map.day}`;
  const vnDate = `${map.day}/${map.month}/${map.year}`;

  return {
    isoDate,
    vnDate,
    hour,
    minute,
    isoDateTime: `${isoDate}T${hour}:${minute}`,
  };
}

/**
 * Chuyển chuỗi ngày Việt Nam dd/mm/yyyy sang YYYY-MM-DD (trả về null nếu ngày không hợp lệ)
 */
export function parseVNDateToISO(vnDateStr) {
  const match = String(vnDateStr || '')
    .trim()
    .match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!match) return null;

  const day = Number(match[1]);
  const month = Number(match[2]);
  const year = Number(match[3]);

  if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1) {
    return null;
  }

  const maxDay = new Date(year, month, 0).getDate();
  if (day > maxDay) return null;

  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/**
 * Chuyển chuỗi YYYY-MM-DD sang dd/mm/yyyy
 */
export function formatISOToVNDate(isoStr) {
  const match = String(isoStr || '')
    .trim()
    .match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return String(isoStr || '');
  return `${match[3]}/${match[2]}/${match[1]}`;
}

function buildNumberOptions(max, selectedVal) {
  return Array.from({ length: max }, (_, i) => {
    const val = String(i).padStart(2, '0');
    return `<option value="${val}" ${val === selectedVal ? 'selected' : ''}>${val}</option>`;
  }).join('');
}

/**
 * Render ô nhập Ngày/Tháng/Năm (dd/mm/yyyy) + nút mở lịch
 */
export function renderVNDateField({
  id,
  name = '',
  defaultToToday = true,
  required = false,
  placeholder = 'dd/mm/yyyy',
}) {
  const now = getVietnamNowParts();
  const initialVN = defaultToToday ? now.vnDate : '';
  const initialISO = defaultToToday ? now.isoDate : '';

  return `
    <div class="relative" data-vn-date-field="${escAttr(id)}">
      <input
        id="${escAttr(id)}"
        ${name ? `name="${escAttr(name)}"` : ''}
        type="text"
        inputmode="numeric"
        maxlength="10"
        ${required ? 'required' : ''}
        value="${escAttr(initialVN)}"
        placeholder="${escAttr(placeholder)}"
        class="w-full pl-3.5 pr-9 py-2.5 text-sm rounded-xl border border-slate-200 bg-white focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 outline-none"
      />
      <input
        id="${escAttr(id)}-picker"
        type="date"
        value="${escAttr(initialISO)}"
        tabindex="-1"
        class="sr-only"
      />
      <button
        type="button"
        data-vn-open-picker="${escAttr(id)}-picker"
        title="Chọn ngày trên lịch"
        class="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-emerald-600 transition"
      >
        <i class="fa-regular fa-calendar"></i>
      </button>
    </div>
  `;
}

/**
 * Render bộ chọn Ngày/Tháng/Năm (dd/mm/yyyy) + Giờ (00-23) : Phút (00-59) theo giờ Việt Nam
 */
export function renderVNDateTimeField({
  id,
  defaultToToday = true,
  defaultHour = null,
  defaultMinute = null,
  allowEmpty = false,
}) {
  const now = getVietnamNowParts();
  const initialVN = defaultToToday ? now.vnDate : '';
  const initialISO = defaultToToday ? now.isoDate : '';
  const initH = defaultHour ?? now.hour;
  const initM = defaultMinute ?? now.minute;

  return `
    <div
      class="grid grid-cols-1 sm:grid-cols-2 gap-2"
      data-vn-datetime-field="${escAttr(id)}"
      data-allow-empty="${allowEmpty ? '1' : '0'}"
    >
      <div class="relative">
        <input
          id="${escAttr(id)}-date"
          type="text"
          inputmode="numeric"
          maxlength="10"
          ${!allowEmpty ? 'required' : ''}
          value="${escAttr(initialVN)}"
          placeholder="dd/mm/yyyy"
          class="w-full pl-3 pr-14 py-2.5 text-sm rounded-xl border border-slate-200 bg-white focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 outline-none"
        />
        <input
          id="${escAttr(id)}-picker"
          type="date"
          value="${escAttr(initialISO)}"
          tabindex="-1"
          class="sr-only"
        />
        ${allowEmpty
      ? `<button
                type="button"
                data-vn-clear-dt="${escAttr(id)}"
                title="Xóa ngày giờ"
                class="${initialVN ? '' : 'hidden'} absolute right-8 top-1/2 -translate-y-1/2 text-slate-400 hover:text-rose-600 transition text-xs"
              >
                <i class="fa-solid fa-xmark"></i>
              </button>`
      : ''
    }
        <button
          type="button"
          data-vn-open-picker="${escAttr(id)}-picker"
          title="Chọn ngày trên lịch"
          class="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-emerald-600 transition"
        >
          <i class="fa-regular fa-calendar"></i>
        </button>
      </div>

      <div class="flex items-center gap-1.5">
        <select
          id="${escAttr(id)}-hour"
          aria-label="Giờ (24h)"
          class="flex-1 min-w-0 px-2 py-2.5 text-sm rounded-xl border border-slate-200 bg-white focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 outline-none"
        >
          ${buildNumberOptions(24, initH)}
        </select>
        <span class="text-xs font-bold text-slate-500 shrink-0">giờ</span>
        <select
          id="${escAttr(id)}-minute"
          aria-label="Phút"
          class="flex-1 min-w-0 px-2 py-2.5 text-sm rounded-xl border border-slate-200 bg-white focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 outline-none"
        >
          ${buildNumberOptions(60, initM)}
        </select>
        <span class="text-xs font-bold text-slate-500 shrink-0">phút</span>
      </div>
    </div>
  `;
}

function attachMaskAndPicker(textInput, pickerInput, onSync) {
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

    if (pickerInput) {
      const iso = parseVNDateToISO(formatted);
      pickerInput.value = iso || '';
    }
    onSync?.(textInput.value);
  });

  if (pickerInput) {
    pickerInput.addEventListener('change', () => {
      textInput.value = pickerInput.value ? formatISOToVNDate(pickerInput.value) : '';
      onSync?.(textInput.value);
    });
  }
}

/**
 * Kích hoạt toàn bộ bộ chọn ngày & giờ Việt Nam bên trong container
 */
export function mountVNDateTimeControls(root = document) {
  root.querySelectorAll('[data-vn-open-picker]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const picker = document.getElementById(btn.dataset.vnOpenPicker);
      if (!picker) return;
      if (typeof picker.showPicker === 'function') {
        picker.showPicker();
      } else {
        picker.focus();
        picker.click();
      }
    });
  });

  root.querySelectorAll('[data-vn-date-field]').forEach((wrap) => {
    const id = wrap.dataset.vnDateField;
    attachMaskAndPicker(
      document.getElementById(id),
      document.getElementById(`${id}-picker`)
    );
  });

  root.querySelectorAll('[data-vn-datetime-field]').forEach((wrap) => {
    const id = wrap.dataset.vnDatetimeField;
    const allowEmpty = wrap.dataset.allowEmpty === '1';
    const dateInput = document.getElementById(`${id}-date`);
    const pickerInput = document.getElementById(`${id}-picker`);
    const hourSelect = document.getElementById(`${id}-hour`);
    const minuteSelect = document.getElementById(`${id}-minute`);
    const clearBtn = wrap.querySelector(`[data-vn-clear-dt="${id}"]`);

    const syncClearBtn = (val) => {
      if (clearBtn) {
        clearBtn.classList.toggle('hidden', !val);
      }
    };

    attachMaskAndPicker(dateInput, pickerInput, syncClearBtn);

    if (allowEmpty) {
      const autoFillTodayIfEmpty = () => {
        if (dateInput && !dateInput.value.trim()) {
          const now = getVietnamNowParts();
          dateInput.value = now.vnDate;
          if (pickerInput) pickerInput.value = now.isoDate;
          syncClearBtn(now.vnDate);
        }
      };
      hourSelect?.addEventListener('change', autoFillTodayIfEmpty);
      minuteSelect?.addEventListener('change', autoFillTodayIfEmpty);

      clearBtn?.addEventListener('click', () => {
        if (dateInput) dateInput.value = '';
        if (pickerInput) pickerInput.value = '';
        syncClearBtn('');
      });
    }
  });
}

/**
 * Lấy giá trị YYYY-MM-DD từ renderVNDateField
 * - Trả về '' nếu ô trống, null nếu nhập sai định dạng dd/mm/yyyy
 */
export function getVNDateValue(id) {
  const raw = document.getElementById(id)?.value?.trim() || '';
  if (!raw) return '';
  return parseVNDateToISO(raw);
}

/**
 * Lấy giá trị YYYY-MM-DDTHH:mm từ renderVNDateTimeField
 * - Trả về '' nếu ô ngày trống, null nếu nhập sai định dạng dd/mm/yyyy
 */
export function getVNDateTimeValue(id) {
  const raw = document.getElementById(`${id}-date`)?.value?.trim() || '';
  if (!raw) return '';
  const isoDate = parseVNDateToISO(raw);
  if (!isoDate) return null;

  const hour = document.getElementById(`${id}-hour`)?.value || '00';
  const minute = document.getElementById(`${id}-minute`)?.value || '00';
  return `${isoDate}T${hour}:${minute}`;
}