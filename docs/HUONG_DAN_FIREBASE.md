# Hướng dẫn kết nối Firebase (Miễn phí cho < 50 nhân sự)

Mặc định dự án đang bật chế độ **Local Demo** (`USE_FIREBASE: false`) để bạn mở trong VS Code và chạy thử ngay lập tức. Khi cần lưu dữ liệu online dùng chung cho cả đơn vị, làm theo 5 bước sau:

1. Truy cập [Firebase Console](https://console.firebase.google.com/) và nhấn **Add project** để tạo dự án mới (chọn gói **Spark Plan - Miễn phí**).
2. Vào mục **Authentication** → **Sign-in method** → Bật phương thức **Email/Password**.
3. Vào mục **Firestore Database** → **Create database** → Chọn khu vực **asia-southeast1 (Singapore)** để tốc độ tại Việt Nam nhanh nhất.
4. Vào tab **Rules** của Firestore, copy toàn bộ nội dung trong file `firestore.rules` của dự án này dán vào và nhấn **Publish**.
5. Vào biểu tượng bánh răng (**Project Settings**) → Mục **Your apps** → Chọn biểu tượng Web (`</>`) → Copy đối tượng `firebaseConfig` dán vào file `src/config/firebase.config.js`.
6. Mở file `src/config/app.config.js` và đổi `USE_FIREBASE: false` thành `USE_FIREBASE: true`.
