/**
 * Khởi tạo dữ liệu mẫu cho chế độ Local Demo để người dùng có thể mở VS Code chạy thử ngay.
 */
import { APP_CONFIG } from '../config/app.config.js';
import { COLLECTIONS, WORK_STATUS } from '../models/schema.js';

const SEED_FLAG_KEY = `${APP_CONFIG.STORAGE_PREFIX}seeded_v1`;

export function ensureDemoSeedData() {
  if (APP_CONFIG.USE_FIREBASE) return;
  if (localStorage.getItem(SEED_FLAG_KEY)) return;

  const authAccounts = [
    { uid: 'uid_admin_01', email: 'admin@donvi.vn', password: '123456' },
    { uid: 'uid_user_01', email: 'nam.nguyen@donvi.vn', password: '123456' },
    { uid: 'uid_user_02', email: 'huy.tran@donvi.vn', password: '123456' },
    { uid: 'uid_user_03', email: 'minh.le@donvi.vn', password: '123456' },
  ];

  const users = [
    { uid: 'uid_admin_01', email: 'admin@donvi.vn', admin: 1, nghi_phep: 0, cong_viec: WORK_STATUS.NONE, created_at: '2026-01-05T08:00:00.000Z' },
    { uid: 'uid_user_01', email: 'nam.nguyen@donvi.vn', admin: 0, nghi_phep: 0, cong_viec: WORK_STATUS.IN_PROGRESS, created_at: '2026-01-10T08:00:00.000Z' },
    { uid: 'uid_user_02', email: 'huy.tran@donvi.vn', admin: 0, nghi_phep: 1, cong_viec: WORK_STATUS.DONE, created_at: '2026-01-12T08:00:00.000Z' },
    { uid: 'uid_user_03', email: 'minh.le@donvi.vn', admin: 0, nghi_phep: 0, cong_viec: WORK_STATUS.NONE, created_at: '2026-01-15T08:00:00.000Z' },
  ];

  const profiles = [
    {
      uid: 'uid_admin_01',
      ho_ten: 'Nguyễn Văn Hùng',
      dia_chi: 'Phường Bàn Thạch, TP. Tam Kỳ, Đà Nẵng',
      ngay_nhap_ngu: '2020-02-15',
      sdt: '0905123456',
      ngay_sinh: '1992-05-12',
      trinh_do: 'Đại học Quân sự cơ sở',
      chuc_vu: 'Chỉ huy trưởng',
      updated_at: '2026-01-05T08:00:00.000Z',
    },
    {
      uid: 'uid_user_01',
      ho_ten: 'Nguyễn Hoàng Nam',
      dia_chi: 'Khối phố 3, Phường Bàn Thạch',
      ngay_nhap_ngu: '2024-03-01',
      sdt: '0912345678',
      ngay_sinh: '2001-08-20',
      trinh_do: 'Cao đẳng',
      chuc_vu: 'Tiểu đội trưởng',
      updated_at: '2026-01-10T08:00:00.000Z',
    },
    {
      uid: 'uid_user_02',
      ho_ten: 'Trần Quang Huy',
      dia_chi: 'Khối phố 5, Phường Bàn Thạch',
      ngay_nhap_ngu: '2025-02-20',
      sdt: '0987654321',
      ngay_sinh: '2003-11-04',
      trinh_do: '12/12',
      chuc_vu: 'Chiến sĩ dân quân thường trực',
      updated_at: '2026-01-12T08:00:00.000Z',
    },
    {
      uid: 'uid_user_03',
      ho_ten: 'Lê Đức Minh',
      dia_chi: 'Khối phố 2, Phường Bàn Thạch',
      ngay_nhap_ngu: '2025-02-20',
      sdt: '0935888999',
      ngay_sinh: '2002-04-17',
      trinh_do: 'Đại học',
      chuc_vu: 'Chiến sĩ dân quân cơ động',
      updated_at: '2026-01-15T08:00:00.000Z',
    },
  ];

  const tasks = [
    {
      id: 'task_demo_01',
      uid: 'uid_user_01',
      title: 'Kiểm tra trang bị & sổ trực ban tuần 50',
      description: 'Kiểm đếm công cụ hỗ trợ, vệ sinh khu vực kho và nộp báo cáo trước 17h00.',
      deadline: '2026-12-14T17:00',
      status: WORK_STATUS.IN_PROGRESS,
      assigned_by: 'uid_admin_01',
      created_at: '2026-12-10T08:00:00.000Z',
    },
    {
      id: 'task_demo_02',
      uid: 'uid_user_02',
      title: 'Tuần tra tuyến đường trung tâm ca đêm',
      description: 'Phối hợp công an phường tuần tra an ninh trật tự từ 22h00 đến 02h00.',
      deadline: '2026-12-09T02:00',
      status: WORK_STATUS.DONE,
      assigned_by: 'uid_admin_01',
      created_at: '2026-12-08T14:00:00.000Z',
    },
  ];

  const events = [
    {
      id: 'evt_demo_01',
      title: 'Hội nghị giao ban công tác tuần',
      type: 'Nhiệm vụ',
      start_time: '2026-12-14T07:30',
      end_time: '2026-12-14T09:00',
      location: 'Hội trường Ban Chỉ Huy',
      description: 'Đánh giá kết quả trực sẵn sàng chiến đấu và phân công nhiệm vụ tuần mới.',
      created_by: 'uid_admin_01',
      created_at: '2026-12-10T09:00:00.000Z',
    },
    {
      id: 'evt_demo_02',
      title: 'Huấn luyện điều lệnh đội ngũ định kỳ',
      type: 'Sự kiện',
      start_time: '2026-12-18T14:00',
      end_time: '2026-12-18T16:30',
      location: 'Sân vận động phường',
      description: 'Yêu cầu 100% quân số mặc đầy đủ trang phục dân quân tự vệ.',
      created_by: 'uid_admin_01',
      created_at: '2026-12-10T09:30:00.000Z',
    },
  ];

  const leave_requests = [
    {
      id: 'leave_demo_01',
      uid: 'uid_user_02',
      from_date: '2026-12-11',
      to_date: '2026-12-13',
      reason: 'Giải quyết việc gia đình đột xuất',
      status: 'approved',
      reviewed_by: 'uid_admin_01',
      created_at: '2026-12-10T10:00:00.000Z',
    },
    {
      id: 'leave_demo_02',
      uid: 'uid_user_01',
      from_date: '2026-12-20',
      to_date: '2026-12-21',
      reason: 'Về quê thăm gia đình cuối tuần',
      status: 'pending',
      reviewed_by: null,
      created_at: '2026-12-11T07:30:00.000Z',
    },
  ];

  const violations = [
    {
      id: 'vio_demo_01',
      uid: 'uid_user_03',
      date: '2026-12-06',
      severity: 'Nhắc nhở',
      content: 'Tập trung giao ban muộn 10 phút so với giờ quy định.',
      action: 'Nhắc nhở rút kinh nghiệm trước tiểu đội',
      recorded_by: 'uid_admin_01',
      created_at: '2026-12-06T08:15:00.000Z',
    },
  ];

  localStorage.setItem(`${APP_CONFIG.STORAGE_PREFIX}auth_accounts`, JSON.stringify(authAccounts));
  localStorage.setItem(`${APP_CONFIG.STORAGE_PREFIX}${COLLECTIONS.USERS}`, JSON.stringify(users));
  localStorage.setItem(`${APP_CONFIG.STORAGE_PREFIX}${COLLECTIONS.PROFILES}`, JSON.stringify(profiles));
  localStorage.setItem(`${APP_CONFIG.STORAGE_PREFIX}${COLLECTIONS.TASKS}`, JSON.stringify(tasks));
  localStorage.setItem(`${APP_CONFIG.STORAGE_PREFIX}${COLLECTIONS.EVENTS}`, JSON.stringify(events));
  localStorage.setItem(`${APP_CONFIG.STORAGE_PREFIX}${COLLECTIONS.LEAVE_REQUESTS}`, JSON.stringify(leave_requests));
  localStorage.setItem(`${APP_CONFIG.STORAGE_PREFIX}${COLLECTIONS.VIOLATIONS}`, JSON.stringify(violations));
  localStorage.setItem(SEED_FLAG_KEY, '1');
}
