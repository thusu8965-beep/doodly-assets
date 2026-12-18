# Cờ tỷ phú · Hành trình Việt Nam

## Bản thử trên máy

Chạy các lệnh sau ở thư mục gốc dự án với Node.js 22 trở lên.

```sh
npm install --no-save --package-lock=false @electric-sql/pglite@0.6.3
npm run check
npm test
node tests/city-fortune-check.mjs
node tests/city-preview.mjs
```

Mở [bàn cờ](http://127.0.0.1:3308/ty-phu.html). Nút **Thử tài khoản** dùng một tài khoản mô phỏng chung. Để chơi hai người trên máy thử, mở một cửa sổ thường và một cửa sổ ẩn danh, đặt hai tên khác nhau hoặc chọn tài khoản thử ở một cửa sổ. Máy chủ chỉ lắng nghe trên máy hiện tại. Dữ liệu thử được xóa khi tắt tiến trình.

Trong cửa sổ lệnh thứ hai, kiểm tra phòng Online với `node tests/city-account-check.mjs` và `node tests/city-market-check.mjs`. Hai lệnh này cần máy chủ thử nghiệm trên cổng 3308.

## Nội dung cần duyệt

- Mỗi bản đồ có 40 ô. Chọn Đà Nẵng, Đà Lạt, Hội An, Phú Quốc, Việt Nam, Sài Gòn hoặc Hà Nội.
- Tự chọn, Cổ điển, Tốc chiến 12 phút, Đại gia, Hỗn loạn và Đồng đội. Chế độ 2v2 cần 4 ghế. Ghế 1 và 3 cùng đội, ghế 2 và 4 cùng đội.
- Chọn độ khó cho bot, giao dịch nhiều đất và tối đa 4 lần phản đề nghị. Khi thiếu xu có thể chọn bán nhà hoặc thế chấp trước khi ngân hàng tự xử lý.
- Mở mục Góc nhìn và đồ họa trước khi chơi. Chế độ tiết kiệm tắt bóng đổ, mưa và các xe, người đi bộ bổ sung. Nút ngày đêm chuyển sang chỉnh ánh sáng thủ công.
- Trong phòng Online, người chơi đăng nhập có thể mời bạn đã kết bạn trong Doodly. Người nhận mở Hồ sơ để xem lời mời trong vòng 15 phút.
- Lịch sử tài khoản ghi các trận Online đã kết thúc khi người chơi còn trong phòng. Thưởng tối đa 5 trận mỗi ngày theo giờ Việt Nam. Cần ít nhất 2 tài khoản ở lại, 3 vòng, 120 giây và người nhận tự đi ít nhất 2 lượt. Thắng nhận 40 XP và 10 xu, còn lại 20 XP và 5 xu. Trận đủ điều kiện đầu tiên trong ngày cộng thêm 10 xu.

## Kiểm tra khi phát hành

Migration `20261218090749_city_tour.sql` cần các migration trước của Doodly, bao gồm tài khoản, ví và bạn bè. Kiểm tra migration hoàn tất trước khi mở giao diện mới. Nên kết thúc các phòng cũ trước khi đổi phiên bản.

Máy thử dùng PostgreSQL trong bộ nhớ, thông báo SSE và bộ hẹn giờ 2 giây. Trên Supabase cần kiểm tra tác vụ `doodly-city-tick` trong Cron và thông báo Broadcast trên kênh riêng từng phòng. Kênh chỉ truyền tín hiệu cập nhật, dữ liệu được lấy qua RPC có kiểm tra ghế. Nếu không có Cron, các phiên đang mở vẫn yêu cầu đồng bộ nhưng phòng không có người kết nối sẽ không tự chạy. Kiểm tra bằng hai tài khoản thật trên hai thiết bị, tắt mạng một bên hơn 18 giây, quan sát bot, kết nối lại và xác nhận quyền đi lượt. Không dùng dữ liệu thử để xác nhận tiền thưởng thật.
