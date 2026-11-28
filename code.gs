/**
 * LAPOIRE POS — UPDATED BACKEND
 * ใช้กับ Google Sheets POS เดิม
 */

const SHEET_ID = "1_fn75lu29zS0-0iWWvGJNiWGpQMVM9-nkZWa92l5Pf8";
const DRIVE_FOLDER_ID = "";
const TIME_ZONE = "Asia/Bangkok";

const HEADERS = {
  Menu: ["SKU","Name","Price","Image","Lang2","Category","Active","SortOrder","CreatedAt","UpdatedAt"],
  Categories: ["CategoryID","Name","SortOrder","Active","CreatedAt","UpdatedAt"],
  OptionGroups: ["GroupID","SKU","GroupName","SelectionType","Required","MinSelect","MaxSelect","Active","SortOrder"],
  ProductOptions: ["OptionID","SKU","OptionGroup","OptionName","ExtraPrice","Active","SortOrder","GroupID"],
  Payments: ["Timestamp","Invoice","Total","PaymentType","CashReceived","ChangeAmount","OrderNote","Status","Source"],
  Sales: ["Timestamp","Invoice","SKU","Name","Qty","Price","Note","PaymentType","LineTotal","OptionsText","OptionsJSON"],
  Settings: ["Key","Value"]
};

function doGet() {
  return HtmlService.createHtmlOutputFromFile("index")
    .setTitle("Lapoire POS")
    .addMetaTag("viewport", "width=device-width, initial-scale=1, maximum-scale=1")
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

/**
 * เตรียมฐานข้อมูลและเพิ่มเฉพาะส่วนที่ยังไม่มี
 * ไม่ลบข้อมูลการขายเดิม
 */
function setupPosDatabase() {
  assertConfigured_();

  const ss = SpreadsheetApp.openById(SHEET_ID);

  Object.keys(HEADERS).forEach(name => {
    let sh = ss.getSheetByName(name);

    if (!sh) {
      sh = ss.insertSheet(name);
    }

    ensureHeaders_(sh, HEADERS[name]);
  });

  const menu = ss.getSheetByName("Menu");

  if (menu.getLastRow() === 1) {
    const now = new Date();

    const sample = [
      ["LAP001","บราวนี่ถาด",55,"","Brownie","บราวนี่",true,1,now,now],
      ["LAP002","บราวนี่ถ้วยเล็ก",20,"","Brownie Cup","บราวนี่",true,2,now,now],
      ["LAP003","บราวนี่หนึบ",10,"","Chewy Brownie","บราวนี่",true,3,now,now],
      ["LAP004","ช็อกโกแลตชิปมัฟฟิน",15,"","Chocolate Chip Muffin","เค้กและมัฟฟิน",true,4,now,now],
      ["LAP005","บานาน่าช็อกชิปเค้ก",45,"","Banana Choc Chip Cake","เค้กและมัฟฟิน",true,5,now,now],
      ["LAP006","เครปเย็น",20,"","Cold Crepe","เครปเย็น",true,6,now,now],
      ["LAP007","เครปเย็นคาราเมลบิสคอฟ",69,"","Caramel Biscoff Crepe","เครปเย็น",true,7,now,now],
      ["LAP008","บรูกกี้ชิ้นเล็ก",20,"","Brookie","บรูกกี้",true,8,now,now]
    ];

    menu.getRange(2,1,sample.length,sample[0].length).setValues(sample);
  }

  const cat = ss.getSheetByName("Categories");

  if (cat.getLastRow() === 1) {
    const now = new Date();

    const rows = [
      "บราวนี่",
      "เครปเย็น",
      "เค้กและมัฟฟิน",
      "บรูกกี้",
      "เครื่องดื่ม",
      "ขนมปังและอื่น ๆ"
    ].map((name,i) => [
      "CAT" + String(i+1).padStart(3,"0"),
      name,
      i+1,
      true,
      now,
      now
    ]);

    cat.getRange(2,1,rows.length,rows[0].length).setValues(rows);
  }

  const settings = ss.getSheetByName("Settings");

  if (settings.getLastRow() === 1) {
    settings.getRange(2,1,3,2).setValues([
      ["ShopName","Lapoire"],
      ["Currency","THB"],
      ["DefaultPaymentType","QR"]
    ]);
  }

  // เพิ่มตัวเลือกรสชาติเครปเย็นเฉพาะเมื่อยังไม่มี
  const groups = ss.getSheetByName("OptionGroups");
  const existing = readObjects_(groups);

  if (!existing.some(x =>
    String(x.SKU) === "LAP006" &&
    String(x.GroupName) === "รสชาติ"
  )) {
    const groupId = "GRP-CREPE-FLAVOR";

    groups.appendRow([
      groupId,
      "LAP006",
      "รสชาติ",
      "SINGLE",
      true,
      1,
      1,
      true,
      1
    ]);

    const opts = [
      "โอรีโอ้",
      "สตรอว์เบอร์รี",
      "บลูเบอร์รี",
      "ช็อกชิพ"
    ];

    const optSh = ss.getSheetByName("ProductOptions");

    opts.forEach((name,i) => {
      optSh.appendRow([
        "OPT-CREPE-" + (i+1),
        "LAP006",
        "รสชาติ",
        name,
        0,
        true,
        i+1,
        groupId
      ]);
    });
  }

  return {
    success: true,
    message: "ฐานข้อมูล POS พร้อมใช้งาน"
  };
}

/**
 * โหลดข้อมูลเริ่มต้นสำหรับหน้า POS
 */
function getBootData() {
  assertConfigured_();

  const ss = SpreadsheetApp.openById(SHEET_ID);

  return {
    menu: readObjects_(ss.getSheetByName("Menu"))
      .filter(x => x.SKU && truthy_(x.Active)),

    categories: readObjects_(ss.getSheetByName("Categories"))
      .filter(x => x.Name && truthy_(x.Active)),

    groups: readObjects_(ss.getSheetByName("OptionGroups"))
      .filter(x => truthy_(x.Active)),

    options: readObjects_(ss.getSheetByName("ProductOptions"))
      .filter(x => truthy_(x.Active)),

    settings: settingsObject_(),
    invoice: getNextInvoiceNumber(),
    summary: getTodaySummary()
  };
}

function getMenuData() {
  assertConfigured_();

  const ss = SpreadsheetApp.openById(SHEET_ID);

  return {
    menu: readObjects_(ss.getSheetByName("Menu")),
    categories: readObjects_(ss.getSheetByName("Categories")),
    groups: readObjects_(ss.getSheetByName("OptionGroups")),
    options: readObjects_(ss.getSheetByName("ProductOptions"))
  };
}

/**
 * เพิ่มหรือแก้ไขสินค้า
 */
function saveMenuItem(item) {
  assertConfigured_();
  if (!item || !String(item.Name || "").trim()) throw new Error("กรุณาระบุชื่อสินค้า");
  const sh = SpreadsheetApp.openById(SHEET_ID).getSheetByName("Menu");
  const sku = String(item.SKU || "").trim() || "LAP" + Utilities.getUuid().slice(0,8).toUpperCase();
  const now = new Date();
  const oldRow = findRow_(sh,"SKU",sku);
  const old = oldRow ? readRowObject_(sh,oldRow) : {};
  const obj = {
    SKU:sku, Name:String(item.Name).trim(), Price:moneyNumber_(item.Price),
    Image:String(item.Image || ""), Lang2:String(item.Lang2 || ""),
    Category:String(item.Category || "อื่น ๆ"), Active:item.Active !== false,
    SortOrder:Number(item.SortOrder) || (old.SortOrder || Math.max(1,sh.getLastRow())),
    CreatedAt:old.CreatedAt || now, UpdatedAt:now
  };
  writeObjectRow_(sh,oldRow || sh.getLastRow()+1,obj);
  return {success:true,SKU:sku};
}

/**
 * เพิ่มหรือแก้ไขหมวดหมู่
 */
function saveCategory(payload) {
  assertConfigured_();

  const name = String(
    typeof payload === "string" ? payload : payload.name || ""
  ).trim();

  if (!name) {
    throw new Error("กรุณาระบุชื่อหมวดหมู่");
  }

  const sh = SpreadsheetApp.openById(SHEET_ID).getSheetByName("Categories");
  const rows = readObjects_(sh);

  const found = rows.find(x =>
    String(x.CategoryID) === String(payload.id || "")
  );

  if (rows.some(x =>
    String(x.Name).toLowerCase() === name.toLowerCase() &&
    String(x.CategoryID) !== String(payload.id || "")
  )) {
    throw new Error("มีหมวดหมู่นี้แล้ว");
  }

  if (found) {
    const r = findRow_(sh,"CategoryID",found.CategoryID);
    sh.getRange(r,2).setValue(name);
    sh.getRange(r,4).setValue(payload.active !== false);
  } else {
    sh.appendRow([
      "CAT" + Utilities.getUuid().slice(0,8).toUpperCase(),
      name,
      sh.getLastRow(),
      true,
      new Date(),
      new Date()
    ]);
  }

  return {success:true};
}

/**
 * เพิ่มหรือแก้ไขกลุ่มตัวเลือกสินค้า
 */
function saveOptionGroup(group) {
  assertConfigured_();
  if (!group || !group.SKU || !String(group.GroupName || "").trim()) throw new Error("กรุณาระบุสินค้าและชื่อกลุ่มตัวเลือก");
  const ss=SpreadsheetApp.openById(SHEET_ID);
  if (!findRow_(ss.getSheetByName("Menu"),"SKU",group.SKU)) throw new Error("ไม่พบ SKU สินค้า");
  const sh=ss.getSheetByName("OptionGroups");
  const id=String(group.GroupID||"").trim()||"GRP-"+Utilities.getUuid().slice(0,10).toUpperCase();
  const type=group.SelectionType==="MULTIPLE"?"MULTIPLE":"SINGLE";
  const required=truthy_(group.Required);
  const min=Math.max(0,Number(group.MinSelect)||0);
  const max=Math.max(min,Number(group.MaxSelect)|| (type==="SINGLE"?1:99));
  if(type==="SINGLE" && max>1) throw new Error("กลุ่มแบบเลือกหนึ่งรายการกำหนด MaxSelect ได้ไม่เกิน 1");
  writeObjectRow_(sh,findRow_(sh,"GroupID",id)||sh.getLastRow()+1,{GroupID:id,SKU:String(group.SKU),GroupName:String(group.GroupName).trim(),SelectionType:type,Required:required,MinSelect:min,MaxSelect:max,Active:group.Active!==false,SortOrder:Number(group.SortOrder)||1});
  return {success:true,GroupID:id};
}

function saveProductOption(option) {
  assertConfigured_();
  if (!option || !option.SKU || !String(option.OptionName||"").trim()) throw new Error("กรุณาระบุสินค้าและชื่อตัวเลือก");
  const ss=SpreadsheetApp.openById(SHEET_ID);
  if (!findRow_(ss.getSheetByName("Menu"),"SKU",option.SKU)) throw new Error("ไม่พบ SKU สินค้า");
  const groupRow=findRow_(ss.getSheetByName("OptionGroups"),"GroupID",option.GroupID);
  if (!groupRow) throw new Error("ไม่พบกลุ่มตัวเลือก");
  const group=readRowObject_(ss.getSheetByName("OptionGroups"),groupRow);
  if (String(group.SKU)!==String(option.SKU)) throw new Error("กลุ่มตัวเลือกนี้ไม่ได้เป็นของสินค้าที่ระบุ");
  const sh=ss.getSheetByName("ProductOptions");
  const id=String(option.OptionID||"").trim()||"OPT-"+Utilities.getUuid().slice(0,10).toUpperCase();
  writeObjectRow_(sh,findRow_(sh,"OptionID",id)||sh.getLastRow()+1,{OptionID:id,SKU:String(option.SKU),OptionGroup:group.GroupName,OptionName:String(option.OptionName).trim(),ExtraPrice:moneyNumber_(option.ExtraPrice),Active:option.Active!==false,SortOrder:Number(option.SortOrder)||1,GroupID:String(option.GroupID)});
  return {success:true,OptionID:id};
}/**
 * เปิดหรือปิดกลุ่มตัวเลือก/ตัวเลือก
 * ใช้วิธีปิดแทนการลบ เพื่อรักษาประวัติการขาย
 */
function setOptionActive(kind,id,active) {
  assertConfigured_();

  const sheet = kind === "group" ? "OptionGroups" : "ProductOptions";
  const key = kind === "group" ? "GroupID" : "OptionID";

  const sh = SpreadsheetApp.openById(SHEET_ID).getSheetByName(sheet);
  const row = findRow_(sh,key,id);

  if (!row) {
    throw new Error("ไม่พบตัวเลือกที่ต้องการ");
  }

  const headers = sh.getRange(1,1,1,sh.getLastColumn()).getValues()[0];
  const col = headers.indexOf("Active") + 1;

  sh.getRange(row,col).setValue(!!active);

  return {success:true};
}

/**
 * อัปโหลดรูปสินค้า
 */
function uploadProductImage(dataUrl,fileName,mimeType) {
  return uploadImage_(
    dataUrl,
    fileName,
    mimeType,
    "Lapoire_POS_Images"
  );
}

/**
 * อัปโหลด QR ประจำร้าน
 */
function saveQrImage(dataUrl,fileName,mimeType) {
  const up = uploadImage_(
    dataUrl,
    fileName,
    mimeType,
    "Lapoire_POS_QR"
  );

  setSetting_("QRImage",up.url);

  return up;
}

function uploadImage_(dataUrl,fileName,mimeType,folderName) {
  assertConfigured_();

  if (!/^image\/(jpeg|png|webp)$/.test(String(mimeType))) {
    throw new Error("รองรับ JPG, PNG หรือ WEBP เท่านั้น");
  }

  const match = String(dataUrl || "").match(
    /^data:image\/[^;]+;base64,(.+)$/
  );

  if (!match) {
    throw new Error("รูปแบบรูปภาพไม่ถูกต้อง");
  }

  const bytes = Utilities.base64Decode(match[1]);

  if (bytes.length > 4 * 1024 * 1024) {
    throw new Error("รูปภาพต้องมีขนาดไม่เกิน 4 MB");
  }

  const folder = getNamedFolder_(folderName);

  const file = folder.createFile(
    Utilities.newBlob(bytes,mimeType,sanitizeFileName_(fileName))
  );

  // ใช้กับรูปสินค้าและ QR รับเงินของร้านเท่านั้น
  file.setSharing(
    DriveApp.Access.ANYONE_WITH_LINK,
    DriveApp.Permission.VIEW
  );

  return {
    success:true,
    url:"https://drive.google.com/uc?export=view&id=" + file.getId(),
    fileId:file.getId()
  };
}

/**
 * สร้างเลขบิลรายวัน
 */
function getNextInvoiceNumber() {
  assertConfigured_();

  const sh = SpreadsheetApp.openById(SHEET_ID).getSheetByName("Payments");
  const today = Utilities.formatDate(new Date(),TIME_ZONE,"yyyyMMdd");

  let max = 0;

  if (sh.getLastRow() > 1) {
    sh.getRange(2,2,sh.getLastRow()-1,1).getValues().flat().forEach(v => {
      const m = String(v || "").match(/^(\d{8})-(\d{4,})$/);

      if (m && m[1] === today) {
        max = Math.max(max,Number(m[2]));
      }
    });
  }

  return today + "-" + String(max+1).padStart(4,"0");
}

/**
 * บันทึกบิล
 * ระบบคำนวณยอดใหม่จากสินค้าและตัวเลือกฝั่งเซิร์ฟเวอร์
 */
function syncOfflineOrders(ordersArray) {
  assertConfigured_();
  if (!Array.isArray(ordersArray) || !ordersArray.length) return {success:true,saved:0};
  const lock=LockService.getScriptLock(); lock.waitLock(30000);
  try {
    const ss=SpreadsheetApp.openById(SHEET_ID), pay=ss.getSheetByName("Payments"), sales=ss.getSheetByName("Sales");
    const menu=readObjects_(ss.getSheetByName("Menu")), groups=readObjects_(ss.getSheetByName("OptionGroups")), opts=readObjects_(ss.getSheetByName("ProductOptions"));
    let saved=0;
    ordersArray.forEach(order=>{
      if(!order||!order.invoice||!Array.isArray(order.items)||!order.items.length) throw new Error("ข้อมูลบิลไม่ครบ");
      if(findRow_(pay,"Invoice",String(order.invoice))) return;
      const paymentType=String(order.paymentType||"QR").toUpperCase();
     if (!["QR", "CASH", "PLATFORM"].includes(paymentType)) {
  throw new Error("ช่องทางชำระเงินไม่ถูกต้อง");
}
const source = String(order.source || "POS").toUpperCase();

if (!["POS", "DELIVERY_APP", "WEBSITE"].includes(source)) {
  throw new Error("ช่องทางขายไม่ถูกต้อง");
}

const sourceDetail = String(order.sourceDetail || "").trim();
const externalOrderID = String(order.externalOrderID || "").trim();

if (
  source === "DELIVERY_APP" &&
  !["LINE MAN", "GRAB", "SHOPEEFOOD"].includes(sourceDetail.toUpperCase())
) {
  throw new Error("กรุณาเลือกแพลตฟอร์มเดลิเวอรี่ให้ถูกต้อง");
}
      let computed=0;
      const stamp=new Date(order.timestamp||Date.now());
      const salesRows=order.items.map(it=>{
        const product=menu.find(m=>String(m.SKU)===String(it.sku)&&truthy_(m.Active));
        if(!product) throw new Error("พบสินค้าที่ไม่มีอยู่หรือปิดขายแล้ว: "+String(it.sku));
        const qty=Number(it.qty);
        if(!Number.isInteger(qty)||qty<1||qty>999) throw new Error("จำนวนสินค้าไม่ถูกต้อง: "+product.Name);
        const chosen=Array.isArray(it.options)?it.options:[];
        const selected=[];
        const productGroups=groups.filter(g=>String(g.SKU)===String(product.SKU)&&truthy_(g.Active));
        productGroups.forEach(g=>{
          const selectedInGroup=chosen.filter(x=>String(x.groupId)===String(g.GroupID));
          const min=Number(g.MinSelect)||0, max=Number(g.MaxSelect)||(g.SelectionType==="SINGLE"?1:99);
          if((truthy_(g.Required)&&selectedInGroup.length===0)||selectedInGroup.length<min||selectedInGroup.length>max) throw new Error("กรุณาเลือกตัวเลือก "+g.GroupName+" ของ "+product.Name+" ให้ถูกต้อง");
          if(g.SelectionType==="SINGLE"&&selectedInGroup.length>1) throw new Error("กลุ่ม "+g.GroupName+" เลือกได้เพียงหนึ่งรายการ");
          selectedInGroup.forEach(ch=>{
            const op=opts.find(o=>String(o.OptionID)===String(ch.optionId)&&String(o.SKU)===String(product.SKU)&&String(o.GroupID)===String(g.GroupID)&&truthy_(o.Active));
            if(!op) throw new Error("พบตัวเลือกที่ไม่ถูกต้องในสินค้า "+product.Name);
            selected.push({groupId:g.GroupID,groupName:g.GroupName,optionId:op.OptionID,name:op.OptionName,extraPrice:moneyNumber_(op.ExtraPrice)});
          });
        });
        if(chosen.length!==selected.length) throw new Error("มีตัวเลือกที่ไม่ตรงกับกลุ่มของสินค้า "+product.Name);
        const unit=round2_(moneyNumber_(product.Price)+selected.reduce((a,o)=>a+o.extraPrice,0));
        const line=round2_(qty*unit); computed+=line;
        return [stamp,String(order.invoice),product.SKU,product.Name,qty,unit,String(it.note||""),paymentType,line,selected.map(o=>o.groupName+": "+o.name).join(", "),JSON.stringify(selected)];
      });
      computed=round2_(computed);
      const cash=paymentType==="CASH"?moneyNumber_(order.cashReceived):0;
      if(paymentType==="CASH"&&cash<computed) throw new Error("จำนวนเงินสดไม่เพียงพอ");
      const change=paymentType==="CASH"?round2_(cash-computed):0;
      appendObjects_(sales,salesRows.map(r=>({Timestamp:r[0],Invoice:r[1],SKU:r[2],Name:r[3],Qty:r[4],Price:r[5],Note:r[6],PaymentType:r[7],LineTotal:r[8],OptionsText:r[9],OptionsJSON:r[10]})));
     appendObjects_(pay, [{
  Timestamp: stamp,
  Invoice: String(order.invoice),
  Total: computed,
  PaymentType: paymentType,
  CashReceived: cash,
  ChangeAmount: change,
  OrderNote: String(order.note || ""),
  Status: "PAID",
  Source: source,
  SourceDetail: sourceDetail,
  ExternalOrderID: externalOrderID
}]);
      saved++;
    });
    return {success:true,saved:saved};
  } finally { lock.releaseLock(); }
}

/**
 * สรุปยอดวันนี้ โดยไม่นับบิลที่ยกเลิก
 */
function getTodaySummary() {
  assertConfigured_();

  const rows = readObjects_(
    SpreadsheetApp.openById(SHEET_ID).getSheetByName("Payments")
  );

  const today = Utilities.formatDate(new Date(),TIME_ZONE,"yyyy-MM-dd");

  const list = rows.filter(r =>
    r.Timestamp &&
    Utilities.formatDate(new Date(r.Timestamp),TIME_ZONE,"yyyy-MM-dd") === today &&
    String(r.Status || "PAID") === "PAID"
  );

  return {
    total:round2_(list.reduce((s,r)=>s+moneyNumber_(r.Total),0)),
    cash:round2_(list.filter(r=>String(r.PaymentType).toUpperCase()==="CASH")
      .reduce((s,r)=>s+moneyNumber_(r.Total),0)),
    qr:round2_(list.filter(r=>String(r.PaymentType).toUpperCase()==="QR")
      .reduce((s,r)=>s+moneyNumber_(r.Total),0)),
    bills:list.length
  };
}

/**
 * ประวัติการขายวันนี้
 */
function getTodayOrders() {
  assertConfigured_();

  const ss = SpreadsheetApp.openById(SHEET_ID);
  const payments = readObjects_(ss.getSheetByName("Payments"));
  const sales = readObjects_(ss.getSheetByName("Sales"));

  const today = Utilities.formatDate(new Date(),TIME_ZONE,"yyyy-MM-dd");

  return payments
    .filter(p =>
      p.Timestamp &&
      Utilities.formatDate(new Date(p.Timestamp),TIME_ZONE,"yyyy-MM-dd") === today
    )
    .map(p => ({
      ...p,
      items:sales.filter(s=>String(s.Invoice)===String(p.Invoice))
    }));
}/**
 * ยกเลิกบิลโดยเก็บประวัติไว้
 * ไม่ลบรายการจากชีต
 */
function cancelOrder(invoice,reason) {
  assertConfigured_();

  const sh = SpreadsheetApp.openById(SHEET_ID).getSheetByName("Payments");
  const row = findRow_(sh,"Invoice",invoice);

  if (!row) {
    throw new Error("ไม่พบบิล");
  }

  const headers = sh.getRange(1,1,1,sh.getLastColumn()).getValues()[0];
  const statusCol = headers.indexOf("Status") + 1;
  const current = String(sh.getRange(row,statusCol).getValue());

  if (current === "CANCELLED") {
    return {
      success:true,
      alreadyCancelled:true
    };
  }

  sh.getRange(row,statusCol).setValue("CANCELLED");

  const noteCol = headers.indexOf("OrderNote") + 1;

  if (noteCol > 0) {
    const old = String(sh.getRange(row,noteCol).getValue() || "");

    sh.getRange(row,noteCol).setValue(
      (old ? old + " | " : "") +
      "ยกเลิก: " + String(reason || "ยกเลิกบิล")
    );
  }

  return {success:true};
}

/* ---------- Helper functions ---------- */

function setSetting_(key,value) {
  const sh = SpreadsheetApp.openById(SHEET_ID).getSheetByName("Settings");
  const row = findRow_(sh,"Key",key);

  if (row) {
    sh.getRange(row,2).setValue(value);
  } else {
    sh.appendRow([key,value]);
  }
}

function settingsObject_() {
  const rows = readObjects_(
    SpreadsheetApp.openById(SHEET_ID).getSheetByName("Settings")
  );

  const out = {};
  rows.forEach(r => out[String(r.Key)] = r.Value);

  return out;
}

function assertConfigured_() {
  if (!SHEET_ID || SHEET_ID.indexOf("ใส่_") === 0) {
    throw new Error("กรุณาตรวจสอบ SHEET_ID");
  }
}

function ensureHeaders_(sh,headers) {
  if (sh.getLastRow() === 0) {
    sh.getRange(1,1,1,headers.length).setValues([headers]);
    sh.setFrozenRows(1);
    return;
  }

  const current = sh.getRange(
    1,1,1,Math.max(sh.getLastColumn(),1)
  ).getValues()[0];

  headers.forEach(h => {
    if (!current.includes(h)) {
      sh.getRange(1,sh.getLastColumn()+1).setValue(h);
      current.push(h);
    }
  });

  sh.setFrozenRows(1);
}

function readObjects_(sh) {
  if (!sh || sh.getLastRow() < 2) {
    return [];
  }

  const vals = sh.getDataRange().getValues();
  const headers = vals[0];

  return vals.slice(1)
    .filter(r => r.some(v => v !== ""))
    .map(r => {
      const o = {};

      headers.forEach((h,i) => {
        const v = r[i];
        o[h] = v instanceof Date ? v.toISOString() : v;
      });

      return o;
    });
}

function truthy_(v) {
  return v === true ||
    String(v).toLowerCase() === "true" ||
    v === 1 ||
    String(v) === "1";
}

function moneyNumber_(v) {
  const n = Number(String(v == null ? "0" : v).replace(/,/g,""));
  return isFinite(n) ? n : 0;
}

function round2_(n) {
  return Math.round((Number(n)+Number.EPSILON)*100)/100;
}

function findRow_(sh,header,value) {
  const vals = sh.getDataRange().getValues();
  const col = vals[0].indexOf(header);

  if (col < 0) return 0;

  for (let i=1;i<vals.length;i++) {
    if (String(vals[i][col]) === String(value)) {
      return i+1;
    }
  }

  return 0;
}

function headerMap_(sh) {
  const h=sh.getRange(1,1,1,sh.getLastColumn()).getValues()[0];
  const m={}; h.forEach((x,i)=>{if(x)m[String(x)]=i+1;}); return m;
}

function readRowObject_(sh,row) {
  const vals=sh.getRange(row,1,1,sh.getLastColumn()).getValues()[0];
  const h=sh.getRange(1,1,1,sh.getLastColumn()).getValues()[0];
  const o={};

  h.forEach((k,i)=>{if(k)o[k]=vals[i];});

  return o;
}

function writeObjectRow_(sh,row,obj) {
  const map=headerMap_(sh);
  const width=sh.getLastColumn();
  const vals=sh.getRange(row,1,1,width).getValues()[0];

  Object.keys(obj).forEach(k=>{
    if(map[k]) vals[map[k]-1]=obj[k];
  });

  sh.getRange(row,1,1,width).setValues([vals]);
}

function appendObjects_(sh,objects) {
  if(!objects.length)return;

  const map=headerMap_(sh);
  const width=sh.getLastColumn();

  const rows=objects.map(o=>{
    const r=Array(width).fill("");

    Object.keys(o).forEach(k=>{
      if(map[k]) r[map[k]-1]=o[k];
    });

    return r;
  });

  sh.getRange(sh.getLastRow()+1,1,rows.length,width).setValues(rows);
}

function upsertById_(sh,key,id,row) {
  const headers=sh.getRange(1,1,1,sh.getLastColumn()).getValues()[0];
  const obj={};

  row.forEach((v,i)=>{
    if(headers[i]) obj[headers[i]]=v;
  });

  writeObjectRow_(sh,findRow_(sh,key,id)||sh.getLastRow()+1,obj);
}

function getNamedFolder_(name) {
  if (DRIVE_FOLDER_ID && name === "Lapoire_POS_Images") {
    return DriveApp.getFolderById(DRIVE_FOLDER_ID);
  }

  const props = PropertiesService.getScriptProperties();
  const prop = "FOLDER_" + name;
  let id = props.getProperty(prop);

  if (id) {
    try {
      return DriveApp.getFolderById(id);
    } catch(e) {}
  }

  const folder = DriveApp.createFolder(name);
  props.setProperty(prop,folder.getId());

  return folder;
}

function sanitizeFileName_(name) {
  return String(name || "image")
    .replace(/[\\/:*?"<>|]/g,"_")
    .slice(0,100);
}

function repairCrepeOptionsOnly() {
  const ss = SpreadsheetApp.openById(
    "1_fn75lu29zS0-0iWWvGJNiWGpQMVM9-nkZWa92l5Pf8"
  );

  // สร้างแท็บ OptionGroups หากยังไม่มี
  let groupSheet = ss.getSheetByName("OptionGroups");

  if (!groupSheet) {
    groupSheet = ss.insertSheet("OptionGroups");
  }

  const groupHeaders = [
    "GroupID", "SKU", "GroupName", "SelectionType",
    "Required", "MinSelect", "MaxSelect", "Active", "SortOrder"
  ];

  ensureRepairHeaders_(groupSheet, groupHeaders);

  // เพิ่มคอลัมน์ GroupID ใน ProductOptions โดยไม่ย้ายข้อมูลเดิม
  const optionSheet = ss.getSheetByName("ProductOptions");

  if (!optionSheet) {
    throw new Error("ไม่พบแท็บ ProductOptions");
  }

  ensureRepairHeaders_(optionSheet, [
    "OptionID", "SKU", "OptionGroup", "OptionName",
    "ExtraPrice", "Active", "SortOrder", "GroupID"
  ]);

  const groupId = "GRP-CREPE-FLAVOR";

  // ตรวจสอบกลุ่มเดิมก่อน ไม่สร้างซ้ำ
  const groupData = optionObjects_(groupSheet);
  const groupExists = groupData.some(row =>
    String(row.GroupID) === groupId
  );

  if (!groupExists) {
    appendByHeaders_(groupSheet, {
      GroupID: groupId,
      SKU: "LAP006",
      GroupName: "รสชาติ",
      SelectionType: "SINGLE",
      Required: true,
      MinSelect: 1,
      MaxSelect: 1,
      Active: true,
      SortOrder: 1
    });
  }

  // เพิ่มเฉพาะรสชาติที่ยังไม่มี
  const flavors = [
    ["OPT-CREPE-1", "โอรีโอ้"],
    ["OPT-CREPE-2", "สตรอว์เบอร์รี"],
    ["OPT-CREPE-3", "บลูเบอร์รี"],
    ["OPT-CREPE-4", "ช็อกชิพ"]
  ];

  const currentOptions = optionObjects_(optionSheet);

  flavors.forEach((item, index) => {
    const optionId = item[0];
    const optionName = item[1];

    const exists = currentOptions.some(row =>
      String(row.OptionID) === optionId
    );

    if (!exists) {
      appendByHeaders_(optionSheet, {
        OptionID: optionId,
        SKU: "LAP006",
        OptionGroup: "รสชาติ",
        OptionName: optionName,
        ExtraPrice: 0,
        Active: true,
        SortOrder: index + 1,
        GroupID: groupId
      });
    }
  });

  SpreadsheetApp.flush();

  return "สร้างกลุ่มรสชาติและตรวจสอบตัวเลือกเครปเย็นเรียบร้อย";
}

function ensureRepairHeaders_(sheet, headers) {
  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, headers.length)
      .setValues([headers]);

    sheet.setFrozenRows(1);
    return;
  }

  const lastCol = Math.max(sheet.getLastColumn(), 1);
  const current = sheet.getRange(1, 1, 1, lastCol)
    .getValues()[0];

  headers.forEach(header => {
    if (!current.includes(header)) {
      const newCol = sheet.getLastColumn() + 1;
      sheet.getRange(1, newCol).setValue(header);
      current.push(header);
    }
  });

  sheet.setFrozenRows(1);
}

function optionObjects_(sheet) {
  if (sheet.getLastRow() < 2) return [];

  const values = sheet.getDataRange().getValues();
  const headers = values[0];

  return values.slice(1).map(row => {
    const obj = {};

    headers.forEach((header, index) => {
      obj[header] = row[index];
    });

    return obj;
  });
}

function appendByHeaders_(sheet, obj) {
  const headers = sheet.getRange(
    1, 1, 1, sheet.getLastColumn()
  ).getValues()[0];

  const row = headers.map(header =>
    Object.prototype.hasOwnProperty.call(obj, header)
      ? obj[header]
      : ""
  );

  sheet.appendRow(row);
}