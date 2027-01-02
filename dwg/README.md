# DWG Viewer (PWA)

เปิดไฟล์ .dwg (R2000–R2018) และ .dxf บน iPhone และคอม ดูแบบ ซูม ปิดเปิดเลเยอร์ วัดระยะ วัดพื้นที่ และปักโน้ต

- ตัวอ่านหลัก: LibreDWG WebAssembly (`@mlightcad/libredwg-web`, GPL-3.0) โหลดจาก jsDelivr
- ตัวอ่านสำรอง: `@node-projects/acad-ts` (MIT)
- ซิงก์โน้ตและเส้นวัดผ่าน Firebase Firestore (ล็อกอิน Google) ไฟล์แบบขึ้น cloud เฉพาะเมื่อเปิดสวิตช์
- ข้อมูลในเครื่องเก็บใน IndexedDB ใช้ออฟไลน์ได้หลังเปิดครั้งแรก

ติดตั้งบน iPhone: เปิดลิงก์ใน Safari → แชร์ → เพิ่มไปยังหน้าจอโฮม

ใช้บน PC: ลูกกลิ้งซูม กดลูกกลิ้งค้างลากเพื่อเลื่อน ดับเบิลคลิกลูกกลิ้งดูทั้งแบบ ลากไฟล์มาวางได้ทุกหน้า Ctrl+O เปิดไฟล์ ติดตั้งจาก Edge เป็นแอปแล้วใช้ Open with กับไฟล์ .dwg / .dxf ได้ (file_handlers) ตัวเปิด DWG Viewer.exe เสิร์ฟแอปจาก localhost:47631 และส่งไฟล์มาเป็น `?open=/__open__/<token>`

แก้ไฟล์ใดก็ตาม ให้ bump `VERSION` ใน `sw.js`
