# FitPan ฟิตปั้น — วิธีขึ้น GitHub Pages + ตั้งค่า Firestore (ฟรี)

## ไฟล์ในโฟลเดอร์
- `index.html` แอปทั้งหมด (ไฟล์เดียว)
- `sw.js` ให้เปิดออฟไลน์ได้ (ตอนนี้เป็น `fitpan-v8` แก้ index.html เมื่อไหร่ ให้เปลี่ยนเป็น `fitpan-v9`, `v10` …)
- `manifest.json`, `icon-180.png`, `icon-192.png`, `icon-512.png`, `icon-maskable-192.png`, `icon-maskable-512.png` ไอคอนสำหรับติดตั้งแอป (ไฟล์ maskable คือแบบเว้นขอบ ให้ Android/Windows ตัดเป็นวงกลมได้ไม่แหว่ง)
- โฟลเดอร์ `splash/` (10 ภาพ) หน้าเปิดแอปบน iPhone ตอนเปิดจากไอคอน

> อัปเดต v1.1.2: ถ้าเคยขึ้น GitHub เวอร์ชันแรกแล้ว ให้อัปโหลดทับทุกไฟล์ รวมโฟลเดอร์ `splash/` ข้อมูลเดิมในเครื่องและบน cloud ยังอยู่ครบ

## 1. ขึ้น GitHub Pages
1. สร้าง repo ใหม่แบบ Public เช่น `fitpan`
2. อัปโหลดไฟล์ทั้ง 7 ไฟล์และโฟลเดอร์ `splash/` ไว้ที่ราก repo (ลากทั้งโฟลเดอร์ลงหน้า Upload files ได้เลย)
3. Settings → Pages → Source: Deploy from a branch → `main` / `(root)` → Save
4. รอ 1–2 นาที ลิงก์จะเป็น `https://<ชื่อ GitHub>.github.io/fitpan/`

ตอนนี้ใช้งานได้แล้วแบบเก็บในเครื่อง (ยังไม่ซิงก์)

## 2. Firebase (ทำครั้งเดียว)
1. console.firebase.google.com → Add project (จะใช้โปรเจกต์เดียวกับแอปอื่นก็ได้ เพราะข้อมูลแยกกันตาม path)
2. Add app `</>` (Web) → Register → คัดลอกก้อน `firebaseConfig`
   - ✅ ใช้ก้อนที่มี `apiKey`, `appId` (ไม่ใช่ความลับ ใส่ในเว็บได้)
   - ❌ ห้ามใช้ไฟล์ Service account (`private_key`)
3. Firestore Database → Create database → Database ID `(default)` → Location `asia-southeast1` → Production mode
4. Firestore → Rules → วางข้างล่าง (เปลี่ยนอีเมลเป็น Gmail ของคุณ) → **Publish** แล้วรอ 1 นาที

```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /{document=**} {
      allow read, write: if request.auth != null
        && request.auth.token.email == "YOUR_EMAIL@gmail.com";
    }
  }
}
```
   ถ้าโปรเจกต์นี้มี Rules ของแอปอื่นอยู่แล้วและล็อกอีเมลเดียวกัน ไม่ต้องแก้

5. Authentication → Sign-in method → เปิด **Google**
6. Authentication → Settings → Authorized domains → Add `<ชื่อ GitHub>.github.io`

## 3. วาง config ในแอป
เปิด `index.html` หาบรรทัด `const FIREBASE_CONFIG = {` (ช่วงบนของ `<script>`) แล้ววางค่าแทนที่ช่องว่าง:

```js
const FIREBASE_CONFIG = {
  apiKey: "AIza...",
  authDomain: "xxx.firebaseapp.com",
  projectId: "xxx",
  storageBucket: "xxx.appspot.com",
  messagingSenderId: "123",
  appId: "1:123:web:abc"
};
```
จากนั้นเปลี่ยน `fitpan-v8` ใน `sw.js` เป็น `fitpan-v9` แล้วอัปโหลดทั้งสองไฟล์ขึ้น GitHub อีกครั้ง

## 4. ใช้งานคอม + iPhone
1. คอม: เปิดลิงก์ (หน้าต่างปกติ ไม่ใช่ InPrivate) → ตั้งค่าครั้งแรก → กดไอคอนก้อนเมฆบนแถบบน → ล็อกอิน Google
2. iPhone: Safari เปิดลิงก์ → แชร์ → เพิ่มไปยังหน้าจอโฮม → เปิดจากไอคอน → หน้าแรกของการตั้งค่า กด "มีข้อมูลบน cloud แล้ว? ล็อกอิน Google" → ใช้ Gmail เดียวกัน
3. กดไอคอนก้อนเมฆ → "ดูรายการที่สำรองบน cloud แล้ว" ต้องเป็น 🟢 ครบ
4. แก้ index.html ครั้งต่อไป: bump เวอร์ชันใน sw.js ทุกครั้ง แอปจะขึ้นแถบ "มี FitPan เวอร์ชันใหม่ · โหลดใหม่" ให้เอง (ถ้าไม่ขึ้น iPhone ปิดเปิดไอคอน 2 รอบ คอมกด Ctrl+F5)

## ถ่ายรูปอาหาร และค้นของแพ็กเกจ (v1.2)
- ไม่ต้องตั้งค่าอะไรเพิ่ม ไม่มีคีย์ ไม่มีบัญชี ใช้ได้เมื่อเปิดจากลิงก์ GitHub Pages (หน้าลองเล่นใน Claude ใช้ไม่ได้)
- ตัวอ่านรูป: [transformers.js](https://github.com/huggingface/transformers.js) (Apache-2.0) + โมเดล `Xenova/clip-vit-base-patch32` (MIT) รันในเบราว์เซอร์
- ครั้งแรกโหลดราว 150 MB แล้วเก็บไว้ในเครื่อง รูปไม่ถูกส่งไปไหน ไม่ขึ้น Firestore
- แอปเทียบรูปกับรายการอาหารในแอป แล้วเติมชื่อ แคลอรี่ สารอาหาร ให้ตรวจก่อนกดบันทึกเอง ไม่บันทึกอัตโนมัติ
- เพิ่มเมนูให้รูปรู้จักได้ ด้วยการเพิ่มแถวใน `FOODS` (และคำอธิบายภาษาอังกฤษใน `VIS_HINT` ถ้าชื่อไม่ชัด)
- ของแพ็กเกจ / 7-11: ค้นจาก [Open Food Facts](https://world.openfoodfacts.org) (ข้อมูล ODbL) ด้วยชื่อหรือเลขบาร์โค้ด จำกัด 10 ครั้งต่อนาที แอปเว้น 6.5 วินาทีต่อการค้น
- ป้ายที่มาในรายการ: "USDA แล็บ" = ค่าจาก USDA FoodData Central, "ค่าประมาณ" = ค่าประมาณจานทั่วไป, "ฉลาก" = จาก Open Food Facts

## นำเข้าเมนูจากร้าน (v1.3)
- ใช้คู่กับ extension `fitpan-menu-collector` (อยู่ใน fitpan-menu-collector.zip วิธีติดตั้งอยู่ใน README.md ในนั้น)
- FitPan › ตั้งค่า › นำเข้ารายการอาหารจากร้าน › เลือกไฟล์ JSON หรือ CSV › ติ๊กเลือก › กดเพิ่ม
- รายการจะขึ้นในหัวข้อ "เมนูจากร้าน" ตอนบันทึกอาหาร พร้อมป้าย "ร้านประกาศ" และชื่อร้าน ค้นด้วยชื่อร้านได้ (เช่นพิมพ์ kfc)
- เก็บในโปรไฟล์ จึงซิงก์ข้ามเครื่องผ่าน Firestore ได้ (สูงสุด 600 รายการ)

## เครื่องดื่มร้าน (v1.4)
- Café Amazon 9 เมนู, อินทนิล 8 เมนู, KOI Thé 8 เมนู รวม 25 รายการ ร้านไม่ได้ประกาศแคลอรี่ จึงคำนวณจากสูตรทั่วไป ป้าย "ค่าประมาณจากสูตร"
- ค่าวัตถุดิบต่อหน่วยอยู่ใน `ING` (อ้างอิงค่า USDA FoodData Central) สูตรอยู่ใน `CAFE` และ `DRINKS` แก้ปริมาณได้
- ระดับหวาน 0/25/50/75/100% ปรับเฉพาะน้ำเชื่อม (`sg` = กรัมน้ำตาลที่ 100%) นม นมข้น ครีมเทียม ท็อปปิ้งยังนับ
- ขนาดแก้ว: Amazon/อินทนิล 16 oz กับ 22 oz (×1.35), KOI M กับ L (×1.3) ท็อปปิ้งไม่ขยายตามแก้ว

## ติดตั้งเป็นแอป PWA (v1.5)
ต้องเปิดจากลิงก์ GitHub Pages (https) เท่านั้น เปิดจากไฟล์ในเครื่อง C:\ จะติดตั้งไม่ได้
- **คอม Edge:** เปิดลิงก์ → ปุ่ม "ติดตั้ง" บนแบนเนอร์หน้าแรก หรือ … → แอป → ติดตั้ง FitPan → จะได้ไอคอนใน Start menu / ทาสก์บาร์
- **คอม Chrome:** ไอคอนติดตั้งท้ายช่องที่อยู่ หรือ ⋮ → บันทึกและแชร์ → ติดตั้งหน้าเว็บนี้เป็นแอป
- **iPhone:** ต้องเป็น Safari → แชร์ → เพิ่มไปยังหน้าจอโฮม → เพิ่ม (Chrome บน iPhone iOS 16.4 ขึ้นไปก็ทำได้จากเมนูแชร์เหมือนกัน)
- **Android:** Chrome → ⋮ → ติดตั้งแอป
- ในแอปมีแถว "ติดตั้งแอปบนเครื่องนี้" ในตั้งค่า แสดงขั้นตอนตามเครื่องที่ใช้
- กดค้างไอคอน (Android/Windows) จะมีทางลัด: บันทึกอาหาร · ชั่งน้ำหนัก · ดื่มน้ำ
- เปิดออฟไลน์ได้: หน้าแอป ไอคอน ฟอนต์ Firebase SDK เก็บไว้ในเครื่อง ถ้าเน็ตช้าเกิน 4 วินาทีจะเปิดจากที่เก็บไว้ก่อน
- ข้อมูลของแอปที่ติดตั้งกับหน้าเว็บอยู่คนละที่บน iPhone (Safari กับไอคอนหน้าโฮมแยกกัน) ให้ล็อกอินซิงก์ในไอคอนหน้าโฮมด้วย

## โครงสร้างข้อมูลบน Firestore
- `users/{uid}/meta/profile` โปรไฟล์ เป้าหมาย เหรียญที่ใช้ไป ของที่ซื้อ ตัวละครที่ใส่
- `users/{uid}/days/{YYYY-MM-DD}` อาหาร ออกกำลังกาย น้ำ น้ำหนัก เควสต์ที่รับแล้ว ของวันนั้น
- เหรียญไม่ได้เก็บเป็นตัวเลข แต่คำนวณจากเควสต์/รางวัลที่รับ ลบด้วยของที่ซื้อ จึงไม่เพี้ยนเวลาใช้สองเครื่อง

## แก้ปัญหา (กด ☁️ จะเห็น error จริงพร้อมคำแนะนำ)
| อาการ | แก้ |
|---|---|
| `permission-denied` | อีเมลใน Rules ไม่ตรง หรือยังไม่ Publish |
| `auth/unauthorized-domain` | เพิ่ม `<ชื่อ>.github.io` ใน Authorized domains |
| `not-found` / `failed-precondition` | ยังไม่สร้าง Firestore หรือ Database ID ไม่ใช่ `(default)` |
| `timeout` | เน็ตช้า กด "ส่งข้อมูลทั้งหมดขึ้น cloud" อีกครั้ง |
| iPhone ยังเป็นโค้ดเก่า | bump `fitpan-vN` ใน sw.js แล้วปิดเปิดไอคอน 2 รอบ |
