# Hệ Thống Quản Lý Dân Quân & Nhân Sự

Ứng dụng web quản lý nhân sự quy mô dưới 50 người, chia kiến trúc rõ ràng theo từng module (`config`, `models`, `services`, `components`, `pages`, `utils`), tối ưu để mở và phát triển lâu dài trong **VS Code**.

## 1. Cách mở và chạy ngay trong VS Code
1. Giải nén file `quan-ly-dan-quan-project.zip`.
2. Mở **VS Code** → Chọn **File > Open Folder...** → Chọn thư mục `quan-ly-dan-quan`.
3. Cài extension **Live Server** (VS Code sẽ tự gợi ý cài từ file `.vscode/extensions.json`).
4. Mở file `index.html`, nhấn chuột phải chọn **Open with Live Server** (hoặc bấm nút **Go Live** ở góc dưới phải).
5. Trình duyệt sẽ mở ứng dụng ngay lập tức với chế độ **Local Demo** cùng dữ liệu mẫu:
   - **Tài khoản Admin**: `admin@donvi.vn` / Mật khẩu: `123456`
   - **Tài khoản User**: `nam.nguyen@donvi.vn` / Mật khẩu: `123456`
   - **Mã đăng ký tài khoản Admin mới**: `ADMIN2026` (có thể đổi trong `src/config/app.config.js`).

> **Lưu ý**: Do dự án sử dụng JavaScript ES Modules (`type="module"`), hãy chạy qua **Live Server** thay vì click đúp trực tiếp file `index.html`.

## 2. Cấu trúc thư mục kiến trúc
```text
quan-ly-dan-quan/
├── .vscode/                   # Cấu hình & gợi ý extension cho VS Code
├── assets/css/                # File CSS tuỳ biến giao diện
├── docs/                      # Hướng dẫn kết nối Firebase & gắn tên miền
├── src/
│   ├── config/                # Cấu hình hệ thống & Firebase keys
│   ├── models/                # Định nghĩa chuẩn schema database (users, profiles...)
│   ├── services/              # Lớp xử lý dữ liệu & nghiệp vụ (auth, user, task, event, leave, violation)
│   ├── components/            # Các thành phần UI tái sử dụng (sidebar, header, modal, userPicker)
│   ├── pages/                 # Các màn hình chức năng riêng biệt
│   ├── utils/                 # Hàm tiện ích (format ngày, toast, seed data)
│   └── main.js                # Điểm khởi chạy & điều phối router
├── firestore.rules            # Luật bảo mật cho Firebase Firestore
└── index.html                 # Trang gốc
```

## 3. Cách thêm tính năng mới sau này
- **Thêm trường dữ liệu mới**: Mở `src/models/schema.js` bổ sung trường vào `createUserRecord` hoặc `createProfileRecord`.
- **Thêm chức năng mới** (ví dụ: *Chấm công* hoặc *Tài sản/Trang bị*):
  1. Tạo file service mới trong `src/services/` (gọi `dbAdapter`).
  2. Tạo file giao diện mới trong `src/pages/`.
  3. Khai báo thêm mục menu trong `src/components/sidebar.component.js` và tuyến đường trong `src/main.js`.

## 4. Kết nối Database thật & Gắn tên miền
- Xem hướng dẫn kết nối Firebase: `docs/HUONG_DAN_FIREBASE.md`
- Xem hướng dẫn Deploy & gắn tên miền: `docs/HUONG_DAN_DEPLOY.md`
