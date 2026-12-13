# Hướng dẫn đưa web lên mạng & gắn Tên miền

Vì dự án viết bằng HTML/CSS/ES6 Modules thuần (không cần cấu hình build phức tạp), bạn có thể đưa lên mạng trong 1 phút hoàn toàn miễn phí:

## Cách 1: Kéo thả nhanh với Netlify Drop (Đơn giản nhất)
1. Truy cập https://app.netlify.com/drop
2. Kéo nguyên thư mục `quan-ly-dan-quan` thả vào trình duyệt.
3. Netlify tự động cấp link chạy ngay dạng `https://ten-don-vi.netlify.app` có sẵn HTTPS.

## Cách 2: Đẩy lên GitHub + Vercel (Khuyên dùng khi hay nâng cấp code)
1. Tạo 1 repository trên GitHub và đẩy thư mục dự án lên.
2. Đăng nhập https://vercel.com bằng GitHub → Chọn **Add New Project** → Chọn repo vừa tạo → Nhấn **Deploy**.
3. Mỗi lần bạn sửa code trong VS Code và `git push`, web sẽ tự động cập nhật.

## Cách gắn Tên miền riêng (Domain)
1. Mua tên miền (`.vn`, `.com`, `.id.vn`...) tại Cloudflare, Namecheap hoặc nhà cung cấp trong nước.
2. Trong bảng quản trị **Netlify** hoặc **Vercel**, vào **Domain Settings** → **Add Custom Domain** → Nhập tên miền của bạn.
3. Vào trang quản lý DNS của nơi mua tên miền, trỏ bản ghi `A` hoặc `CNAME` đúng theo hướng dẫn hiển thị trên màn hình Netlify/Vercel.
4. Đợi 5–15 phút để hệ thống tự cấp chứng chỉ SSL (ổ khóa HTTPS).
