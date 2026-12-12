# PDF Studio

Bộ công cụ PDF chạy hoàn toàn trên trình duyệt (tệp không rời khỏi máy), triển khai theo thiết kế "Giao diện công cụ PDF".

Công cụ: Ảnh sang PDF · Gộp · Tách · Nén · Xoay trang · Đóng dấu/Watermark · Đặt/gỡ mật khẩu · PDF sang ảnh.

```bash
npm install
npm run dev      # phát triển
npm run build    # build ra dist/
```

Công nghệ: Vite, pdf-lib (fork có mã hoá AES), pdf.js, JSZip.

Lưu ý: nén PDF thu nhỏ ảnh JPEG nhúng (giữ nguyên chữ); gỡ mật khẩu dựng lại trang thành ảnh nên chữ không còn chọn được; HEIC chỉ đọc được trên trình duyệt hỗ trợ (Safari).
