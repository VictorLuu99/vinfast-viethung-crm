import { useAuth } from '@/hooks/useAuth';
import { Card } from '@/components/ui/card';
import { BookOpen, HelpCircle } from 'lucide-react';

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Card className="p-4 md:p-6">
      <h2 className="mb-4 text-base md:text-lg font-bold border-b pb-2">{title}</h2>
      {children}
    </Card>
  );
}

function Step({ n, children }: { n: number; children: React.ReactNode }) {
  return (
    <div className="flex gap-3 mb-3">
      <div className="flex-shrink-0 w-7 h-7 rounded-full bg-primary text-primary-foreground flex items-center justify-center text-sm font-bold">
        {n}
      </div>
      <div className="text-sm leading-relaxed pt-0.5 min-w-0 flex-1">{children}</div>
    </div>
  );
}

function GuideOnboarding() {
  return (
    <Section title="Hướng dẫn tạo tài khoản nhân viên">
      <div className="space-y-6">
        <div>
          <h3 className="font-semibold mb-2 text-sm md:text-base">CEO / SuperAdmin tạo tài khoản</h3>
          <Step n={1}>
            Đăng nhập bằng tài khoản CEO (username: <code className="bg-muted px-1.5 py-0.5 rounded text-xs">ceo</code>)
          </Step>
          <Step n={2}>
            Vào <strong>Nhân sự</strong> ở thanh bên trái, bấm <strong>+ Thêm user</strong>
          </Step>
          <Step n={3}>
            Điền thông tin:
            <ul className="list-disc ml-5 mt-1 space-y-1">
              <li><strong>Họ tên:</strong> VD: Chị Linh</li>
              <li><strong>Username:</strong> VD: linh.cs5 (chỉ dùng chữ thường, số, dấu chấm)</li>
              <li><strong>Mật khẩu:</strong> Mặc định là <strong>1111</strong> (có thể đổi). Nhân viên sẽ phải đổi khi đăng nhập lần đầu.</li>
              <li><strong>Vai trò:</strong> Chọn Admin / Marketing / Sale</li>
              <li><strong>Cơ sở:</strong> Chọn CS1-CS6 (bắt buộc với Admin và Sale, bỏ trống với Marketing)</li>
            </ul>
          </Step>
          <Step n={4}>
            Bấm <strong>Tạo nhân sự</strong>. Gửi username + mật khẩu ban đầu cho nhân viên.
          </Step>
        </div>

        <div>
          <h3 className="font-semibold mb-2 text-sm md:text-base">Admin cơ sở tạo Sale</h3>
          <Step n={1}>
            Admin chỉ được tạo tài khoản <strong>Sale thuộc cơ sở của mình</strong>.
          </Step>
          <Step n={2}>
            Vào <strong>Nhân sự</strong>, bấm <strong>+ Thêm user</strong>, vai trò chỉ có "sale", cơ sở đã tự chọn sẵn.
          </Step>
        </div>

        <div>
          <h3 className="font-semibold mb-2 text-sm md:text-base">Nhân viên đăng nhập lần đầu</h3>
          <Step n={1}>
            Mở app tại <code className="bg-muted px-1.5 py-0.5 rounded text-xs">app.vinfastviethung.com</code>
          </Step>
          <Step n={2}>
            Nhập username + mật khẩu ban đầu do CEO/Admin cung cấp
          </Step>
          <Step n={3}>
            Hệ thống sẽ <strong>bắt buộc đổi mật khẩu</strong>. Nhập mật khẩu cũ và chọn mật khẩu mới (tối thiểu 6 ký tự).
          </Step>
          <Step n={4}>
            Sau khi đổi xong, sẽ tự động vào trang chủ. Tiếp tục kết nối Telegram (xem bên dưới).
          </Step>
        </div>
      </div>
    </Section>
  );
}

function GuideTelegram() {
  return (
    <Section title="Hướng dẫn kết nối Telegram">
      <div className="space-y-4">
        <div className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm text-blue-900">
          Kết nối Telegram để nhận thông báo khi: được giao lead mới, lead quá hạn, lead Nóng cần xử lý, báo cáo hàng ngày/tuần/tháng, và khi có xe được chốt thành công.
        </div>

        <h3 className="font-semibold text-sm md:text-base">Cho nhân viên (Sale / Marketing / Admin)</h3>
        <Step n={1}>
          Mở Telegram, tìm bot <a href="https://t.me/vfvh_crm_bot" target="_blank" rel="noopener noreferrer" className="text-primary underline font-medium">@vfvh_crm_bot</a> (tên bot do CEO cung cấp)
        </Step>
        <Step n={2}>
          Gửi lệnh <code className="bg-muted px-1.5 py-0.5 rounded text-xs">/start</code> cho bot
        </Step>
        <Step n={3}>
          Bot sẽ trả lời kèm <strong>Chat ID</strong> (dãy số, VD: 123456789). Ghi nhớ số này.
        </Step>
        <Step n={4}>
          Trên CRM, vào <strong>Telegram</strong> ở thanh bên trái
        </Step>
        <Step n={5}>
          Nhập Chat ID vào ô, bấm <strong>Kết nối Telegram</strong>
        </Step>
        <Step n={6}>
          Hiện thông báo xanh "Kết nối thành công!" là xong. Từ giờ sẽ nhận DM qua Telegram.
        </Step>

        <h3 className="font-semibold mt-4 text-sm md:text-base">Cho CEO — Setup Telegram Bot và Group (Topics)</h3>

        <div className="rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-900">
          <strong>Kiến trúc mới:</strong> Dùng 1 supergroup duy nhất với <strong>Topics</strong> (Forum mode).
          Mỗi cơ sở CS1-CS6 là 1 topic riêng. Tin chốt xe gửi vào General. Đơn giản hơn tạo 6 group riêng!
        </div>

        <Step n={1}>
          <strong>Tạo Bot:</strong> Mở Telegram, tìm <code className="bg-muted px-1.5 py-0.5 rounded text-xs">@BotFather</code>, gửi <code>/newbot</code>, đặt tên và username cho bot, nhận <strong>Bot Token</strong>
        </Step>
        <Step n={2}>
          <strong>Cấu hình token:</strong> Trên terminal/server, chạy:
          <code className="block bg-muted p-2 rounded mt-1 text-xs">wrangler secret put TELEGRAM_BOT_TOKEN</code>
          Paste token nhận được từ BotFather
        </Step>
        <Step n={3}>
          <strong>Tạo 1 supergroup:</strong> Tạo 1 group Telegram (VD: "CRM VinFast Việt Hùng"), vào Settings, bật <strong>Topics</strong> (Forum mode). Thêm bot vào group.
          <br />
          Lấy Group ID: thêm bot <code className="bg-muted px-1.5 py-0.5 rounded text-xs">@RawDataBot</code> vào group, gửi tin nhắn bất kỳ, bot trả về <code className="text-xs">{'"chat":{"id":-100xxxxx}'}</code>, đó là Group ID.
        </Step>
        <Step n={4}>
          <strong>Tạo Topics:</strong> Trong group vừa tạo, tạo 6 topics: "CS1", "CS2", "CS3", "CS4", "CS5", "CS6".
          <br />
          Lấy Topic ID: gửi 1 tin nhắn trong mỗi topic, forward tin đó cho <code className="bg-muted px-1.5 py-0.5 rounded text-xs">@RawDataBot</code>, xem <code className="text-xs">message_thread_id</code>, đó là Topic ID (VD: 2, 3, 4...).
        </Step>
        <Step n={5}>
          <strong>Cập nhật trong CRM:</strong> Vào <strong>Cơ sở</strong>, chỉnh sửa từng CS:
          <ul className="list-disc ml-5 mt-1 space-y-1">
            <li><strong>Telegram Group ID</strong>: nhập Group ID (giống nhau cho tất cả 6 CS)</li>
            <li><strong>Telegram Topic ID</strong>: nhập Topic ID riêng của CS đó</li>
          </ul>
        </Step>
        <Step n={6}>
          <strong>Cấu hình CEO:</strong> Vào <strong>Cài đặt</strong>, nhập Group ID vào ô <code className="text-xs">CEO Telegram Group ID</code>, Lưu.
          <br />
          Báo cáo CEO sẽ gửi vào General topic. Tin chốt xe cũng gửi vào General.
        </Step>
        <Step n={7}>
          <strong>Test:</strong>
          <ul className="list-disc ml-5 mt-1 space-y-1">
            <li>Tạo 1 lead thử, gán cho Sale đã kết nối Telegram, Sale nhận DM = OK</li>
            <li>Đợi cron chạy (hoặc test thủ công), báo cáo ngày hiện trong topic CS tương ứng = OK</li>
            <li>Chốt 1 xe, tin chúc mừng hiện trong General = OK</li>
          </ul>
        </Step>
      </div>
    </Section>
  );
}

function GuideRoles() {
  const { user } = useAuth();
  const role = user?.role;

  return (
    <Section title="Hướng dẫn sử dụng theo vai trò">
      <div className="space-y-6">
        {(!role || role === 'super_admin') && (
          <div>
            <h3 className="font-semibold mb-2 text-primary text-sm md:text-base">CEO / SuperAdmin</h3>
            <p className="text-sm text-muted-foreground mb-3">
              Vai trò: Quản lý toàn bộ hệ thống, xem báo cáo tổng, quản lý nhân sự và cài đặt.
            </p>
            <div className="text-sm space-y-2">
              <p><strong>Trang chủ:</strong> Dashboard tổng quan — xem 5 KPI chính (tổng lead, đã chốt, tỉ lệ, lead nóng tồn, lead rời 24h), so sánh 6 cơ sở, phân bố trạng thái và nguồn lead, điểm nóng cần can thiệp.</p>
              <p><strong>Lead:</strong> Xem tất cả lead của 6 cơ sở. Có thể tạo lead, gán Sale, đổi trạng thái.</p>
              <p><strong>Xếp hạng:</strong> Bảng xếp hạng tất cả Sale — thấy ai xuất sắc, ai cần cải thiện.</p>
              <p><strong>Cần chăm sóc:</strong> Danh sách lead cần hành động (chưa tiếp nhận, quá 24h, nóng 3 ngày...).</p>
              <p><strong>Nhân sự:</strong> Tạo/quản lý tất cả tài khoản (Admin, Marketing, Sale). Có thể reset mật khẩu, tắt/bật user.</p>
              <p><strong>Cơ sở:</strong> Chỉnh sửa thông tin 6 cơ sở — đặc biệt là Telegram Group ID.</p>
              <p><strong>Cài đặt:</strong> Cấu hình hệ thống — CEO Telegram Group ID, thời gian cảnh báo...</p>
              <p><strong>Telegram:</strong> Nhận báo cáo tổng hàng ngày (8h sáng), tuần (thứ 2), tháng (mùng 1). Nhận thông báo khi có xe chốt.</p>
            </div>
          </div>
        )}

        {(!role || role === 'admin') && (
          <div>
            <h3 className="font-semibold mb-2 text-primary text-sm md:text-base">Admin (Trưởng cơ sở)</h3>
            <p className="text-sm text-muted-foreground mb-3">
              Vai trò: Quản lý Sale trong cơ sở của mình, theo dõi hiệu suất, nhắc Sale chăm khách.
            </p>
            <div className="text-sm space-y-2">
              <p><strong>Trang chủ:</strong> Dashboard cơ sở — KPI của riêng CS mình + workload từng Sale.</p>
              <p><strong>Lead:</strong> Xem TẤT CẢ lead (cả CS khác — chỉ đọc), chỉ sửa được lead thuộc CS mình.</p>
              <p><strong>Nhân sự:</strong> Tạo tài khoản Sale cho CS mình. Không tạo được Admin hay Marketing.</p>
              <p><strong>Telegram:</strong> Nhận cảnh báo khi:</p>
              <ul className="list-disc ml-5 mt-1 space-y-1 text-sm">
                <li>Lead Nóng tồn &gt;3 ngày (escalate từ Sale)</li>
                <li>Báo cáo ngày/tuần vào group CS</li>
                <li>Thông báo chốt xe thành công</li>
              </ul>
            </div>
          </div>
        )}

        {(!role || role === 'marketing') && (
          <div>
            <h3 className="font-semibold mb-2 text-primary text-sm md:text-base">Marketing</h3>
            <p className="text-sm text-muted-foreground mb-3">
              Vai trò: Nhập lead từ các nguồn (FB Ads, Zalo...), phân lead cho Sale, theo dõi xem Sale có chăm khách không.
            </p>
            <div className="text-sm space-y-2">
              <p><strong>Trang chủ:</strong> Nút "Thêm lead" nổi bật + KPI + danh sách điểm nóng + workload Sale.</p>
              <p><strong>Quy trình nhập lead:</strong></p>
              <Step n={1}>Bấm <strong>+ Thêm lead</strong></Step>
              <Step n={2}>Nhập <strong>SĐT</strong> — hệ thống tự kiểm tra trùng. Nếu KH đã có sẽ hiện cảnh báo vàng.</Step>
              <Step n={3}>Điền họ tên, khu vực, nguồn lead, ưu tiên (Nóng/Ấm/Lạnh)</Step>
              <Step n={4}>Chọn <strong>Sale phụ trách</strong> từ dropdown — hiện thị số lead mỗi Sale đang chăm để cân đối.</Step>
              <Step n={5}>Bấm <strong>Tạo lead</strong>. Sale sẽ nhận DM Telegram ngay lập tức (nếu đã kết nối).</Step>

              <p className="mt-3"><strong>Quyền:</strong></p>
              <ul className="list-disc ml-5 space-y-1">
                <li>Tạo lead, sửa thông tin lead (tên, SĐT, khu vực, nguồn, ưu tiên, ghi chú admin)</li>
                <li>Gán/chuyển Sale</li>
                <li>KHÔNG được đổi trạng thái (đó là việc của Sale)</li>
                <li>KHÔNG được chốt xe</li>
              </ul>

              <p className="mt-3"><strong>Kiểm tra Sale:</strong> Vào <strong>Cần chăm sóc</strong>, xem tab "Chưa tiếp nhận" và "Quá 24h". Nếu Sale không phản hồi, có thể chuyển lead cho Sale khác.</p>
            </div>
          </div>
        )}

        {(!role || role === 'sale') && (
          <div>
            <h3 className="font-semibold mb-2 text-primary text-sm md:text-base">Sale</h3>
            <p className="text-sm text-muted-foreground mb-3">
              Vai trò: Chăm sóc khách hàng được giao, cập nhật trạng thái, chốt xe.
            </p>
            <div className="text-sm space-y-2">
              <p><strong>Trang chủ:</strong> Hiện thị ngay những việc CẦN LÀM:</p>
              <ul className="list-disc ml-5 space-y-1">
                <li>Lead chưa tiếp nhận, bấm vào để Tiếp nhận</li>
                <li>Lead quá 24h chưa update, cập nhật trạng thái</li>
                <li>Lead Nóng chưa chốt, ưu tiên gọi</li>
              </ul>

              <p className="mt-3"><strong>Quy trình chăm khách:</strong></p>
              <Step n={1}>Nhận DM Telegram "Lead mới được giao", bấm link mở app</Step>
              <Step n={2}>Xem thông tin KH, bấm <strong>Tiếp nhận</strong> (trạng thái chuyển từ "Chưa tiếp nhận" sang "Nhận thông tin")</Step>
              <Step n={3}>Gọi điện cho khách</Step>
              <Step n={4}>
                Quay lại app, bấm <strong>Đổi trạng thái</strong>, chọn kết quả:
                <ul className="list-disc ml-5 mt-1 space-y-1">
                  <li><strong>Không gọi được</strong> — KH không bắt máy</li>
                  <li><strong>Cân nhắc thêm</strong> — KH quan tâm nhưng chưa quyết</li>
                  <li><strong>Đến cửa hàng</strong> — KH hẹn đến xem xe</li>
                  <li><strong>Đang chốt</strong> — Đang thương lượng giá</li>
                  <li><strong>Trả góp / Cọc xe / Đợi hàng</strong> — Đang tiến triển</li>
                  <li><strong>Không mua</strong> — KH từ chối</li>
                </ul>
              </Step>
              <Step n={5}>Có thể thêm <strong>Ghi chú</strong> để ghi nhớ nội dung trao đổi</Step>
              <Step n={6}>
                Khi KH quyết định mua, bấm <strong>Chốt xe</strong>:
                <ul className="list-disc ml-5 mt-1 space-y-1">
                  <li>Chọn dòng xe, màu, giá bán, hình thức (tiền mặt/trả góp)</li>
                  <li>Nhập số hoá đơn (nếu có)</li>
                  <li>Bấm "Xác nhận chốt", thông báo ăn mừng gửi vào group CS + CEO!</li>
                </ul>
              </Step>

              <p className="mt-3"><strong>Lưu ý quan trọng:</strong></p>
              <ul className="list-disc ml-5 space-y-1">
                <li>Chỉ thấy lead <strong>của mình</strong> — không thấy lead của Sale khác</li>
                <li>Phải <strong>Tiếp nhận</strong> trước khi đổi trạng thái</li>
                <li>Nếu quá 24h không cập nhật, hệ thống sẽ nhắc qua Telegram + báo cho Admin</li>
                <li>Lead Nóng quá 3 ngày không xử lý, escalate lên Admin</li>
              </ul>
            </div>
          </div>
        )}
      </div>
    </Section>
  );
}

export function GuidePage() {
  const { user } = useAuth();

  return (
    <div className="mx-auto max-w-3xl space-y-4 md:space-y-6">
      <div className="flex items-center gap-2">
        <BookOpen className="h-5 w-5 text-primary" />
        <h1 className="text-lg md:text-2xl font-bold">Hướng dẫn sử dụng CRM</h1>
      </div>
      <p className="text-sm md:text-base text-muted-foreground">
        Xin chào <strong>{user?.fullName}</strong>! Dưới đây là hướng dẫn chi tiết để sử dụng hệ thống CRM VinFast Việt Hùng.
      </p>

      <GuideRoles />
      <GuideOnboarding />
      <GuideTelegram />

      <Card className="p-4 text-sm text-muted-foreground flex items-center gap-2">
        <HelpCircle className="h-4 w-4 shrink-0" />
        <span><strong>Cần hỗ trợ?</strong> Liên hệ CEO hoặc Admin cơ sở của bạn để được hướng dẫn thêm.</span>
      </Card>
    </div>
  );
}
