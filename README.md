# CARO//UDP 2.0 — Game Caro 3×3 cho hai người (Phú & Phát)

Đồ án **Lập trình mạng** sử dụng **UDP Socket thật** qua `node:dgram` và giao diện HTML/CSS/JavaScript. Chạy trên **Mac, Windows, Linux**, không phụ thuộc gói npm ngoài.

> **Chọn 1 trong 2 chế độ.** Hai chế độ khác nhau về đường truyền giữa hai máy. Đọc mục dưới để chọn đúng cho yêu cầu giảng viên.

## CÁCH 1 — DỄ NHẤT: Phú gửi một link LAN, Phát mở Chrome là chơi

- **Máy Phú (Mac):** Giải nén project, mở đúng thư mục có `package.json` bằng VS Code. Mở Terminal và chạy:

  ```bash
  npm run host
  ```

  Chỉ chạy **một lệnh** này; KHÔNG chạy lại `demo-server`, `npm run server` hoặc `npm run client` cùng lúc.

- Phú mở trình duyệt: `http://127.0.0.1:3001`.
- Trên Mac, mở Terminal MỚI lấy IP Wi-Fi:

  ```bash
  ipconfig getifaddr en0
  ```

  Ví dụ IP Mac là `192.168.43.12` thì **Phát mở**: `http://192.168.43.12:3001` (không mở `127.0.0.1` trên máy Phát). Đổi `192.168.43.12` thành IP thật của Mac.
- Trên cả hai trình duyệt, đợi thông báo **Server đã trả PONG**. Mac tạo mã phòng `CARO45` bằng nút **Tạo phòng (X)**. Windows nhập `CARO45`, nhấn **Vào phòng (O)**.
- Máy Phát **không cần cài Node.js, không cần tải project** ở cách này.

**Kiến trúc Cách 1:** Trình duyệt Windows ↔ **HTTP qua Wi-Fi** ↔ Node.js trên Mac ↔ **UDP loopback** ↔ UDP Server trên Mac. Đây là chế độ *dùng chung link, truyền game nội bộ trên UDP tại Mac*, **không phải** UDP trực tiếp từ máy Windows tới Mac.

## CÁCH 2 — UDP TRỰC TIẾP GIỮA HAI MÁY (khuyên dùng nếu thầy chấm Socket UDP qua LAN)

**Máy Phú (Mac)** chạy hai Terminal khác nhau trong thư mục chứa `package.json`:

```bash
# Terminal 1: UDP Server ở Mac
npm run server

# Terminal 2: Client của Phú ở Mac
npm run client
```

Phú mở `http://127.0.0.1:3001`. Nhập **IP UDP Server = 127.0.0.1**, **cổng = 41234**, bấm **Kiểm tra kết nối UDP** và đợi **Server đã trả PONG**. Phú tạo phòng mã `CARO45`.

**Máy Phát (Windows)** cần có cùng project và cài Node.js 20+ (https://nodejs.org). Trong VS Code chọn đúng thư mục chứa `package.json`, rồi chạy PowerShell:

```powershell
npm run client
```

Phát mở Chrome/Edge tại `http://127.0.0.1:3001` **trên máy Phát**. Ở ô **IP UDP Server** nhập **IP Wi-Fi của Mac Phú** (ví dụ `192.168.43.12`), cổng `41234`. Bấm **Kiểm tra kết nối UDP**, đợi **Server đã trả PONG**, nhập tên `Phát`, mã `CARO45`, bấm **Vào phòng (O)**.

**Kiến trúc Cách 2:** Trình duyệt Windows ↔ HTTP `localhost:3001` ↔ Node.js Client Windows ↔ **UDP qua Wi-Fi/LAN** ↔ UDP Server Mac. Phú cũng có một Client UDP riêng trên Mac. Các nước đi thực sự đi qua UDP giữa 2 máy.

### Cực quan trọng để hai máy kết nối được

1. Hai máy phải kết nối được với nhau trên **cùng Wi-Fi/LAN**; nếu mạng trường chặn các máy nói chuyện với nhau (client isolation), thử một **điểm phát Wi-Fi điện thoại** cho cả hai máy.
2. Lấy lại IP Mac mỗi khi đổi Wi-Fi/hotspot: `ipconfig getifaddr en0`. Không lấy `127.0.0.1` làm IP để máy khác truy cập.
3. Tường lửa macOS phải cho phép ứng dụng `node` nhận kết nối đến (UDP `41234` cho Cách 2; TCP `3001` cho Cách 1). Chỉ mở các cổng trong mạng tin cậy; không tắt toàn bộ tường lửa nếu không cần.
4. Nếu mạng khác nhau / có router isolation hoặc firewall do nhà trường quản lý, **không có code nào bảo đảm hai máy tự kết nối được**. Phải đổi mạng, cấu hình mạng có quyền, hoặc triển khai qua hạ tầng phù hợp.
5. Chỉ sử dụng **HTTP** `http://...` cho giao diện; project không cấu hình HTTPS.

## HƯỚNG DẪN SỬA LỖI NHANH

| Lỗi | Ý nghĩa | Cách sửa |
|---|---|---|
| `EADDRINUSE 0.0.0.0:41234` | Đã có UDP Server trên cổng 41234 | Không chạy hai Server; dừng Terminal Server cũ bằng Ctrl+C |
| `EADDRINUSE 127.0.0.1:3001` | Đã có Client trên cổng 3001 | Dùng tab cũ hoặc dừng tiến trình rồi chạy lại |
| `ERR_CONNECTION_REFUSED` khi Phát mở `127.0.0.1` | Link `127.0.0.1` là máy Phát, không phải Mac | Cách 1 dùng `http://IP-MAC:3001`; Cách 2 phải chạy Client **trên Phát** |
| Đã mở Socket nhưng **không có PONG** | Chưa chứng minh Server nhận gói | Kiểm tra IP, cổng, Server, Wi-Fi và firewall; thử hotspot |
| `JOIN` đã gửi nhưng chưa thấy O | Gói tin có thể bị mất/khác phòng | Đợi auto-retry, kiểm tra PONG & cùng mã; bấm Đồng bộ |
| `Phòng đã tồn tại` | Phòng đã được tạo | Người thứ hai bấm **Vào phòng**, không bấm Tạo phòng |
| `npm ENOENT package.json` | Đang sai thư mục | VS Code → File → Open Folder → chọn thư mục chứa `package.json` |

## BÀI TEST TỰ ĐỘNG

Chạy trong thư mục project:

```bash
npm test
```

Bộ test tạo UDP Server và 2 UDP Client thật trên máy kiểm thử, kiểm tra tạo phòng, vào phòng, lượt X/O, thắng, chơi lại và chế độ dùng link. Điều này **không thay thế** kiểm thử trên hai máy và mạng Wi-Fi thực.

## MÃ NGUỒN / PHÂN CHIA VIỆC NHÓM

| File | Thành viên phụ trách đề xuất |
|---|---|
| `server/core.js`, `server/server.js` | Phát — UDP Server, xác thực nước đi, phòng và kết quả |
| `bridge/core.js`, `bridge/bridge.js` | Phú — UDP Client, retry, gửi/nhận gói, cầu nối HTTP nội bộ |
| `web/index.html`, `web/style.css`, `web/app.js` | Phú — UI, hiển thị trạng thái, nhập phòng và chơi |
| `launcher/host.js` | Hai người — chạy chế độ chia sẻ link |
| `tests/two-computers.test.js` | Hai người — chạy thử và kiểm tra lỗi |

**Đây là phân công đề xuất:** Khi nộp môn học, mỗi thành viên cần tự kiểm tra/giải thích/phát triển phần mình thực sự đảm nhận, không ghi nhận đóng góp không có thật.

## Giới hạn & an toàn

- Đây là ứng dụng phục vụ thực hành/đồ án, **chưa phù hợp triển khai công khai trên Internet**. Không có TLS, tài khoản hay phân quyền đầy đủ.
- Giới hạn 2 người/phòng, lưu phòng trong RAM; khởi động lại UDP Server sẽ xóa các phòng. Có cơ chế chống xử lý trùng yêu cầu UDP bằng `clientId` và `requestId`, gửi lại tối đa 4 lần, cập nhật lại STATE định kỳ.
- Khuyến nghị chỉ chạy trên mạng LAN riêng mà bạn tin cậy.
