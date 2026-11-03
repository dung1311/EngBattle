# Hướng dẫn cấu hình Nginx cho domain `engbattle.site` trên VPS

Tài liệu hướng dẫn cấu hình và kích hoạt tên miền `engbattle.site` (kèm chứng chỉ SSL miễn phí Let's Encrypt) trên máy chủ VPS đã cài sẵn Nginx.

---

## 1. Chuẩn bị trước khi triển khai

### Bước 1.1: Trỏ DNS tên miền
Đăng nhập trang quản lý DNS của nhà cung cấp tên miền và thêm 2 bản ghi **A Record**:
* **Host `@` (hoặc `engbattle.site`)**: Trỏ về địa chỉ IPv4 của VPS.
* **Host `www` (hoặc `www.engbattle.site`)**: Trỏ về địa chỉ IPv4 của VPS.

*(Lưu ý: DNS trỏ thẳng về VPS, **không bật proxy/CDN** (ví dụ đám mây cam của Cloudflare). Nginx lấy IP client từ `$remote_addr` để gửi `X-Real-IP` cho rate limit; nếu sau này đặt proxy phía trước thì phải cấu hình `set_real_ip_from` và `real_ip_header` trong nginx trước, nếu không mọi người dùng sẽ chung một bucket rate limit.)*

### Bước 1.2: Khởi chạy Production bằng Docker Compose
Khởi chạy Backend (Uvicorn 8080), Worker, PostgreSQL và Redis bằng Docker:
```bash
# 1. Chuẩn bị file môi trường
cp .env.prod.example .env

# 2. Khởi chạy cụm production
docker compose -f docker-compose.prod.yml up -d --build
```
Frontend được build ở máy local và đẩy lên `frontend/dist` bằng `deploy/deploy_frontend.sh` (xem `deploy/README.md`). Service `frontend` (build ngay trên VPS) chỉ chạy khi thêm `--profile vps-build`, vì build Vite trên VPS 2GB RAM dễ hết bộ nhớ.
Container `backend` sẽ chờ PostgreSQL sẵn sàng, tự động chạy migration `alembic upgrade head`, và lắng nghe tại `127.0.0.1:8080` (sẵn sàng để Nginx VPS reverse proxy).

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

6. **Chuyển sang cấu hình đầy đủ:** file bootstrap không có header bảo mật. Sau khi đã có chứng chỉ, làm tiếp các bước của **Trường hợp B**.

---

### Trường hợp B: Tự cấu hình thủ công với file `engbattle.site.conf`
Nếu bạn đã có sẵn chứng chỉ Let's Encrypt từ trước (tại `/etc/letsencrypt/live/engbattle.site/`):

1. **Sao chép file cấu hình hoàn chỉnh có SSL và snippet header bảo mật:**
   ```bash
   sudo cp /var/www/engbattle/nginx/engbattle.site.conf /etc/nginx/sites-available/engbattle.site
   sudo mkdir -p /etc/nginx/snippets
   sudo cp /var/www/engbattle/nginx/snippets/engbattle-security-headers.conf /etc/nginx/snippets/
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

3. **Header bảo mật và Content-Security-Policy:**
   * Mọi header bảo mật nằm trong `nginx/snippets/engbattle-security-headers.conf`. Snippet này được `include` ở cấp server và trong từng `location` có `add_header` riêng.
   * CSP đang ở chế độ `Content-Security-Policy-Report-Only`: trình duyệt chỉ báo vi phạm trong console, không chặn. Sau khi dùng thử các luồng chính (đăng nhập Google, upload ảnh, thanh toán VietQR) mà console không còn báo vi phạm, đổi tên header thành `Content-Security-Policy` trong snippet rồi chạy `sudo nginx -t && sudo systemctl reload nginx`.
   * Khi thêm dịch vụ bên ngoài mới (script, ảnh, API gọi từ trình duyệt), cần thêm nguồn đó vào CSP.

4. **Tự động gia hạn chứng chỉ:**
   Certbot tự gia hạn bằng systemd timer/cron. Nginx chỉ dùng chứng chỉ mới sau khi reload:
   * Trường hợp A (`certbot --nginx`): plugin nginx tự reload sau khi gia hạn.
   * Chứng chỉ cấp bằng `certonly` (xem `deploy/VPS_SETUP.md` bước 8.2): phải có `--deploy-hook "systemctl reload nginx"`. Chứng chỉ đã cấp mà thiếu hook thì thêm bằng `certbot reconfigure` (certbot ≥ 2.3) hoặc chạy lại `certonly` kèm `--force-renewal`:
     ```bash
     sudo certbot reconfigure --cert-name engbattle.site --deploy-hook "systemctl reload nginx"
     ```
   Kiểm tra gia hạn và hook (`--dry-run` không chạy hook; certbot ≥ 2.6 thêm `--run-deploy-hooks` để chạy thử cả hook):
   ```bash
   sudo certbot renew --dry-run --cert-name engbattle.site
   sudo grep renew_hook /etc/letsencrypt/renewal/engbattle.site.conf
   ```
