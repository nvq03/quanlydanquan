/**
- Trang Đăng nhập & Đăng ký.
- - Chức vụ mặc định "Chiến sĩ dân quân" (User không tự sửa khi đăng ký).
- - Tự động chặn đăng nhập nếu tài khoản đã bị Admin xóa hoặc khóa duyệt khỏi bảng users.
 */
import { APP_CONFIG } from '../config/app.config.js';
import { COLLECTIONS } from '../models/schema.js';
import { authService } from '../services/auth.service.js';
import { dbAdapter } from '../services/storage.adapter.js';
import { showToast } from '../utils/toast.util.js';

const USERS_COLLECTION = COLLECTIONS.USERS || 'users';
const CACHE_PREFIX = 'qldq_state_cache_v1_';
const DEFAULT_ROLE = 'Chiến sĩ dân quân';

function isDeletedUserRecord(record) {
  if (!record) return true;
  return (
    record.deleted === true ||
    Number(record.deleted) === 1 ||
    record.is_deleted === true ||
    Number(record.is_deleted) === 1 ||
    record.disabled === true ||
    record.active === 0 ||
    record.active === false ||
    record.status === 'deleted'
  );
}

function isBlockedApprovalRecord(record) {
  if (!record) return false;
  return (
    record.status === 'pending' ||
    record.status === 'rejected' ||
    record.approved === 0 ||
    record.approved === false
  );
}

function isPermissionDeniedError(err) {
  const code = String(err?.code || '').toLowerCase();
  const msg = String(err?.message || '').toLowerCase();
  return code.includes('permission-denied') || msg.includes('insufficient permissions');
}

export function renderAuthPage(container, onAuthSuccess) {
  let mode = 'login'; // 'login' | 'register'

  function render() {
    container.innerHTML = `
      <div class="min-h-screen bg-gradient-to-br from-slate-900 via-emerald-950 to-slate-900 flex items-center justify-center p-4">
        <div class="w-full max-w-md bg-white rounded-3xl shadow-2xl overflow-hidden border border-white/10 animate-fade-in">
          <!-- Top Banner -->
          <div class="bg-gradient-to-r from-emerald-700 to-teal-700 px-8 py-7 text-white text-center">
            <div class="w-14 h-14 mx-auto mb-3 rounded-2xl bg-white/15 backdrop-blur flex items-center justify-center text-2xl shadow-inner">
              <i class="fa-solid fa-shield-halved"></i>
            </div>
            <h1 class="text-xl font-extrabold tracking-tight">HỆ THỐNG QUẢN LÝ DÂN QUÂN</h1>
            <p class="text-emerald-100 text-xs mt-1">${APP_CONFIG.UNIT_NAME} • Quy mô nội bộ</p>
          </div>

          <!-- Mode Tabs -->
          <div class="px-8 pt-6">
            <div class="grid grid-cols-2 p-1 bg-slate-100 rounded-xl">
              <button type="button" id="tab-login" class="py-2 text-sm font-semibold rounded-lg transition ${mode === 'login' ? 'bg-white text-emerald-700 shadow-sm' : 'text-slate-500 hover:text-slate-700'
      }">Đăng nhập</button>
              <button type="button" id="tab-register" class="py-2 text-sm font-semibold rounded-lg transition ${mode === 'register' ? 'bg-white text-emerald-700 shadow-sm' : 'text-slate-500 hover:text-slate-700'
      }">Đăng ký</button>
            </div>
          </div>

          <!-- Form Body -->
          <form id="auth-form" class="p-8 pt-5 space-y-4">
            ${mode === 'register'
        ? `
              <div>
                <label class="block text-xs font-semibold text-slate-600 mb-1.5">Họ và tên *</label>
                <input name="ho_ten" type="text" required placeholder="VD: Nguyễn Văn An" class="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 outline-none" />
              </div>
              <div class="grid grid-cols-2 gap-3">
                <div>
                  <label class="block text-xs font-semibold text-slate-600 mb-1.5">Số điện thoại</label>
                  <input name="sdt" type="tel" placeholder="0905..." class="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 outline-none" />
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-600 mb-1.5">
                    Chức vụ <span class="font-normal text-slate-400">(Mặc định)</span>
                  </label>
                  <div class="relative">
                    <input
                      name="chuc_vu"
                      type="text"
                      value="${DEFAULT_ROLE}"
                      readonly
                      disabled
                      class="w-full pl-3.5 pr-8 py-2.5 text-sm rounded-xl border border-slate-200 bg-slate-100 text-slate-500 cursor-not-allowed outline-none"
                    />
                    <i class="fa-solid fa-lock text-[11px] text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none"></i>
                  </div>
                </div>
              </div>
            `
        : ''
      }

            <div>
              <label class="block text-xs font-semibold text-slate-600 mb-1.5">Email *</label>
              <input name="email" type="email" required placeholder="ten@donvi.vn" class="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 outline-none" />
            </div>

            <div>
              <label class="block text-xs font-semibold text-slate-600 mb-1.5">Mật khẩu *</label>
              <input name="password" type="password" required minlength="6" placeholder="Tối thiểu 6 ký tự" class="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 outline-none" />
            </div>

            <button type="submit" id="auth-submit-btn" class="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm shadow-md shadow-emerald-600/20 transition flex items-center justify-center gap-2">
              <i class="fa-solid ${mode === 'login' ? 'fa-right-to-bracket' : 'fa-user-plus'}"></i>
              <span>${mode === 'login' ? 'Đăng nhập hệ thống' : 'Tạo tài khoản mới'}</span>
            </button>

            ${!APP_CONFIG.USE_FIREBASE && mode === 'login'
        ? `
              <div class="mt-4 p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600 space-y-2">
                <p class="font-bold text-slate-700"><i class="fa-solid fa-flask text-amber-500 mr-1"></i> Tài khoản chạy thử nhanh (Local Demo):</p>
                <div class="flex flex-wrap gap-2">
                  <button type="button" id="quick-admin" class="px-2.5 py-1.5 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-800 font-semibold transition">
                    Điền Admin (admin@donvi.vn)
                  </button>
                  <button type="button" id="quick-user" class="px-2.5 py-1.5 rounded-lg bg-emerald-100 hover:bg-emerald-200 text-emerald-800 font-semibold transition">
                    Điền User (nam.nguyen@donvi.vn)
                  </button>
                </div>
                <p class="text-[11px] text-slate-400">Mật khẩu mặc định: <code>123456</code></p>
              </div>
            `
        : ''
      }
          </form>
        </div>
      </div>
    `;

    document.getElementById('tab-login')?.addEventListener('click', () => {
      mode = 'login';
      render();
    });
    document.getElementById('tab-register')?.addEventListener('click', () => {
      mode = 'register';
      render();
    });

    const form = document.getElementById('auth-form');
    document.getElementById('quick-admin')?.addEventListener('click', () => {
      form.email.value = 'admin@donvi.vn';
      form.password.value = '123456';
    });
    document.getElementById('quick-user')?.addEventListener('click', () => {
      form.email.value = 'nam.nguyen@donvi.vn';
      form.password.value = '123456';
    });

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = document.getElementById('auth-submit-btn');
      btn.disabled = true;
      btn.classList.add('opacity-60');

      try {
        const fd = new FormData(form);
        if (mode === 'login') {
          await authService.login(fd.get('email'), fd.get('password'));

          const uid = await authService.getCurrentSessionUid();
          if (!uid) {
            await authService.logout().catch(() => { });
            throw new Error('Không xác định được phiên đăng nhập.');
          }

          let userRecord = null;
          try {
            userRecord = await dbAdapter.getById(USERS_COLLECTION, uid, 'uid');
          } catch (checkErr) {
            if (isPermissionDeniedError(checkErr)) {
              await authService.logout().catch(() => { });
              localStorage.removeItem(`${CACHE_PREFIX}${uid}`);
              throw new Error('Tài khoản này đã bị xóa hoặc không có quyền truy cập hệ thống.');
            }
            throw checkErr;
          }

          if (isDeletedUserRecord(userRecord)) {
            await authService.logout().catch(() => { });
            localStorage.removeItem(`${CACHE_PREFIX}${uid}`);
            throw new Error('Tài khoản này đã bị xóa khỏi hệ thống và không thể đăng nhập.');
          }

          if (isBlockedApprovalRecord(userRecord)) {
            await authService.logout().catch(() => { });
            localStorage.removeItem(`${CACHE_PREFIX}${uid}`);
            throw new Error('Tài khoản đang chờ Admin duyệt hoặc đã bị khóa.');
          }

          showToast('Đăng nhập thành công!', 'success');
          await onAuthSuccess();
        } else {
          await authService.register({
            email: fd.get('email'),
            password: fd.get('password'),
            ho_ten: fd.get('ho_ten'),
            sdt: fd.get('sdt'),
            chuc_vu: DEFAULT_ROLE,
          });
          showToast(
            'Đăng ký thành công! Tài khoản đang chờ Admin duyệt mới có thể đăng nhập.',
            'warning'
          );
          mode = 'login';
          render();
        }
      } catch (err) {
        showToast(err.message || 'Có lỗi xảy ra.', 'error');
      } finally {
        if (btn) {
          btn.disabled = false;
          btn.classList.remove('opacity-60');
        }
      }
    });
  }

  render();
}