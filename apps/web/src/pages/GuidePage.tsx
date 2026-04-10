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
    <Section title="Huong dan tao tai khoan nhan vien">
      <div className="space-y-6">
        <div>
          <h3 className="font-semibold mb-2 text-sm md:text-base">CEO / SuperAdmin tao tai khoan</h3>
          <Step n={1}>
            Dang nhap bang tai khoan CEO (username: <code className="bg-muted px-1.5 py-0.5 rounded text-xs">ceo</code>)
          </Step>
          <Step n={2}>
            Vao <strong>Nhan su</strong> o thanh ben trai, bam <strong>+ Them user</strong>
          </Step>
          <Step n={3}>
            Dien thong tin:
            <ul className="list-disc ml-5 mt-1 space-y-1">
              <li><strong>Ho ten:</strong> VD: Chi Linh</li>
              <li><strong>Username:</strong> VD: linh.cs5 (chi dung chu thuong, so, dau cham)</li>
              <li><strong>Mat khau:</strong> Dat mat khau ban dau (toi thieu 6 ky tu). Nhan vien se phai doi khi dang nhap lan dau.</li>
              <li><strong>Vai tro:</strong> Chon Admin / Marketing / Sale</li>
              <li><strong>Co so:</strong> Chon CS1-CS6 (bat buoc voi Admin va Sale, bo trong voi Marketing)</li>
            </ul>
          </Step>
          <Step n={4}>
            Bam <strong>Tao nhan su</strong>. Gui username + mat khau ban dau cho nhan vien.
          </Step>
        </div>

        <div>
          <h3 className="font-semibold mb-2 text-sm md:text-base">Admin co so tao Sale</h3>
          <Step n={1}>
            Admin chi duoc tao tai khoan <strong>Sale thuoc co so cua minh</strong>.
          </Step>
          <Step n={2}>
            Vao <strong>Nhan su</strong>, bam <strong>+ Them user</strong>, vai tro chi co "sale", co so da tu chon san.
          </Step>
        </div>

        <div>
          <h3 className="font-semibold mb-2 text-sm md:text-base">Nhan vien dang nhap lan dau</h3>
          <Step n={1}>
            Mo app tai <code className="bg-muted px-1.5 py-0.5 rounded text-xs">app.vinfastviethung.com</code>
          </Step>
          <Step n={2}>
            Nhap username + mat khau ban dau do CEO/Admin cung cap
          </Step>
          <Step n={3}>
            He thong se <strong>bat buoc doi mat khau</strong>. Nhap mat khau cu va chon mat khau moi (toi thieu 6 ky tu).
          </Step>
          <Step n={4}>
            Sau khi doi xong, se tu dong vao trang chu. Tiep tuc ket noi Telegram (xem ben duoi).
          </Step>
        </div>
      </div>
    </Section>
  );
}

function GuideTelegram() {
  return (
    <Section title="Huong dan ket noi Telegram">
      <div className="space-y-4">
        <div className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm text-blue-900">
          Ket noi Telegram de nhan thong bao khi: duoc giao lead moi, lead qua han, lead Nong can xu ly, bao cao hang ngay/tuan/thang, va khi co xe duoc chot thanh cong.
        </div>

        <h3 className="font-semibold text-sm md:text-base">Cho nhan vien (Sale / Marketing / Admin)</h3>
        <Step n={1}>
          Mo Telegram, tim bot <a href="https://t.me/vfvh_crm_bot" target="_blank" rel="noopener noreferrer" className="text-primary underline font-medium">@vfvh_crm_bot</a> (ten bot do CEO cung cap)
        </Step>
        <Step n={2}>
          Gui lenh <code className="bg-muted px-1.5 py-0.5 rounded text-xs">/start</code> cho bot
        </Step>
        <Step n={3}>
          Bot se tra loi kem <strong>Chat ID</strong> (day so, VD: 123456789). Ghi nho so nay.
        </Step>
        <Step n={4}>
          Tren CRM, vao <strong>Telegram</strong> o thanh ben trai
        </Step>
        <Step n={5}>
          Nhap Chat ID vao o, bam <strong>Ket noi Telegram</strong>
        </Step>
        <Step n={6}>
          Hien thong bao xanh "Ket noi thanh cong!" la xong. Tu gio se nhan DM qua Telegram.
        </Step>

        <h3 className="font-semibold mt-4 text-sm md:text-base">Cho CEO — Setup Telegram Bot va Group (Topics)</h3>

        <div className="rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-900">
          <strong>Kien truc moi:</strong> Dung 1 supergroup duy nhat voi <strong>Topics</strong> (Forum mode).
          Moi co so CS1-CS6 la 1 topic rieng. Tin chot xe gui vao General. Don gian hon tao 6 group rieng!
        </div>

        <Step n={1}>
          <strong>Tao Bot:</strong> Mo Telegram, tim <code className="bg-muted px-1.5 py-0.5 rounded text-xs">@BotFather</code>, gui <code>/newbot</code>, dat ten va username cho bot, nhan <strong>Bot Token</strong>
        </Step>
        <Step n={2}>
          <strong>Cau hinh token:</strong> Tren terminal/server, chay:
          <code className="block bg-muted p-2 rounded mt-1 text-xs">wrangler secret put TELEGRAM_BOT_TOKEN</code>
          Paste token nhan duoc tu BotFather
        </Step>
        <Step n={3}>
          <strong>Tao 1 supergroup:</strong> Tao 1 group Telegram (VD: "CRM VinFast Viet Hung"), vao Settings, bat <strong>Topics</strong> (Forum mode). Them bot vao group.
          <br />
          Lay Group ID: them bot <code className="bg-muted px-1.5 py-0.5 rounded text-xs">@RawDataBot</code> vao group, gui tin nhan bat ky, bot tra ve <code className="text-xs">{'"chat":{"id":-100xxxxx}'}</code>, do la Group ID.
        </Step>
        <Step n={4}>
          <strong>Tao Topics:</strong> Trong group vua tao, tao 6 topics: "CS1", "CS2", "CS3", "CS4", "CS5", "CS6".
          <br />
          Lay Topic ID: gui 1 tin nhan trong moi topic, forward tin do cho <code className="bg-muted px-1.5 py-0.5 rounded text-xs">@RawDataBot</code>, xem <code className="text-xs">message_thread_id</code>, do la Topic ID (VD: 2, 3, 4...).
        </Step>
        <Step n={5}>
          <strong>Cap nhat trong CRM:</strong> Vao <strong>Co so</strong>, chinh sua tung CS:
          <ul className="list-disc ml-5 mt-1 space-y-1">
            <li><strong>Telegram Group ID</strong>: nhap Group ID (giong nhau cho tat ca 6 CS)</li>
            <li><strong>Telegram Topic ID</strong>: nhap Topic ID rieng cua CS do</li>
          </ul>
        </Step>
        <Step n={6}>
          <strong>Cau hinh CEO:</strong> Vao <strong>Cai dat</strong>, nhap Group ID vao o <code className="text-xs">CEO Telegram Group ID</code>, Luu.
          <br />
          Bao cao CEO se gui vao General topic. Tin chot xe cung gui vao General.
        </Step>
        <Step n={7}>
          <strong>Test:</strong>
          <ul className="list-disc ml-5 mt-1 space-y-1">
            <li>Tao 1 lead thu, gan cho Sale da ket noi Telegram, Sale nhan DM = OK</li>
            <li>Doi cron chay (hoac test thu cong), bao cao ngay hien trong topic CS tuong ung = OK</li>
            <li>Chot 1 xe, tin chuc mung hien trong General = OK</li>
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
    <Section title="Huong dan su dung theo vai tro">
      <div className="space-y-6">
        {(!role || role === 'super_admin') && (
          <div>
            <h3 className="font-semibold mb-2 text-primary text-sm md:text-base">CEO / SuperAdmin</h3>
            <p className="text-sm text-muted-foreground mb-3">
              Vai tro: Quan ly toan bo he thong, xem bao cao tong, quan ly nhan su va cai dat.
            </p>
            <div className="text-sm space-y-2">
              <p><strong>Trang chu:</strong> Dashboard tong quan — xem 5 KPI chinh (tong lead, da chot, ti le, lead nong ton, lead roi 24h), so sanh 6 co so, phan bo trang thai va nguon lead, diem nong can can thiep.</p>
              <p><strong>Lead:</strong> Xem tat ca lead cua 6 co so. Co the tao lead, gan Sale, doi trang thai.</p>
              <p><strong>Xep hang:</strong> Bang xep hang tat ca Sale — thay ai xuat sac, ai can cai thien.</p>
              <p><strong>Can cham soc:</strong> Danh sach lead can hanh dong (chua tiep nhan, qua 24h, nong 3 ngay...).</p>
              <p><strong>Nhan su:</strong> Tao/quan ly tat ca tai khoan (Admin, Marketing, Sale). Co the reset mat khau, tat/bat user.</p>
              <p><strong>Co so:</strong> Chinh sua thong tin 6 co so — dac biet la Telegram Group ID.</p>
              <p><strong>Cai dat:</strong> Cau hinh he thong — CEO Telegram Group ID, thoi gian canh bao...</p>
              <p><strong>Telegram:</strong> Nhan bao cao tong hang ngay (8h sang), tuan (thu 2), thang (mung 1). Nhan thong bao khi co xe chot.</p>
            </div>
          </div>
        )}

        {(!role || role === 'admin') && (
          <div>
            <h3 className="font-semibold mb-2 text-primary text-sm md:text-base">Admin (Truong co so)</h3>
            <p className="text-sm text-muted-foreground mb-3">
              Vai tro: Quan ly Sale trong co so cua minh, theo doi hieu suat, nhac Sale cham khach.
            </p>
            <div className="text-sm space-y-2">
              <p><strong>Trang chu:</strong> Dashboard co so — KPI cua rieng CS minh + workload tung Sale.</p>
              <p><strong>Lead:</strong> Xem TAT CA lead (ca CS khac — chi doc), chi sua duoc lead thuoc CS minh.</p>
              <p><strong>Nhan su:</strong> Tao tai khoan Sale cho CS minh. Khong tao duoc Admin hay Marketing.</p>
              <p><strong>Telegram:</strong> Nhan canh bao khi:</p>
              <ul className="list-disc ml-5 mt-1 space-y-1 text-sm">
                <li>Lead Nong ton &gt;3 ngay (escalate tu Sale)</li>
                <li>Bao cao ngay/tuan vao group CS</li>
                <li>Thong bao chot xe thanh cong</li>
              </ul>
            </div>
          </div>
        )}

        {(!role || role === 'marketing') && (
          <div>
            <h3 className="font-semibold mb-2 text-primary text-sm md:text-base">Marketing</h3>
            <p className="text-sm text-muted-foreground mb-3">
              Vai tro: Nhap lead tu cac nguon (FB Ads, Zalo...), phan lead cho Sale, theo doi xem Sale co cham khach khong.
            </p>
            <div className="text-sm space-y-2">
              <p><strong>Trang chu:</strong> Nut "Them lead" noi bat + KPI + danh sach diem nong + workload Sale.</p>
              <p><strong>Quy trinh nhap lead:</strong></p>
              <Step n={1}>Bam <strong>+ Them lead</strong></Step>
              <Step n={2}>Nhap <strong>SDT</strong> — he thong tu kiem tra trung. Neu KH da co se hien canh bao vang.</Step>
              <Step n={3}>Dien ho ten, khu vuc, nguon lead, uu tien (Nong/Am/Lanh)</Step>
              <Step n={4}>Chon <strong>Sale phu trach</strong> tu dropdown — hien thi so lead moi Sale dang cham de can doi.</Step>
              <Step n={5}>Bam <strong>Tao lead</strong>. Sale se nhan DM Telegram ngay lap tuc (neu da ket noi).</Step>

              <p className="mt-3"><strong>Quyen:</strong></p>
              <ul className="list-disc ml-5 space-y-1">
                <li>Tao lead, sua thong tin lead (ten, SDT, khu vuc, nguon, uu tien, ghi chu admin)</li>
                <li>Gan/chuyen Sale</li>
                <li>KHONG duoc doi trang thai (do la viec cua Sale)</li>
                <li>KHONG duoc chot xe</li>
              </ul>

              <p className="mt-3"><strong>Kiem tra Sale:</strong> Vao <strong>Can cham soc</strong>, xem tab "Chua tiep nhan" va "Qua 24h". Neu Sale khong phan hoi, co the chuyen lead cho Sale khac.</p>
            </div>
          </div>
        )}

        {(!role || role === 'sale') && (
          <div>
            <h3 className="font-semibold mb-2 text-primary text-sm md:text-base">Sale</h3>
            <p className="text-sm text-muted-foreground mb-3">
              Vai tro: Cham soc khach hang duoc giao, cap nhat trang thai, chot xe.
            </p>
            <div className="text-sm space-y-2">
              <p><strong>Trang chu:</strong> Hien thi ngay nhung viec CAN LAM:</p>
              <ul className="list-disc ml-5 space-y-1">
                <li>Lead chua tiep nhan, bam vao de Tiep nhan</li>
                <li>Lead qua 24h chua update, cap nhat trang thai</li>
                <li>Lead Nong chua chot, uu tien goi</li>
              </ul>

              <p className="mt-3"><strong>Quy trinh cham khach:</strong></p>
              <Step n={1}>Nhan DM Telegram "Lead moi duoc giao", bam link mo app</Step>
              <Step n={2}>Xem thong tin KH, bam <strong>Tiep nhan</strong> (trang thai chuyen tu "Chua tiep nhan" sang "Nhan thong tin")</Step>
              <Step n={3}>Goi dien cho khach</Step>
              <Step n={4}>
                Quay lai app, bam <strong>Doi trang thai</strong>, chon ket qua:
                <ul className="list-disc ml-5 mt-1 space-y-1">
                  <li><strong>Khong goi duoc</strong> — KH khong bat may</li>
                  <li><strong>Can nhac them</strong> — KH quan tam nhung chua quyet</li>
                  <li><strong>Den cua hang</strong> — KH hen den xem xe</li>
                  <li><strong>Dang chot</strong> — Dang thuong luong gia</li>
                  <li><strong>Tra gop / Coc xe / Doi hang</strong> — Dang tien trien</li>
                  <li><strong>Khong mua</strong> — KH tu choi</li>
                </ul>
              </Step>
              <Step n={5}>Co the them <strong>Ghi chu</strong> de ghi nho noi dung trao doi</Step>
              <Step n={6}>
                Khi KH quyet dinh mua, bam <strong>Chot xe</strong>:
                <ul className="list-disc ml-5 mt-1 space-y-1">
                  <li>Chon dong xe, mau, gia ban, hinh thuc (tien mat/tra gop)</li>
                  <li>Nhap so hoa don (neu co)</li>
                  <li>Bam "Xac nhan chot", thong bao an mung gui vao group CS + CEO!</li>
                </ul>
              </Step>

              <p className="mt-3"><strong>Luu y quan trong:</strong></p>
              <ul className="list-disc ml-5 space-y-1">
                <li>Chi thay lead <strong>cua minh</strong> — khong thay lead cua Sale khac</li>
                <li>Phai <strong>Tiep nhan</strong> truoc khi doi trang thai</li>
                <li>Neu qua 24h khong cap nhat, he thong se nhac qua Telegram + bao cho Admin</li>
                <li>Lead Nong qua 3 ngay khong xu ly, escalate len Admin</li>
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
        <h1 className="text-lg md:text-2xl font-bold">Huong dan su dung CRM</h1>
      </div>
      <p className="text-sm md:text-base text-muted-foreground">
        Xin chao <strong>{user?.fullName}</strong>! Duoi day la huong dan chi tiet de su dung he thong CRM VinFast Viet Hung.
      </p>

      <GuideRoles />
      <GuideOnboarding />
      <GuideTelegram />

      <Card className="p-4 text-sm text-muted-foreground flex items-center gap-2">
        <HelpCircle className="h-4 w-4 shrink-0" />
        <span><strong>Can ho tro?</strong> Lien he CEO hoac Admin co so cua ban de duoc huong dan them.</span>
      </Card>
    </div>
  );
}
