import { useCallback, useState } from "react";

/** ภาษาที่หน้าสาธารณะของระบบร้องเรียนภายในรองรับ */
export type GLang = "th" | "en";

export const GRV_LANG_STORAGE_KEY = "grv_lang";

/** ระยะเวลาเก็บรักษาข้อมูล (รอฝ่ายกฎหมายยืนยันจำนวนปี) */
const RETENTION = {
  th: "ตามระยะเวลาที่กฎหมายและนโยบายบริษัทกำหนด",
  en: "for the period required by law and company policy",
} as const;

const th = {
  // ทั่วไป
  "app.title": "ช่องทางร้องเรียนภายใน",
  "app.subtitle": "ส่งเรื่องถึงผู้บริหารโดยตรง",
  "lang.toggle": "English",
  "lang.toggleAria": "เปลี่ยนภาษา",
  "lang.select": "กรุณาเลือกภาษา / Please select language",
  "common.back": "ย้อนกลับ",
  "common.next": "ถัดไป",
  "common.loading": "กำลังโหลด...",
  "common.copy": "คัดลอก",
  "common.copied": "คัดลอกแล้ว",
  "common.copyFailed": "คัดลอกไม่สำเร็จ กรุณาจดไว้ด้วยตนเอง",
  "common.retry": "ลองอีกครั้ง",

  // QR ไม่ถูกต้อง
  "invalidQr.title": "ไม่พบช่องทางนี้",
  "invalidQr.body": "QR Code หรือลิงก์นี้ไม่ถูกต้องหรือถูกปิดใช้งานแล้ว กรุณาสแกน QR Code ล่าสุดที่บริษัทประกาศ หรือสอบถามฝ่ายบุคคล",

  // ความยินยอม
  "consent.title": "🔒 ก่อนส่งเรื่องร้องเรียน โปรดอ่านและยอมรับเงื่อนไข",
  "consent.aboutHeading": "ช่องทางนี้มีไว้เพื่ออะไร",
  "consent.about":
    "ผู้บริหารเปิดช่องทางนี้ให้พนักงาน {company} และบริษัทในเครือ ส่งเรื่องร้องเรียน ข้อเสนอแนะ หรือแจ้งเบาะแสการกระทำที่ไม่ถูกต้องได้โดยตรง เรื่องของท่านจะส่งถึงผู้บริหารหรือผู้รับเรื่องที่ได้รับมอบหมายเท่านั้น",
  "consent.companyFallback": "[ชื่อบริษัท]",
  "consent.protectHeading": "บริษัทจะคุ้มครองท่านอย่างไร",
  "consent.protect1": "ข้อมูลและตัวตนของท่านจะถูกเก็บเป็นความลับ และเปิดเผยเฉพาะผู้รับเรื่องที่ได้รับมอบหมาย",
  "consent.protect2": "ท่านเลือกส่งแบบไม่เปิดเผยตัวตนได้ ถ้าเลือกแบบนี้ ระบบจะไม่เก็บชื่อหรือข้อมูลที่ระบุตัวท่าน",
  "consent.protect3": "บริษัทห้ามกลั่นแกล้ง ลงโทษ หรือปฏิบัติอย่างไม่เป็นธรรมต่อผู้ร้องเรียนที่สุจริต",
  "consent.protect4": `ข้อมูลจะใช้เพื่อพิจารณาและแก้ไขเรื่องร้องเรียนเท่านั้น และเก็บรักษาตามพระราชบัญญัติคุ้มครองข้อมูลส่วนบุคคล พ.ศ. 2562 ${RETENTION.th} นับจากวันปิดเรื่อง`,
  "consent.ackHeading": "สิ่งที่ท่านต้องรับทราบและยอมรับ",
  "consent.ack1.title": "1. ส่งเรื่องโดยสุจริต",
  "consent.ack1.body":
    "ข้าพเจ้ายืนยันว่าข้อมูลที่แจ้งเป็นความจริงตามที่ข้าพเจ้ารู้เห็นหรือเชื่อโดยสุจริต ไม่ได้บิดเบือน ไม่ได้แต่งเติม และไม่ได้มีเจตนากลั่นแกล้งผู้ใด",
  "consent.ack2.title": "2. รับผิดชอบต่อข้อมูลที่แจ้ง",
  "consent.ack2.body":
    "ข้าพเจ้ารับทราบว่า หากจงใจแจ้งข้อมูลอันเป็นเท็จ หรือร้องเรียนเพื่อให้ผู้อื่นเสียหาย ข้าพเจ้าอาจต้องรับผิดชอบตามระเบียบของบริษัทและตามกฎหมาย",
  "consent.ack3.title": "3. รักษาความลับร่วมกัน",
  "consent.ack3.body":
    "ข้าพเจ้าจะไม่เปิดเผยหรือเผยแพร่รายละเอียดของเรื่องนี้ต่อบุคคลอื่นหรือสื่อสาธารณะระหว่างที่อยู่ในขั้นตอนการพิจารณา เพื่อคุ้มครองทั้งผู้ร้องเรียนและผู้ที่เกี่ยวข้อง",
  "consent.ack4.title": "4. ยินยอมให้ใช้ข้อมูล",
  "consent.ack4.body":
    "ข้าพเจ้ายินยอมให้บริษัทเก็บและใช้ข้อมูลในเรื่องร้องเรียนนี้ รวมถึงข้อมูลอ่อนไหว (ถ้ามี) เช่น ข้อมูลสุขภาพ หรือเหตุการณ์การล่วงละเมิด เพื่อตรวจสอบและดำเนินการแก้ไขเรื่องร้องเรียนนี้เท่านั้น",
  "consent.decline": "ไม่ยอมรับ",
  "consent.accept": "ยอมรับและดำเนินการต่อ",
  "consent.declinedTitle": "ขอบคุณที่สละเวลาอ่าน",
  "consent.declinedBody":
    "ท่านยังไม่ได้ยอมรับเงื่อนไข จึงยังไม่สามารถส่งเรื่องผ่านช่องทางนี้ได้ หากเปลี่ยนใจ สามารถกลับไปอ่านเงื่อนไขอีกครั้งได้ทุกเมื่อ หรือติดต่อผู้บังคับบัญชา/ฝ่ายบุคคลผ่านช่องทางปกติ",
  "consent.reviewAgain": "กลับไปอ่านเงื่อนไขอีกครั้ง",

  // เลือกโหมด
  "mode.title": "ท่านต้องการส่งเรื่องแบบใด",
  "mode.anonymous": "ไม่เปิดเผยตัวตน",
  "mode.anonymousDesc": "ระบบจะไม่เก็บข้อมูลใดๆ ที่ระบุตัวท่านได้",
  "mode.identified": "เปิดเผยตัวตน",
  "mode.identifiedDesc": "ผู้รับเรื่องจะเห็นข้อมูลที่ท่านกรอก โดยระบุว่าเป็นข้อมูลที่แจ้งเอง (ยังไม่ได้ยืนยัน)",

  // แบบฟอร์ม
  "form.title": "รายละเอียดเรื่องร้องเรียน",
  "form.modeAnonymous": "ส่งแบบไม่เปิดเผยตัวตน",
  "form.modeIdentified": "ส่งแบบเปิดเผยตัวตน",
  "form.changeMode": "เปลี่ยน",
  "form.channel": "ส่งถึง",
  "form.channelPlaceholder": "เลือกผู้รับเรื่อง",
  "form.noChannels": "ยังไม่เปิดรับเรื่อง",
  "form.subject": "หัวข้อเรื่อง",
  "form.subjectPlaceholder": "สรุปเรื่องสั้นๆ",
  "form.body": "รายละเอียด",
  "form.bodyPlaceholder": "เล่าเหตุการณ์ เช่น เกิดอะไรขึ้น ที่ไหน เมื่อไร ใครเกี่ยวข้อง",
  "form.accused": "บุคคลที่ถูกร้องเรียน (ถ้ามี)",
  "form.accusedPlaceholder": "ชื่อ ตำแหน่ง หรือหน่วยงาน",
  "form.optional": "ไม่บังคับ",
  "form.required": "จำเป็น",
  "form.identityHeading": "ข้อมูลผู้ร้องเรียน",
  "form.identityNote": "ข้อมูลนี้ผู้รับเรื่องจะเห็น และจะถูกระบุว่าเป็นข้อมูลที่แจ้งเอง (ยังไม่ได้ยืนยัน)",
  "form.name": "ชื่อ-นามสกุล",
  "form.employeeCode": "รหัสพนักงาน",
  "form.department": "แผนก/หน่วยงาน",
  "form.phone": "เบอร์โทรศัพท์",
  "form.privacyTip": "เพื่อความเป็นส่วนตัว แนะนำให้ใช้อินเทอร์เน็ตมือถือส่วนตัว",
  "form.submit": "ส่งเรื่อง",
  "form.submitting": "กำลังส่ง...",
  "form.err.channel": "กรุณาเลือกผู้รับเรื่อง",
  "form.err.subject": "หัวข้อต้องมี 3-200 ตัวอักษร",
  "form.err.body": "รายละเอียดต้องมี 10-10,000 ตัวอักษร",
  "form.err.accused": "ข้อมูลบุคคลที่ถูกร้องเรียนต้องไม่เกิน 500 ตัวอักษร",
  "form.err.name": "กรุณากรอกชื่อ 2-200 ตัวอักษร",
  "form.err.captcha": "กรุณายืนยันว่าท่านไม่ใช่บอท",

  // สำเร็จ
  "success.title": "ส่งเรื่องเรียบร้อยแล้ว",
  "success.body": "เรื่องของท่านถูกส่งถึงผู้รับเรื่องแล้ว ใช้เลขที่เรื่องและรหัสติดตามด้านล่างเพื่อติดตามสถานะและตอบกลับ",
  "success.refNo": "เลขที่เรื่อง",
  "success.trackingCode": "รหัสติดตาม",
  "success.warningTitle": "สำคัญมาก: กรุณาแคปหน้าจอหรือจดเก็บไว้ทันที",
  "success.warning":
    "ระบบไม่สามารถกู้คืนหรือส่งรหัสติดตามให้ใหม่ได้ หากทำหายจะไม่สามารถติดตามเรื่องนี้ได้อีก",
  "success.warningAnon": "เนื่องจากท่านส่งแบบไม่เปิดเผยตัวตน จึงไม่มีทางใดที่บริษัทจะติดต่อหรือยืนยันตัวท่านเพื่อส่งรหัสให้ใหม่",
  "success.track": "ไปหน้าติดตามเรื่อง",
  "success.newReport": "ส่งเรื่องใหม่",
  "success.saveImage": "บันทึกรหัสเป็นรูปภาพ",
  "success.saveImageSaving": "กำลังสร้างรูปภาพ...",
  "success.saveImageDone": "บันทึกรูปภาพแล้ว",
  "success.saveImageFailed": "บันทึกรูปภาพไม่สำเร็จ กรุณาแคปหน้าจอแทน",
  "success.saveImageHint": "เก็บรูปไว้ในเครื่องของท่านเท่านั้น ใครเห็นรูปนี้จะเปิดอ่านเรื่องได้",
  "success.imageHold": "กดค้างที่รูปเพื่อบันทึกลงเครื่อง หรือกดปุ่มด้านล่าง",
  "success.inAppHint": "แอปนี้บันทึกไฟล์โดยตรงไม่ได้ กรุณากดค้างที่รูปภาพแล้วเลือก \"บันทึกรูปภาพ\" หรือแคปหน้าจอ",
  "image.title": "รหัสติดตามเรื่องร้องเรียนภายใน",
  "image.trackAt": "สแกนเพื่อติดตามเรื่อง",
  "image.secret": "เก็บเป็นความลับ ห้ามส่งให้ผู้อื่นหรือส่งเข้ากลุ่ม",

  // ติดตาม
  "track.title": "ติดตามเรื่องร้องเรียน",
  "track.subtitle": "กรอกเลขที่เรื่องและรหัสติดตามที่ได้รับตอนส่งเรื่อง",
  "track.refNo": "เลขที่เรื่อง",
  "track.code": "รหัสติดตาม",
  "track.submit": "ดูสถานะ",
  "track.searching": "กำลังค้นหา...",
  "track.err.fields": "กรุณากรอกเลขที่เรื่องและรหัสติดตาม",
  "track.status": "สถานะ",
  "track.submittedOn": "วันที่ส่ง",
  "track.updatedOn": "อัปเดตล่าสุด",
  "track.channel": "ส่งถึง",
  "track.subject": "หัวข้อ",
  "track.original": "รายละเอียดที่แจ้ง",
  "track.thread": "การสนทนา",
  "track.noMessages": "ยังไม่มีข้อความ",
  "track.you": "ท่าน",
  "track.recipient": "ผู้รับเรื่อง",
  "track.reply": "ตอบกลับ / ส่งข้อมูลเพิ่มเติม",
  "track.replyPlaceholder": "พิมพ์ข้อความ",
  "track.send": "ส่งข้อความ",
  "track.sending": "กำลังส่ง...",
  "track.replySent": "ส่งข้อความแล้ว",
  "track.err.reply": "ข้อความต้องมี 1-5,000 ตัวอักษร",
  "track.closedNote": "เรื่องนี้ปิดแล้ว ไม่สามารถตอบกลับได้",
  "track.another": "ค้นหาเรื่องอื่น",
  "track.newReportHint": "การแสดงผลนี้จะหายไปเมื่อปิดหน้า ระบบไม่บันทึกรหัสติดตามไว้ในเครื่อง",

  // สถานะ
  "status.submitted": "ส่งแล้ว",
  "status.acknowledged": "รับเรื่องแล้ว",
  "status.investigating": "กำลังตรวจสอบ",
  "status.resolved": "แก้ไขแล้ว",
  "status.closed": "ปิดเรื่อง",
  "status.rejected": "ไม่รับพิจารณา",
  "status.unknown": "ไม่ทราบสถานะ",

  // ข้อผิดพลาด
  "error.invalid_qr": "QR Code หรือลิงก์นี้ไม่ถูกต้องหรือถูกปิดใช้งานแล้ว",
  "error.invalid_channel": "ผู้รับเรื่องที่เลือกไม่ถูกต้อง กรุณาเลือกใหม่",
  "error.invalid_input": "ข้อมูลไม่ครบหรือไม่ถูกต้อง กรุณาตรวจสอบอีกครั้ง",
  "error.name_required": "กรุณากรอกชื่อ (ส่งแบบเปิดเผยตัวตน)",
  "error.consent_required": "กรุณายอมรับเงื่อนไขก่อนส่งเรื่อง",
  "error.captcha_failed": "ยืนยันตัวตนว่าไม่ใช่บอทไม่สำเร็จ กรุณาลองอีกครั้ง",
  "error.no_recipient": "ช่องทางนี้ยังไม่มีผู้รับเรื่อง กรุณาเลือกผู้รับเรื่องอื่น หรือลองใหม่ภายหลัง",
  "error.rate_limited": "มีการใช้งานถี่เกินไป กรุณารอสักครู่แล้วลองใหม่",
  "error.server_error": "ระบบขัดข้องชั่วคราว กรุณาลองใหม่อีกครั้ง",
  "error.not_found": "ไม่พบเรื่อง กรุณาตรวจสอบเลขที่เรื่องและรหัสติดตาม",
  "error.closed": "เรื่องนี้ปิดแล้ว ไม่สามารถตอบกลับได้",
  "error.bad_request": "คำขอไม่ถูกต้อง กรุณาลองใหม่",
  "error.network": "เชื่อมต่อไม่ได้ กรุณาตรวจสอบอินเทอร์เน็ตแล้วลองใหม่",
  "error.unknown": "เกิดข้อผิดพลาด กรุณาลองใหม่อีกครั้ง",
} as const;

export type GKey = keyof typeof th;

const en: Record<GKey, string> = {
  "app.title": "Internal Grievance Channel",
  "app.subtitle": "Report directly to management",
  "lang.toggle": "ไทย",
  "lang.toggleAria": "Change language",
  "lang.select": "กรุณาเลือกภาษา / Please select language",
  "common.back": "Back",
  "common.next": "Next",
  "common.loading": "Loading...",
  "common.copy": "Copy",
  "common.copied": "Copied",
  "common.copyFailed": "Could not copy. Please write it down.",
  "common.retry": "Try again",

  "invalidQr.title": "Channel not found",
  "invalidQr.body":
    "This QR code or link is invalid or has been disabled. Please scan the latest QR code announced by the company, or contact HR.",

  "consent.title": "🔒 Before You Submit, Please Read and Accept the Following",
  "consent.aboutHeading": "About this channel",
  "consent.about":
    "Management has opened this channel for employees of {company} and its affiliated companies to submit complaints, suggestions, or report misconduct directly. Your report will be sent only to executives or designated recipients.",
  "consent.companyFallback": "[Company Name]",
  "consent.protectHeading": "How we protect you",
  "consent.protect1": "Your information and identity will be kept confidential and shared only with the designated recipients.",
  "consent.protect2":
    "You may submit anonymously. If you do, the system will not collect your name or any information that identifies you.",
  "consent.protect3":
    "The company prohibits any retaliation, punishment, or unfair treatment against employees who report in good faith.",
  "consent.protect4": `Your information will be used only to review and resolve your report. It will be retained ${RETENTION.en} after the case is closed, in accordance with the Personal Data Protection Act B.E. 2562 (2019).`,
  "consent.ackHeading": "Your acknowledgement",
  "consent.ack1.title": "1. Good faith",
  "consent.ack1.body":
    "I confirm that the information I provide is true to the best of my knowledge and belief. I have not distorted or exaggerated it, and I do not intend to harm anyone.",
  "consent.ack2.title": "2. Responsibility",
  "consent.ack2.body":
    "I understand that if I knowingly provide false information or file a report intended to harm others, I may be held responsible under company regulations and applicable law.",
  "consent.ack3.title": "3. Confidentiality",
  "consent.ack3.body":
    "I will not disclose or publish the details of this report to others or to public media while it is under review, to protect both the reporter and everyone involved.",
  "consent.ack4.title": "4. Consent to use of information",
  "consent.ack4.body":
    "I consent to the company collecting and using the information in this report, including sensitive information (if any) such as health data or incidents of harassment, solely to investigate and resolve this report.",
  "consent.decline": "Decline",
  "consent.accept": "Accept and Continue",
  "consent.declinedTitle": "Thank you for taking the time to read",
  "consent.declinedBody":
    "You have not accepted the terms, so a report cannot be submitted through this channel. If you change your mind, you can review the terms again at any time, or contact your supervisor or HR through the usual channels.",
  "consent.reviewAgain": "Review the terms again",

  "mode.title": "How would you like to submit?",
  "mode.anonymous": "Anonymous",
  "mode.anonymousDesc": "We store nothing that identifies you.",
  "mode.identified": "Identified",
  "mode.identifiedDesc": "Recipients will see what you type, marked as self-reported (unverified).",

  "form.title": "Report details",
  "form.modeAnonymous": "Submitting anonymously",
  "form.modeIdentified": "Submitting with your identity",
  "form.changeMode": "Change",
  "form.channel": "Send to",
  "form.channelPlaceholder": "Select a recipient",
  "form.noChannels": "Not accepting reports yet",
  "form.subject": "Subject",
  "form.subjectPlaceholder": "A short summary",
  "form.body": "Details",
  "form.bodyPlaceholder": "Describe what happened, where, when, and who was involved",
  "form.accused": "Person(s) concerned (optional)",
  "form.accusedPlaceholder": "Name, position, or department",
  "form.optional": "Optional",
  "form.required": "Required",
  "form.identityHeading": "Your information",
  "form.identityNote": "Recipients will see this information, marked as self-reported (unverified).",
  "form.name": "Full name",
  "form.employeeCode": "Employee code",
  "form.department": "Department",
  "form.phone": "Phone number",
  "form.privacyTip": "For privacy, we recommend using your personal mobile data connection.",
  "form.submit": "Submit report",
  "form.submitting": "Submitting...",
  "form.err.channel": "Please select a recipient.",
  "form.err.subject": "Subject must be 3-200 characters.",
  "form.err.body": "Details must be 10-10,000 characters.",
  "form.err.accused": "Person(s) concerned must be at most 500 characters.",
  "form.err.name": "Please enter your name (2-200 characters).",
  "form.err.captcha": "Please confirm you are not a robot.",

  "success.title": "Report submitted",
  "success.body":
    "Your report has been sent to the recipients. Use the reference number and tracking code below to check the status and reply.",
  "success.refNo": "Reference number",
  "success.trackingCode": "Tracking code",
  "success.warningTitle": "Important: take a screenshot or write these down now",
  "success.warning":
    "The tracking code cannot be recovered or re-sent. If you lose it, you will not be able to follow this report.",
  "success.warningAnon":
    "Because you submitted anonymously, there is no way for the company to contact or verify you to re-issue the code.",
  "success.track": "Go to tracking page",
  "success.newReport": "Submit another report",
  "success.saveImage": "Save codes as image",
  "success.saveImageSaving": "Creating image...",
  "success.saveImageDone": "Image saved",
  "success.saveImageFailed": "Could not save the image. Please take a screenshot instead.",
  "success.saveImageHint": "Keep the image on your own device only. Anyone who sees it can open this report.",
  "success.imageHold": "Press and hold the image to save it, or use the button below.",
  "success.inAppHint": "This app cannot save files directly. Press and hold the image and choose \"Save image\", or take a screenshot.",
  "image.title": "Internal report tracking code",
  "image.trackAt": "Scan to track your report",
  "image.secret": "Keep this private. Do not send it to anyone or post it in a group.",

  "track.title": "Track your report",
  "track.subtitle": "Enter the reference number and tracking code you received when you submitted.",
  "track.refNo": "Reference number",
  "track.code": "Tracking code",
  "track.submit": "Check status",
  "track.searching": "Searching...",
  "track.err.fields": "Please enter the reference number and tracking code.",
  "track.status": "Status",
  "track.submittedOn": "Submitted",
  "track.updatedOn": "Last updated",
  "track.channel": "Sent to",
  "track.subject": "Subject",
  "track.original": "Original report",
  "track.thread": "Conversation",
  "track.noMessages": "No messages yet",
  "track.you": "You",
  "track.recipient": "Recipient",
  "track.reply": "Reply / add information",
  "track.replyPlaceholder": "Type your message",
  "track.send": "Send message",
  "track.sending": "Sending...",
  "track.replySent": "Message sent",
  "track.err.reply": "Message must be 1-5,000 characters.",
  "track.closedNote": "This report is closed. Replies are no longer accepted.",
  "track.another": "Look up another report",
  "track.newReportHint": "This view disappears when you close the page. Your tracking code is not stored on this device.",

  "status.submitted": "Submitted",
  "status.acknowledged": "Acknowledged",
  "status.investigating": "Investigating",
  "status.resolved": "Resolved",
  "status.closed": "Closed",
  "status.rejected": "Rejected",
  "status.unknown": "Unknown",

  "error.invalid_qr": "This QR code or link is invalid or has been disabled.",
  "error.invalid_channel": "The selected recipient is invalid. Please choose again.",
  "error.invalid_input": "Some information is missing or invalid. Please check and try again.",
  "error.name_required": "Please enter your name (identified submission).",
  "error.consent_required": "Please accept the terms before submitting.",
  "error.captcha_failed": "Bot verification failed. Please try again.",
  "error.no_recipient": "This recipient is not available yet. Please choose another or try again later.",
  "error.rate_limited": "Too many requests. Please wait a moment and try again.",
  "error.server_error": "The system is temporarily unavailable. Please try again.",
  "error.not_found": "Report not found. Please check the reference number and tracking code.",
  "error.closed": "This report is closed. Replies are no longer accepted.",
  "error.bad_request": "Invalid request. Please try again.",
  "error.network": "Unable to connect. Please check your internet connection and try again.",
  "error.unknown": "Something went wrong. Please try again.",
};

const DICT: Record<GLang, Record<GKey, string>> = { th, en };

/** แปลข้อความ; รองรับตัวแทน {name} ผ่าน vars */
export function t(lang: GLang, key: GKey, vars?: Record<string, string>): string {
  let s = DICT[lang][key] ?? DICT.th[key] ?? key;
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.split(`{${k}}`).join(v);
  return s;
}

function readStoredLang(): GLang | null {
  try {
    const v = localStorage.getItem(GRV_LANG_STORAGE_KEY);
    return v === "th" || v === "en" ? v : null;
  } catch {
    return null;
  }
}

/**
 * เก็บเฉพาะภาษาที่เลือกใน localStorage (คีย์ grv_lang) เท่านั้น
 * `chosen` = ผู้ใช้เคยเลือกภาษาแล้วหรือยัง (ใช้ข้ามหน้าเลือกภาษา)
 */
export function useGrievanceLang() {
  const [stored] = useState<GLang | null>(() => readStoredLang());
  const [lang, setLangState] = useState<GLang>(stored ?? "th");
  const [chosen, setChosen] = useState<boolean>(stored !== null);

  const setLang = useCallback((l: GLang) => {
    setLangState(l);
    setChosen(true);
    try {
      localStorage.setItem(GRV_LANG_STORAGE_KEY, l);
    } catch {
      /* ignore storage errors (private mode) */
    }
  }, []);

  const toggle = useCallback(() => setLang(lang === "th" ? "en" : "th"), [lang, setLang]);
  const tr = useCallback((key: GKey, vars?: Record<string, string>) => t(lang, key, vars), [lang]);

  return { lang, chosen, setLang, toggle, t: tr };
}
