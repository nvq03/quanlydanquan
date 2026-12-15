/**
 * Cấu hình chung của hệ thống.
 * - USE_FIREBASE = false: Chạy chế độ Local Demo (lưu trên trình duyệt, test ngay trong VS Code).
 * - USE_FIREBASE = true : Kết nối Firebase Authentication + Cloud Firestore thực tế.
 */
export const APP_CONFIG = {
  APP_NAME: 'Ban CHQS Phường Tam Kỳ',
  UNIT_NAME: 'Hệ thống quản lý',
  ADMIN_SECRET_CODE: 'ADMIN2026', // Mã bí mật nhập khi đăng ký tài khoản Admin
  USE_FIREBASE: true,            // Đổi thành true sau khi điền thông tin trong firebase.config.js
  STORAGE_PREFIX: 'qldq_v1_',
  SESSION_TTL_MS: 30 * 24 * 60 * 60 * 1000,
  ONESIGNAL_APP_ID: 'd25815cf-2430-4f3b-9b91-22bb41c37536',
  PUSH_API_URL: '/api/send-push'
};
