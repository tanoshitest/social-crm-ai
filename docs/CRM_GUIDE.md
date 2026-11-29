# Hướng dẫn sử dụng CRM

## Bắt đầu

Đăng nhập bằng tài khoản đã được cấp. Với super admin, hoàn tất MFA trong phiên hiện tại rồi mở **Quản trị nền tảng → Tạo workspace**. Chọn ngành và giữ tùy chọn **Tôi là owner và trực tiếp sử dụng workspace này** để vào CRM ngay sau khi tạo. Chuyển lại **Quản trị nền tảng** bằng danh sách workspace khi cần cấp tài khoản.

Trong **Thành viên & cài đặt**, thêm tài khoản đã có bằng email hoặc tạo lời mời mới. Mặc định ứng dụng tạo link kích hoạt dùng một lần để quản trị viên chia sẻ riêng cho đúng người nhận. Link chỉ hiện trong lần tạo, không được lưu lại trong lịch sử. Nếu mất link, chọn **Tạo link mới** ở thành viên. Cách gửi qua email cần cấu hình SMTP riêng.

## Danh bạ và hồ sơ

Tạo người liên hệ ở **Danh bạ**, sau đó tạo hồ sơ ở **Hồ sơ CRM**. Một người có thể có nhiều hồ sơ độc lập. Nhập người phụ trách, nhãn và các trường riêng của ngành nếu đã có thông tin.

Mở hồ sơ và chọn **Sửa hồ sơ** để đổi thông tin, giai đoạn, người phụ trách, nhãn hoặc kết quả. Chọn **Đang xử lý** để mở lại hồ sơ đã có kết quả. Khi hai người cùng sửa, ứng dụng báo xung đột và giữ bản nhập trên màn hình; dùng **Tải phiên bản mới** để lấy dữ liệu hiện tại trước khi sửa tiếp.

- **Tuyển dụng:** liên kết ứng viên với vị trí tuyển dụng trước khi chuyển sang bước ứng tuyển. Hai vị trí dùng hai hồ sơ riêng.
- **Tuyển sinh:** liên kết học viên, khóa học và lớp nếu có. Học viên phải thuộc người liên hệ là phụ huynh của hồ sơ. Có thể tạo nhiều học viên cho một phụ huynh.
- **Bán hàng:** liên kết sản phẩm, giá trị và tiền tệ cho từng cơ hội.

Mục **Thêm danh mục mới** trong hồ sơ cho phép tạo vị trí, khóa học, học viên và lớp học.

## Theo dõi và làm việc theo nhóm

Ghi chú, thay đổi giai đoạn và công việc hiện trong hồ sơ. Hạn công việc được nhập theo múi giờ workspace. Chọn **Hoàn tất** khi xong việc hoặc **Mở lại** để tiếp tục xử lý.

Tìm hồ sơ theo tên, lọc theo giai đoạn/người phụ trách/nhãn/kết quả và chọn thứ tự sắp xếp. Bộ lọc cá nhân được lưu trong workspace cho riêng tài khoản tạo. Danh sách và Kanban tải tối đa 50 hồ sơ mỗi trang; nhóm và lựa chọn hàng loạt áp dụng trong trang đang xem.

Ở chế độ danh sách, chọn hồ sơ rồi áp dụng giai đoạn, người phụ trách hoặc nhãn cho nhóm. **Thay nhãn** thay toàn bộ bộ nhãn của các hồ sơ đã chọn. Nếu bất kỳ hồ sơ nào có phiên bản cũ hoặc không đủ điều kiện chuyển bước, toàn bộ nhóm giữ nguyên.

## Nhập nguồn CSV

Vào **Hộp dữ liệu nguồn → Import CSV**. File UTF-8 tối đa 256 KB và 100 dòng/lần, có ID nguồn ổn định, nội dung và thời gian ISO 8601. Ánh xạ tên cột, xem kết quả từng dòng và tải báo cáo kiểm tra nếu cần sửa file.

Dùng cùng namespace cho các lần nhập lại cùng nguồn. ID trùng trong file được bỏ qua; ID đã nhập vào cùng namespace được đối chiếu để tránh nhân bản. Dữ liệu nguồn giữ trạng thái khai báo. Chọn **Chuyển thành hồ sơ** để gắn tín hiệu với CRM; chuyển lại cùng tín hiệu trả về hồ sơ đã tạo.

## Xuất dữ liệu và quyền

Owner/admin workspace có thể export tối đa 1.000 liên hệ/lần, có lịch sử audit. Nếu vượt giới hạn, yêu cầu bị từ chối thay vì tải một file thiếu dữ liệu. Operator được thao tác CRM; viewer chỉ xem và lưu bộ lọc cá nhân. Super admin quản lý workspace, tài khoản và hạn mức; truy cập dữ liệu CRM cần membership trong workspace.

AI, automation, MCP và nguồn Meta có gate kiểm chứng riêng. CRM hoạt động trước khi kết nối AI.
