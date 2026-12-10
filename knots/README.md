# ปมที่ผูกตัวเอง (PWA + Firestore sync)

## 1. ขึ้น GitHub Pages
1. สร้าง repo ใหม่ (เช่น `knots`) อัปโหลดไฟล์ทั้งหมดในโฟลเดอร์นี้ไว้ที่ root
2. Settings → Pages → Deploy from a branch → `main` / `(root)` → Save
3. เปิด `https://bcomebacksaleapp-web.github.io/ios-pwa-web/knots/ (ชั่วคราว)`

## 2. ตั้งค่า Firebase (ฟรี / Spark)
1. Firebase Console → สร้างโปรเจกต์ → Add app `</>` (Web) → Register
2. Project settings → General → Your apps → SDK setup → **Config** → คัดลอกทั้งก้อน
   - ✅ ต้องมี apiKey / authDomain / projectId / appId
   - ❌ ห้ามใช้ไฟล์ service account (`private_key`) — ถ้าหลุด ให้ลบ key ใน Google Cloud → IAM → Service Accounts → Keys
3. Firestore → Create database → ID `(default)` → Location `asia-southeast1` → Production mode
4. Firestore → Rules → วางแล้ว **Publish** (รอ ~1 นาที):
```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /users/{uid}/habits/{id} {
      allow read, write: if request.auth != null
        && request.auth.uid == uid
        && request.auth.token.email == "OWNER@gmail.com";
    }
  }
}
```
5. Authentication → Sign-in method → เปิด **Google**
6. Authentication → Settings → Authorized domains → เพิ่ม `<username>.github.io`

## 3. เชื่อมแอป
- เปิดแอป → กดปุ่ม `ซิงก์: ปิด` มุมขวาบน → "ตั้งค่า Firebase config" → วาง config → บันทึก → เข้าสู่ระบบด้วย Google
- ทำซ้ำบนทุกเครื่อง (PC + iPhone) **ด้วย Gmail เดียวกัน**
- หรือแก้ `const FIREBASE_CONFIG=null;` ใน index.html เป็น config ของคุณ จะได้ไม่ต้องวางทุกเครื่อง (config ไม่ใช่ความลับ ความปลอดภัยอยู่ที่ Rules)

## 4. ติดตั้งลงมือถือ
- iPhone (Safari): Share → Add to Home Screen (ใช้ไอคอนเป็นหลัก — Safari ล้างข้อมูลเว็บที่ไม่เปิด ~7 วัน)
- Android (Chrome): ⋮ → Install app

## การซิงก์ทำงานอย่างไร
- ข้อมูลอยู่ในเครื่อง (ใช้ออฟไลน์ได้) + สำเนาบน `users/{uid}/habits/{id}`
- แต่ละนิสัยมี `updatedAt` — ฝั่งที่แก้ล่าสุดชนะ
- ลบนิสัย = เขียน `deleted:true` ไว้บน cloud เพื่อให้เครื่องอื่นลบตาม
- ปุ่มในหน้าต่างซิงก์: ส่งทั้งหมดขึ้น cloud / ดูรายการบน cloud เทียบกับเครื่องนี้ + ส่งเฉพาะที่ขาด

## Troubleshooting
| อาการ | แก้ |
|---|---|
| `permission-denied` | อีเมลใน Rules ไม่ตรง / ยังไม่ Publish |
| `auth/unauthorized-domain` | เพิ่ม `<username>.github.io` ใน Authorized domains |
| `timeout` / `not-found` | ยังไม่สร้าง Firestore `(default)` หรือเน็ตช้า |
| ล็อกอินบนไอคอน iPhone ไม่ขึ้น | เปิดใน Safari ล็อกอินครั้งแรก แล้วลองที่ไอคอนอีกครั้ง |
| มือถือยังเป็นโค้ดเก่า | bump `CACHE='knots-v2'` ใน sw.js → v3 แล้วปิดเปิดไอคอน 2 รอบ |
