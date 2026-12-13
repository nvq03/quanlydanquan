/**
 * Hệ thống thông báo Toast gọn nhẹ.
 */
import { escapeHtml } from './format.util.js';

export function showToast(message, type = 'success') {
  const root = document.getElementById('toast-root');
  if (!root) return;

  const styles = {
    success: {
      bg: 'bg-emerald-600',
      icon: 'fa-circle-check',
    },
    error: {
      bg: 'bg-rose-600',
      icon: 'fa-circle-exclamation',
    },
    info: {
      bg: 'bg-slate-800',
      icon: 'fa-circle-info',
    },
    warning: {
      bg: 'bg-amber-600',
      icon: 'fa-triangle-exclamation',
    },
  };

  const s = styles[type] || styles.info;
  const el = document.createElement('div');
  el.className = `pointer-events-auto flex items-center gap-3 px-4 py-3 rounded-xl text-white shadow-lg ${s.bg} animate-fade-in`;
  el.innerHTML = `
    <i class="fa-solid ${s.icon} text-base shrink-0"></i>
    <p class="text-sm font-medium leading-snug flex-1">${escapeHtml(message)}</p>
    <button type="button" class="opacity-75 hover:opacity-100 transition text-xs" aria-label="Đóng">
      <i class="fa-solid fa-xmark"></i>
    </button>
  `;

  el.querySelector('button').addEventListener('click', () => el.remove());
  root.appendChild(el);

  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transform = 'translateY(-6px)';
    el.style.transition = 'all 0.2s ease';
    setTimeout(() => el.remove(), 220);
  }, 3500);
}
