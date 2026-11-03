# Deploy Frontend từ máy local lên VPS

Script `deploy_frontend.sh` build frontend ở máy local (với `VITE_API_URL` production), đẩy bản build lên VPS qua SSH bằng `rsync`, rồi đổi thư mục Nginx đang phục vụ sang bản mới trong một bước. Bản trước được giữ lại để rollback.

Không bao giờ lưu mật khẩu VPS trong file hay gửi cho người khác; script chỉ dùng SSH key.

Cài đặt VPS lần đầu (Docker, `.env`, seed, Nginx/SSL, backup): xem [`VPS_SETUP.md`](VPS_SETUP.md).

---

## 1. Cài SSH key (làm một lần)

Trên **máy local**:

```bash
# Tạo key nếu chưa có (Enter để dùng đường dẫn mặc định, nên đặt passphrase)
ssh-keygen -t ed25519 -C "engbattle-deploy"

# Copy key lên VPS: lệnh này hỏi mật khẩu VPS đúng một lần
ssh-copy-id -p 22 <user>@<ip>

# Kiểm tra đăng nhập không cần mật khẩu
ssh -p 22 <user>@<ip> 'echo ok'
```

Trên **VPS** cần có `rsync` và user deploy phải ghi được vào thư mục frontend (thư mục `dist` cũ có thể do container Docker tạo với quyền root):

```bash
sudo apt install -y rsync
sudo chown -R <user>:<user> /var/www/engbattle/frontend
```

## 2. Cấu hình

```bash
cd deploy
cp deploy.env.example deploy.env
nano deploy.env
```

| Biến | Ý nghĩa |
|---|---|
| `VPS_HOST` | IP hoặc domain của VPS |
| `VPS_USER` | User SSH |
| `VPS_PORT` | Cổng SSH (thường `22`) |
| `REMOTE_DIST_DIR` | Thư mục Nginx phục vụ (`root` trong `nginx/engbattle.site.conf`) |
| `VITE_API_URL` | Đường dẫn API build vào frontend production (`/api`) |

`deploy.env` đã nằm trong `.gitignore` (`*.env`).

## 3. Deploy

```bash
./deploy/deploy_frontend.sh
```

Các bước script thực hiện:

1. Kiểm tra đăng nhập SSH bằng key (báo lỗi ngay nếu chưa cài key, không hỏi mật khẩu).
2. `npm ci` và `npm run build` trong `frontend/` với `VITE_API_URL` từ `deploy.env` (ghi đè giá trị localhost trong `frontend/.env`).
3. `rsync` bản build lên `<REMOTE_DIST_DIR>.new`.
4. Đổi thư mục: `dist` → `dist.prev`, `dist.new` → `dist`. Nginx phục vụ bản mới ngay, không cần reload.

Nếu bước build hoặc upload lỗi, bản đang chạy trên VPS không bị thay đổi.

## 4. Rollback

```bash
./deploy/deploy_frontend.sh --rollback
```

Đổi lại sang bản build trước (`dist.prev`); bản vừa bị gỡ được giữ ở `dist.prev`, nên chạy `--rollback` lần nữa sẽ quay về bản mới.

## 5. Build trên VPS (không khuyến khích)

Service `frontend` trong `docker-compose.prod.yml` vẫn có thể build ngay trên VPS khi thật sự cần:

```bash
docker compose -f docker-compose.prod.yml --profile vps-build up --build frontend
```
