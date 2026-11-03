# Backup PostgreSQL lên Google Drive

Script `backup_postgres.sh` dump database production (định dạng custom, nén), kiểm tra file dump đọc được, lưu trên VPS, upload lên Google Drive qua remote **rclone crypt** (nội dung và tên file được mã hóa trước khi rời VPS), rồi xóa bản cũ theo số ngày cấu hình.

Script dừng với `ERROR` nếu `RCLONE_REMOTE` không phải remote kiểu `crypt`.

---

## 1. Cài rclone trên VPS

```bash
sudo -v ; curl https://rclone.org/install.sh | sudo bash
rclone version
```

## 2. Kết nối Google Drive

VPS không có trình duyệt nên cần lấy token từ một máy có trình duyệt (máy cá nhân cũng cài rclone).

1. Trên VPS chạy `rclone config`:
   - `n` (new remote) → đặt tên `gdrive`
   - Storage: chọn **Google Drive** (`drive`)
   - `client_id` / `client_secret`: để trống
   - Scope: chọn **`drive.file`** (rclone chỉ thấy file do chính nó tạo, an toàn hơn quyền toàn bộ Drive)
   - `Use web browser to automatically authenticate?` → **`n`**
2. rclone sẽ in ra một lệnh `rclone authorize "drive" ...`. Chạy lệnh đó trên **máy cá nhân**, đăng nhập tài khoản Google dùng cho backup (nên là tài khoản riêng), rồi copy đoạn token in ra dán lại vào VPS.
3. Kiểm tra:
   ```bash
   rclone mkdir gdrive:engbattle-backups
   rclone lsd gdrive:
   ```

## 3. Tạo remote mã hóa (rclone crypt)

1. Trên VPS chạy `rclone config`:
   - `n` (new remote) → đặt tên `gdrive-crypt`
   - Storage: chọn **Encrypt/Decrypt a remote** (`crypt`)
   - `remote`: `gdrive:engbattle-backups`
   - `filename_encryption`: `standard`
   - `directory_name_encryption`: `true`
   - `password`: chọn `g` để rclone sinh mật khẩu ngẫu nhiên (hoặc tự nhập mật khẩu mạnh), **chép lại giá trị gốc**
   - `password2` (salt): làm tương tự, phải khác `password`, **chép lại giá trị gốc**
   - Advanced config: `n`
2. Kiểm tra:
   ```bash
   rclone listremotes --long      # gdrive-crypt: phải có kiểu crypt
   rclone lsd gdrive-crypt:
   ```

`rclone.conf` chỉ lưu mật khẩu ở dạng làm rối (obscured), không phải mã hóa. Giá trị gốc của `password` và `password2` là thứ duy nhất giải mã được các bản backup (xem mục 6).

## 4. Cấu hình script

```bash
cd /var/www/engbattle/backup
cp backup.env.example backup.env
nano backup.env        # POSTGRES_USER / POSTGRES_DB phải khớp .env production
sudo mkdir -p /var/backups/engbattle && sudo chown "$USER" /var/backups/engbattle
```

| Biến | Ý nghĩa |
|---|---|
| `POSTGRES_CONTAINER` | Tên container Postgres (`engbattle_prod_postgres`) |
| `POSTGRES_USER`, `POSTGRES_DB` | User và database production |
| `BACKUP_DIR` | Thư mục lưu dump trên VPS |
| `LOCAL_RETENTION_DAYS` | Số ngày giữ dump trên VPS |
| `RCLONE_REMOTE` | Remote crypt dùng để upload, ví dụ `gdrive-crypt:`; remote khác kiểu `crypt` bị từ chối |
| `REMOTE_RETENTION_DAYS` | Số ngày giữ dump trên Drive |

Chạy thử một lần:

```bash
./backup_postgres.sh
rclone ls gdrive-crypt:                 # tên file đã giải mã
rclone ls gdrive:engbattle-backups      # tên file đã mã hóa, không đọc được
rclone cryptcheck /var/backups/engbattle gdrive-crypt: --include "engbattle_*.dump"
```

## 5. Chạy tự động mỗi ngày (cron)

User chạy cron cần quyền dùng `docker` (thuộc group `docker`) và chính là user đã chạy `rclone config`.

```bash
crontab -e
```

Thêm dòng (chạy lúc 03:00 hằng ngày, ghi log):

```cron
0 3 * * * /var/www/engbattle/backup/backup_postgres.sh >> /var/log/engbattle-backup.log 2>&1
```

Script trả mã lỗi khác 0 và ghi `ERROR:` khi dump, kiểm tra hoặc upload thất bại; kiểm tra log định kỳ:

```bash
tail -n 50 /var/log/engbattle-backup.log
```

## 6. Cất giữ khóa ngoài VPS

Lưu các mục sau ở nơi an toàn **ngoài VPS và ngoài Google Drive backup** (ví dụ password manager):

| Mục | Mất thì sao |
|---|---|
| File `.env` production (có `SETTINGS_ENCRYPTION_KEY`, `POSTGRES_PASSWORD`, `JWT_SECRET_KEY`, ...) | Thiếu `SETTINGS_ENCRYPTION_KEY` thì Gemini key và cấu hình VietQR trong DB khôi phục không giải mã được |
| Giá trị gốc `password` và `password2` của `gdrive-crypt` | Không giải mã được bất kỳ bản backup nào trên Drive |

Cập nhật bản lưu mỗi khi đổi `.env` hoặc mật khẩu crypt. Script không backup `.env`.

## 7. Khôi phục từ bản backup

Trên VPS mới: cài rclone, tạo lại remote `gdrive` (mục 2) và `gdrive-crypt` (mục 3) với **đúng** `password`/`password2` đã lưu, rồi đặt lại `.env` production đã lưu trước khi khởi động backend.

```bash
# 1. Lấy file dump (từ VPS hoặc tải về qua remote crypt, file được giải mã khi tải)
rclone ls gdrive-crypt:
rclone copy gdrive-crypt:engbattle_engbattle_YYYYMMDD_HHMMSS.dump /tmp/

# 2. Dừng backend và worker để không có ghi mới
docker compose -f docker-compose.prod.yml stop backend worker

# 3. Khôi phục (xóa object cũ rồi tạo lại từ dump)
docker exec -i engbattle_prod_postgres \
  pg_restore -U engbattle -d engbattle --clean --if-exists --no-owner \
  < /tmp/engbattle_engbattle_YYYYMMDD_HHMMSS.dump

# 4. Bật lại
docker compose -f docker-compose.prod.yml start backend worker
```

Nên thử khôi phục vào một database thử nghiệm định kỳ để chắc chắn bản backup dùng được.
