# Quy ước giao thức UDP v2 – Caro 3×3

## Sơ đồ

- **Server:** `server/core.js`; bind `0.0.0.0:41234` mặc định.
- **Client:** `bridge/core.js` dùng `node:dgram`; tự bind cổng UDP động (ephemeral port) và gửi đến IP Server.
- **GUI:** `web/` chỉ hiển thị và giao tiếp HTTP/SSE đến Node Client đang phục vụ trang. Browser thuần không có API UDP raw.

## Gói tin

JSON UTF-8 dưới 4096 byte. Client gửi:

```json
{"v":2,"type":"CREATE","requestId":"abc-001","clientId":"uuid-v4","name":"Phú","room":"CARO45"}
```

Lệnh hỗ trợ:

| Type | Dữ liệu bổ sung | Mục đích |
|---|---|---|
| `PING` | không | Kiểm tra UDP Server; mỗi ~3.5 giây |
| `CREATE` | `name`, `room` | Tạo phòng, nhận X |
| `JOIN` | `name`, `room` | Vào phòng, nhận O |
| `MOVE` | `room`, `cell` (0–8) | Đánh dấu X/O khi đến lượt |
| `SYNC` | `room` | Nhận lại bàn cờ mới nhất |
| `RESET` | `room` | Chơi ván mới |
| `LEAVE` | `room` | Rời phòng |

Server trả `PONG`, `STATE`, `ERROR`, `LEFT`, `ROOM_CLOSED`. Ví dụ `STATE`:

```json
{
  "v":2,"type":"STATE","requestId":"abc-001","room":"CARO45",
  "board":["X","","","","O","","","",""],
  "players":{"X":"Phú","O":"Phát"},"you":"X",
  "turn":"X","winner":null,"status":"playing","revision":4,
  "message":"Đã đồng bộ trạng thái."
}
```

## Tin cậy trên UDP

1. Client tạo `requestId` duy nhất và giữ nguyên khi **gửi lại tối đa 4 lần** nếu không có phản hồi.
2. Server nhận biết gói trùng theo `clientId:requestId`, không thực hiện `MOVE` hoặc `RESET` lần nữa.
3. Server gửi `STATE` cho cả X và O khi trò chơi thay đổi. Mỗi lần Client `PING` thì Server gửi lại `STATE` mới nhất cho người đã tham gia phòng, phục hồi một lần broadcast bị thất lạc.
4. Client bỏ qua `STATE` có `revision` nhỏ hơn trạng thái hiện có.
5. Server kiểm tra mã phòng, người chơi, lượt đi, ô trống và tính thắng/hòa, tránh tin tưởng dữ liệu phía giao diện.
6. Server lưu IP/cổng UDP theo `clientId` và làm mới khi nhận gói hợp lệ, giúp Client tái kết nối trong một số trường hợp. Điều này **không vượt qua tường lửa, NAT hoặc Wi-Fi cách ly**.

## Giới hạn

Ứng dụng thực hành; không có TLS, xác thực mạnh, khả năng truy cập từ Internet, bảo vệ trước UDP spoofing hoặc lưu phòng lâu dài. Chỉ sử dụng trong LAN tin cậy.
