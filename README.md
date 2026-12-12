# PDF Studio

Bộ công cụ PDF chạy hoàn toàn trên trình duyệt (tệp không rời khỏi máy), triển khai theo thiết kế "Giao diện công cụ PDF".

Công cụ: Ảnh sang PDF · Làm sạch ảnh chụp (cắt viền, nắn thẳng, khử ám màu/bóng để in) · Gộp · Tách · Nén · Xoay trang · Đóng dấu/Watermark · Đặt/gỡ mật khẩu · PDF sang ảnh.

Tiện ích: Tạo mã QR (11 loại nội dung gồm Wi‑Fi, vCard, VietQR…; 8 bố cục mẫu, 7 kiểu chấm, kiểu mắt định vị, gradient, logo, khung nhãn; xuất PNG/SVG; tự chọn chế độ mã hoá và mức sửa lỗi) · Đọc mã QR từ ảnh/clipboard/camera (nhiều mã trong một ảnh, tự phân loại nội dung) · Đổi Unix time (giây/mili giây/micro/nano, múi giờ, chuyển hàng loạt) · Base64 mã hoá/giải mã (văn bản UTF‑8, tệp, URL‑safe, data URI).

```bash
npm install
npm run dev      # phát triển
npm run build    # build ra dist/
```

Công nghệ: Vite, pdf-lib (fork có mã hoá AES), pdf.js, JSZip.

Lưu ý: nén PDF thu nhỏ ảnh JPEG nhúng (giữ nguyên chữ); gỡ mật khẩu dựng lại trang thành ảnh nên chữ không còn chọn được; HEIC chỉ đọc được trên trình duyệt hỗ trợ (Safari).

## Kiểm thử e2e (Playwright)

```bash
npm run test:e2e           # chạy test + so sánh ảnh snapshot trong e2e/snapshots/
npm run test:e2e:update    # chụp lại snapshot khi giao diện thay đổi có chủ ý
```
Test kiểm tra cả nội dung tệp đầu ra (số trang, xoay, mã hoá, ZIP…) lẫn giao diện từng công cụ.
