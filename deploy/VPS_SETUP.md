# Triển khai EngBattle lên VPS từ đầu

Hướng dẫn cài đặt toàn bộ hệ thống trên một VPS Ubuntu/Debian đã có sẵn Nginx (đang phục vụ site khác). Repo được đặt tại `/var/www/engbattle` (khớp `root` trong `nginx/engbattle.site.conf`), domain là `engbattle.site`.

Các chỗ `<user>`, `<ip>`, `<mật-khẩu>`… là giá trị bạn tự điền. Không lưu mật khẩu hay key thật vào repo.

---

## Bước 0: Chuẩn bị (máy local)

1. **DNS:** tạo 2 bản ghi A `engbattle.site` và `www` trỏ về IP VPS. DNS trỏ thẳng về VPS, **không bật proxy/CDN** (ví dụ đám mây cam của Cloudflare). Nginx lấy IP client từ `$remote_addr` để gửi `X-Real-IP` cho rate limit; nếu sau này đặt proxy phía trước thì phải cấu hình `set_real_ip_from` và `real_ip_header` trong nginx trước, nếu không mọi người dùng sẽ chung một bucket rate limit.
2. **SSH key:**
   ```bash
   ssh-keygen -t ed25519 -C "engbattle-deploy"   # bỏ qua nếu đã có key
   ssh-copy-id <user>@<ip>                        # nhập mật khẩu VPS lần cuối
   ssh <user>@<ip>                                # từ giờ đăng nhập không cần mật khẩu
   ```

## Bước 1: Tạo swap 2 GB (VPS)

```bash
sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile
sudo mkswap /swapfile && sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
free -h   # dòng Swap hiện 2.0Gi
```

## Bước 2: Cài Docker, git, rsync, certbot

```bash
sudo apt update && sudo apt install -y git rsync certbot
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker $USER
exit   # đăng xuất rồi SSH lại để nhận quyền nhóm docker
docker compose version
```

## Bước 3: Clone code

Repo dùng URL SSH; nếu repo private, tạo **deploy key** cho VPS:

```bash
ssh-keygen -t ed25519 -f ~/.ssh/engbattle_github -N ""
cat ~/.ssh/engbattle_github.pub
# Dán vào GitHub: repo → Settings → Deploy keys → Add (chỉ quyền đọc)
printf 'Host github.com\n  IdentityFile ~/.ssh/engbattle_github\n' >> ~/.ssh/config

sudo mkdir -p /var/www/engbattle && sudo chown $USER:$USER /var/www/engbattle
git clone git@github.com:dung1311/EngBattle.git /var/www/engbattle
cd /var/www/engbattle
```

## Bước 4: Tạo file `.env`

```bash
cp .env.prod.example .env
openssl rand -hex 32                      # → JWT_SECRET_KEY
openssl rand -hex 24                      # → POSTGRES_PASSWORD
openssl rand -base64 32 | tr '+/' '-_'    # → SETTINGS_ENCRYPTION_KEY (Fernet key)
nano .env
```

Cần điền:

- `POSTGRES_PASSWORD`, `JWT_SECRET_KEY`, `SETTINGS_ENCRYPTION_KEY`: giá trị vừa sinh.
- **SMTP**: bắt buộc để gửi OTP đăng ký (Gmail dùng *App Password*).
- **`GOOGLE_CLIENT_ID`**: thêm `https://engbattle.site` vào *Authorized JavaScript origins* trong Google Cloud Console.
- **Cloudinary**: dùng cho avatar và ảnh đề Writing.
- `CORS_ORIGINS`: giữ nguyên nếu domain đúng.

> **Không bao giờ đổi `SETTINGS_ENCRYPTION_KEY` sau khi chạy**: Gemini key và cấu hình VietQR đã lưu trong DB sẽ không giải mã được nữa. Hãy cất một bản sao toàn bộ file `.env` ở nơi an toàn, ngoài VPS và ngoài Drive backup (xem mục 6 của [`backup/README.md`](../backup/README.md)).

## Bước 5: Chạy backend, worker, Postgres, Redis

```bash
docker compose -f docker-compose.prod.yml up -d --build
docker compose -f docker-compose.prod.yml ps                 # 4 service Up/healthy
docker compose -f docker-compose.prod.yml logs -f backend    # thấy alembic upgrade head chạy xong (Ctrl+C để thoát)
curl http://127.0.0.1:8080/health
```

Backend tự chạy toàn bộ migration khi khởi động. Service `frontend` thuộc profile `vps-build` nên không chạy ở bước này.

## Bước 6: Seed dữ liệu ban đầu

```bash
# RUN_MIGRATIONS=false: container seed không chạy alembic (backend đã migrate ở Bước 5)
C="docker compose -f docker-compose.prod.yml run --rm -e RUN_MIGRATIONS=false"

# Tài khoản admin (gõ dấu cách ở đầu lệnh để mật khẩu không lưu vào lịch sử shell)
 $C backend python scripts/seed_admin.py --email <email-admin> --password '<mật-khẩu-admin>'

# Đề battle và đề Writing: thư mục materials/ nằm ngoài image nên phải mount vào /materials
$C -v "$PWD/materials:/materials:ro" backend python scripts/seed_materials.py
$C -v "$PWD/materials:/materials:ro" backend python scripts/seed_writing.py   # cần Cloudinary đã cấu hình
```

## Bước 7: Deploy frontend

Trên **VPS**, cấp quyền ghi cho user deploy:

```bash
sudo chown -R $USER:$USER /var/www/engbattle/frontend
```

Trên **máy local**, trong thư mục repo:

```bash
cp deploy/deploy.env.example deploy/deploy.env    # điền VPS_HOST=<ip>, VPS_USER=<user>
./deploy/deploy_frontend.sh
```

Chi tiết và rollback: xem [`deploy/README.md`](README.md).

## Bước 8: Cấu hình Nginx (không đụng site cũ)

Site mới dùng file cấu hình riêng với `server_name engbattle.site`. Chứng chỉ được cấp bằng `certonly` để certbot **không tự sửa** bất kỳ file cấu hình nào, kể cả của site cũ.

```bash
# 8.1 Cấu hình HTTP tạm để certbot xác thực domain
sudo mkdir -p /var/www/certbot
sudo cp nginx/engbattle.site.http-only.conf /etc/nginx/sites-available/engbattle.site
sudo ln -sf /etc/nginx/sites-available/engbattle.site /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx

# 8.2 Cấp chứng chỉ SSL; deploy hook được lưu vào cấu hình gia hạn và reload nginx sau mỗi lần gia hạn
sudo certbot certonly --webroot -w /var/www/certbot -d engbattle.site -d www.engbattle.site \
  --deploy-hook "systemctl reload nginx"

# 8.3 Thay bằng cấu hình HTTPS đầy đủ (kèm snippet header bảo mật)
sudo mkdir -p /etc/nginx/snippets
sudo cp nginx/snippets/engbattle-security-headers.conf /etc/nginx/snippets/
sudo cp nginx/engbattle.site.conf /etc/nginx/sites-available/engbattle.site
sudo nginx -t && sudo systemctl reload nginx

# 8.4 Kiểm tra tự gia hạn và deploy hook
sudo certbot renew --dry-run --cert-name engbattle.site
sudo grep renew_hook /etc/letsencrypt/renewal/engbattle.site.conf    # renew_hook = systemctl reload nginx
```

- `--dry-run` không chạy deploy hook. Certbot ≥ 2.6 (`certbot --version`) có thể chạy thử cả hook bằng cách thêm `--run-deploy-hooks`.
- Chứng chỉ đã cấp trước đó mà chưa có hook: certbot ≥ 2.3 dùng `sudo certbot reconfigure --cert-name engbattle.site --deploy-hook "systemctl reload nginx"`; bản cũ hơn chạy lại lệnh 8.2 kèm `--force-renewal`.

- Nếu `nginx -t` báo trùng `server_name` hoặc `default_server`: kiểm tra file của site cũ trong `/etc/nginx/sites-enabled/`, sao lưu trước khi sửa.
- Cảnh báo `listen ... http2` deprecated trên Nginx bản mới chỉ là cảnh báo, cấu hình vẫn chạy.

## Bước 9: Tường lửa

Kiểm tra trước, **không bật ufw khi chưa mở SSH** (sẽ tự khóa mình khỏi VPS):

```bash
sudo ufw status
sudo ufw allow OpenSSH && sudo ufw allow 'Nginx Full'   # nếu ufw đang bật
```

Postgres và Redis không mở cổng ra ngoài; backend chỉ nghe ở `127.0.0.1:8080`.

## Bước 10: Cấu hình trong trang admin

Đăng nhập `https://engbattle.site` bằng tài khoản admin:

1. **Cấu hình AI & Keys**: thêm Gemini API key, kiểm tra tên model.
2. **Đơn thanh toán**: cấu hình ngân hàng / VietQR.
3. **Gói & Hạn mức**: kiểm tra hạn mức và giá (đã seed sẵn bằng migration).
4. Thử: đăng ký (nhận OTP), tạo phòng, nộp một bài Writing và chờ chấm, mở modal nâng cấp PRO.

## Bước 11: Backup tự động

Làm theo [`backup/README.md`](../backup/README.md): cài rclone, kết nối Google Drive, tạo remote mã hóa `gdrive-crypt`, cất `.env` và mật khẩu crypt ở nơi an toàn, tạo `backup.env`, chạy thử `./backup/backup_postgres.sh`, rồi thêm cron chạy 03:00 hằng ngày.

---

## Theo dõi bộ nhớ Redis

Redis chạy với `maxmemory` (mặc định `128mb`) và chính sách `noeviction`: khi đầy, Redis từ chối lệnh ghi, rate limit và hàng đợi job trả lỗi 500. Không đổi sang chính sách evict, vì Redis có thể xóa job đang chờ, refresh token và lock.

Kiểm tra định kỳ:

```bash
docker exec engbattle_prod_redis redis-cli info memory | grep -E "used_memory_human|maxmemory_human"
docker exec engbattle_prod_redis redis-cli dbsize
```

Khi `used_memory` vượt khoảng 70% `maxmemory`: tăng `REDIS_MAXMEMORY` và `REDIS_MEM_LIMIT` (giữ `REDIS_MEM_LIMIT` lớn hơn khoảng 64 MB) trong `.env`, rồi chạy `docker compose -f docker-compose.prod.yml up -d redis`. Tổng `mem_limit` các container đã khoảng 1,7 GB trên VPS 2 GB, nên tăng Redis cần cân nhắc RAM còn trống (`free -h`).

---

## Cập nhật phiên bản mới

```bash
# VPS: backend + worker (migration tự chạy)
cd /var/www/engbattle && git pull
docker compose -f docker-compose.prod.yml up -d --build

# Máy local: frontend
./deploy/deploy_frontend.sh
```
