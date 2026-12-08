Bạn là nhà thiết kế giao diện và chuyển động. Hãy đề xuất bản nâng cấp cho **Novel Studio**, app viết truyện tiếng Việt trong thư mục này (React + Vite). Người dùng chính viết nhiều giờ liền trên máy tính và đọc lại trên điện thoại.

## Đọc trước
- `docs/USER_GUIDE.md` và `docs/FILE_MAP.md`: app có gì, file nào làm gì.
- `src/styles/tokens.css`, `src/styles/app.css`: màu, font, khoảng cách hiện tại (có giao diện sáng và tối).
- `src/pages/`: từng màn hình.

## Giao nộp
Chỉ tạo file trong thư mục `design/mockups/`. **Không sửa `src/`.**

1. `index.html`: trang mục lục, dẫn tới các mẫu và giải thích ngắn từng hướng.
2. **3 hướng thiết kế khác nhau rõ rệt** (không chỉ đổi màu), mỗi hướng một file HTML tự chạy khi mở bằng trình duyệt (CSS và JS viết trong file, không cần build).
3. Mỗi hướng có đủ các màn hình, chuyển qua lại được:
   - Thư viện, gồm hai kho "Tiểu thuyết" và "Truyện chat"
   - Trang viết chương (danh sách chương + trình soạn thảo + trạng thái lưu)
   - Trình viết truyện chat: bong bóng lời thoại theo nhân vật có ảnh, lời dẫn ở giữa
   - Sổ tay truyện: Nhân vật, Quan hệ nhân vật (đồ thị), Đề cương cốt truyện (tổng đề cương / tình tiết cần viết / canon chính thức), Quy tắc văn phong
   - Chế độ đọc
4. `MOTION.md`: bảng mọi chuyển động, gồm: xảy ra khi nào, thời lượng, đường cong easing, mục đích.

## Chuyển động
Lấy cách nghĩ của Remotion (chuyển động theo lò xo/spring, nội suy theo mốc, xuất hiện so le từng phần tử, chia cảnh theo trình tự) nhưng cài bằng CSS hoặc Web Animations API, **không thêm thư viện**.

Gợi ý chỗ cần: mở app, chuyển trang/tab, mở thẻ truyện, bong bóng thoại mới xuất hiện, đã lưu xong, kéo sắp xếp, chuyển giao diện sáng/tối.

## Ràng buộc
- Chuyển động không được làm gián đoạn lúc đang gõ. Trình soạn thảo phải yên tĩnh.
- Tôn trọng `prefers-reduced-motion`.
- Chạy tốt ở bề ngang 390px (điện thoại), iPad và laptop.
- Chữ tiếng Việt đủ dấu, tương phản đạt WCAG AA.
- Dùng dữ liệu giả, không gọi mạng ngoài font.
- Chỉ dùng hiệu ứng có thể mang vào app React hiện tại (ưu tiên `transform` và `opacity`).

Xong thì tóm tắt 3 hướng trong vài dòng và nói bạn khuyên chọn hướng nào, vì sao.
