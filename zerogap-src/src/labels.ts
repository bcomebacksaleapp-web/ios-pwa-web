// Bilingual labels for every enum. [Thai, English]
import type { Category, Channel, CPStatus, ErrorCategory, ErrorOrigin, ErrorStage, Lang, Priority, Risk, VersionReason, VStatus } from './types';
import type { RelayStatus } from './logic/status';

export type Pair = [string, string];

export const CATEGORY_L: Record<Category, Pair> = {
  civil: ['งานโยธา', 'Civil Work'],
  structural: ['งานโครงสร้าง', 'Structural Work'],
  architectural: ['งานสถาปัตย์', 'Architectural Work'],
  mechanical: ['งานเครื่องกล', 'Mechanical Work'],
  electrical: ['งานไฟฟ้า', 'Electrical Work'],
  plumbing: ['งานประปา/สุขาภิบาล', 'Plumbing Work'],
  renovation: ['งานปรับปรุง', 'Renovation Work'],
  maintenance: ['งานซ่อมบำรุง', 'Maintenance Work'],
  demolition: ['งานรื้อถอน', 'Demolition Work'],
  temporary: ['งานชั่วคราว', 'Temporary Work'],
  equipment_rental: ['เช่าเครื่องจักร', 'Equipment Rental'],
  material_procurement: ['สั่งซื้อวัสดุ', 'Material Procurement'],
  transportation: ['ขนส่ง', 'Transportation'],
  safety: ['ความปลอดภัย', 'Safety'],
  cost_control: ['ควบคุมต้นทุน', 'Cost Control'],
  documentation: ['เอกสาร', 'Documentation'],
  handover: ['ส่งมอบงาน', 'Handover'],
};

export const CHANNEL_L: Record<Channel, Pair> = {
  line: ['LINE', 'LINE'],
  email: ['อีเมล', 'Email'],
  meeting: ['ที่ประชุม', 'Meeting'],
  site: ['สั่งหน้างาน', 'Site Instruction'],
  phone: ['โทรศัพท์', 'Phone'],
  drawing: ['Markup บนแบบ', 'Drawing Markup'],
  photo: ['รูป / Screenshot', 'Photo / Screenshot'],
  verbal: ['สั่งด้วยวาจา', 'Verbal'],
  other: ['อื่น ๆ', 'Other'],
};

export const RISK_L: Record<Risk, Pair> = {
  low: ['ต่ำ', 'Low'],
  medium: ['กลาง', 'Medium'],
  high: ['สูง', 'High'],
  critical: ['วิกฤต', 'Critical'],
};

export const PRIORITY_L: Record<Priority, Pair> = {
  low: ['ต่ำ', 'Low'],
  normal: ['ปกติ', 'Normal'],
  high: ['สูง', 'High'],
  urgent: ['ด่วน', 'Urgent'],
};

export const VSTATUS_L: Record<VStatus | 'stale' | 'none', Pair> = {
  matched: ['สื่อสารตรงกัน', 'Matched'],
  mismatch: ['สื่อสารคลาดเคลื่อน', 'Mismatch'],
  partial: ['ยืนยันบางส่วน', 'Partially Confirmed'],
  pending: ['ยังไม่ได้รับการยืนยัน', 'Pending'],
  stale: ['ต้องยืนยันฉบับใหม่', 'Re-confirm new version'],
  none: ['ยังไม่มี', 'None'],
};

export const EXEC_L: Record<VStatus, Pair> = {
  matched: ['ตรงตามคำสั่ง', 'Matched'],
  mismatch: ['ไม่ตรงคำสั่ง', 'Mismatch'],
  partial: ['ทำเสร็จบางส่วน', 'Partially Completed'],
  pending: ['รอตรวจ', 'Pending'],
};

export const CP_L: Record<CPStatus, Pair> = {
  pending: ['รอตรวจ', 'Pending'],
  matched: ['ตรงกัน', 'Matched'],
  mismatch: ['คลาดเคลื่อน', 'Mismatch'],
  na: ['ไม่เกี่ยวข้อง', 'Not Applicable'],
};

export const REASON_L: Record<VersionReason, Pair> = {
  initial: ['ยืนยันครั้งแรก', 'Initial confirmation'],
  client_change: ['ลูกค้าเปลี่ยนคำสั่ง', 'Client change'],
  clarification: ['ได้คำตอบเพิ่มเติม', 'Clarification'],
  correction: ['แก้ไขความเข้าใจผิด', 'Correction'],
};

export const LANG_L: Record<Lang, Pair> = { th: ['ไทย', 'Thai'], en: ['อังกฤษ', 'English'], ja: ['ญี่ปุ่น', 'Japanese'] };

export const ROLE_L: Record<string, Pair> = {
  client: ['ลูกค้า', 'Client'],
  factory_owner: ['เจ้าของโรงงาน', 'Factory Owner'],
  japanese_manager: ['ผู้จัดการญี่ปุ่น', 'Japanese Manager'],
  pm: ['Project Manager', 'Project Manager'],
  project_engineer: ['Project Engineer', 'Project Engineer'],
  site_engineer: ['Site Engineer', 'Site Engineer'],
  safety: ['เจ้าหน้าที่ความปลอดภัย', 'Safety Officer'],
  foreman: ['โฟร์แมน', 'Foreman'],
  subcontractor: ['ผู้รับเหมาช่วง', 'Subcontractor'],
  supplier: ['Supplier', 'Supplier'],
  rental: ['บริษัทเช่าเครื่องจักร', 'Equipment Rental'],
  technician: ['ช่าง', 'Technician'],
  worker: ['คนงาน', 'Worker'],
  inspector: ['ผู้ตรวจ', 'Inspector'],
  other: ['อื่น ๆ', 'Other'],
};

export const ERRCAT_L: Record<ErrorCategory, Pair> = {
  listening: ['ฟังผิด', 'Listening Error'],
  interpretation: ['ตีความผิด', 'Interpretation Error'],
  memory: ['จำผิด/ลืม', 'Memory Error'],
  missing_info: ['ข้อมูลตกหล่น', 'Missing Information'],
  incorrect_readback: ['ทวนคำสั่งผิด', 'Incorrect Read Back'],
  incorrect_translation: ['แปลผิด', 'Incorrect Translation'],
  incorrect_relay: ['ส่งต่อคำสั่งผิด', 'Incorrect Instruction Relay'],
  supplier_miscomm: ['สื่อสารกับ Supplier คลาดเคลื่อน', 'Supplier Miscommunication'],
  subcontractor_miscomm: ['สื่อสารกับผู้รับเหมาคลาดเคลื่อน', 'Subcontractor Miscommunication'],
  wrong_material: ['วัสดุผิด', 'Wrong Material'],
  wrong_spec: ['Spec ผิด', 'Wrong Specification'],
  wrong_quantity: ['จำนวนผิด', 'Wrong Quantity'],
  wrong_dimension: ['ขนาดผิด', 'Wrong Dimension'],
  wrong_location: ['ตำแหน่งผิด', 'Wrong Location'],
  wrong_drawing_rev: ['ใช้แบบผิด Revision', 'Wrong Drawing Revision'],
  wrong_schedule: ['กำหนดเวลาผิด', 'Wrong Schedule'],
  incorrect_execution: ['ทำงานผิด', 'Incorrect Execution'],
  incomplete_inspection: ['ตรวจไม่ครบ', 'Incomplete Inspection'],
  unapproved_scope_change: ['เปลี่ยนขอบเขตโดยไม่อนุมัติ', 'Unapproved Scope Change'],
  third_party: ['บุคคลภายนอก', 'Third-party Error'],
  unknown: ['ยังไม่ทราบสาเหตุ', 'Unknown Cause'],
};

export const STAGE_L: Record<ErrorStage, Pair> = {
  incoming: ['รับคำสั่ง', 'Incoming'],
  outgoing: ['ส่งต่อคำสั่ง', 'Outgoing'],
  pre_execution: ['ก่อนเริ่มงาน', 'Pre-execution'],
  execution: ['ระหว่างทำงาน', 'Execution'],
  inspection: ['ตรวจงาน', 'Inspection'],
  handover: ['ส่งมอบ', 'Handover'],
};

export const ORIGIN_L: Record<ErrorOrigin, Pair> = {
  engineer_process: ['กระบวนการของวิศวกร', 'Engineer process'],
  client_change: ['ลูกค้าเปลี่ยนคำสั่ง (ไม่ใช่ความผิดพลาดของวิศวกร)', 'Client change (not an engineer error)'],
  third_party: ['บุคคลภายนอก', 'Third party'],
  unknown: ['ยังไม่ทราบ (รอหลักฐาน)', 'Unknown (awaiting evidence)'],
};

export const TIMING_L: Record<'before' | 'during' | 'after', Pair> = {
  before: ['ก่อนดำเนินงาน', 'Before execution'],
  during: ['ระหว่างดำเนินงาน', 'During execution'],
  after: ['หลังดำเนินงาน', 'After execution'],
};

export const DEFAULT_POINTS: Pair[] = [
  ['ขอบเขตงาน', 'Scope of Work'], ['วัสดุ', 'Material'], ['Specification', 'Specification'], ['จำนวน', 'Quantity'],
  ['หน่วย', 'Unit'], ['ขนาด', 'Dimension'], ['ตำแหน่ง', 'Location'], ['เลขที่แบบ', 'Drawing Number'],
  ['Revision แบบ', 'Drawing Revision'], ['วิธีทำงาน', 'Work Method'], ['วันเริ่ม', 'Start Date'],
  ['วันเสร็จ', 'Completion Date'], ['เวลาทำงาน', 'Working Time'], ['ข้อกำหนดความปลอดภัย', 'Safety Requirement'],
  ['ข้อจำกัดการผลิต', 'Production Restriction'], ['เกณฑ์การยอมรับ', 'Acceptance Criteria'],
  ['วงเงิน', 'Cost Limit'], ['งานที่ไม่รวม', 'Excluded Work'],
];

export const statusTone = (s: string): 'green' | 'red' | 'amber' | 'gray' | 'blue' =>
  s === 'matched' ? 'green' : s === 'mismatch' ? 'red' : s === 'partial' || s === 'stale' || s === 'pending' ? 'amber' : s === 'na' ? 'blue' : 'gray';

export type AnyStatus = VStatus | RelayStatus | CPStatus | 'none';
