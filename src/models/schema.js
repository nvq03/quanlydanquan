/**
- Định nghĩa chuẩn cấu trúc Database theo đúng thiết kế ban đầu.
- Dễ dàng mở rộng thêm trường dữ liệu mới tại đây.
 */

export const COLLECTIONS = {
  USERS: 'users',
  PROFILES: 'profiles',
  TASKS: 'tasks',
  EVENTS: 'events',
  LEAVE_REQUESTS: 'leave_requests',
  VIOLATIONS: 'violations',
};

export const WORK_STATUS = {
  NONE: 'không',
  IN_PROGRESS: 'đang xử lý',
  DONE: 'hoàn thành',
};

/**
- Bảng users: uid (khóa chính), email, admin (1|0), approved (1|0), nghi_phep (0|1), cong_viec
 */
export function createUserRecord({
  uid,
  email,
  admin = 0,
  approved = 1,
  nghi_phep = 0,
  cong_viec = WORK_STATUS.NONE,
}) {
  return {
    uid,
    email: String(email || '').trim().toLowerCase(),
    admin: Number(admin) === 1 ? 1 : 0,
    approved: Number(approved) === 1 ? 1 : 0,
    nghi_phep: Number(nghi_phep) === 1 ? 1 : 0,
    cong_viec,
    created_at: new Date().toISOString(),
  };
}

/**
- Bảng profiles: uid (khóa chính), họ tên, địa chỉ, ngày nhập ngũ, sđt, ngày sinh, trình độ, chức vụ
 */
export function createProfileRecord({
  uid,
  ho_ten = '',
  dia_chi = '',
  ngay_nhap_ngu = '',
  sdt = '',
  ngay_sinh = '',
  trinh_do = '',
  chuc_vu = 'Chiến sĩ dân quân',
}) {
  return {
    uid,
    ho_ten: String(ho_ten).trim(),
    dia_chi: String(dia_chi).trim(),
    ngay_nhap_ngu: String(ngay_nhap_ngu).trim(),
    sdt: String(sdt).trim(),
    ngay_sinh: String(ngay_sinh).trim(),
    trinh_do: String(trinh_do).trim(),
    chuc_vu: String(chuc_vu).trim(),
    updated_at: new Date().toISOString(),
  };
}