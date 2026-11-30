# Gợi ý chia việc và demo – 2 thành viên

**Nhóm:** Lê Trọng Phát và Đinh Trọng Phú.

## Phát – UDP Server

- Hiểu và bảo trì `server/core.js`, `server/server.js`.
- Quản lý phòng, thứ tự lượt X/O, kết quả thắng/hòa, chống xử lý gói UDP trùng.
- Minh họa Server nhận `CREATE`, `JOIN`, `MOVE` trong Terminal.
- Kiểm thử từ chối nước đi sai lượt, phòng đủ 2 người.

## Phú – UDP Client + UI

- Hiểu và bảo trì `bridge/core.js`, `bridge/bridge.js` và `web/`.
- Giải thích IP, UDP port, HTTP localhost, PING/PONG, SSE và cơ chế resend.
- Kiểm thử 2 máy Mac/Windows trên cùng LAN.
- Ghi nhật ký lỗi thực tế, làm giao diện dễ sử dụng.

## Kịch bản demo dưới 2 phút

1. Phát chạy UDP Server bằng `npm run server` trên Mac (nếu demo Cách 2).
2. Phú chạy Client trên Mac; Phát chạy Client trên Windows, nhập IP của Mac.
3. Hai máy xuất hiện "Server đã trả PONG".
4. Phú tạo phòng `CARO45` (X); Phát vào phòng (O).
5. X đánh 0, O đánh 3, X đánh 1, O đánh 4, X đánh 2 → X thắng.
6. Phát bấm "Ván mới", hai màn hình đều đặt lại về 9 ô trống.
7. Mở nhật ký và chỉ ra phản hồi UDP `STATE` trên cả hai máy.

## Đạo đức học thuật

Đây là bộ khung tham khảo, nhóm phải tự chạy thử, đọc hiểu, chỉnh sửa và tự báo cáo phần việc thực sự thực hiện. GitHub commit không chứng minh được tất cả công sức; tránh tạo commit giả hoặc nhận công việc của người khác.
