# Trạng thái dự án Doodly

Cập nhật ngày 04/12/2026 (giờ Việt Nam).

## Phiên bản và đường dẫn

| Thành phần | Trạng thái |
| --- | --- |
| Website production | [doodly-eight.vercel.app](https://doodly-eight.vercel.app/) trả HTTP 200. HTML và tài nguyên đang phục vụ mang phiên bản **v3.3.1**. |
| Deployment đang nhận domain | [BGbJESGehUxFgVkJr8sfdzwL1YJ5](https://vercel.com/kietmt-8011/doodly/BGbJESGehUxFgVkJr8sfdzwL1YJ5), trạng thái READY, ngày 03/12/2026. Vercel không cung cấp Git SHA cho deployment này. |
| Repository | [thusu8965-beep/doodly-assets](https://github.com/thusu8965-beep/doodly-assets). Tất cả 108 đường dẫn và checksum trong manifest nguồn Vercel khớp với mã nguồn GitHub. |
| Mốc GitHub | [0bfb169](https://github.com/thusu8965-beep/doodly-assets/commit/0bfb169254d3db5695de271c2f7e475573362f82) phát hành khung avatar PNG v3.3.1. Commit [eaa4668](https://github.com/thusu8965-beep/doodly-assets/commit/eaa4668ec10352ec5bf4498bec2e48ca8344a4ee) trên `main` chỉ bổ sung ZIP. |
| Bản cập nhật | [Doodly_v3.4.1_GitHub_Upload.zip](https://github.com/thusu8965-beep/doodly-assets/blob/eaa4668ec10352ec5bf4498bec2e48ca8344a4ee/Doodly_v3.4.1_GitHub_Upload.zip) có 44 tệp, gồm hai tệp item rework và 42 PNG. |
| Nhánh cập nhật | `doodly/item-rework-3.4.1`. Bản tích hợp v3.4.1 đã qua kiểm thử cục bộ với backend mô phỏng. |
| Supabase | [Doodly](https://supabase.com/dashboard/project/rvwbzoskijbjzibrxucr) đang hoạt động. Schema `doodly` chứa phòng, phiên chơi, sự kiện, ví và phần thưởng. Migration gần nhất tìm thấy là `20261203032933_weekly_artist_pass_missions_isolated_xp`. |

Manifest, alias và HTML production là căn cứ xác định phiên bản. `package.json` trong deployment vẫn ghi phiên bản cũ 1.5.2.

## Tính năng đã có

- Mã nguồn production có đăng nhập, hồ sơ họa sĩ, ví, túi đồ, cửa hàng, bộ từ, phòng chơi nhiều người, chat riêng, sticker và hiệu ứng kết quả.
- Có sáu chế độ chơi, thành tích, Battle Pass với phần thưởng Free/Premium và nhiệm vụ tuần.
- v3.3.1 đã có lớp phủ PNG trong suốt cho bốn khung shop Cực quang, Viền mực, Cánh hoa và Bụi sao.
- Danh mục Supabase đã xác nhận ID vật phẩm tiêu hao, gói, hiệu ứng, avatar, khung và sticker. Kiểm tra chỉ đọc.

## Quyết định đã xác minh

- README và tài liệu QA của bản v1.1.1 ghi lại việc giữ gói miễn phí, triển khai web tĩnh trực tiếp lên Vercel, dùng một công thức tính điểm và tách chat khỏi đáp án. ZIP v1.1.1 và migration v1.5.2 là mốc lịch sử.
- Giữ thiết kế và tính năng cũ, bảo toàn dữ liệu người chơi và áp dụng ZIP như bản cập nhật giao diện trên mã nguồn đang hoạt động. Production cần có sự cho phép trước khi triển khai.

## Công việc tiếp tục và lỗi đã xử lý

- ZIP nguyên bản không có điểm tải JS/CSS. Đã tích hợp tài nguyên vào trang hiện có, nối hình ảnh với cửa hàng, túi đồ, hộp dùng gợi ý trong phòng, avatar, khung và Battle Pass.
- Đã nối hiệu ứng PNG vào cả nút xem thử và hiệu ứng kết quả trong phòng, dùng cùng cơ chế hủy khi thay hiệu ứng hoặc rời phòng. Kiểm tra tùy chọn chuyển động của Doodly và thiết lập giảm chuyển động của trình duyệt.
- Giữ nguyên ID, giá, quy tắc sở hữu và payload thao tác ví, mua, trang bị, nhận và dùng vật phẩm. Vật phẩm chưa có ảnh mới giữ hình hoặc nhãn cũ. Các hoạt động phía backend tiếp tục dùng luồng hiện tại.
- Kiểm tra CRC của ZIP và đọc đủ 42 PNG. Ba khung Battle Pass có ảnh và mặt nạ alpha riêng.

## Kiểm thử đã chạy

- `npm run check` và `git diff --check` thành công.
- `npm run test:items` qua Chromium ở chiều rộng 1280 và 390 px. Kịch bản chạy đăng nhập, mua và chặn mua ở giới hạn túi, trang bị và tháo hiệu ứng, vật phẩm cũ trong túi, xem hiệu ứng khi bật và tắt chuyển động, khung shop và Battle Pass, cùng payload dùng gợi ý trong phòng. Phản hồi Supabase được mô phỏng.
- `npm test` trên snapshot gốc phát hiện 0 bài kiểm thử. Kiểm thử hồi quy của thay đổi này nằm ở lệnh `npm run test:items`.

## Việc còn lại và bước tiếp theo

- Kiểm thử trên Vercel Preview với môi trường Supabase thử nghiệm riêng, gồm mua, trang bị, dùng gợi ý, nhận phần thưởng và vào phòng cùng người chơi khác. Lần kiểm tra này chưa tìm thấy nhánh Supabase thử nghiệm hoặc môi trường tùy chỉnh Vercel cho Doodly.
- Kiểm tra hiển thị trên thiết bị thật và đối chiếu ID, ảnh, trạng thái sở hữu của các vật phẩm cũ trước khi phát hành.
- Triển khai production khi người dùng cho phép. Triển khai xong phải đối chiếu alias, HTML và tài nguyên trên Vercel, rồi cập nhật lại tài liệu.
