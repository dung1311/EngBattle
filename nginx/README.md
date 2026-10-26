# Hướng dẫn cấu hình Nginx cho domain `engbattle.site` trên VPS

Tài liệu hướng dẫn cấu hình và kích hoạt tên miền `engbattle.site` (kèm chứng chỉ SSL miễn phí Let's Encrypt) trên máy chủ VPS đã cài sẵn Nginx.

---

## 1. Chuẩn bị trước khi triển khai

### Bước 1.1: Trỏ DNS tên miền
Đăng nhập trang quản lý DNS (Cloudflare, Namecheap, v.v.) và thêm 2 bản ghi **A Record**:
* **Host `@` (hoặc `engbattle.site`)**: Trỏ về địa chỉ IPv4 của VPS.
* **Host `www` (hoặc `www.engbattle.site`)**: Trỏ về địa chỉ IPv4 của VPS.

*(Lưu ý: Nếu dùng Cloudflare, bạn có thể tạm thời tắt Proxy đám mây màu cam sang DNS-Only màu xám trong lần đầu cấp chứng chỉ Certbot).*

### Bước 1.2: Build mã nguồn Frontend trên VPS
Trước khi Nginx phục vụ web, build ứng dụng React Vite:
```bash
cd /var/www/engbattle/frontend   # (hoặc đường dẫn thư mục frontend của bạn)
npm install
npm run build
```
Đảm bảo thư mục `/var/www/engbattle/frontend/dist` đã được tạo và chứa file `index.html` cùng thư mục `assets/`.

---

## 2. Kích hoạt cấu hình Nginx & Cấp SSL Certbot

### Trường hợp A: Sử dụng Certbot tự động cấu hình SSL (Khuyên dùng)
Certbot có plugin `--nginx` có thể tự động đọc cấu hình HTTP, lấy chứng chỉ và tự cấu hình HTTPS.

1. **Sao chép file cấu hình bootstrap vào Nginx:**
   ```bash
   sudo cp /var/www/engbattle/nginx/engbattle.site.http-only.conf /etc/nginx/sites-available/engbattle.site
   ```

2. **Tạo symlink sang `sites-enabled`:**
   ```bash
   sudo ln -sf /etc/nginx/sites-available/engbattle.site /etc/nginx/sites-enabled/
   ```

3. **Kiểm tra cú pháp Nginx:**
   ```bash
   sudo nginx -t
   ```
   *(Nếu báo `syntax is ok` và `test is successful` là chuẩn xác).*

4. **Reload lại Nginx:**
   ```bash
   sudo systemctl reload nginx
   ```

5. **Chạy Certbot để cấp chứng chỉ SSL và tự động cấu hình HTTPS:**
   ```bash
   sudo certbot --nginx -d engbattle.site -d www.engbattle.site
   ```
   * Nhập email quản trị để nhận thông báo gia hạn.
   * Đồng ý điều khoản dịch vụ (chọn `Y`).
   * Chọn tự động chuyển hướng HTTP sang HTTPS (chọn option `2: Redirect`).

---

### Trường hợp B: Tự cấu hình thủ công với file `engbattle.site.conf`
Nếu bạn đã có sẵn chứng chỉ Let's Encrypt từ trước (tại `/etc/letsencrypt/live/engbattle.site/`):

1. **Sao chép file cấu hình hoàn chỉnh có SSL:**
   ```bash
   sudo cp /var/www/engbattle/nginx/engbattle.site.conf /etc/nginx/sites-available/engbattle.site
   ```

2. **Kích hoạt site:**
   ```bash
   sudo ln -sf /etc/nginx/sites-available/engbattle.site /etc/nginx/sites-enabled/
   ```

3. **Kiểm tra và nạp cấu hình:**
   ```bash
   sudo nginx -t
   sudo systemctl reload nginx
   ```

---

## 3. Các lưu ý quan trọng

1. **Đường dẫn Frontend (`root`):**
   Trong file config, dòng `root /var/www/engbattle/frontend/dist;` trỏ đến thư mục build frontend. Nếu project của bạn nằm ở thư mục khác (ví dụ `/home/ubuntu/EngBattle/frontend/dist`), hãy mở file cấu hình và cập nhật đúng đường dẫn này.

2. **Cổng chạy Backend FastAPI:**
   Upstream mặc định trỏ về `127.0.0.1:8080`. Hãy đảm bảo Uvicorn backend đang chạy trên VPS ở cổng này (thông qua `systemd service`, `screen`, `tmux` hoặc `supervisor`).

3. **Tự động gia hạn chứng chỉ:**
   Certbot tự động tạo cronjob gia hạn mỗi 60-90 ngày. Bạn có thể kiểm tra thử cơ chế gia hạn tự động bằng lệnh:
   ```bash
   sudo certbot renew --dry-run
   ```
