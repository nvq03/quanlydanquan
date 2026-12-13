/**
 * Component Modal dùng chung cho toàn ứng dụng.
 */
import { escapeHtml } from '../utils/format.util.js';

export function openModal({ title, bodyHtml, maxWidth = 'max-w-2xl' }) {
  const root = document.getElementById('modal-root');
  if (!root) return;

  root.innerHTML = `
    <div id="app-modal-backdrop" class="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in">
      <div class="bg-white rounded-2xl shadow-2xl w-full ${maxWidth} max-h-[90vh] flex flex-col overflow-hidden border border-slate-200">
        <div class="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50/70">
          <h3 class="text-lg font-bold text-slate-900">${escapeHtml(title)}</h3>
          <button type="button" id="app-modal-close" class="w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-200/70 hover:text-slate-800 transition">
            <i class="fa-solid fa-xmark"></i>
          </button>
        </div>
        <div class="p-6 overflow-y-auto">${bodyHtml}</div>
      </div>
    </div>
  `;

  const close = () => {
    root.innerHTML = '';
  };

  document.getElementById('app-modal-close')?.addEventListener('click', close);
  document.getElementById('app-modal-backdrop')?.addEventListener('click', (e) => {
    if (e.target.id === 'app-modal-backdrop') close();
  });

  return { close };
}
