# Feature 3 — Frontend thống kê lượt gọi AI (Admin)

Thuộc plan: `docs/artifacts/room_ai_stats_exam_admin_plan.md`.

## Quyết định đã chốt
- Hiển thị 3 số: Tổng lượt gọi / Thành công / Thất bại (toàn hệ thống).
- Dropdown khoảng thời gian: "24 giờ qua / 7 ngày / 30 ngày / Tất cả", mặc định 7 ngày (cửa sổ trượt).
- Lỗi tải thống kê: hiện thông báo kèm nút "Thử lại", không dùng dữ liệu giả.

## Thay đổi
- `features/admin/types.ts`: thêm `AdminAIStatsWindowDays`, `AdminAIStats`.
- `features/admin/adminApi.ts`: thêm `getAIStats(days)` gọi `GET /v1/admin/ai-stats`.
- `features/admin/components/AdminAIUsageStats.tsx` (mới): panel tự tải thống kê, dropdown khoảng thời gian, trạng thái đang tải / lỗi + thử lại; bỏ qua phản hồi cũ khi đổi khoảng thời gian liên tục.
- `features/admin/components/AdminOverviewTab.tsx`: gắn `AdminAIUsageStats` dưới lưới thẻ KPI.
