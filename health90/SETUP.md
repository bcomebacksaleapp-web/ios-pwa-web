# แผน 90 วัน — วิธีตั้งค่า (ทำบน iPhone ได้ทั้งหมด)

ลิงก์แอป: https://bcomebacksaleapp-web.github.io/ios-pwa-web/health90/

## ไฟล์
- `index.html` แอปทั้งหมด · `plan.js` ตารางแผน 13 สัปดาห์ (ใช้ร่วมกับสคริปต์ LINE)
- `sw.js` เปิดออฟไลน์ได้ (แก้ไฟล์เมื่อไหร่ ให้ bump `health90-vN` ทั้งใน `sw.js` และ `VER` ใน index.html)
- `line/send.js` สคริปต์ส่ง LINE · `../.github/workflows/health90-line.yml` ตารางเวลาส่ง

ข้อมูลส่วนตัว (น้ำหนัก ผลตรวจ รูป) ไม่อยู่ในโค้ดบน GitHub เก็บในเครื่องและ Firestore ของเจ้าของเท่านั้น

## 1. ติดตั้งบน iPhone
1. เปิดลิงก์ด้วย **Safari** → ปุ่มแชร์ → **เพิ่มไปยังหน้าจอโฮม** → เปิดจากไอคอน "แผน 90 วัน"
2. แท็บ ⚙️ ตั้งค่า → ใส่น้ำหนักวันที่ 1, Progressive วัน 90, Plan C วัน 90 → บันทึก
3. ใช้ได้ทันทีแบบเก็บในเครื่อง (ไอคอนเก็บข้อมูลแยกจาก Safari)

## 2. ซิงก์ + สำรองรูป (Firebase Spark ฟรี) — ใช้โปรเจกต์เดิมของ FitPan/ปม ได้
ถ้ามีโปรเจกต์ที่ตั้งไว้แล้ว ข้ามไปข้อ 5
1. console.firebase.google.com → Add project → Add app `</>` (Web) → คัดลอกก้อน `firebaseConfig`
2. Firestore → Create database → ID `(default)` → `asia-southeast1` → Production mode
3. Authentication → Sign-in method → เปิด Google
4. Authentication → Settings → Authorized domains → เพิ่ม `bcomebacksaleapp-web.github.io`
5. Firestore → Rules → ใช้ก้อนนี้ (แก้อีเมล) → **Publish** แล้วรอ 1 นาที

```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /{document=**} {
      allow read, write: if request.auth != null
        && request.auth.token.email == "YOUR_EMAIL@gmail.com";
    }
    // ให้ GitHub Actions อ่านสรุปสำหรับ LINE ได้ เฉพาะคนที่รู้คีย์ (get อย่างเดียว ห้าม list)
    match /lineFeed/{key} {
      allow get: if true;
    }
  }
}
```
6. แอป → ⚙️ → ตั้งค่า Firebase config → วางก้อน config → บันทึก → **ล็อกอิน Google**

ข้อมูลอยู่ที่ `users/{uid}/apps/health90` และรูปที่ `users/{uid}/h90photos/{วันที่}`

## 3. LINE OA (ส่งเตือน + สรุปผล ผ่าน GitHub Actions ฟรี)
เวลาส่ง (เวลาไทย, GitHub อาจช้ากว่าที่ตั้งได้บ้าง):
- 06:30 แผนวันนี้ + น้ำหนักอ้างอิง
- 20:30 เตือนถ้ายังไม่ติ๊กกิจกรรม/สลัด (กรอกครบแล้วไม่ส่ง)
- 20:30 ของวันที่ 7 ในแต่ละสัปดาห์แผน (นับจากวันเริ่ม) ส่งสรุปสัปดาห์แทน
- เช้าวันที่ 91 สรุป 90 วัน

ขั้นตอน:
1. manager.line.biz → สร้างบัญชี LINE Official Account (แพ็กเกจฟรี)
2. ในบัญชีนั้น → ตั้งค่า → Messaging API → เปิดใช้ → สร้าง/เลือก Provider
3. developers.line.biz → Provider → channel ของ OA
   - แท็บ Messaging API → สแกน QR เพิ่มเพื่อน OA ด้วย LINE ของตัวเอง
   - แท็บ Messaging API → Channel access token (long-lived) → Issue → คัดลอก
   - แท็บ Basic settings → **Your user ID** (ขึ้นต้นด้วย U) → คัดลอก
4. GitHub repo `ios-pwa-web` → Settings → Secrets and variables → Actions → New repository secret
   | ชื่อ | ค่า |
   |---|---|
   | `LINE_CHANNEL_ACCESS_TOKEN` | token จากข้อ 3 |
   | `LINE_USER_ID` | Your user ID |
   | `H90_FEED_KEY` | แอป → ⚙️ → เปิดสวิตช์ "ส่งข้อมูลบันทึกให้ LINE" → คัดลอกคีย์ |
   | `FIREBASE_PROJECT_ID` | projectId (แสดงในหน้าเดียวกัน) |
   | `FIREBASE_API_KEY` | กด "คัดลอก apiKey" ในแอป |
   ถ้าเริ่มแผนวันอื่น: แท็บ Variables → `H90_START` = `YYYY-MM-DD` (ไม่ตั้งจะใช้วันเริ่มจากแอป)
5. GitHub → Actions → **health90 LINE** → Run workflow → mode `test` → ควรได้ข้อความทดสอบใน LINE

ไม่ใส่ secret ข้อ 4 แถว 3–5 ก็ได้: ยังได้ข้อความเช้า/เย็น แต่สรุปสัปดาห์จะไม่มีตัวเลขจริง
ต้องการปิดชั่วคราว: Actions → health90 LINE → ⋯ → Disable workflow

ใช้ราว 2 ข้อความต่อวัน ดูโควตาคงเหลือได้ใน LINE OA Manager

## อ่านตัวเลขจากรูปนาฬิกา / ภาพหน้าจอ Health
- ใช้ Tesseract.js อ่านในเครื่อง ฟรี ไม่ส่งรูปไปที่อื่น (ครั้งแรกโหลดตัวอ่านราว 5–10 MB ต้องต่อเน็ต)
- ลองทั้งแบบพื้นขาว (ภาพหน้าจอ) และพื้นดำ (จอนาฬิกา) และหมุน 0/90/270 องศาให้เอง หยุดเมื่อเจอค่าพอ
- อ่าน: เวลาออกกำลัง (0:16:06 / 16:04.18 / Workouts 16 min / Exercise 15 min), Active & Total kcal, ชีพจรเฉลี่ย/สูงสุด, กม., เพซ, ก้าว, VO2 max แล้วให้ตรวจแก้ก่อนบันทึก
- ทดสอบกับรูปจริง 9 รูป (นาฬิกา 4 + ภาพหน้าจอ Health 5) อ่านถูก 23/24 ค่า ไม่มีค่าผิด ค่าที่พลาดคือ kcal บนจอสดที่รอยร้าวทับตัวเลข
- ถ่ายตรง ๆ ให้หน้าปัดเต็มกรอบ ไม่มีแสงสะท้อน จะอ่านได้แม่นขึ้น จอโค้งและมุมเอียงอ่านพลาดได้
- ถ้าอยากแม่นกว่านี้ ต่อยอดใช้ vision API แบบเสียเงินได้ (ต้องมี backend เก็บคีย์)

## Export PDF A3
- แท็บ 🖨️ A3 → สร้าง PDF A3 (4 หน้า แนวนอน) → 📤 แชร์ / บันทึกลงไฟล์
- ใช้ html2canvas + jsPDF จาก cdnjs (โหลดครั้งแรกต้องต่อเน็ต) ทำงานในไอคอนบนหน้าจอโฮมได้ ไม่ต้องใช้คำสั่งพิมพ์ของ iOS
- บนคอมกด "พิมพ์จากเบราว์เซอร์" แล้วเลือกกระดาษ A3 แนวนอน
