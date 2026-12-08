import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, GoogleAuthProvider, signInWithPopup, signInWithRedirect, getRedirectResult, onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getFirestore, initializeFirestore, memoryLocalCache, doc, collection, onSnapshot, setDoc, updateDoc, deleteDoc, getDoc, getDocs, writeBatch, deleteField, query, where, collectionGroup } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { firebaseConfig, ALLOWED_DOMAIN, APP_CHECK_SITE_KEY, VAPID_KEY, PUSH_WORKER_URL } from "./config.js?v=9";
import { KW, normName, prefsOn, likeHit, avoidHit, dishIcon, VEG_WEEKDAYS, VEG_PRESETS, vegLunarOf, vegText, lunarInfo } from "./worker/src/auto.js?v=5";

performance.mark?.("app:start"); // đo tốc độ mở app (DevTools → Performance)
const TZ = "Asia/Ho_Chi_Minh";
// [tên, BIN, mã ngân hàng (dùng cho ba= của VietQR deeplink), appId của app (dl.vietqr.io) hoặc ""]
const BANKS = [
  ["Vietcombank","970436","vcb","vcb"],["VietinBank","970415","icb","icb"],["BIDV","970418","bidv","bidv"],["Agribank","970405","vba","vba"],
  ["Techcombank","970407","tcb","tcb"],["MB Bank","970422","mb","mb"],["ACB","970416","acb","acb"],["VPBank","970432","vpb","vpb"],
  ["TPBank","970423","tpb","tpb"],["Sacombank","970403","stb",""],["VIB","970441","vib","vib-2"],["HDBank","970437","hdb","hdb"],
  ["SHB","970443","shb","shb"],["MSB","970426","msb",""],["OCB","970448","ocb","ocb"],["SeABank","970440","seab","seab"],
  ["LPBank","970449","lpb","lpb"],["Eximbank","970431","eib","eib"],["Nam A Bank","970428","nab",""],["BVBank / Timo","970454","vccb","timo"],["Cake by VPBank","546034","cake","cake"]
];
// App tự điền sẵn STK + số tiền + nội dung khi mở qua dl.vietqr.io (theo api.vietqr.io/v2/*-app-deeplinks, autofill=1).
// Các app khác chỉ mở app, người dùng phải tự nhập hoặc quét ảnh QR.
const AUTOFILL = new Set(["icb","bidv","acb","ocb","mb"]);
const WEEKDAYS = ["Chủ nhật","Thứ hai","Thứ ba","Thứ tư","Thứ năm","Thứ sáu","Thứ bảy"];

/* ---------- helpers ---------- */
const lsGet = k => { try{ return localStorage.getItem(k); }catch(e){ return null; } };
const lsSet = (k,v) => { try{ v==null?localStorage.removeItem(k):localStorage.setItem(k,v); }catch(e){} };

const $ = (s, r=document) => r.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const money = n => (Math.round(n)||0).toLocaleString("vi-VN") + "đ";
const ascii = s => String(s||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/đ/g,"d").replace(/Đ/g,"D").replace(/[^A-Za-z0-9 ]/g," ").replace(/\s+/g," ").trim().toUpperCase();
function vnNow(){
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA",{timeZone:TZ,year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(new Date()).map(x=>[x.type,x.value]));
  return { key:`${p.year}-${p.month}-${p.day}`, mins:(+p.hour)*60+(+p.minute), y:+p.year, m:+p.month, d:+p.day };
}
function toast(msg){ const t=$("#toast"); t.textContent=msg; t.classList.add("show"); clearTimeout(toast._t); toast._t=setTimeout(()=>t.classList.remove("show"),Math.min(8000,2800+String(msg).length*40)); }
async function copy(text){
  try{ await navigator.clipboard.writeText(text); toast("Đã sao chép"); return; }catch(e){}
  const ta=document.createElement("textarea"); ta.value=text; ta.style.position="fixed"; ta.style.opacity="0"; document.body.appendChild(ta); ta.select();
  try{ document.execCommand("copy"); toast("Đã sao chép"); }catch(e){ toast("Không sao chép được, hãy sao chép thủ công"); }
  ta.remove();
}
const parseHM = s => { const m=/^(\d{1,2}):(\d{2})$/.exec(s||""); return m ? (+m[1])*60+(+m[2]) : 630; };
/* Ngày (YYYY-MM-DD) và giờ theo giờ Việt Nam (UTC+7, không đổi giờ mùa hè) */
const isDayKey = k => /^\d{4}-\d{2}-\d{2}$/.test(k||"");
const pad2 = n => String(n).padStart(2,"0");
function addDays(key,n){ const [y,m,d]=key.split("-").map(Number), t=new Date(Date.UTC(y,m-1,d+n)); return `${t.getUTCFullYear()}-${pad2(t.getUTCMonth()+1)}-${pad2(t.getUTCDate())}`; }
function vnMs(key,hm){ const [y,m,d]=key.split("-").map(Number), mins=parseHM(hm); return Date.UTC(y,m-1,d,Math.floor(mins/60),mins%60)-7*36e5; }
function vnParts(ms){ const t=new Date(ms+7*36e5); return { key:`${t.getUTCFullYear()}-${pad2(t.getUTCMonth()+1)}-${pad2(t.getUTCDate())}`, hm:`${pad2(t.getUTCHours())}:${pad2(t.getUTCMinutes())}` }; }
const ddmm = key => `${key.slice(8,10)}/${key.slice(5,7)}`;
// "hôm nay" / "ngày mai" / "ngày 03/12" so với hôm nay thật
function dayWord(key){ const t=vnNow().key; return key===t?"hôm nay":key===addDays(t,1)?"ngày mai":key===addDays(t,-1)?"hôm qua":`ngày ${ddmm(key)}`; }
const cap = s => s.charAt(0).toUpperCase()+s.slice(1);
// "10:30" nếu là hôm nay, "10:30 ngày mai", "10:30 ngày 03/12"
function timeLabel(ms){ const p=vnParts(ms), w=dayWord(p.key); return w==="hôm nay"?p.hm:`${p.hm} ${w}`; }
const uidShort = () => Math.random().toString(36).slice(2,8);

/* VietQR (chuẩn NAPAS / EMVCo) */
const tlv = (id,v) => id+String(v.length).padStart(2,"0")+v;
function crc16(s){ let c=0xFFFF; for(let i=0;i<s.length;i++){ c^=s.charCodeAt(i)<<8; for(let j=0;j<8;j++) c=(c&0x8000)?((c<<1)^0x1021)&0xFFFF:(c<<1)&0xFFFF; } return c.toString(16).toUpperCase().padStart(4,"0"); }
function vietqr(bin,acc,amount,info){
  const m=tlv("00","A000000727")+tlv("01",tlv("00",bin)+tlv("01",acc))+tlv("02","QRIBFTTA");
  const p=tlv("00","01")+tlv("01",amount?"12":"11")+tlv("38",m)+tlv("53","704")+(amount?tlv("54",String(Math.round(amount))):"")+tlv("58","VN")+(info?tlv("62",tlv("08",info.slice(0,25))):"")+"6304";
  return p+crc16(p);
}
// Nội dung CK (tối đa 25 ký tự, không dấu): một bữa "COM 0612 TEN"
const dayInfo = day => ascii(`COM ${day.slice(8,10)}${day.slice(5,7)} ${S.myName}`).slice(0,25);
/* Trả gộp: ghi rõ các ngày để admin đối chiếu sao kê, gọn dần cho vừa 25 ký tự:
   "COM 1 3 4T12 NGUYEN VAN A" → "COM 1 3 4T12 A" (tên gọi) → "COM 5 BUA 1T12 8T12 A" */
function debtInfo(days){
  days=[...days].sort(); if(days.length===1) return dayInfo(days[0]);
  const full=ascii(S.myName), given=full.split(" ").pop()||"";
  const byM=[]; for(const d of days){ const m=+d.slice(5,7), last=byM[byM.length-1]; if(last?.m===m) last.d.push(+d.slice(8,10)); else byM.push({m,d:[+d.slice(8,10)]}); }
  const grp=byM.map(x=>`${x.d.join(" ")}T${x.m}`).join(" "), dm=d=>`${+d.slice(8,10)}T${+d.slice(5,7)}`;
  const c=[`COM ${grp} ${full}`,`COM ${grp} ${given}`,`COM ${days.length} BUA ${dm(days[0])} ${dm(days[days.length-1])} ${given}`];
  return (c.find(s=>s.length<=25)||c[2]).slice(0,25);
}
// Nội dung người dùng tự sửa: chỉ giữ chữ không dấu / số / dấu cách (ngân hàng hay bỏ ký tự khác), tối đa 25
const cleanInfo = s => ascii(s).slice(0,25);
function qrSvg(text){
  if(typeof window.qrcode!=="function") return null;
  try{ const q=window.qrcode(0,"M"); q.addData(text); q.make(); return q.createSvgTag({cellSize:4,margin:0,scalable:true}); }catch(e){ return null; }
}

/* Lưu mã QR thành ảnh PNG để quét từ thư viện ảnh trong MoMo / app ngân hàng */
async function saveQr(btn){
  const svg=btn?.closest("section")?.querySelector(".qr-box svg") || $(".qr-box svg"); if(!svg){ toast("Chưa có mã QR"); return; }
  const src=new XMLSerializer().serializeToString(svg);
  const img=new Image(); img.src="data:image/svg+xml;charset=utf-8,"+encodeURIComponent(src);
  try{ await img.decode(); }catch(e){ toast("Không tạo được ảnh QR"); return; }
  const size=720, pad=48, c=document.createElement("canvas"); c.width=c.height=size;
  const g=c.getContext("2d"); g.fillStyle="#fff"; g.fillRect(0,0,size,size); g.imageSmoothingEnabled=false;
  g.drawImage(img,pad,pad,size-2*pad,size-2*pad);
  const blob=await new Promise(r=>c.toBlob(r,"image/png")); if(!blob){ toast("Không tạo được ảnh QR"); return; }
  const file=new File([blob],`qr-chuyen-khoan-${dayKey()}.png`,{type:"image/png"});
  // Điện thoại: mở bảng chia sẻ (có "Lưu hình ảnh"); máy tính: tải file
  if(navigator.canShare?.({files:[file]})){
    try{ await navigator.share({files:[file]}); return; }catch(e){ if(e.name==="AbortError") return; }
  }
  const a=document.createElement("a"); a.href=URL.createObjectURL(blob); a.download=file.name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(()=>URL.revokeObjectURL(a.href),5000); toast("Đã lưu ảnh QR");
}

/* Đọc menu dạng chữ: "Cơm gà 35k", "Cơm sườn 40.000".
   ocr=true: chữ đọc từ ảnh (nhiều nhiễu) → chỉ nhận giá có "k/đ" hoặc ≥ 1.000, ghép dòng tên bị xuống dòng, bỏ ngày / số điện thoại. */
const PRICE_RE = /(\d{1,3}(?:[.,]\d{3})+|\d+)\s*(k|K|nghìn|ngàn|đ|d|vnđ|vnd|VND|VNĐ)?\s*$/;
// OCR: giá có thể nằm giữa dòng, chữ K hay bị đọc thành Ñ/Ķ…; phần sau giá thường là rác
const OCR_PRICE_RE = /(?:^|[^\d])(\d{2,3})\s*[kKÑñĶķ](?![\p{L}])|(?:^|[^\d])(\d{2,3}[.,]000)(?!\d)/u;
// Từ "thật": có nguyên âm, dài ≥ 2, không lẫn số / ký tự lạ
const realWord = w => w.length>=2 && /[aăâeêioôơuưyáàảãạắằẳẵặấầẩẫậéèẻẽẹếềểễệíìỉĩịóòỏõọốồổỗộớờởỡợúùủũụứừửữựýỳỷỹỵ]/i.test(w) && /^[\p{L}]+$/u.test(w);
function ocrClean(line){
  let t=line.replace(/\([^)]*\)?/g," ") // ghi chú trong ngoặc
    .replace(/(\d)[Oo](?=\d|\s*[kK]\b)/g,"$10").replace(/[Oo](\d)/g,"0$1")
    .replace(/[^\p{L}\d\s.,]/gu," ").replace(/\s+/g," ").trim();
  // bỏ từ rác ở đầu dòng (ký hiệu số thứ tự, chữ lẻ)
  const w=t.split(" "); while(w.length && !realWord(w[0]) && !/^\d/.test(w[0])) w.shift();
  return w.join(" ");
}
const isHeader = l => { const L=(l.match(/\p{L}/gu)||[]).join(""); return L.length>=3 && L===L.toUpperCase(); };
function parseMenuText(text,{ocr=false}={}){
  const out=[]; let pendingName="", last=null;
  const clean = l => l.replace(/[|©®@#*_~=<>«»“”"]/g," ")
    .replace(/^[\s\-•.)①②③④⑤⑥⑦⑧⑨]+/,"").replace(/^\d{1,2}\s*[.):]?\s+(?=\D)/,"").replace(/\s+/g," ").trim();
  for(let raw of String(text||"").split(/\n+/)){
    if(ocr && (/\d{1,2}[./-]\d{1,2}[./-]\d{2,4}/.test(raw) || /\d{8,}/.test(raw.replace(/[\s.]/g,"")))){ pendingName=""; last=null; continue; } // ngày, số điện thoại
    const line=ocr?ocrClean(raw):clean(raw); if(!line) { last=null; continue; }
    let name, price=0;
    if(ocr){
      const m=OCR_PRICE_RE.exec(line);
      if(m){ price=m[1]?+m[1]*1000:+m[2].replace(/[.,]/g,""); name=line.slice(0,m.index+(m[0].match(/^[^\d]/)?1:0)); }
      else name=line;
      // tên = các từ "thật" liên tiếp (bỏ chữ rác lẻ)
      // Cắt tại từ VIẾT HOA đầu tiên (tiêu đề / rác lẫn vào cuối dòng), trừ khi cả tên đều viết hoa
      const ws=name.split(" ").filter(w=>realWord(w));
      const cut=ws.findIndex((w,i)=>i>0 && w.length>=2 && w===w.toUpperCase() && ws[0]!==ws[0].toUpperCase());
      name=(cut>0?ws.slice(0,cut):ws).join(" ").trim();
    } else {
      const m=PRICE_RE.exec(line);
      name=m?line.slice(0,m.index).replace(/[\s:\-–—.…]+$/,"").trim():line;
      if(m){
        const unit=m[2]||""; price=+m[1].replace(/[.,]/g,"");
        if(/^k$/i.test(unit)||/ngh|ngà/.test(unit)) price*=1000; else if(price<1000) price*=1000;
      }
    }
    if(price>2000000 || price<1000) price=0;
    const letters=(name.match(/\p{L}/gu)||[]).length, lower=/^\p{Ll}/u.test(name);
    if(price && letters>=2){
      // Tên bị xuống dòng trước giá ("Má đùi gà nướng" / "sốt nấm đông cô 40K"): dòng có giá bắt đầu bằng chữ thường
      out.push(last={id:uidShort(),name:(ocr&&lower&&pendingName?pendingName+" ":"")+name,price}); pendingName=""; continue;
    }
    if(price && !letters && pendingName){ out.push(last={id:uidShort(),name:pendingName,price}); pendingName=""; continue; } // giá nằm riêng một dòng
    if(!ocr || letters<3 || isHeader(name)){ pendingName=""; last=null; continue; }
    // Dòng chữ không giá ngay sau một món, viết thường ở đầu → phần tên bị xuống dòng của món đó
    if(last && lower && name.length<=40){ last.name=(last.name+" "+name).slice(0,120); last=null; pendingName=""; }
    else { pendingName=name.length<=60 ? name : ""; last=null; }
  }
  return out.map(i=>({...i,name:i.name.replace(/\s+/g," ").trim().slice(0,120)})).filter(i=>i.name);
}

/* Nén ảnh menu thành JPEG nhỏ để lưu trong Firestore (giới hạn 1 MB/tài liệu) */
function compressImage(file, maxSide=1280, quality=0.7){
  return new Promise((res,rej)=>{
    const img=new Image(), url=URL.createObjectURL(file);
    img.onload=()=>{
      const k=Math.min(1,maxSide/Math.max(img.width,img.height));
      const c=document.createElement("canvas"); c.width=Math.round(img.width*k); c.height=Math.round(img.height*k);
      c.getContext("2d").drawImage(img,0,0,c.width,c.height); URL.revokeObjectURL(url);
      res(c.toDataURL("image/jpeg",quality));
    };
    img.onerror=()=>{ URL.revokeObjectURL(url); rej(new Error("Ảnh không đọc được")); };
    img.src=url;
  });
}

/* ---------- Firebase ---------- */
const configured = !/DAN_API_KEY/.test(firebaseConfig.apiKey);
let app, auth, fs;
if(configured){
  app=initializeApp(firebaseConfig);
  if(APP_CHECK_SITE_KEY){
    import("https://www.gstatic.com/firebasejs/10.12.2/firebase-app-check.js")
      .then(ac=>ac.initializeAppCheck(app,{provider:new ac.ReCaptchaV3Provider(APP_CHECK_SITE_KEY),isTokenAutoRefreshEnabled:true}))
      .catch(e=>console.warn("App Check:",e));
  }
  auth=getAuth(app);
  // Lưu dữ liệu vào máy: lần mở sau hiện menu ngay, không chờ mạng
  // Không dùng bộ nhớ đệm IndexedDB: trên Safari/iPhone nó hay làm Firestore treo hẳn sau một lần ghi
  // ("INTERNAL ASSERTION FAILED"), khiến app không tải được dữ liệu. Dữ liệu mỗi ngày rất nhỏ nên tải thẳng vẫn nhanh.
  try{ fs=initializeFirestore(app,{localCache:memoryLocalCache()}); }
  catch(e){ fs=getFirestore(app); }
}
const skeleton = () => `${S.slow?`<p class="note lock"><span aria-hidden="true">📶</span><span>Mạng chậm, đang thử kết nối lại… <button class="link" data-act="reload" style="padding:0">Tải lại</button></span></p>`:""}<div class="sk" aria-hidden="true"><i></i><i></i><i></i><i></i></div><span class="sr">Đang tải</span>`;

/* ---------- state ---------- */
const S = {
  today: vnNow(), day:null, tab:"order", authUser:null, authReady:false,
  uid:null, myName:"", isAdmin:false,
  settings:null, menu:null, orders:{}, users:{}, loaded:{menu:false,orders:false},
  images:null, imagesDay:null, imagesLoading:false,
  cart:{}, note:"", cartDirty:false,
  draft:null, editing:false, imgDraft:null, setDraft:null, setDirty:false, busy:false
};
/* Ngày đang nhận đơn do admin chọn (config/current.day), KHÔNG tự đổi khi qua ngày mới:
   menu cũ vẫn hiện cho tới khi admin đăng menu ngày khác hoặc xoá menu. */
const defaultDay = () => { const d=lsGet("activeDay"); return isDayKey(d) ? d : vnNow().key; };
const dayKey = () => S.day || (S.day=defaultDay());
// Đơn theo ngày: days/{ngày}/orders/{uid} — chỉ tải đơn của ngày đang nhận đơn, không tải lịch sử
const orderRef = uid => doc(fs,"days",dayKey(),"orders",uid);
// Giờ chốt của menu (admin chọn ngày + giờ). Menu cũ chưa có closeAt thì lấy giờ chốt mặc định của ngày đó.
const closeAt = () => +S.menu?.closeAt || vnMs(dayKey(), S.settings?.deadline || "10:30");
function isLocked(){
  const st=S.menu?.status||"auto";
  if(st==="open") return false;
  if(st==="closed") return true;
  return Date.now() >= closeAt();
}
// Tên món và giá lấy theo menu (không tin số liệu người dùng tự ghi), tổng tiền tính lại.
// Món không còn trong menu (admin đã bỏ / đổi sang menu khác) thì không tính.
// Dữ liệu đơn do người dùng ghi: phần tử lỗi (null, chuỗi, id "__proto__"…) bị bỏ qua, không làm hỏng trang.
function normOrder(uid,x){
  if(!x || typeof x!=="object" || !Array.isArray(x.items)) return null;
  const byId=new Map((S.menu?.items||[]).map(i=>[i.id,i]));
  const items=x.items.map(i=>{
    if(!i || typeof i!=="object" || typeof i.id!=="string") return null;
    const m=byId.get(i.id), qty=Math.max(0,Math.round(+i.qty||0));
    return m&&qty?{id:i.id,name:m.name,price:m.price,qty}:null;
  }).filter(Boolean);
  if(!items.length) return null;
  return {...x,uid,items,total:items.reduce((a,i)=>a+i.qty*i.price,0)};
}
const myDay = () => normOrder(S.uid,S.orders[S.uid]);
const todayOrders = () => Object.entries(S.orders).map(([uid,x])=>normOrder(uid,x)).filter(Boolean);

/* ---------- header ---------- */
const firstName = () => (S.myName||"").trim().split(/\s+/).pop() || "bạn";
const dateLabel = (key=dayKey()) => { const [y,m,d]=key.split("-").map(Number), wd=new Date(Date.UTC(y,m-1,d)).getUTCDay(); return `${WEEKDAYS[wd]}, ${ddmm(key)}`; };
function greeting(){ const h=Math.floor(vnNow().mins/60); return h<11?"Chào buổi sáng":h<14?"Chào buổi trưa":h<18?"Chào buổi chiều":"Chào buổi tối"; }
function renderHeader(){
  $("#helloSub").textContent = S.authUser ? `${greeting()} 👋` : "BonBon";
  $("#whoName").textContent = S.authUser ? firstName() : "Cơm trưa";
  $("#signOut").textContent = firstName().charAt(0).toUpperCase();
  $("#bellDot").hidden = !(["default","ios-install"].includes(pushState()) || S.pushErr);
  const clock=$("#clock"), txt=$("#clockText");
  if(!clock || !txt) return;
  const set=(cls,text)=>{ clock.className="status"+(cls?" "+cls:""); txt.textContent=text; };
  const i=statusInfo(); set(i.cls,i.text);
}
// Trạng thái nhận đơn: dùng ở thẻ hero (tab Chọn món) và bảng điều khiển (tab Quản lý)
function statusInfo(){
  if(!S.menu) return {cls:"",text:"Chưa có menu",open:false};
  const st=S.menu.status||"auto", dl=timeLabel(closeAt());
  if(isLocked()) return {cls:"",text:st==="closed"?"Đã chốt đơn":`Đã chốt lúc ${dl}`,open:false};
  const left=Math.ceil((closeAt()-Date.now())/60000);
  if(st==="open" && left<=0) return {cls:"open",text:"Đang mở thêm giờ",open:true};
  if(left>=24*60) return {cls:"open",text:`Chốt lúc ${dl}`,open:true};
  const h=Math.floor(left/60), m=left%60;
  return {cls:left<=15?"open urgent":"open",text:`Còn ${h?h+"g ":""}${m} phút · chốt ${dl}`,open:true};
}
setInterval(()=>{
  const n=vnNow();
  // Qua ngày mới: chỉ đổi nhãn "hôm nay / ngày mai", KHÔNG xoá menu đang có (admin tự đăng menu mới hoặc xoá)
  const newDay=n.key!==S.today.key; S.today=n;
  const was=S._locked; S._locked=isLocked(); renderHeader();
  if(newDay || (was!==S._locked && S.tab==="order")) safeRender();
},30000);

/* ---------- render plumbing ---------- */
let pending=false;
const editing = () => { const a=document.activeElement; return a && $("#view").contains(a) && /INPUT|TEXTAREA|SELECT/.test(a.tagName); };
function safeRender(){ if(editing()){ pending=true; return; } render(); }
// Đang gõ (bàn phím mở): ẩn tab bar + giỏ hàng để không che ô nhập và nút bấm
const typingEl = el => el && /INPUT|TEXTAREA|SELECT/.test(el.tagName) && !["checkbox","radio","file","button"].includes(el.type);
document.addEventListener("focusin",e=>{ if(typingEl(e.target)) document.body.classList.add("typing"); });
document.addEventListener("focusout",()=>setTimeout(()=>{ if(!typingEl(document.activeElement)) document.body.classList.remove("typing"); },50));
$("#view").addEventListener("focusout",()=>{ if(pending) setTimeout(()=>{ if(!editing()){ pending=false; render(); } },0); });

function render(){
  renderHeader();
  const v=$("#view");
  $("#who").hidden=!S.authUser; $("#tabs").hidden=!S.authUser;
  if(!configured){ window.__appStarted=true; v.innerHTML=`<div class="empty"><h3>Chưa cấu hình Firebase</h3><p>Mở file config.js, dán cấu hình Firebase và email admin rồi tải lại trang. Hướng dẫn nằm trong README.md.</p></div>`; $("#bar").hidden=true; return; }
  if(!S.authReady){ v.innerHTML=skeleton(); return; }
  window.__appStarted=true;
  if(!S.authUser){ v.innerHTML=signInView(); $("#bar").hidden=true; return; }
  document.querySelectorAll(".tab").forEach(b=>b.setAttribute("aria-selected", String(b.dataset.tab===S.tab)));
  $("#adminTab").hidden=!S.isAdmin;
  const body = S.tab==="order" ? orderView() : S.tab==="summary" ? summaryView() : S.tab==="me" ? meView() : adminView();
  v.innerHTML = loadErrBanner() + body;
  updateBar(); renderHeader();
}
$("#tabs").addEventListener("click",e=>{
  const b=e.target.closest(".tab"); if(!b) return;
  S.tab=b.dataset.tab; pending=false; render(); window.scrollTo({top:0});
});

function signInView(){
  return `<section class="signin">
    <img src="icons/icon-512.png" alt="BonBon cơm trưa" width="132" height="132">
    <h1>Cơm trưa BonBon</h1>
    <p>Chọn món trong vài giây, quét QR là xong. Dùng tài khoản Google${ALLOWED_DOMAIN?` @${esc(ALLOWED_DOMAIN)}`:""}.</p>
    <button class="gbtn press" data-act="signIn"><svg width="22" height="22" viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>Tiếp tục với Google</button>
    <div class="perks"><span><i>🍱</i>Chọn món</span><span><i>📲</i>Quét QR</span><span><i>🔔</i>Báo menu mới</span></div>
  </section>`;
}
/* Emoji minh hoạ theo tên món */
// Icon theo tên món: worker/src/auto.js (dishIcon) để test được cùng luật món chay / món mặn
const thumb = (name,i) => `<span class="thumb t${i%6}" aria-hidden="true">${dishIcon(name)}</span>`;

/* ---------- order tab ---------- */
function orderView(){
  if(!S.loaded.menu||!S.loaded.orders) return skeleton();
  const saved=myDay();
  const hero = (title, art="🍱") => `<section class="hero"><span class="hero-art" aria-hidden="true">${art}</span>
    <p class="hero-k">${esc(dateLabel())}</p><h1>${title}</h1>
    <span class="status" id="clock"><span class="dot"></span><span id="clockText"></span></span></section>`;
  if(!S.menu || !(S.menu.items||[]).length){
    return hero(`Menu đang được chuẩn bị`,"⏳") + debtHint()
      + `<div class="empty"><div class="art">🍳</div><h3>Chưa có menu</h3><p>${S.isAdmin?"Đăng menu để mọi người bắt đầu chọn món.":"Có menu là trang này tự cập nhật, không cần tải lại."}</p>${S.isAdmin?`<button class="btn press" data-act="goAdmin">Đăng menu</button>`:""}</div>${notifyPanel()}`;
  }
  const locked=isLocked() && !S.isAdmin;
  if(!S.cartDirty){ S.cart={}; (saved?.items||[]).forEach(i=>S.cart[i.id]=i.qty); S.note=saved?.note||""; }
  let h=hero(saved?.items?.length ? `Ngon miệng nhé, ${esc(firstName())}!` : `${cap(dayWord(dayKey()))} ăn gì, ${esc(firstName())}?`, saved?.items?.length?"😋":"🍱");
  if(S.menu.note) h+=`<p class="note"><span aria-hidden="true">📣</span><span>${esc(S.menu.note)}</span></p>`;
  if(locked) h+=`<p class="note lock"><span aria-hidden="true">🔒</span><span>Đã chốt đơn. Muốn đổi món thì nhắn admin.</span></p>`;
  h+=notifyPanel();
  h+=debtHint();
  if(saved && saved.items?.length) h+=ticketView(saved);
  const imgCount=S.menu.imageCount ?? (S.menu.images||[]).length;
  h+=suggestCard(locked);
  h+=`<div class="sec"><h2>${saved?"Đổi món":`Menu ${esc(dayWord(dayKey()))}`}</h2><span>${S.menu.items.length} món</span></div>`;
  h+=`<ul class="menu">`;
  S.menu.items.forEach((it,idx)=>{
    const q=S.cart[it.id]||0;
    h+=`<li class="item${q?" on":""}" data-id="${esc(it.id)}">
      <button class="item-main" data-act="pick" ${locked?"disabled":""}>${thumb(it.name,idx)}<span class="item-txt"><span class="item-name">${esc(it.name)}</span><span class="price num">${money(it.price)}</span></span></button>
      <div class="ctrl" role="group" aria-label="Số lượng ${esc(it.name)}">
        <button class="press" data-act="dec" aria-label="Bớt một" ${locked?"disabled":""}>−</button>
        <output class="num">${q}</output>
        <button class="press" data-act="inc" aria-label="Thêm một" ${locked?"disabled":""}>+</button>
      </div>
    </li>`;
  });
  h+=`</ul>`;
  if(imgCount){
    const imgs=currentImages();
    h+=`<details class="photos" data-photos${S.photosOpen?" open":""}><summary>🖼️ Xem ảnh menu gốc (${imgCount})</summary>${imgs?imgsHtml(imgs,"Ảnh menu"):`<p class="hint">Đang tải ảnh…</p>`}</details>`;
  }
  h+=`<div class="sec"><h2>Ghi chú cho quán</h2></div><textarea id="note" rows="2" aria-label="Ghi chú cho quán" placeholder="Ít cơm, không hành…" ${locked?"disabled":""}>${esc(S.note)}</textarea>`;
  return h;
}
/* Ảnh menu: tách khỏi doc menu, chỉ tải khi cần (mở "Xem ảnh" hoặc vào tab Quản lý) */
const safeImg = u => typeof u==="string" && /^data:image\/(jpeg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(u);
const imgsHtml = (list,alt) => list.filter(safeImg).map((u,i)=>`<img src="${esc(u)}" alt="${esc(alt)} ${i+1}" loading="lazy" decoding="async">`).join("");
function currentImages(){
  if(Array.isArray(S.menu?.images)) return S.menu.images; // menu cũ còn lưu ảnh trong doc
  return S.imagesDay===dayKey() ? S.images : null;
}
async function loadImages(){
  const day=dayKey();
  if(!S.menu || currentImages() || S.imagesLoading) return;
  S.imagesLoading=true;
  try{
    const s=await getDoc(doc(fs,"menuImages",day));
    if(day===dayKey()){ S.images=s.exists()?(s.data().images||[]):[]; S.imagesDay=day; safeRender(); }
  }catch(e){ console.warn("menuImages:",e.code||e); }
  S.imagesLoading=false;
}
/* Nút mở app ngân hàng (deeplink dl.vietqr.io, điền sẵn nếu app hỗ trợ) và MoMo */
function payApps(st,bank,amount,info){
  const apps=BANKS.filter(b=>b[3]), mine=lsGet("bankApp")||"";
  const app=apps.find(b=>b[3]===mine);
  let bankBtn;
  // Kiểm tra lại dữ liệu từ Firestore trước khi đưa vào link (không tin dữ liệu đã lưu)
  const am=Math.round(+amount), safe=bank && /^\d{4,19}$/.test(String(st.accountNo||"")) && Number.isFinite(am) && am>0 && am<1e9;
  if(app && safe){
    const q=new URLSearchParams({app:app[3],ba:`${st.accountNo}@${bank[2]}`,am:String(am),tn:ascii(info).slice(0,25),url:location.origin+location.pathname});
    if(st.accountName) q.set("bn",ascii(st.accountName).slice(0,50));
    bankBtn=`<a class="btn small press" href="https://dl.vietqr.io/pay?${q}" target="_blank" rel="noopener noreferrer" data-act="openPay" data-auto="${AUTOFILL.has(app[3])?1:""}" data-v="${esc(info)}">🏦 Mở ${esc(app[0])}</a>`;
  } else bankBtn=`<span class="btn small" aria-disabled="true" style="opacity:.45;box-shadow:none">🏦 Mở app ngân hàng</span>`;
  // Đã chọn app (lưu trên máy) thì ẩn ô chọn, chỉ hiện link "Đổi"
  const pick=!app||S.pickBankApp;
  return `<div class="pay-apps">
    ${pick?`<label class="pay-pick"><span>App ngân hàng của bạn</span>
      <select id="bankApp"><option value="">Chọn app…</option>${apps.map(b=>`<option value="${b[3]}"${b[3]===mine?" selected":""}>${esc(b[0])}${AUTOFILL.has(b[3])?" (tự điền)":""}</option>`).join("")}</select></label>`
    :`<p class="pay-cur">App ngân hàng: <b>${esc(app[0])}</b> <button class="link" data-act="pickBankApp" style="padding:0">Đổi</button></p>`}
    <div class="pay-btns">${bankBtn}<a class="btn small momo press" href="momo://app" data-act="openPay" data-v="${esc(info)}">💜 Mở MoMo</a></div>
    <button class="btn small block press" data-act="saveQr">📥 Lưu ảnh QR</button>
    <p class="hint">${app&&AUTOFILL.has(app[3])?`${esc(app[0])} sẽ tự điền STK, số tiền và nội dung.`:`MoMo${app?` và ${esc(app[0])}`:""} chưa hỗ trợ tự điền: bấm <b>Lưu ảnh QR</b>, rồi trong app chọn <b>Quét mã → chọn ảnh</b> để tự điền đủ thông tin. Nội dung CK cũng được chép sẵn khi bấm mở app.`}</p>
  </div>`;
}
// Mã QR + thông tin chuyển khoản + nút mở app (dùng cho một bữa và cho trả gộp)
function payBlock(amount,info){
  const st=S.settings||{}, bank=BANKS.find(b=>b[1]===st.bankBin);
  if(!st.bankBin || !st.accountNo) return `<p class="t-note">Admin chưa nhập tài khoản nhận tiền nên chưa có mã QR.</p>`;
  const svg=qrSvg(vietqr(st.bankBin,st.accountNo,amount,info));
  return `<div class="pay">
      <div class="qr-box">${svg||`<p>Chưa hiện được mã QR, chuyển khoản theo thông tin bên cạnh.</p>`}</div>
      <dl>
        <div><dt>Ngân hàng</dt><dd>${esc(bank?bank[0]:st.bankBin)}</dd></div>
        <div><dt>Số tài khoản</dt><dd class="num">${esc(st.accountNo)}<button class="copy" data-act="copyAcc">Chép</button></dd></div>
        ${st.accountName?`<div><dt>Chủ tài khoản</dt><dd>${esc(st.accountName)}</dd></div>`:""}
        <div><dt>Nội dung</dt><dd>${esc(info)}<button class="copy" data-act="copyInfo" data-v="${esc(info)}">Chép</button></dd></div>
      </dl>
    </div>${payApps(st,bank,amount,info)}`;
}
function ticketView(d){
  const pay = d.paid ? "" : payBlock(d.total,dayInfo(dayKey()));
  const status = d.paid ? `<span class="chip">Đã thanh toán</span>` : d.paidClaim ? `<span class="chip wait">Chờ admin xác nhận</span>` : `<span class="chip no">Chưa thanh toán</span>`;
  const n=d.items.reduce((a,i)=>a+i.qty,0);
  const claim = (!d.paid && !d.paidClaim) ? `<button class="btn block press" data-act="claimPaid">✅ Tôi đã chuyển khoản</button>` : "";
  const cancel = (!isLocked()||S.isAdmin) ? `<button class="link muted" data-act="cancel">Huỷ đơn</button>` : "";
  return `<section class="ticket" aria-label="Đơn của bạn">
    <div class="t-head"><div><p class="t-title">Đơn của bạn · ${n} phần${d.auto?` · 🤖 tự đặt`:""}</p><p class="t-total num">${money(d.total)}</p></div>${status}</div>
    <ul class="lines">${d.items.map(i=>`<li><span>${i.qty} × ${esc(i.name)}</span><span class="num">${money(i.price*i.qty)}</span></li>`).join("")}</ul>
    ${d.note?`<p class="t-note">📝 ${esc(d.note)}</p>`:""}
    ${pay}
    ${claim||cancel?`<div class="t-foot">${claim}${cancel}</div>`:""}
  </section>`;
}
/* Công nợ: các bữa chưa trả (mọi ngày), trả gộp một lần (nội dung CK ghi các ngày, xem debtInfo) */
/* Giá thật của một bữa = số lượng × giá trong menu của chính ngày đó. KHÔNG tin "total" / "price" lưu trong đơn:
   người dùng tự ghi đơn nên có thể sửa thành 0đ.
   Tiết kiệm lượt đọc (gói free): giá menu của ngày đã chốt không bao giờ đổi nữa nên giữ luôn trên máy (chỉ id + tên + giá,
   ~130 ngày). Mỗi ngày cũ chỉ tốn 1 lượt đọc một lần cho mỗi máy (2 lượt nếu menu đã bị xoá), mở app lại không đọc nữa. */
const menuCache=new Map(), menuLoading=new Map();
const MENU_KEEP=130;
let menuDisk=null;
function menuSaved(){
  if(!menuDisk){ try{ const c=JSON.parse(lsGet("menuPrices")||"null"); menuDisk=c?.v===1&&c.days?c.days:{}; }catch(e){ menuDisk={}; } }
  return menuDisk;
}
function menuRemember(d,m){
  if(!settledDay(d)) return; // ngày còn nhận đơn: admin còn sửa giá được, không giữ
  const st=menuSaved(), cut=addDays(vnNow().key,-MENU_KEEP);
  st[d]=m?{items:(m.items||[]).map(i=>({id:String(i.id),name:String(i.name||"").slice(0,120),price:toInt(i.price)}))}:null;
  for(const k of Object.keys(st)) if(k<cut) delete st[k];
  lsSet("menuPrices",JSON.stringify({v:1,days:st}));
}
function menuOf(day){ // undefined = chưa tải, null = không có menu
  if(day===dayKey() && S.menu) return S.menu;
  if(!menuCache.has(day) && settledDay(day) && day in menuSaved()) menuCache.set(day,menuSaved()[day]);
  return menuCache.get(day);
}
// Bản giá lưu lúc admin xoá menu (cùng collection menus, ID không phải dạng ngày nên không ai nhầm là menu đang mở)
const priceDoc = day => doc(fs,"menus",day+"-prices");
function loadMenus(days){
  const need=[...new Set(days)].filter(d=>isDayKey(d) && menuOf(d)===undefined);
  return Promise.all(need.map(d=>{
    if(!menuLoading.has(d)) menuLoading.set(d,getDoc(doc(fs,"menus",d))
      .then(async x=>{ const m=x.exists()?x.data():await getDoc(priceDoc(d)).then(p=>p.exists()?p.data():null); menuCache.set(d,m); menuRemember(d,m); })
      .catch(e=>{ console.warn("menu "+d+":",e.code||e); menuCache.set(d,null); }) // lỗi mạng: chỉ nhớ trong phiên, không ghi xuống máy
      .finally(()=>menuLoading.delete(d)));
    return menuLoading.get(d);
  }));
}
// Gọi trong lúc vẽ: tải menu còn thiếu rồi vẽ lại một lần (lỗi thì coi như không có menu, không lặp)
function wantMenus(days){ const n=[...new Set(days)].filter(d=>isDayKey(d) && menuOf(d)===undefined && !menuLoading.has(d)); if(n.length) loadMenus(n).then(()=>safeRender()); }
const toInt = v => Math.max(0,Math.round(+v||0));
function costOf(o){
  const items=Array.isArray(o?.items)?o.items.filter(i=>i&&typeof i==="object"):[], m=menuOf(o?.day);
  const stored=items.reduce((a,i)=>a+toInt(i.price)*toInt(i.qty),0);
  if(!m) return {total:stored, pending:m===undefined, bad:stored!==toInt(o?.total)}; // menu xoá từ trước bản này (chưa có bản giá): đành theo giá lưu trong đơn
  const byId=new Map((m.items||[]).map(i=>[i.id,i]));
  const total=items.reduce((a,i)=>{ const x=byId.get(i.id); return a+(x?toInt(x.price)*toInt(i.qty):0); },0);
  return {total, bad:total!==toInt(o?.total)};
}
const priced = list => list.map(o=>{ const c=costOf(o); return {...o,total:c.total,bad:c.bad}; });
function myDebt(){
  const today=myDay();
  wantMenus((S.debt||[]).map(o=>o.day));
  const list=priced(S.debt||[]).map(o=>o.day===dayKey()&&today?{...o,total:today.total}:o)
    .filter(o=>o.total>0).sort((a,b)=>a.day.localeCompare(b.day));
  return {list,total:list.reduce((a,o)=>a+o.total,0)};
}
// Tab Chọn món chỉ nhắc ngắn; trả từng bữa / trả gộp nằm ở tab Cá nhân → Từng bữa
function debtHint(){
  // Bữa đã báo chuyển (chờ admin xác nhận) không tính là còn nợ ở lời nhắc này
  const other=myDebt().list.filter(o=>o.day!==dayKey() && !o.paidClaim); if(!other.length) return "";
  return `<button class="note lock debt-hint press" data-act="goPay"><span aria-hidden="true">💸</span><span>Bạn còn ${other.length} bữa chưa trả (${money(other.reduce((a,o)=>a+(+o.total),0))}) <u>Xem & trả</u></span></button>`;
}
function cartTotals(){ let n=0,t=0; for(const it of (S.menu?.items||[])){ const q=S.cart[it.id]||0; n+=q; t+=q*it.price; } return {n,t}; }
function updateBar(){
  const bar=$("#bar");
  if(!S.authUser||S.tab!=="order"||!S.menu||!(S.menu.items||[]).length){ bar.hidden=true; return; }
  const {n,t}=cartTotals(), saved=myDay(), locked=isLocked()&&!S.isAdmin;
  bar.hidden=false;
  $("#barCount").textContent=n; $("#barCount").hidden=!n;
  $("#barTotal").textContent=money(t);
  $("#barSub").textContent=n?`${n} phần`:"Chưa chọn món";
  const btn=$("#barBtn");
  btn.textContent = saved ? (S.cartDirty?"Lưu thay đổi":"Đã đặt") : (n?`Đặt ${n} phần`:"Đặt món");
  btn.disabled = locked || !n || (saved && !S.cartDirty) || S.busy;
}
function updateItemRow(id){
  const li=document.querySelector(`.item[data-id="${CSS.escape(id)}"]`); if(!li) return;
  const q=S.cart[id]||0; li.classList.toggle("on",q>0); li.querySelector("output").textContent=q;
}

/* ---------- tab Cá nhân: báo cáo chi tiêu tháng + khảo sát khẩu vị + gợi ý món ---------- */
const ymOf = key => key.slice(0,7);
const monthLabel = ym => `Tháng ${+ym.slice(5)}/${ym.slice(0,4)}`;
const addMonths = (ym,n) => { const [y,m]=ym.split("-").map(Number), t=new Date(Date.UTC(y,m-1+n,1)); return `${t.getUTCFullYear()}-${pad2(t.getUTCMonth()+1)}`; };
const monthDays = ym => { const [y,m]=ym.split("-").map(Number), n=new Date(Date.UTC(y,m,0)).getUTCDate(); return Array.from({length:n},(_,i)=>`${ym}-${pad2(i+1)}`); };
const kShort = n => n>=1e6 ? (n/1e6).toLocaleString("vi-VN",{maximumFractionDigits:1})+"tr" : Math.round(n/1000)+"k";
/* Lịch sử ăn — tiết kiệm lượt đọc Firestore (gói free 50.000 lượt đọc/ngày):
   - Dùng tên + giá lưu sẵn trong đơn (giống trả gộp), không đọc lại menu từng ngày.
   - Ngày đã qua (món + tiền không đổi nữa) giữ trên máy: mở lại báo cáo chỉ đọc vài ngày mới.
   - Tháng đã xong: admin lưu bản tổng hợp reports/{tháng} + reports/{tháng}/people/{uid} một lần,
     sau đó ai xem tháng đó cũng chỉ tốn 1 lượt đọc.
   - Đã trả / chưa trả không lấy từ bản lưu mà từ danh sách "chưa trả" app đang nghe sẵn (S.debt, S.unpaid). */
function histRow(day,uid,x){
  if(!x || typeof x!=="object" || !Array.isArray(x.items)) return null;
  const items=x.items.map(i=>i&&typeof i==="object"?{id:String(i.id||""),name:String(i.name||"Món").slice(0,120),price:Math.max(0,Math.round(+i.price||0)),qty:Math.max(0,Math.round(+i.qty||0))}:null).filter(i=>i&&i.qty);
  if(!items.length) return null;
  return {day,uid,name:String(x.name||"").slice(0,100),items,note:String(x.note||"").slice(0,300),
    total:items.reduce((a,i)=>a+i.qty*i.price,0),paid:x.paid===true,paidClaim:x.paidClaim===true,hasUid:typeof x.uid==="string"};
}
const HIST_KEEP = { me:200, all:70 }; // số ngày giữ trên máy (cả văn phòng nặng hơn nên giữ ít hơn)
// v2: dòng đã tính lại giá theo menu (v1 còn dùng giá lưu trong đơn nên bỏ)
function histCache(scope){ try{ const c=JSON.parse(lsGet(`hist:${S.uid}:${scope}`)||"null"); return c?.v===2&&c.days?c.days:{}; }catch(e){ return {}; } }
// Tính lại tên + giá theo menu của ngày đó (menu đã bị xoá thì giữ giá lưu trong đơn)
function priceRow(r){
  const m=menuOf(r.day); if(!m) return r;
  const byId=new Map((m.items||[]).map(i=>[i.id,i]));
  const items=r.items.map(i=>{ const x=byId.get(i.id); return x?{...i,name:String(x.name).slice(0,120),price:toInt(x.price)}:null; }).filter(Boolean);
  return items.length?{...r,items,total:items.reduce((a,i)=>a+i.qty*i.price,0)}:null;
}
function histSave(scope,days){
  const cut=addDays(vnNow().key,-HIST_KEEP[scope]);
  for(const d of Object.keys(days)) if(d<cut) delete days[d];
  lsSet(`hist:${S.uid}:${scope}`,JSON.stringify({v:2,days}));
}
// Ngày đã chốt hẳn: trước hôm nay và trước ngày đang nhận đơn
const settledDay = d => d<vnNow().key && d<dayKey();
async function readArchive(ym,all){
  const s=await getDoc(all?doc(fs,"reports",ym):doc(fs,"reports",ym,"people",S.uid));
  if(!s.exists()) return null;
  return (Array.isArray(s.data().rows)?s.data().rows:[]).map(r=>({...r,uid:r.uid||S.uid,hasUid:true}));
}
// Admin: lưu bản tổng hợp tháng đã xong (mỗi người một doc để ai cũng chỉ đọc được của mình)
async function writeArchive(ym,rows){
  const strip = r => ({day:r.day,uid:r.uid,name:r.name,items:r.items,note:r.note,total:r.total,paid:r.paid,paidClaim:r.paidClaim});
  const by={}; for(const r of rows) (by[r.uid] ||= []).push(strip(r));
  for(const uid of Object.keys(S.users||{})) by[uid] ||= [];
  const team=rows.map(strip);
  if(JSON.stringify(team).length>900000) throw new Error("Báo cáo tháng quá lớn để lưu một doc");
  const wb=writeBatch(fs), at=Date.now();
  wb.set(doc(fs,"reports",ym),{ym,builtAt:at,rows:team});
  Object.entries(by).slice(0,450).forEach(([uid,list])=>wb.set(doc(fs,"reports",ym,"people",uid),{ym,builtAt:at,rows:list}));
  await wb.commit(); lsSet("arch:"+ym,"1");
}
// Đơn cũ (trước khi có trường uid) không hiện trong trả gộp: admin bổ sung uid khi đọc tới
function backfillUid(snaps){
  const wb=writeBatch(fs); let n=0;
  for(const x of snaps) if(n<400 && typeof x.data()?.uid!=="string"){ wb.update(x.ref,{uid:x.id}); n++; }
  if(n) wb.commit().then(()=>console.info(`Đã bổ sung uid cho ${n} đơn cũ`)).catch(e=>console.warn("backfill uid:",e.code||e));
}
async function loadMonth(ym,all){
  const scope=all?"all":"me", cur=ymOf(vnNow().key);
  if(ym<cur){ const a=await readArchive(ym,all).catch(e=>{ console.warn("archive:",e.code||e); return null; }); if(a) return a; }
  const until=[vnNow().key,dayKey()].sort()[1], days=monthDays(ym).filter(d=>d<=until);
  const cache=histCache(scope), need=days.filter(d=>!(settledDay(d) && Array.isArray(cache[d])));
  const snaps=[];
  const got=await Promise.all(need.map(async d=>{
    if(all){ const s=await getDocs(collection(fs,"days",d,"orders")); snaps.push(...s.docs); return [d,s.docs.map(x=>histRow(d,x.id,x.data())).filter(Boolean)]; }
    const s=await getDoc(doc(fs,"days",d,"orders",S.uid)); return [d,s.exists()?[histRow(d,S.uid,s.data())].filter(Boolean):[]];
  }));
  // Menu của các ngày vừa tải có đơn (mỗi ngày 1 lượt đọc, ngày đã chốt chỉ tải một lần vì kết quả được giữ trên máy)
  await loadMenus(got.filter(([,r])=>r.length).map(([d])=>d));
  for(const g of got) g[1]=g[1].map(priceRow).filter(Boolean);
  const fresh=Object.fromEntries(got);
  for(const [d,rows] of got) if(settledDay(d)) cache[d]=rows;
  histSave(scope,cache);
  const rows=days.flatMap(d=>fresh[d]??cache[d]??[]);
  if(all && S.isAdmin){
    backfillUid(snaps);
    if(ym<cur) writeArchive(ym,rows).catch(e=>console.warn("lưu báo cáo tháng:",e.code||e));
  }
  return rows;
}
// Gắn trạng thái trả tiền mới nhất (từ listener "chưa trả") vào các bữa
function liveRows(rows,all){
  const src=all?S.unpaid:S.debt; if(!src) return rows;
  const map=new Map(src.map(o=>[`${o.day}|${o.uid||S.uid}`,o]));
  const since=all?addDays(vnNow().key,-55):""; // S.unpaid chỉ nghe 62 ngày gần nhất
  return rows.map(r=>{
    const u=map.get(`${r.day}|${r.uid}`);
    if(u) return {...r,paid:false,paidClaim:u.paidClaim===true};
    return r.hasUid && r.day>=since ? {...r,paid:true,paidClaim:false} : r;
  });
}
function monthStats(rows){
  let total=0,paid=0,meals=0; const dish={};
  for(const o of rows){ total+=o.total; if(o.paid) paid+=o.total; meals++; for(const i of o.items){ dish[i.name]=(dish[i.name]||0)+i.qty; } }
  return {total,paid,owe:total-paid,meals,avg:meals?Math.round(total/meals):0,dishes:Object.entries(dish).sort((a,b)=>b[1]-a[1])};
}
const R = { ym:null, scope:"me", rows:null, loading:false, err:null, key:"" };
function openReport(){
  R.ym ||= ymOf(vnNow().key);
  if(!S.isAdmin) R.scope="me";
  const key=`${S.uid}|${R.scope}|${R.ym}|${dayKey()}`;
  if(R.loading || (R.key===key && (R.rows||R.err))) return;
  R.loading=true; R.err=null; R.key=key; R.rows=null;
  loadMonth(R.ym,R.scope==="all").then(rows=>{ if(R.key===key) R.rows=rows; })
    .catch(e=>{ console.warn("report:",e); if(R.key===key) R.err=e.code||e.message||"lỗi"; })
    .finally(()=>{ if(R.key===key){ R.loading=false; safeRender(); } });
}
// Admin: đầu tháng tự lưu bản tổng hợp tháng trước (một lần)
function ensureLastArchive(){
  if(!S.isAdmin || ensureLastArchive.done===S.uid) return;
  ensureLastArchive.done=S.uid;
  const prev=addMonths(ymOf(vnNow().key),-1);
  if(lsGet("arch:"+prev)) return;
  readArchive(prev,true).then(a=>a?lsSet("arch:"+prev,"1"):loadMonth(prev,true)).catch(e=>console.warn("archive:",e.code||e));
}
/* Dung lượng (gói free 1 GiB): ảnh menu là phần nặng nhất (tới ~850 KB mỗi ngày) nên chỉ giữ ảnh của menu đang hiện.
   Đăng menu mới thì ảnh menu cũ bị xoá ngay (publishMenu). Ở đây dọn nốt ảnh còn sót của các ngày trước
   (dữ liệu cũ, hoặc lúc xoá bị lỗi). Xoá thẳng theo ngày, không đọc ảnh trước nên không tốn lượt đọc / băng thông. */
function cleanupOldImages(){
  const cut=addDays([vnNow().key,dayKey()].sort()[0],-1), done=lsGet("imgClean:"+S.uid);
  if(done && done>=cut) return;
  const wb=writeBatch(fs); let d=isDayKey(done)?addDays(done,1):addDays(cut,-120), last=null, n=0;
  for(; d<=cut && n<400; d=addDays(d,1)){ wb.delete(doc(fs,"menuImages",d)); last=d; n++; }
  if(n) wb.commit().then(()=>lsSet("imgClean:"+S.uid,last)).catch(e=>console.warn("dọn ảnh:",e.code||e));
}
// Việc dọn dẹp của admin, chạy ngầm một lần mỗi phiên khi admin mở tab Quản lý hoặc Cá nhân
function adminHousekeeping(){
  if(!S.isAdmin || adminHousekeeping.done===S.uid) return;
  adminHousekeeping.done=S.uid;
  setTimeout(()=>{ ensureLastArchive(); cleanupOldImages(); },1500);
}
/* Tab Cá nhân — thứ tự theo việc cần làm: (1) mình là ai + trạng thái, (2) nợ thì trả ngay,
   (3) trợ lý bữa trưa (khẩu vị, tự đặt), (4) chi tiêu tháng, (5) từng bữa. Khảo sát mở thành màn riêng. */
function meView(){
  openReport(); ensurePrefs(); adminHousekeeping();
  if(S.survey) return surveyView();
  let h=profileHead();
  if(S.isAdmin) h+=`<div class="seg me-scope" role="group" aria-label="Xem báo cáo của">
    <button data-act="repScope" data-v="me" aria-pressed="${R.scope==="me"}">Của tôi</button><button data-act="repScope" data-v="all" aria-pressed="${R.scope==="all"}">Cả văn phòng</button></div>`;
  if(R.scope==="all"){
    h+=monthNav("monthbar");
    if(R.err) return h+reportErr();
    return h+(R.rows ? teamReport(liveRows(R.rows,true)) : skeleton());
  }
  const rows=R.rows&&!R.err ? liveRows(R.rows,false) : null;
  return h+payCard()+assistCard()+spendCard(rows)+(rows?.length?mealList(rows):"");
}
const reportErr = () => `<p class="note lock"><span aria-hidden="true">⚠️</span><span>Chưa tải được báo cáo (${esc(R.err)}). <button class="link" data-act="repReload" style="padding:0">Thử lại</button></span></p>`;
function monthNav(cls){
  return `<div class="${cls}"><button class="round press" data-act="repMonth" data-v="-1" aria-label="Tháng trước">‹</button><b>${esc(monthLabel(R.ym))}</b>
    <button class="round press" data-act="repMonth" data-v="1" aria-label="Tháng sau" ${R.ym>=ymOf(vnNow().key)?"disabled":""}>›</button></div>`;
}
// Đầu trang: ai đang đăng nhập + trạng thái quan trọng nhất dạng chip (nợ, tự đặt). Đăng xuất nằm ở đây, không ở avatar.
function profileHead(){
  const d=S.debt?myDebt():null, a=hasPrefs()?autoOf(S.prefs):null, owe=d?d.list.filter(o=>!o.paidClaim):[];
  const chips=[
    d ? (owe.length?`<button class="chip no press" data-act="goPay">💸 Còn nợ ${money(owe.reduce((x,o)=>x+o.total,0))}</button>`
      :d.list.length?`<button class="chip wait press" data-act="goPay">🕓 Chờ xác nhận ${money(d.total)}</button>`:`<span class="chip">✓ Đã trả hết</span>`) : "",
    a?.autoOn ? `<button class="chip info press" data-act="goAuto">🤖 Tự đặt đang bật</button>` : "",
    S.isAdmin ? `<span class="chip wait">Admin</span>` : ""
  ].filter(Boolean).join("");
  return `<section class="me-head">
    <span class="me-av" aria-hidden="true">${esc(firstName().charAt(0).toUpperCase())}</span>
    <div class="me-id"><b>${esc(S.myName||"Bạn")}</b><small>${esc(S.authUser?.email||"")}</small></div>
    <button class="link muted me-out" data-act="signOut">Đăng xuất</button>
    ${chips?`<div class="me-chips">${chips}</div>`:""}
  </section>`;
}
/* Trả tiền: thẻ trả gộp (mọi bữa chưa trả, kể cả tháng khác) ở đầu trang + nút Trả ở từng bữa.
   Hết nợ thì không có thẻ (chip "Đã trả hết" ở đầu trang đã đủ).
   Luồng xác nhận: người trả chọn bữa → chuyển khoản → "Tôi đã chuyển" (paidClaim + claimInfo + claimAt, các bữa chuyển cùng lần
   chung một claimAt) → admin "Đã nhận" (paid) hoặc "Chưa nhận được" (bỏ paidClaim, claimNo = true để người trả biết). */
const payClaimBtn = (act,day,label) => `<button class="btn block press" data-act="${act}"${day?` data-day="${esc(day)}"`:""}>${label}</button>`;
const claimFields = info => ({paidClaim:true,claimInfo:cleanInfo(info),claimAt:Date.now(),claimNo:deleteField()});
// Trạng thái chọn bữa của thẻ trả gộp: S.payOff = các ngày người dùng bỏ tick, S.payInfo = nội dung tự sửa (null = tự tạo)
function paySel(){
  const {list}=myDebt(), todo=list.filter(o=>!o.paidClaim), off=S.payOff||(S.payOff=new Set());
  const sel=todo.filter(o=>!off.has(o.day));
  return {list,todo,sel,total:sel.reduce((a,o)=>a+o.total,0),auto:sel.length?debtInfo(sel.map(o=>o.day)):""};
}
const payInfoNow = p => S.payInfo!=null ? (cleanInfo(S.payInfo)||p.auto) : p.auto;
function payCard(){
  if(!S.debt) return "";
  const {list,total}=myDebt();
  if(!list.length) return "";
  const open=S.payOpen==="all", p=paySel(), wait=list.length-p.todo.length, no=list.filter(o=>o.claimNo).length;
  const line = o => {
    const st = o.paidClaim ? `<em class="wait">· chờ admin xác nhận</em>${open?` <button class="link muted" data-act="payUnclaim" data-day="${esc(o.day)}" style="padding:0;font-size:12.5px">Huỷ báo</button>`:""}`
      : o.claimNo ? `<em class="owe">· admin chưa nhận được</em>` : "";
    const box = open && !o.paidClaim ? `<input type="checkbox" data-payday="${esc(o.day)}" ${S.payOff?.has(o.day)?"":"checked"} aria-label="Trả bữa ${esc(dateLabel(o.day))}">` : "";
    if(open) return `<li class="pick-line"><label>${box||`<span class="pl-ic" aria-hidden="true">🕓</span>`}<span>${esc(dateLabel(o.day))} ${st}</span></label><span class="num">${money(o.total)}</span></li>`;
    return `<li><span>${esc(dateLabel(o.day))} ${st}</span><span class="num">${money(o.total)}</span></li>`;
  };
  let h=`<section class="ticket paycard" id="payCard" aria-label="Các bữa chưa trả">
    <div class="t-head"><div><p class="t-title">Bạn còn nợ · ${list.length} bữa${wait?` · ${wait} chờ xác nhận`:""}</p><p class="t-total num">${money(total)}</p></div>
      <button class="btn small ${open?"ghost ":""}press" data-act="payToggle" data-v="all" aria-expanded="${open}">${open?"Đóng":p.todo.length>1?"Trả gộp":p.todo.length?"Trả ngay":"Xem"}</button></div>
    ${no&&!open?`<p class="t-note owe">⚠️ Admin chưa nhận được tiền ${no} bữa, kiểm tra lại giao dịch rồi báo lại nhé.</p>`:""}
    ${open&&p.todo.length>1?`<p class="t-note">Bỏ tick những bữa chưa muốn trả lần này.</p>`:""}
    <ul class="lines">${(open||list.length<=4?list:list.slice(0,3)).map(line).join("")}
      ${!open&&list.length>4?`<li><button class="link" data-act="payToggle" data-v="all" style="padding:0">+ ${list.length-3} bữa nữa</button></li>`:""}</ul>`;
  if(!open) return h+`</section>`;
  if(!p.todo.length) return h+`<p class="hint center">Đã báo chuyển khoản hết, chờ admin xác nhận.</p></section>`;
  if(!p.sel.length) return h+`<p class="hint center">Chọn ít nhất một bữa để trả.</p></section>`;
  const info=payInfoNow(p);
  h+=`<div class="pay-sum"><span>Trả lần này · ${p.sel.length} bữa</span><b class="num">${money(p.total)}</b></div>
    <div class="pay-info"><label class="field" for="payInfo">Nội dung chuyển khoản <small>(không dấu, tối đa 25 ký tự)</small></label>
      <div class="pay-info-row"><input type="text" id="payInfo" maxlength="25" autocomplete="off" value="${esc(info)}">
      ${S.payInfo!=null&&cleanInfo(S.payInfo)!==p.auto?`<button class="link muted" data-act="payInfoReset" style="padding:0 4px">Mặc định</button>`:""}</div></div>
    <div id="payAllBox">${payBlock(p.total,info)}</div>
    <div class="t-foot">${payClaimBtn("payClaimAll","",`✅ Tôi đã chuyển ${money(p.total)}${p.sel.length>1?` (${p.sel.length} bữa)`:""}`)}</div>`;
  return h+`</section>`;
}
// Chi tiêu tháng: số lớn + biểu đồ từng ngày + đã trả / còn nợ + món hay ăn
function spendCard(rows){
  const isCur=R.ym===ymOf(vnNow().key);
  let h=`<div class="sec"><h2>Chi tiêu</h2></div><section class="card spend" aria-busy="${!rows&&!R.err}">${monthNav("monthbar")}`;
  if(R.err) return h+reportErr()+`</section>`;
  if(!rows) return h+`<div class="sp-sk" aria-hidden="true"><i></i><i></i><i></i></div><span class="sr">Đang tải</span></section>`;
  if(!rows.length) return h+`<div class="sp-empty"><span aria-hidden="true">🧾</span><p>${isCur?"Tháng này":esc(monthLabel(R.ym))} bạn chưa đặt bữa nào qua app.</p></div></section>`;
  const s=monthStats(rows), pct=s.total?Math.round(s.paid/s.total*100):100;
  h+=`<div class="sp-big"><span class="eyebrow">${isCur?"Đã chi tháng này":"Tổng chi"}</span><b class="num">${money(s.total)}</b>
    <span class="sp-sub">${s.meals} bữa · trung bình ${money(s.avg)} một bữa</span></div>`;
  h+=spendChart(rows);
  h+=`<div class="sp-pay"><div class="progress" role="progressbar" aria-label="Đã trả" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100"><i style="width:${pct}%"></i></div>
    <div class="sp-legend"><span>Đã trả <b class="num">${money(s.paid)}</b></span>${s.owe?`<span class="owe">Còn nợ <b class="num">${money(s.owe)}</b></span>`:`<span class="ok">✓ Đã trả đủ</span>`}</div></div>`;
  if(s.dishes.length) h+=`<div class="sp-top"><p class="eyebrow">Hay ăn nhất</p><ul>${s.dishes.slice(0,3).map(([n,q],i)=>`<li>${thumb(n,i)}<span>${esc(n)}</span><b class="num">${q} lần</b></li>`).join("")}</ul></div>`;
  return h+`</section>`;
}
// Mỗi ngày làm việc trong tháng một cột (ngày nghỉ chỉ hiện khi có đặt). Cột cam = chưa trả.
function spendChart(rows){
  const by={}; for(const o of rows) by[o.day]=(by[o.day]||0)+o.total;
  const unpaid=new Set(rows.filter(o=>!o.paid).map(o=>o.day)), today=vnNow().key;
  const days=monthDays(R.ym).filter(d=>by[d] || (wd=>wd>0&&wd<6)(new Date(d+"T00:00:00Z").getUTCDay()));
  if(!days.length) return "";
  const max=Math.max(...Object.values(by),1);
  const bars=days.map(d=>{
    const v=by[d]||0, cls=v?(unpaid.has(d)?"no":"on"):d>today?"fut":"off";
    return `<i class="${cls}${d===today?" now":""}" style="--h:${v?Math.max(12,Math.round(v/max*100)):0}%" title="${esc(ddmm(d))}${v?`: ${money(v)}`:""}"></i>`;
  }).join("");
  return `<div class="sp-chart" role="img" aria-label="Chi tiêu từng ngày ${esc(monthLabel(R.ym))}">${bars}</div>
    <div class="sp-axis"><span>${esc(ddmm(days[0]))}</span>${unpaid.size?`<span class="sp-key"><i></i>chưa trả</span>`:""}<span>${esc(ddmm(days[days.length-1]))}</span></div>`;
}
function mealList(rows){
  let h=`<div class="sec"><h2>Từng bữa</h2><span>${rows.length} bữa</span></div><ul class="days">`;
  for(const o of rows.slice().reverse()){
    const open=S.payOpen===o.day && !o.paid;
    h+=`<li${open?` class="open"`:""}><div class="rm"><span class="d num">${esc(ddmm(o.day))}<small>${["CN","T2","T3","T4","T5","T6","T7"][new Date(o.day+"T00:00:00Z").getUTCDay()]}</small></span>
      <span class="nm">${o.items.map(i=>`${i.qty>1?i.qty+" ":""}${esc(i.name)}`).join(", ")}</span>
      <span class="r"><b class="num">${money(o.total)}</b>${o.paid?`<span class="chip">Đã trả</span>`:`<button class="paybtn${o.paidClaim?" wait":""} press" data-act="payToggle" data-v="${esc(o.day)}" aria-expanded="${open}">${o.paidClaim?"Chờ xác nhận":"Trả"} ›</button>`}</span></div>
      ${open?`<section class="daypay">${payBlock(o.total,dayInfo(o.day))}${o.paidClaim?`<p class="hint center">Đã báo chuyển khoản, chờ admin xác nhận.</p>`:`<div class="t-foot">${payClaimBtn("payClaim",o.day,"✅ Tôi đã chuyển khoản bữa này")}</div>`}</section>`:""}</li>`;
  }
  return h+`</ul>`;
}
function teamRows(rows){
  const by={};
  for(const o of rows){
    const p=by[o.uid] ||= {uid:o.uid,name:"",meals:0,total:0,paid:0,days:[]};
    p.name=o.name||p.name; p.meals++; p.total+=o.total; if(o.paid) p.paid+=o.total; p.days.push(o);
  }
  for(const p of Object.values(by)) p.name=String(S.users[p.uid]?.name||p.name||"Đồng nghiệp");
  return Object.values(by).sort((a,b)=>b.total-a.total);
}
function teamReport(rows){
  if(!rows.length) return `<div class="empty"><div class="art">🧾</div><h3>Chưa có đơn nào</h3><p>${esc(monthLabel(R.ym))} chưa có ai đặt cơm.</p></div>`;
  const ppl=teamRows(rows), s=monthStats(rows);
  let h=`<div class="stats"><div class="stat hi"><b class="num">${kShort(s.total)}</b><span>tổng tiền</span></div><div class="stat"><b class="num">${ppl.length}</b><span>người</span></div><div class="stat"><b class="num">${s.meals}</b><span>suất</span></div></div>`;
  h+=`<div class="row"><button class="btn ghost press" data-act="repXlsx">⬇️ Excel tháng</button>${s.owe?`<span class="hint" style="margin:0">Còn nợ ${money(s.owe)}</span>`:""}</div>`;
  h+=`<div class="sec"><h2>Theo người</h2><span>đã thu ${money(s.paid)}</span></div><ul class="people">`;
  for(const p of ppl){
    const owe=p.total-p.paid, ini=p.name.trim().split(/\s+/).pop().charAt(0).toUpperCase();
    h+=`<li class="person"><span class="av" aria-hidden="true">${esc(ini)}</span><b>${esc(p.name)}</b><span class="r num"><b>${money(p.total)}</b></span>
      <small>${p.meals} bữa · TB ${money(Math.round(p.total/p.meals))}${owe?` · <span class="owe">nợ ${money(owe)}</span>`:" · đã trả đủ"}</small>
      <details class="pdays"><summary>Xem từng bữa</summary><ul>${p.days.map(o=>`<li><span class="num">${esc(ddmm(o.day))}</span><span>${o.items.map(i=>`${i.qty} ${esc(i.name)}`).join(", ")}</span><b class="num">${money(o.total)}</b>${o.paid?"✅":o.paidClaim?"🕓":"⏳"}</li>`).join("")}</ul></details></li>`;
  }
  return h+`</ul>`;
}
async function monthXlsx(){
  xlsxP ||= loadScript("https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js","sha384-EnyY0/GSHQGSxSgMwaIPzSESbqoOLSexfnSMN2AP+39Ckmn92stwABZynq1JyzdT").catch(e=>{ xlsxP=null; throw e; });
  await xlsxP;
  const XLSX=window.XLSX, rows=liveRows(R.rows||[],true), ppl=teamRows(rows);
  const sum=[[`Báo cáo cơm trưa ${monthLabel(R.ym)}`],[],["Người","Số bữa","Tổng tiền","Đã trả","Còn nợ"]];
  ppl.forEach(p=>sum.push([p.name,p.meals,p.total,p.paid,p.total-p.paid]));
  sum.push(["Tổng",ppl.reduce((a,p)=>a+p.meals,0),ppl.reduce((a,p)=>a+p.total,0),ppl.reduce((a,p)=>a+p.paid,0),ppl.reduce((a,p)=>a+p.total-p.paid,0)]);
  const det=[["Ngày","Người","Món","Tiền","Thanh toán"]];
  rows.forEach(o=>det.push([o.day,S.users[o.uid]?.name||o.name,o.items.map(i=>`${i.qty} ${i.name}`).join("; "),o.total,o.paid?"Đã trả":o.paidClaim?"Báo đã chuyển":"Chưa trả"]));
  const wb=XLSX.utils.book_new(), w1=XLSX.utils.aoa_to_sheet(sum), w2=XLSX.utils.aoa_to_sheet(det);
  w1["!cols"]=[{wch:28},{wch:9},{wch:12},{wch:12},{wch:12}]; w2["!cols"]=[{wch:12},{wch:26},{wch:40},{wch:10},{wch:14}];
  XLSX.utils.book_append_sheet(wb,w1,"Tổng hợp"); XLSX.utils.book_append_sheet(wb,w2,"Chi tiết");
  XLSX.writeFile(wb,`com-trua-${R.ym}.xlsx`);
}

/* Khảo sát khẩu vị: prefs/{uid} (chỉ chính mình đọc/sửa). Lưu nhãn tiếng Việt để Worker đưa thẳng vào prompt. */
const SURVEY = [
  {k:"likes",multi:true,q:"Bạn thích ăn gì?",o:["Gà","Heo / sườn","Bò","Cá","Tôm, mực, hải sản","Trứng","Đậu hũ, rau, món chay","Bún / phở / mì","Món kho đậm đà","Món xào","Canh, món thanh đạm","Món chiên giòn"]},
  {k:"avoid",multi:true,q:"Không ăn được / dị ứng?",o:["Bò","Heo","Hải sản","Cá","Trứng","Đậu phộng","Hành, ngò","Nội tạng","Ăn chay"]},
  {k:"spicy",q:"Ăn cay thế nào?",o:["Không ăn cay","Cay nhẹ","Càng cay càng tốt"]},
  {k:"goal",q:"Bữa trưa bạn muốn…",o:["Ăn no, đủ năng lượng","Ăn nhẹ, giữ dáng","Healthy, ít dầu mỡ","Nhiều đạm (tập gym)","Ngon là được"]},
  {k:"budget",q:"Ngân sách mỗi bữa?",o:[["Không giới hạn",0],["Tới 35k",35000],["Tới 45k",45000],["Tới 60k",60000]]},
  {k:"variety",q:"Thích ăn quen hay thử mới?",o:["Thích món quen","Lúc quen lúc lạ","Thích thử món mới"]},
  // Ngày chay: tự đặt + gợi ý chỉ chọn món chay hôm đó (worker/src/auto.js isVegDay). Vẽ riêng: vegView()
  {k:"veg",q:"Bạn có ăn chay ngày nào không?",custom:true}
];
const optVal = o => Array.isArray(o)?o[1]:o, optLabel = o => Array.isArray(o)?o[0]:o;
function ensurePrefs(){
  if(S.prefsUid===S.uid || !S.uid || S.prefsLoading) return;
  S.prefsLoading=true; const uid=S.uid;
  getDoc(doc(fs,"prefs",uid)).then(s=>{ if(S.uid===uid){ S.prefs=s.exists()?s.data():null; S.prefsUid=uid; } })
    .catch(e=>console.warn("prefs:",e.code||e)).finally(()=>{ S.prefsLoading=false; safeRender(); });
}
const hasPrefs = () => S.prefsUid===S.uid && !!S.prefs;
function prefsSummary(p){
  const b=SURVEY.find(x=>x.k==="budget").o.find(o=>o[1]===p.budget);
  const veg=vegText(p);
  return [p.likes?.length?`Thích ${p.likes.join(", ").toLowerCase()}`:"", p.avoid?.length?`không ăn ${p.avoid.join(", ").toLowerCase()}`:"", veg?`ăn chay ${veg}`:"", p.spicy, p.goal, b&&p.budget?b[0].toLowerCase():""].filter(Boolean).join(" · ");
}
// Khảo sát: màn riêng (nút quay lại + thanh Lưu dính dưới), mỗi câu một thẻ đánh số
const answered = (q,d) => q.k==="veg" ? d.vegNo || d.vegLunar.length>0 || d.vegDays.length>0 : q.multi ? d[q.k].length>0 : q.k==="budget" ? true : !!d[q.k];
/* Câu ăn chay: "Không", chọn nhanh (mùng 1 & rằm, tứ trai, thập trai), lịch 30 ngày âm để chọn tự do, thứ trong tuần */
function vegView(d){
  const on=n=>d.vegLunar.includes(n), li=lunarInfo(vnNow().key);
  const same=(a,b)=>a.length===b.length&&a.every((x,i)=>x===b[i]), cur=[...d.vegLunar].sort((a,b)=>a-b);
  return `<div class="chips"><button class="pick press" data-act="vegNo" aria-pressed="${d.vegNo}">Không ăn chay</button>
      ${VEG_PRESETS.map(([l,days],k)=>`<button class="pick press" data-act="vegPreset" data-v="${k}" aria-pressed="${same(cur,days)}">${esc(l)}<small> · ${days.join(", ")}</small></button>`).join("")}</div>
    <p class="field">Ngày âm lịch <small>(hôm nay ngày ${li.d} âm)</small></p>
    <div class="lunar" role="group" aria-label="Ngày âm lịch ăn chay">${Array.from({length:30},(_,i)=>i+1).map(n=>`<button class="press" data-act="vegLunar" data-v="${n}" aria-pressed="${on(n)}" aria-label="Ngày ${n} âm lịch">${n}</button>`).join("")}</div>
    ${on(30)?`<p class="hint" style="margin:8px 0 0">Tháng thiếu (29 ngày) thì ngày 30 tính vào ngày 29.</p>`:""}
    <p class="field">Thứ trong tuần</p>
    <div class="chips" role="group" aria-label="Thứ ăn chay">${VEG_WEEKDAYS.map(w=>`<button class="pick press" data-act="vegWeek" data-v="${w}" aria-pressed="${d.vegDays.includes(w)}">${w}</button>`).join("")}</div>`;
}
function surveyView(){
  const d=S.survey, done=SURVEY.filter(q=>answered(q,d)).length;
  let h=`<div class="ed-head"><button class="back press" data-act="cancelSurvey" aria-label="Quay lại">‹</button><h2>Khẩu vị của bạn</h2></div>
    <p class="hint">Chỉ bạn xem được. App dùng để gợi ý món và tự đặt giúp bạn.</p>
    <div class="sv-prog" aria-hidden="true"><i style="width:${Math.round(done/SURVEY.length*100)}%"></i></div>
    <div class="survey">`;
  SURVEY.forEach((q,n)=>{
    if(q.custom){ h+=`<section class="card step${answered(q,d)?" done":""}"><h3><i>${answered(q,d)?"✓":n+1}</i>${esc(q.q)}<span>chọn nhiều</span></h3>${vegView(d)}</section>`; return; }
    h+=`<section class="card step${answered(q,d)?" done":""}"><h3><i>${answered(q,d)?"✓":n+1}</i>${esc(q.q)}${q.multi?`<span>chọn nhiều</span>`:""}</h3><div class="chips" role="group" aria-label="${esc(q.q)}">`;
    for(const o of q.o){ const v=optVal(o), on=q.multi?d[q.k].includes(v):d[q.k]===v;
      h+=`<button class="pick press" data-act="survPick" data-q="${q.k}" data-v="${esc(String(v))}" aria-pressed="${on}">${esc(optLabel(o))}</button>`; }
    h+=`</div></section>`;
  });
  return h+`<section class="card step"><h3><i>✎</i><label for="survNote">Ghi chú thêm</label><span>không bắt buộc</span></h3>
    <textarea id="survNote" rows="2" maxlength="200" placeholder="Ví dụ: đang ăn kiêng, thích nhiều rau, không ăn da gà…">${esc(d.note)}</textarea></section></div>
    <div class="ed-bar"><button class="btn ghost press" data-act="cancelSurvey">Huỷ</button><button class="btn press" data-act="saveSurvey">Lưu khẩu vị</button></div>`;
}
function openSurvey(){
  const p=S.prefs||{};
  S.survey={likes:[...(p.likes||[])],avoid:[...(p.avoid||[])],vegDays:(p.vegDays||[]).filter(x=>VEG_WEEKDAYS.includes(x)),vegLunar:vegLunarOf(p),vegNo:(p.vegDays||[]).includes("Không"),spicy:p.spicy||"",goal:p.goal||"",budget:+p.budget||0,variety:p.variety||"",note:p.note||""};
  S.tab="me"; render(); window.scrollTo({top:0});
}
function survPick(q,v){
  const def=SURVEY.find(x=>x.k===q); if(!def) return;
  const d=S.survey;
  if(def.multi){ d[q]=d[q].includes(v)?d[q].filter(x=>x!==v):[...d[q],v]; }
  else if(q==="budget") d[q]=+v||0;
  else d[q]=d[q]===v?"":v;
  render();
}
async function saveSurvey(){
  const d=S.survey, data={likes:d.likes.slice(0,12),avoid:d.avoid.slice(0,12),
    vegDays:d.vegNo?["Không"]:d.vegDays.slice(0,12), vegLunar:d.vegNo?[]:[...new Set(d.vegLunar)].filter(n=>n>=1&&n<=30).sort((a,b)=>a-b),spicy:d.spicy,goal:d.goal,budget:d.budget,variety:d.variety,note:d.note.trim().slice(0,200),updatedAt:Date.now(),...autoOf(S.prefs)};
  await setDoc(doc(fs,"prefs",S.uid),data);
  S.prefs=data; S.prefsUid=S.uid; S.survey=null; S.sugg=null;
  toast("Đã lưu khẩu vị. Qua tab Chọn món xem gợi ý nhé ✨"); render(); window.scrollTo({top:0});
}

/* Tự đặt món: admin đăng menu mới → Worker đặt sẵn món hợp khảo sát cho ai bật (không đè đơn đã tự chọn).
   Lưu cùng prefs/{uid}: autoOn, autoCount (1-3 món), autoMax (giá tối đa mỗi món, 0 = không giới hạn). */
const AUTO_MAX=[0,30000,35000,40000,45000,50000,60000];
const autoOf = p => ({autoOn:!!p?.autoOn, autoCount:Math.min(3,Math.max(1,+p?.autoCount||1)), autoMax:Math.max(0,Math.round(+p?.autoMax||0))});
const kLabel = n => n ? `${n/1000}k` : "Không giới hạn";
function autoSummary(p){ const a=autoOf(p); return `${a.autoCount} món${a.autoMax?` · mỗi món tối đa ${kLabel(a.autoMax)}`:""}`; }
/* Trợ lý bữa trưa: 2 dòng cài đặt gọn (khẩu vị, tự đặt). Tự đặt là công tắc; bật thì mở tuỳ chọn ngay bên dưới. */
function assistCard(){
  if(S.prefsUid!==S.uid) return "";
  const p=S.prefs, a=autoOf(p), custom=a.autoMax && !AUTO_MAX.includes(a.autoMax);
  let h=`<div class="sec"><h2>Trợ lý bữa trưa</h2></div><section class="card srows">`;
  h+=`<button class="srow press${p?"":" todo"}" data-act="openSurvey"><span class="ic" aria-hidden="true">${p?"😋":"📝"}</span>
    <span class="tx"><b>Khẩu vị</b><small>${p?esc(prefsSummary(p)+(p.note?` · “${p.note}”`:"")):"Chưa có · trả lời 7 câu (30 giây) để được gợi ý món hợp với bạn"}</small></span>
    <span class="go" aria-hidden="true">${p?"Sửa ›":"Bắt đầu ›"}</span></button>`;
  h+=`<div class="srow" id="autoCard"><span class="ic" aria-hidden="true">🤖</span>
    <span class="tx"><b>Tự đặt khi có menu mới</b><small>${a.autoOn?`Đang bật · ${esc(autoSummary(p))}`:p?"App tự chọn món hợp khẩu vị và đặt giúp bạn":"Cần làm khảo sát khẩu vị trước"}</small></span>
    <button class="switch press" role="switch" aria-checked="${a.autoOn}" data-act="autoToggle" aria-label="Tự đặt món khi có menu mới"><i></i></button></div>`;
  if(a.autoOn){
    h+=`<div class="sopts"><p class="field">Mỗi lần đặt mấy món?</p><div class="seg" role="group" aria-label="Số món tự đặt">${[1,2,3].map(n=>`<button data-act="autoSet" data-k="autoCount" data-v="${n}" aria-pressed="${a.autoCount===n}">${n} món</button>`).join("")}</div>
      <p class="field">Giá mỗi món tối đa</p><div class="chips" role="group" aria-label="Giá mỗi món tối đa">${AUTO_MAX.map(v=>`<button class="pick press" data-act="autoSet" data-k="autoMax" data-v="${v}" aria-pressed="${a.autoMax===v}">${kLabel(v)}</button>`).join("")}</div>
      <label class="field" for="autoMaxIn">Hoặc nhập giá khác (nghìn đồng)</label><input type="number" id="autoMaxIn" inputmode="numeric" min="0" max="1000" step="1" placeholder="Ví dụ 42" value="${custom?a.autoMax/1000:""}">
      <p class="hint sopts-note">Không đè đơn bạn đã tự chọn. Có thông báo báo món, vẫn đổi hoặc huỷ được trước giờ chốt.</p></div>`;
  }
  return h+`</section>`;
}
async function autoSave(patch){
  const next={...S.prefs,...autoOf({...S.prefs,...patch})};
  await setDoc(doc(fs,"prefs",S.uid),next);
  S.prefs=next; render();
}

/* Gợi ý món: chấm điểm nhanh trên máy (luôn có), rồi hỏi Gemini qua Worker (có lý do, xét cả lịch sử ăn). */
// Từ khoá món theo khảo sát: dùng chung với Worker tự đặt (worker/src/auto.js), sửa ở đó
function localPicks(){
  const p=prefsOn(S.prefs||{},dayKey()), out=[]; // ngày ăn chay: chỉ món chay
  for(const it of S.menu?.items||[]){
    const s=normName(it.name); let score=0; const why=[];
    if((p.avoid||[]).some(a=>avoidHit(a,s))) continue;
    if(p.spicy==="Không ăn cay" && KW.cay.test(s)) continue;
    for(const l of p.likes||[]) if(likeHit(l,s)){ score+=2; why.push(l.toLowerCase()); }
    if(p.budget && it.price>p.budget) score-=3;
    if(/Healthy|nhẹ/.test(p.goal||"")){ if(/ luộc | hấp | canh | rau | salad | áp chảo /.test(s)) score+=1; if(KW["Món chiên giòn"].test(s)) score-=1; }
    if(/đạm/.test(p.goal||"") && / gà | bò | cá | trứng | ức /.test(s)) score+=1;
    if(p.spicy==="Càng cay càng tốt" && KW.cay.test(s)) { score+=1; why.push("cay"); }
    if(score>0) out.push({id:it.id,score,reason:why.length?`Hợp khẩu vị: ${[...new Set(why)].join(", ")}`:"Hợp mục tiêu bữa trưa của bạn"});
  }
  return out.sort((a,b)=>b.score-a.score).slice(0,3);
}
const suggKey = () => `${S.uid}|${dayKey()}|${S.menu?.postedAt||""}|${(S.menu?.items||[]).map(i=>i.id+":"+i.price).join(",")}|${S.prefs?.updatedAt||0}`;
function askAI(force,cacheOnly){ // cacheOnly: chỉ lấy kết quả đã lưu trên máy, không gọi Worker
  if(!PUSH_WORKER_URL || !hasPrefs() || !S.menu) return;
  const key=suggKey();
  if(S.sugg?.key===key && (S.sugg.loading || (!force && (S.sugg.data || S.sugg.err)))) return;
  if(!force){ try{ const c=JSON.parse(lsGet("sugg:"+S.uid)||"null"); if(c?.key===key){ S.sugg={key,data:c.data}; return; } }catch(e){} }
  if(cacheOnly){ S.sugg={key}; return; }
  S.sugg={key,loading:true};
  pushApi("/suggest").then(data=>{ if(S.sugg?.key!==key) return; S.sugg={key,data}; lsSet("sugg:"+S.uid,JSON.stringify({key,data})); })
    .catch(e=>{ console.warn("suggest:",e); if(S.sugg?.key===key) S.sugg={key,err:e.message||"lỗi"}; })
    .finally(()=>safeRender());
}
function suggestCard(locked){
  if(locked || !S.menu?.items?.length) return "";
  ensurePrefs();
  if(S.prefsUid!==S.uid) return "";
  if(!S.prefs) return lsGet("survHide:"+S.uid) ? "" : `<section class="sugg"><div class="sg-head"><b>✨ Gợi ý món cho riêng bạn</b><button class="link muted" data-act="hideSurveyAsk" aria-label="Ẩn">Ẩn</button></div>
    <p class="hint">Làm khảo sát khẩu vị 30 giây, mỗi ngày app chọn sẵn món hợp với bạn.</p><button class="btn small press" data-act="openSurvey">Làm khảo sát</button></section>`;
  // Tiết kiệm lượt Gemini (gói free) + lượt đọc của Worker: chỉ tự hỏi AI khi chưa có đơn ngày này.
  // Đã đặt (kể cả được tự đặt) thì hiện gợi ý nhanh trên máy, muốn thì bấm "Hỏi AI".
  const ordered=!!myDay()?.items?.length;
  if(!ordered) askAI(false); else if(S.sugg?.key!==suggKey()) askAI(false,true);
  const byId=new Map(S.menu.items.map(i=>[i.id,i])), ai=S.sugg?.key===suggKey()?S.sugg:null;
  const picks=(ai?.data?.picks?.length?ai.data.picks:localPicks()).filter(x=>byId.has(x.id));
  const from=ai?.data?.picks?.length?"AI":"local";
  let h=`<section class="sugg"><div class="sg-head"><b>✨ Gợi ý cho ${esc(firstName())}</b>${ai?.loading?`<span class="hint" style="margin:0">AI đang chọn…</span>`
    :PUSH_WORKER_URL?`<button class="link" data-act="askAI" aria-label="Hỏi AI">${ai?.data?"↻ Hỏi lại":"✨ Hỏi AI"}</button>`:""}</div>`;
  if(!picks.length) h+=`<p class="hint">Menu ${esc(dayWord(dayKey()))} chưa có món nào thật hợp khẩu vị của bạn.</p>`;
  h+=`<ul>${picks.map((x,i)=>{ const it=byId.get(x.id), q=S.cart[x.id]||0;
    return `<li>${thumb(it.name,i)}<span class="nm">${esc(it.name)}<small>${esc(x.reason)}</small></span><span class="r"><b class="price num">${money(it.price)}</b>
      <button class="btn small ${q?"ghost ":""}press" data-act="suggestPick" data-id="${esc(x.id)}" ${q?"disabled":""}>${q?"Đã chọn":"Chọn"}</button></span></li>`; }).join("")}</ul>`;
  const avoid=(ai?.data?.avoid||[]).filter(x=>byId.has(x.id));
  if(avoid.length) h+=`<p class="hint warn">⚠️ Nên tránh: ${avoid.map(x=>`${esc(byId.get(x.id).name)} (${esc(x.reason)})`).join("; ")}</p>`;
  if(ai?.data?.tip) h+=`<p class="hint">${esc(ai.data.tip)}</p>`;
  else if(ai?.err && from==="local") h+=`<p class="hint">Gợi ý nhanh theo khảo sát (AI chưa trả lời được: ${esc(ai.err)}).</p>`;
  const a=autoOf(S.prefs);
  return h+`<div class="row" style="gap:14px"><button class="link" data-act="openSurvey" style="font-size:13px">Sửa khẩu vị</button><button class="link" data-act="goAuto" style="font-size:13px">${a.autoOn?`🤖 Tự đặt: ${esc(autoSummary(S.prefs))}`:"🤖 Bật tự đặt"}</button></div></section>`;
}
async function meClick(act,b){
  if(act==="repMonth"){ R.ym=addMonths(R.ym,+b.dataset.v); R.rows=null; R.key=""; render(); }
  else if(act==="repScope"){ R.scope=b.dataset.v==="all"&&S.isAdmin?"all":"me"; R.rows=null; R.key=""; render(); }
  else if(act==="repReload"){ R.key=""; R.err=null; render(); }
  else if(act==="payToggle"){ S.payOpen=S.payOpen===b.dataset.v?null:b.dataset.v; if(S.payOpen==="all"){ S.payOff=new Set(); S.payInfo=null; } render(); }
  else if(act==="payClaim"){
    const day=b.dataset.day; if(!isDayKey(day)) return;
    b.disabled=true; await updateDoc(doc(fs,"days",day,"orders",S.uid),claimFields(dayInfo(day))); S.payOpen=null; toast("Đã báo admin là bạn đã chuyển khoản"); render();
  }
  else if(act==="payClaimAll"){
    const p=paySel(); if(!p.sel.length) return;
    const info=payInfoNow(p);
    if(!confirm(`Báo admin bạn đã chuyển ${money(p.total)} cho ${p.sel.length} bữa (${p.sel.map(o=>ddmm(o.day)).join(", ")})\nNội dung CK: ${info}`)) return;
    b.disabled=true; const f=claimFields(info), wb=writeBatch(fs); p.sel.forEach(o=>wb.update(doc(fs,"days",o.day,"orders",S.uid),f)); await wb.commit();
    S.payOpen=null; S.payOff=null; S.payInfo=null; toast(`Đã báo admin là bạn đã chuyển ${money(p.total)} (${p.sel.length} bữa)`); render();
  }
  else if(act==="payUnclaim"){
    const day=b.dataset.day; if(!isDayKey(day) || !confirm(`Huỷ báo đã chuyển khoản bữa ${dateLabel(day)}?`)) return;
    b.disabled=true; await updateDoc(doc(fs,"days",day,"orders",S.uid),{paidClaim:false,claimInfo:deleteField(),claimAt:deleteField()}); toast("Đã huỷ báo chuyển khoản"); render();
  }
  else if(act==="payInfoReset"){ S.payInfo=null; render(); }
  else if(act==="goPay"){ S.tab="me"; R.ym=ymOf(vnNow().key); if(S.isAdmin) R.scope="me"; render(); setTimeout(()=>$("#payCard")?.scrollIntoView({behavior:"smooth",block:"center"}),400); }
  else if(act==="repXlsx"){ await monthXlsx(); }
  else if(act==="openSurvey"){ openSurvey(); }
  else if(act==="survPick"){ survPick(b.dataset.q,b.dataset.v); }
  else if(["vegNo","vegPreset","vegLunar","vegWeek"].includes(act) && S.survey){
    const d=S.survey, tog=(a,x)=>a.includes(x)?a.filter(y=>y!==x):[...a,x];
    if(act==="vegNo"){ d.vegNo=!d.vegNo; if(d.vegNo){ d.vegLunar=[]; d.vegDays=[]; } }
    else { d.vegNo=false;
      if(act==="vegPreset"){ const days=VEG_PRESETS[+b.dataset.v]?.[1]||[]; const same=days.length===d.vegLunar.length&&days.every(x=>d.vegLunar.includes(x)); d.vegLunar=same?[]:[...days]; }
      else if(act==="vegLunar") d.vegLunar=tog(d.vegLunar,+b.dataset.v);
      else d.vegDays=tog(d.vegDays,b.dataset.v); }
    render();
  }
  else if(act==="cancelSurvey"){ S.survey=null; render(); window.scrollTo({top:0}); }
  else if(act==="signOut"){ if(confirm(`Đăng xuất khỏi ${S.authUser?.email||"tài khoản"}?`)) await signOut(auth); }
  else if(act==="saveSurvey"){ b.disabled=true; try{ await saveSurvey(); } finally{ b.disabled=false; } }
  else if(act==="askAI"){ askAI(true); render(); }
  else if(act==="autoToggle"){ if(!hasPrefs()) return openSurvey(); b.disabled=true; const on=!S.prefs.autoOn; await autoSave({autoOn:on}); toast(on?`Đã bật tự đặt: ${autoSummary(S.prefs)}`:"Đã tắt tự đặt"); }
  else if(act==="autoSet"){ if(!hasPrefs()) return; await autoSave({[b.dataset.k]:+b.dataset.v||0}); }
  else if(act==="goAuto"){ S.tab="me"; render(); setTimeout(()=>$("#autoCard")?.scrollIntoView({behavior:"smooth",block:"center"}),300); }
  else if(act==="hideSurveyAsk"){ lsSet("survHide:"+S.uid,"1"); render(); }
  else if(act==="suggestPick"){
    const id=b.dataset.id; if(!S.menu?.items?.some(i=>i.id===id) || isLocked()&&!S.isAdmin) return;
    if(!S.cart[id]){ S.cart[id]=1; S.cartDirty=true; } render();
  }
}
const ME_ACTS = new Set(["vegNo","vegPreset","vegLunar","vegWeek","signOut","payToggle","payClaim","payClaimAll","payUnclaim","payInfoReset","goPay","repMonth","repScope","repReload","repXlsx","openSurvey","survPick","cancelSurvey","saveSurvey","askAI","hideSurveyAsk","suggestPick","autoToggle","autoSet","goAuto"]);

/* ---------- summary tab ---------- */
function aggregate(){
  const list=todayOrders(), byDish={}; let portions=0,total=0,paid=0;
  for(const o of list){
    for(const i of o.items){ byDish[i.name]=byDish[i.name]||{name:i.name,price:i.price,qty:0}; byDish[i.name].qty+=i.qty; portions+=i.qty; }
    total+=o.total; if(o.paid) paid+=o.total;
  }
  return {list,dishes:Object.values(byDish).sort((a,b)=>b.qty-a.qty),portions,total,paid};
}
function summaryView(){
  if(!S.loaded.orders) return skeleton();
  const a=aggregate();
  if(!a.list.length) return `<div class="empty"><div class="art">🧾</div><h3>Chưa ai đặt món</h3><p>Có người đặt là danh sách hiện ở đây.</p></div>${remindPanel()}`;
  const pct=a.total?Math.round(a.paid/a.total*100):0;
  let h=remindPanel()+`<div class="stats"><div class="stat hi"><b class="num">${a.portions}</b><span>phần cơm</span></div><div class="stat"><b class="num">${a.list.length}</b><span>người đặt</span></div><div class="stat"><b class="num">${money(a.total).replace(".000đ","k")}</b><span>tổng tiền</span></div></div>`;
  h+=`<div class="row"><button class="btn press" data-act="copyStore">📋 Chép tin gửi quán</button><button class="btn ghost press" data-act="csv">⬇️ Excel</button></div>`;
  h+=`<div class="sec"><h2>Theo món</h2><span>${a.dishes.length} món</span></div><ul class="dishes">`;
  a.dishes.forEach((d,i)=>{ h+=`<li>${thumb(d.name,i)}<span class="nm">${esc(d.name)}<small class="num">${money(d.price)} · ${money(d.price*d.qty)}</small></span><span class="qty num">×${d.qty}</span></li>`; });
  h+=`</ul><div class="sec"><h2>Theo người</h2><span class="num">Đã thu ${money(a.paid)} / ${money(a.total)}</span></div>
    <div class="progress" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100" aria-label="Đã thu ${pct}%"><i style="width:${pct}%"></i></div><ul class="people" style="margin-top:12px">`;
  // Chưa xác nhận lên đầu: báo đã chuyển (chờ admin xác nhận) → chưa trả → đã nhận; cùng nhóm thì ai đặt trước đứng trước
  const rank = o => o.paid ? 2 : o.paidClaim ? 0 : 1;
  for(const o of a.list.sort((x,y)=>rank(x)-rank(y) || (x.at||0)-(y.at||0))){
    const chip = o.paid?`<span class="chip">Đã nhận</span>`:o.paidClaim?`<span class="chip wait">Báo đã chuyển</span>`:`<span class="chip no">Chưa trả</span>`;
    const nm=String(o.name||"Đồng nghiệp"), ini=nm.trim().split(/\s+/).pop().charAt(0).toUpperCase();
    h+=`<li class="person"><span class="av" aria-hidden="true">${esc(ini)}</span><b>${esc(nm)}</b><span class="r num"><b>${money(o.total)}</b></span>
      <small>${o.items.map(i=>`${i.qty} ${esc(i.name)}`).join(", ")}${o.note?` · 📝 ${esc(o.note)}`:""}</small>
      ${S.isAdmin?`<span class="act">${chip}<button class="btn ${o.paid?"ghost ":""}small press" data-act="togglePaid" data-uid="${esc(o.uid)}">${o.paid?"Bỏ xác nhận":"Đã nhận tiền"}</button></span>`:`<span class="act">${chip}<span></span></span>`}
    </li>`;
  }
  return h+`</ul>`;
}
/* ---------- ai chưa đặt (admin) ---------- */
function people(){
  // Người đã đăng nhập (users, chỉ admin đọc được), bỏ admin đang dùng
  const m={};
  for(const [uid,d] of Object.entries(S.users)) if(d?.email) m[uid]={uid,name:String(d.name||d.email),email:String(d.email)};
  delete m[S.uid];
  return Object.values(m).sort((a,b)=>a.name.localeCompare(b.name,"vi"));
}
function remindTargets(who){
  const all=people(), done=new Set(todayOrders().map(o=>o.uid));
  return who==="all" ? all : all.filter(p=>!done.has(p.uid));
}
function remindPanel(){
  if(!S.isAdmin || !S.menu) return "";
  const all=people(), todo=remindTargets("todo");
  if(!all.length) return `<section class="remind"><span class="ic">👥</span><div class="body"><p class="hint" style="margin:0">Chưa có ai trong danh sách. Mọi người cần đăng nhập vào app ít nhất một lần.</p></div></section>`;
  const names=todo.slice(0,6).map(p=>esc(p.name.split(" ").slice(-1)[0])).join(", ")+(todo.length>6?` và ${todo.length-6} người khác`:"");
  return `<section class="remind"><span class="ic">${todo.length?"⏰":"🎉"}</span><div class="body">
    <p class="r-title">${todo.length?`${todo.length} người chưa đặt`:"Mọi người đều đã đặt"}<span> / ${all.length}</span></p>
    ${todo.length?`<p class="hint">${names}</p>`:`<p class="hint">Không cần nhắc nữa.</p>`}
    ${todo.length&&PUSH_WORKER_URL?`<div class="row"><button class="btn small press" data-act="pushRemind">🔔 Nhắc bằng thông báo</button></div>`:""}</div>
  </section>`;
}
function storeMessage(){
  const a=aggregate();
  let s=`Chào quán, văn phòng đặt cơm trưa ngày ${ddmm(dayKey())}:\n`;
  for(const d of a.dishes) s+=`- ${d.name}: ${d.qty} phần\n`;
  s+=`Tổng cộng: ${a.portions} phần (${money(a.total)}).`;
  const notes=a.list.filter(o=>o.note).map(o=>`- ${o.items.map(i=>`${i.qty} ${i.name}`).join(", ")}: ${o.note}`);
  if(notes.length) s+=`\nGhi chú:\n${notes.join("\n")}`;
  return s;
}
function sheetRows(){
  const a=aggregate();
  const rows=[["Tổng hợp đặt cơm ngày",dayKey()],[],["Món","Số lượng","Đơn giá","Thành tiền"]];
  a.dishes.forEach(d=>rows.push([d.name,d.qty,d.price,d.qty*d.price]));
  rows.push(["Tổng",a.portions,"",a.total],[],["Người đặt","Món","Ghi chú","Tiền","Thanh toán"]);
  a.list.forEach(o=>rows.push([o.name||"",o.items.map(i=>`${i.qty} ${i.name}`).join("; "),o.note||"",o.total,o.paid?"Đã nhận":o.paidClaim?"Báo đã chuyển":"Chưa trả"]));
  return rows;
}
/* Nạp thư viện ngoài có kiểm tra SRI (file bị sửa trên CDN sẽ không chạy) */
function loadScript(src,integrity){
  return new Promise((res,rej)=>{
    const s=document.createElement("script");
    s.src=src; s.integrity=integrity; s.crossOrigin="anonymous"; s.referrerPolicy="no-referrer";
    s.onload=res; s.onerror=()=>{ s.remove(); rej(new Error("Không tải được "+src)); };
    document.head.appendChild(s);
  });
}
let xlsxP=null;
async function downloadCsv(){
  xlsxP ||= loadScript("https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js","sha384-EnyY0/GSHQGSxSgMwaIPzSESbqoOLSexfnSMN2AP+39Ckmn92stwABZynq1JyzdT").catch(e=>{ xlsxP=null; throw e; });
  await xlsxP;
  const XLSX = window.XLSX;
  const ws = XLSX.utils.aoa_to_sheet(sheetRows());
  ws["!cols"] = [{wch:26},{wch:34},{wch:20},{wch:12},{wch:16}];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Đặt cơm");
  XLSX.writeFile(wb, `dat-com-${dayKey()}.xlsx`);
}
/* Tin nhắc: admin tự soạn mẫu (config/remind), các biến {…} tự điền theo menu đang nhận đơn */
const REMIND_DEFAULT = "Menu cơm trưa {ngay} có rồi, mọi người chọn món trước {gio} nhé:\n{link}";
const REMIND_VARS = [["{ngay}","ngày"],["{thu}","thứ"],["{gio}","giờ chốt"],["{menu}","danh sách món"],["{link}","link app"]];
function fillRemind(tpl){
  const day=dayKey(), v={
    "{ngay}":`${dayWord(day)} (${ddmm(day)})`, "{thu}":dateLabel(day), "{gio}":timeLabel(closeAt()),
    "{menu}":(S.menu?.items||[]).map(i=>`- ${i.name}: ${money(i.price)}`).join("\n"),
    "{link}":location.origin+location.pathname
  };
  return String(tpl||REMIND_DEFAULT).replace(/\{(ngay|thu|gio|menu|link)\}/g,m=>v[m]);
}
const remindTpl = () => S.remindTpl || REMIND_DEFAULT;
const remindMessage = () => fillRemind(remindTpl());

/* ---------- admin tab ---------- */
function adminView(){
  if(!S.isAdmin) return `<p class="hint">Chỉ admin mới vào được mục này.</p>`;
  adminHousekeeping();
  if(!S.loaded.menu) return skeleton();
  if(S.menu && !currentImages()) loadImages();
  return S.editing ? editorView() : adminHome();
}
/* Màn chính: ca đang nhận đơn → tạo menu tiếp theo → cài đặt */
function adminHome(){
  let h="";
  if(S.menu){
    const a=aggregate(), si=statusInfo(), st=S.menu.status||"auto";
    h+=`<section class="ctl">
      <div class="ctl-top"><div><p class="eyebrow">Đang nhận đơn · ${esc(cap(dayWord(dayKey())))}</p><h2>${esc(dateLabel())}</h2></div>
        <span class="pill ${si.open?"on":""}"><i></i>${si.open?"Đang mở":"Đã chốt"}</span></div>
      <div class="ctl-stats">
        <div><b class="num">${a.portions}</b><span>phần</span></div>
        <div><b class="num">${a.list.length}</b><span>người</span></div>
        <div><b class="num">${money(a.total).replace(".000đ","k")}</b><span>tiền</span></div>
        <div><b class="num">${S.menu.items.length}</b><span>món</span></div>
      </div>
      ${closeBox(si,st)}
      <div class="ctl-actions">
        <button class="btn ghost small press" data-act="editMenu">✏️ Sửa menu</button>
        <button class="link danger" data-act="deleteMenu">Xoá menu</button>
      </div>
    </section>`;
  } else {
    h+=`<section class="ctl empty-ctl"><div class="art">🍳</div><h2>Chưa có menu nào đang nhận đơn</h2><p>Tạo menu để mọi người bắt đầu chọn món.</p></section>`;
  }
  const nd=newDraft();
  h+=`<button class="next press" data-act="newMenu"><span class="ic">＋</span><span class="tx"><b>Tạo menu ${esc(dayWord(nd.day))}</b><small>${esc(dateLabel(nd.day))} · chốt ${esc(vnParts(nd.closeAt).hm)}</small></span><span class="go" aria-hidden="true">›</span></button>`;
  if(S.menu) h+=`<p class="hint center">Đăng menu mới thì menu ${esc(ddmm(dayKey()))} thôi hiện, nhưng vẫn được lưu.</p>`;
  h+=debtAdminPanel();
  h+=remindEditor();
  h+=settingsPanel();
  return h;
}
/* Công nợ (admin): ai còn chưa trả trong 62 ngày gần nhất */
function unpaidPeople(){
  const by={};
  wantMenus((S.unpaid||[]).map(o=>o.day));
  for(const o of priced(S.unpaid||[])){
    if(!(o.total>0)) continue;
    const p=by[o.uid]||(by[o.uid]={uid:o.uid,name:String(S.users[o.uid]?.name||o.name||"Đồng nghiệp"),n:0,total:0,claim:0,bad:0,days:[]});
    p.n++; p.total+=o.total; if(o.paidClaim) p.claim++; if(o.bad) p.bad++; p.days.push(o.day);
  }
  return Object.values(by).sort((a,b)=>b.total-a.total);
}
/* Các lần báo đã chuyển của một người: bữa chuyển cùng lần có chung claimAt (báo kiểu cũ, chưa có claimAt, gộp chung một nhóm) */
function claimGroups(uid){
  const g={};
  for(const o of priced((S.unpaid||[]).filter(o=>o.uid===uid && o.paidClaim && o.total>0))){
    const k=String(+o.claimAt||0), x=g[k]||(g[k]={key:k,at:+o.claimAt||0,info:String(o.claimInfo||""),days:[],total:0,paths:[]});
    x.days.push(o.day); x.total+=o.total; x.paths.push(o.path);
  }
  return Object.values(g).sort((a,b)=>a.at-b.at).map(x=>({...x,days:x.days.sort()}));
}
function debtAdminPanel(){
  const ppl=unpaidPeople(), sum=ppl.reduce((a,p)=>a+p.total,0);
  const sub=S.unpaidErr?"Chưa tải được: cần deploy firestore.indexes.json":ppl.length?`${ppl.length} người · ${money(sum)}`:"Không ai nợ";
  let h=`<details class="set" data-debt${S.debtOpen?" open":""}><summary><span class="ic">💰</span><span class="tx"><b>Công nợ</b><small class="${S.unpaidErr?"warn":""}">${esc(sub)}</small></span><span class="go" aria-hidden="true">›</span></summary><div class="set-body">`;
  h+=`<p class="field">Chưa trả (62 ngày gần nhất)</p>`;
  h+=ppl.length?`<ul class="people">${ppl.map(p=>`<li class="person"><span class="av" aria-hidden="true">${esc(p.name.trim().split(/\s+/).pop().charAt(0).toUpperCase())}</span><b>${esc(p.name)}</b><span class="r num"><b>${money(p.total)}</b></span>
      <small>${p.n} bữa: ${p.days.sort().map(ddmm).join(", ")}${p.claim?` · ${p.claim} bữa báo đã chuyển`:""}${p.bad?` · <span class="owe">⚠️ ${p.bad} bữa ghi sai giá, đã tính lại theo menu</span>`:""}</small>
      ${claimGroups(p.uid).map(c=>`<div class="claim"><p><b>🕓 Báo đã chuyển <span class="num">${money(c.total)}</span></b>${c.at?` <small>· ${esc(timeLabel(c.at))}</small>`:""}<br>
        <small>${c.days.length} bữa: ${c.days.map(ddmm).join(", ")}${c.info?` · ND: <b class="num">${esc(c.info)}</b>`:""}</small></p>
        <span class="claim-btns"><button class="btn small press" data-act="claimOk" data-uid="${esc(p.uid)}" data-k="${esc(c.key)}">✓ Đã nhận</button>
        <button class="btn ghost small press" data-act="claimNo" data-uid="${esc(p.uid)}" data-k="${esc(c.key)}">Chưa nhận được</button></span></div>`).join("")}
      <span class="act"><span class="chip ${p.claim===p.n?"wait":"no"}">${p.claim===p.n?"Chờ xác nhận":"Chưa trả"}</span><button class="btn ghost small press" data-act="settleUser" data-uid="${esc(p.uid)}">Đã nhận đủ ${money(p.total)}</button></span></li>`).join("")}</ul>`
    :`<p class="hint">Mọi người đã trả hết.</p>`;
  return h+`</div></details>`;
}
// Admin xác nhận / từ chối một lần báo chuyển khoản (theo nhóm claimAt)
async function claimAnswer(uid,key,ok){
  await loadMenus((S.unpaid||[]).filter(o=>o.uid===uid).map(o=>o.day));
  const c=claimGroups(uid).find(x=>x.key===key); if(!c) return;
  const name=S.users[uid]?.name||"người này", days=c.days.map(ddmm).join(", ");
  if(!confirm(ok?`Xác nhận đã nhận ${money(c.total)} của ${name} cho ${c.days.length} bữa (${days})?`
    :`Báo ${name} là chưa nhận được ${money(c.total)} (${days})? Các bữa này sẽ quay về "chưa trả".`)) return;
  const wb=writeBatch(fs); c.paths.forEach(path=>wb.update(doc(fs,path),ok?{paid:true}:{paidClaim:false,claimNo:true})); await wb.commit();
  toast(ok?`Đã xác nhận ${money(c.total)} của ${name}`:`Đã báo ${name} là chưa nhận được tiền`);
}
async function settleUser(uid){
  const mine=(S.unpaid||[]).filter(o=>o.uid===uid);
  await loadMenus(mine.map(o=>o.day)); // số tiền xác nhận phải theo giá menu, không theo số trong đơn
  const list=priced(mine).filter(o=>o.total>0); if(!list.length) return;
  const total=list.reduce((a,o)=>a+o.total,0), name=S.users[uid]?.name||list[0].name||"người này";
  if(!confirm(`Xác nhận đã nhận đủ ${money(total)} của ${name} cho ${list.length} bữa?`)) return;
  const wb=writeBatch(fs); list.forEach(o=>wb.update(doc(fs,o.path),{paid:true})); await wb.commit();
  toast(`Đã xác nhận ${list.length} bữa của ${name}`);
}
/* Giờ chốt: khối riêng, có nút Lưu riêng (không đi chung với nội dung menu) */
function closeBox(si,st){
  const p=vnParts(closeAt());
  return `<div class="close-box">
    <div class="cb-head"><b>Giờ chốt đơn</b><span class="ctl-time ${si.cls.includes("urgent")?"urgent":""}">⏱ ${esc(si.text)}</span></div>
    <div class="cb-row"><input id="cDay" type="date" value="${esc(p.key)}" aria-label="Ngày chốt"><input id="cTime" type="time" value="${esc(p.hm)}" aria-label="Giờ chốt">
      <button class="btn small press" id="cSave" data-act="saveClose" disabled>Lưu</button></div>
    <div class="seg" role="group" aria-label="Trạng thái nhận đơn">
      <button data-act="status" data-v="auto" aria-pressed="${st==="auto"}">Tự chốt</button>
      <button data-act="status" data-v="open" aria-pressed="${st==="open"}">Mở thêm</button>
      <button data-act="status" data-v="closed" aria-pressed="${st==="closed"}">Chốt ngay</button></div>
  </div>`;
}
// Giá trị giờ chốt đang nhập trong khối (null nếu không hợp lệ)
function closeInput(){ const d=$("#cDay")?.value, t=($("#cTime")?.value||"").slice(0,5); return isDayKey(d)&&/^\d{1,2}:\d{2}$/.test(t) ? vnMs(d,t) : null; }
async function saveClose(){
  const ms=closeInput(); if(!S.menu || !ms){ toast("Chọn ngày và giờ chốt"); return; }
  if(ms<=Date.now() && !confirm(`${timeLabel(ms)} đã qua, lưu là chốt đơn luôn. Tiếp tục?`)) return;
  // Lưu giờ chốt thì chuyển về "Tự chốt" để giờ mới có hiệu lực
  await setDoc(doc(fs,"menus",dayKey()),{closeAt:ms,status:"auto"},{merge:true});
  toast(`Đã lưu giờ chốt: ${timeLabel(ms)}`);
}
function remindEditor(){
  if(!S.remindDirty) S.remindDraft=remindTpl();
  const custom=!!S.remindTpl;
  return `<details class="set" data-remind${S.remindOpen?" open":""}><summary><span class="ic">📣</span><span class="tx"><b>Tin nhắc</b><small>${custom?"Mẫu riêng của bạn":"Mẫu mặc định"} · soạn rồi chép gửi chat</small></span><span class="go" aria-hidden="true">›</span></summary>
    <div class="set-body">
      <label class="field" for="remindTpl">Nội dung</label>
      <textarea id="remindTpl" rows="4" maxlength="1000">${esc(S.remindDraft)}</textarea>
      <div class="vars"><span>Chèn:</span>${REMIND_VARS.map(([k,l])=>`<button class="var press" data-act="insVar" data-v="${k}" title="${k}">${esc(l)}</button>`).join("")}</div>
      <label class="field">Xem trước</label>
      <pre class="preview" id="remindPreview">${esc(fillRemind(S.remindDraft))}</pre>
      <div class="row" style="margin-top:12px">
        <button class="btn small press" id="rSave" data-act="saveRemind" ${S.remindDirty?"":"disabled"}>Lưu</button>
        <button class="btn ghost small press" data-act="copyRemindDraft">Chép tin này</button>
        ${S.remindDraft!==REMIND_DEFAULT?`<button class="link muted" data-act="resetRemind" style="margin-left:auto">Về mẫu mặc định</button>`:""}
      </div>
    </div></details>`;
}
function onRemindInput(){
  const ta=$("#remindTpl"); if(!ta) return;
  S.remindDraft=ta.value; S.remindDirty=ta.value!==remindTpl();
  $("#remindPreview").textContent=fillRemind(ta.value);
  $("#rSave").disabled=!S.remindDirty;
}
async function saveRemind(){
  const text=String(S.remindDraft||"").trim().slice(0,1000);
  if(!text){ toast("Tin nhắc đang trống"); return; }
  await setDoc(doc(fs,"config","remind"),{text:text===REMIND_DEFAULT?"":text,at:Date.now()});
  S.remindTpl=text===REMIND_DEFAULT?"":text; S.remindDirty=false; toast("Đã lưu tin nhắc");
}
function settingsPanel(){
  if(!S.setDirty) S.setDraft={ bankBin:S.settings?.bankBin||"", accountNo:S.settings?.accountNo||"", accountName:S.settings?.accountName||"", deadline:S.settings?.deadline||"10:30" };
  const sd=S.setDraft, bank=BANKS.find(b=>b[1]===S.settings?.bankBin), acc=S.settings?.accountNo||"";
  const sub=bank&&acc?`${bank[0]} · ••••${acc.slice(-4)} · chốt mặc định ${S.settings?.deadline||"10:30"}`:"Chưa nhập, mọi người chưa có mã QR";
  return `<details class="set" data-set${S.setOpen||!(bank&&acc)?" open":""}><summary><span class="ic">🏦</span><span class="tx"><b>Tài khoản nhận tiền & giờ chốt</b><small class="${bank&&acc?"":"warn"}">${esc(sub)}</small></span><span class="go" aria-hidden="true">›</span></summary>
    <div class="set-body">
    <label class="field" for="bank">Ngân hàng</label>
    <select id="bank" data-s="bankBin"><option value="">Chọn ngân hàng</option>${BANKS.map(b=>`<option value="${b[1]}" ${b[1]===sd.bankBin?"selected":""}>${esc(b[0])}</option>`).join("")}</select>
    <div class="grid2"><div><label class="field" for="acc">Số tài khoản</label><input id="acc" type="text" inputmode="numeric" data-s="accountNo" value="${esc(sd.accountNo)}"></div>
    <div><label class="field" for="dl">Giờ chốt mặc định</label><input id="dl" type="time" data-s="deadline" value="${esc(sd.deadline)}"></div></div>
    <label class="field" for="accName">Tên chủ tài khoản</label><input id="accName" type="text" data-s="accountName" value="${esc(sd.accountName)}" placeholder="NGUYEN VAN A">
    <p class="hint" style="margin-top:8px">Giờ chốt mặc định chỉ để gợi ý khi tạo menu mới.</p>
    <button class="btn block press" data-act="saveSettings">Lưu cài đặt</button></div></details>`;
}
const closeHintText = (d,isNew) => isNew
  ? `Tự chốt lúc ${esc(timeLabel(+d.closeAt))}. Đổi giờ chốt ở màn chính sau khi đăng.`
  : `Giờ chốt chỉnh riêng ở màn chính (khối "Giờ chốt đơn").`;
/* Màn soạn menu: 3 bước, nút Đăng cố định ở dưới */
function editorView(){
  const d=S.draft, isNew=!S.menu || d.day!==dayKey(), moving=S.menu && d.from===dayKey();
  const shownImgs=S.imgDraft ?? (moving ? currentImages() ?? [] : []);
  const valid=d.items.filter(i=>String(i.name||"").trim()).length;
  let h=`<div class="ed-head"><button class="back press" data-act="cancelDraft" aria-label="Quay lại">‹</button>
    <div><p class="eyebrow">${moving&&!isNew?"Sửa menu":moving?"Chuyển menu sang ngày khác":"Tạo menu mới"}</p><h2>${esc(dateLabel(d.day))}</h2></div></div>`;
  if(S.menu && isNew) h+=`<p class="note"><span aria-hidden="true">📅</span><span>${moving?`Menu ${esc(ddmm(dayKey()))} sẽ chuyển sang ${esc(ddmm(d.day))}, kèm ảnh và ${todayOrders().length} đơn đã đặt.`:`Đăng xong, mọi người chuyển sang đặt cho ${esc(dateLabel(d.day))}. Menu ${esc(ddmm(dayKey()))} vẫn được lưu.`}</span></p>`;
  h+=`<section class="card step"><h3><i>1</i>Ngày</h3>
    <label class="field" for="menuDay">Menu cho ngày</label><input id="menuDay" type="date" value="${esc(d.day)}" min="${esc(moving?[dayKey(),vnNow().key].sort()[0]:vnNow().key)}">
    <p class="hint" style="margin:8px 0 0" id="closeHint">${closeHintText(d,isNew)}</p></section>`;
  h+=`<section class="card step"><h3><i>2</i>Món ăn<span>${valid} món</span></h3>
    ${`<label class="scan press${S.scanning?" busy":""}" for="scanIn" aria-disabled="${!!S.scanning}">
      <span class="ic">${S.scanning?`<i class="spin"></i>`:"📷"}</span>
      <span class="tx"><b>${S.scanning?"Đang đọc menu…":"Quét món từ ảnh menu"}</b><small>${S.scanning?"Mất khoảng 5–20 giây":"Chụp hoặc chọn ảnh menu, app tự điền món và giá (miễn phí)"}</small></span></label>
    <input id="scanIn" class="sr" type="file" accept="image/*" ${S.scanning?"disabled":""}>`}
    <details class="paste"${S.ocrText?" open":""}><summary>${S.ocrText?"🔎 Chữ đọc được từ ảnh (sửa rồi bấm Đọc menu)":"✨ Dán menu từ tin nhắn của quán"}</summary>
      <textarea id="menuText" rows="${S.ocrText?8:4}" placeholder="Cơm gà xối mỡ 35k&#10;Cơm sườn bì chả 40.000&#10;Bún bò 45k">${esc(S.ocrText||"")}</textarea>
      <button class="btn small press" data-act="parse" style="margin-top:8px">Đọc menu</button>
      ${d.items.length?`<p class="hint" style="margin:8px 0 0">Đọc xong sẽ thay danh sách bên dưới.</p>`:""}</details>`;
  if(d.items.length) h+=`<div class="ed-list"><div class="ed-cols"><span>Tên món</span><span>Giá (đ)</span><span></span></div>`+d.items.map((it,i)=>`<div class="edit-row" data-i="${i}"><input type="text" data-f="name" value="${esc(it.name)}" placeholder="Tên món" aria-label="Tên món"><input type="number" inputmode="numeric" data-f="price" class="${it.name&&!(+it.price)?"warn":""}" value="${esc(it.price)}" min="0" step="1000" placeholder="Giá" aria-label="Giá"><button class="icon-btn" data-act="delRow" aria-label="Xoá món">×</button></div>`).join("")+`</div>`;
  h+=`<button class="add-row press" data-act="addRow">＋ Thêm món</button></section>`;
  h+=`<section class="card step"><h3><i>3</i>Ảnh & lời nhắn<span>không bắt buộc</span></h3>
    <div class="thumbs left">${imgsHtml(shownImgs,"Ảnh")}<label class="add-img" for="imgIn" title="Thêm ảnh menu">📷<small>Thêm ảnh</small></label></div>
    <input id="imgIn" class="sr" type="file" accept="image/*" multiple>
    ${shownImgs.length?`<button class="link muted" data-act="clearImgs">Xoá ảnh</button>`:""}
    <label class="field" for="menuNote">Lời nhắn kèm menu</label><input type="text" id="menuNote" value="${esc(d.note)}" placeholder="Quán tặng thêm canh chua"></section>`;
  h+=`<div class="ed-bar"><button class="btn ghost press" data-act="cancelDraft">Huỷ</button><button class="btn press" data-act="publishMenu" ${S.busy?"disabled":""}>🚀 ${isNew?`Đăng menu · ${valid} món`:"Lưu thay đổi"}</button></div>`;
  return h;
}

/* Quét ảnh menu: đọc chữ ngay trên máy bằng Tesseract.js (miễn phí, mã nguồn mở, không gửi ảnh đi đâu),
   rồi tách món + giá. Lần đầu tải bộ đọc tiếng Việt (~7 MB), các lần sau trình duyệt dùng lại. */
const OCR_JS = "https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js";
const OCR_SRI = "sha384-GJqSu7vueQ9qN0E9yLPb3Wtpd7OrgK8KmYzC8T1IysG1bcvxvIO4qtYR/D3A991F";
let ocrP=null;
function ocrWorker(onProgress){
  ocrP ||= loadScript(OCR_JS,OCR_SRI).then(()=>window.Tesseract.createWorker("vie",1,{
    workerPath:"https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/worker.min.js",
    corePath:"https://cdn.jsdelivr.net/npm/tesseract.js-core@5.1.1",
    langPath:"https://tessdata.projectnaptha.com/4.0.0",
    logger:m=>ocrWorker.onProgress?.(m)
  })).catch(e=>{ ocrP=null; throw e; });
  ocrWorker.onProgress=onProgress;
  return ocrP;
}
// Làm rõ ảnh cho OCR: ảnh xám + tăng tương phản (chữ trắng trên nền màu, chữ đỏ trên nền nhạt dễ đọc hơn)
function ocrPrep(dataUrl){
  return new Promise((res,rej)=>{
    const img=new Image();
    img.onload=()=>{
      const c=document.createElement("canvas"); c.width=img.width; c.height=img.height;
      const g=c.getContext("2d"); g.drawImage(img,0,0);
      const d=g.getImageData(0,0,c.width,c.height), p=d.data;
      for(let i=0;i<p.length;i+=4){ const y=0.299*p[i]+0.587*p[i+1]+0.114*p[i+2], v=Math.max(0,Math.min(255,(y-128)*1.6+128)); p[i]=p[i+1]=p[i+2]=v; }
      g.putImageData(d,0,0); res(c.toDataURL("image/png"));
    };
    img.onerror=()=>rej(new Error("Ảnh không đọc được")); img.src=dataUrl;
  });
}
function scanStatus(text){ const b=document.querySelector(".scan b"); if(b) b.textContent=text; }
// Gemini (qua Worker) đọc ảnh chuẩn hơn; không gọi được (chưa cài key, hết lượt free, mất mạng) thì đọc bằng OCR trên máy
async function scanWithGemini(img){
  scanStatus("Gemini đang đọc menu…");
  const j=await pushApi("/scan-menu",{image:img});
  return { items:(j.items||[]).map(i=>({id:uidShort(),name:i.name,price:i.price})), sides:j.sides||[], date:j.date||"", via:"gemini" };
}
async function scanWithOcr(img){
  const w=await ocrWorker(m=>{
    const pct=Math.round((m.progress||0)*100);
    scanStatus(m.status==="recognizing text" ? `Đang đọc chữ… ${pct}%` : /load|download|initializ/i.test(m.status||"") ? `Đang tải bộ đọc tiếng Việt… ${pct}%` : "Đang chuẩn bị…");
  });
  const {data}=await w.recognize(await ocrPrep(img));
  S.ocrText=data.text||"";
  return { items:parseMenuText(S.ocrText,{ocr:true}), sides:[], date:"", via:"ocr" };
}
async function scanMenuImage(file){
  if(S.scanning) return;
  S.scanning=true; render();
  try{
    const keepImg=await compressImage(file);
    let r=null, why="";
    // Ảnh gửi Gemini vừa đủ nét (~0,5 MB) để Worker gói Free xử lý kịp
    if(PUSH_WORKER_URL){ try{ r=await scanWithGemini(await compressImage(file,1600,0.85)); }catch(e){ why=e.message||"lỗi"; console.warn("gemini:",e); } }
    if(!r || !r.items.length){ if(r && !why) why="Gemini không thấy món nào"; r=await scanWithOcr(await compressImage(file,2000,0.9)); }
    if(!S.editing) return; // admin đã thoát màn soạn
    // Ảnh vừa quét cũng là ảnh menu gốc cho mọi người xem
    const imgs=[...(S.imgDraft ?? (S.draft.from===dayKey() ? currentImages() : null) ?? []), keepImg].slice(-3);
    S.imgDraft = JSON.stringify(imgs).length>850000 ? [keepImg] : imgs;
    const items=r.items;
    if(!items.length){ toast((why?`Gemini: ${why}. `:"")+"Chưa tách được món nào. Sửa chữ đọc được bên dưới rồi bấm Đọc menu."); return; }
    const cur=S.draft.items.filter(i=>String(i.name||"").trim());
    if(cur.length && !confirm(`Đọc được ${items.length} món.\nOK: thay ${cur.length} món đang có.\nHuỷ: thêm vào cuối danh sách.`)) S.draft.items=[...cur,...items];
    else S.draft.items=items;
    if(r.sides.length && !S.draft.note.trim()) S.draft.note=`Kèm: ${r.sides.join(", ")}`.slice(0,300);
    const zero=items.filter(i=>!i.price).length;
    let msg=`Đọc được ${items.length} món`+(r.via==="ocr"?" (đọc trên máy, dễ sai chữ)":"")+"."+(zero?` ${zero} món chưa rõ giá, sửa ô viền vàng.`:" Kiểm tra lại trước khi đăng.");
    if(r.via==="ocr" && why) msg+=` (Gemini: ${why})`;
    if(r.date && r.date!==S.draft.day) msg+=` Ảnh ghi ngày ${ddmm(r.date)}, menu đang soạn cho ${ddmm(S.draft.day)}.`;
    toast(msg);
  }catch(err){ toast("Chưa quét được: "+(err.message||"lỗi mạng")); console.warn("scan:",err); }
  finally{ S.scanning=false; render(); }
}
// Bản nháp menu: sửa menu đang có, hoặc tạo menu cho ngày khác (ngày mai…)
function menuDraft(){ return { from:dayKey(), day:dayKey(), closeAt:closeAt(), items:(S.menu?.items||[]).map(i=>({...i})), note:S.menu?.note||"" }; }
function newDraft(day){
  const n=vnNow(), dl=S.settings?.deadline||"10:30";
  // Mặc định: ngày sau menu đang có; chưa có menu thì hôm nay (nếu chưa qua giờ chốt) hoặc ngày mai
  day ||= S.menu && dayKey()>=n.key ? addDays(dayKey(),1) : (n.mins<parseHM(dl) ? n.key : addDays(n.key,1));
  return { day, closeAt:vnMs(day,dl), items:[], note:"" };
}

/* ---------- events ---------- */
$("#view").addEventListener("input",e=>{
  const t=e.target;
  if(t.id==="note"){ S.note=t.value; S.cartDirty=true; updateBar(); }
  if(t.id==="survNote" && S.survey){ S.survey.note=t.value; }
  if(t.closest(".edit-row")){ const i=+t.closest(".edit-row").dataset.i, f=t.dataset.f; S.draft.items[i][f]= f==="price"?(+t.value||0):t.value; S.editing=true; }
  if(t.id==="remindTpl"){ onRemindInput(); }
  if(t.id==="payInfo"){ S.payInfo=t.value; const p=paySel(), box=$("#payAllBox"); if(box) box.innerHTML=payBlock(p.total,payInfoNow(p)); pending=true; }
  if(t.id==="menuNote"){ S.draft.note=t.value; S.editing=true; }
  if(t.id==="menuDay" && isDayKey(t.value)){
    // Đổi ngày menu: giờ chốt dời theo (giữ nguyên giờ)
    const old=S.draft.day; S.draft.day=t.value; S.editing=true;
    S.draft.closeAt=(+S.draft.closeAt||vnMs(old,S.settings?.deadline||"10:30"))+vnMs(t.value,"0:00")-vnMs(old,"0:00");
    pending=true; // vẽ lại tiêu đề, ghi chú khi rời ô nhập
  }
  if(t.id==="menuDay"){ const h=$("#closeHint"); if(h) h.innerHTML=closeHintText(S.draft,!S.menu||S.draft.day!==dayKey()); }
  // Khối giờ chốt: chỉ bật nút Lưu khi giờ khác giờ đang dùng
  if(t.id==="cDay"||t.id==="cTime"){ const ms=closeInput(), b=$("#cSave"); if(b) b.disabled=!ms||ms===closeAt(); }
  if(t.dataset.s){ S.setDraft[t.dataset.s]=t.type==="checkbox"?t.checked:t.value.trim(); S.setDirty=true; }
});
$("#view").addEventListener("change",async e=>{
  const t=e.target;
  if(t.dataset.s){ S.setDraft[t.dataset.s]=t.type==="checkbox"?t.checked:t.value.trim(); S.setDirty=true; }
  if(t.id==="autoMaxIn" && hasPrefs()){ const k=Math.round(+t.value||0); if(k>=0 && k<=1000){ await autoSave({autoMax:k*1000}).catch(handleErr); toast(k?`Mỗi món tối đa ${k}k`:"Không giới hạn giá"); } return; }
  if(t.id==="payInfo"){ t.value=payInfoNow(paySel()); S.payInfo=t.value; return; }
  if(t.dataset.payday){ (S.payOff||(S.payOff=new Set()))[t.checked?"delete":"add"](t.dataset.payday); render(); return; }
  if(t.id==="bankApp"){ lsSet("bankApp",t.value||null); S.pickBankApp=false; render(); return; }
  if(t.id==="scanIn" && t.files?.[0]){ const f=t.files[0]; t.value=""; await scanMenuImage(f); return; }
  if(t.id==="imgIn"){
    try{
      const list=[...(S.imgDraft ?? (S.draft?.from===dayKey() ? currentImages() : null) ?? [])];
      for(const f of [...t.files].slice(0,3)){ list.push(await compressImage(f)); }
      S.imgDraft=list.slice(-3);
      if(JSON.stringify(S.imgDraft).length>850000){ S.imgDraft=S.imgDraft.slice(-1); toast("Ảnh quá nặng, chỉ giữ ảnh cuối cùng"); }
    }catch(err){ toast("Không đọc được ảnh này"); }
    t.value=""; render();
  }
});
$("#view").addEventListener("click",async e=>{
  const b=e.target.closest("[data-act]"); if(!b) return;
  const act=b.dataset.act;
  try{
    if(act==="pick"){ const id=b.closest(".item").dataset.id; if(!S.cart[id]){ S.cart[id]=1; S.cartDirty=true; updateItemRow(id); updateBar(); } }
    else if(act==="inc"||act==="dec"){ const id=b.closest(".item").dataset.id; S.cart[id]=Math.max(0,(S.cart[id]||0)+(act==="inc"?1:-1)); S.cartDirty=true; updateItemRow(id); updateBar(); }
    else if(ME_ACTS.has(act)){ await meClick(act,b); }
    else if(act==="signIn"){ await doSignIn(); }
    else if(act==="goAdmin"){ S.tab="admin"; render(); }
    else if(act==="claimPaid"){ await updateDoc(orderRef(S.uid),claimFields(dayInfo(dayKey()))); toast("Đã báo admin là bạn đã chuyển khoản"); }
    else if(act==="cancel"){ if(confirm(`Huỷ đơn ${dayWord(dayKey())}?`)){ await deleteDoc(orderRef(S.uid)); S.cartDirty=false; toast("Đã huỷ đơn"); } }
    else if(act==="copyAcc"){ copy(S.settings?.accountNo||""); }
    else if(act==="copyInfo"){ copy(b.dataset.v||""); }
    // Không chặn mở link: chép sẵn nội dung CK cho app không tự điền
    else if(act==="openPay"){ if(!b.dataset.auto) copy(b.dataset.v||""); }
    else if(act==="saveQr"){ saveQr(b); }
    else if(act==="settleUser"){ await settleUser(b.dataset.uid); }
    else if(act==="claimOk"||act==="claimNo"){ b.disabled=true; try{ await claimAnswer(b.dataset.uid,b.dataset.k,act==="claimOk"); } finally{ b.disabled=false; } }
    else if(act==="pickBankApp"){ S.pickBankApp=true; render(); }
    else if(act==="csv"){ await downloadCsv(); }
    else if(act==="copyStore"){ copy(storeMessage()); }
    else if(act==="togglePaid"){ const uid=b.dataset.uid, cur=S.orders[uid]; if(cur) await updateDoc(orderRef(uid),{paid:!cur.paid}); }
    else if(act==="addRow"){ S.draft.items.push({id:uidShort(),name:"",price:0}); S.editing=true; render(); const r=document.querySelectorAll('.edit-row input[data-f="name"]'); r[r.length-1]?.focus(); }
    else if(act==="delRow"){ S.draft.items.splice(+b.closest(".edit-row").dataset.i,1); S.editing=true; render(); }
    else if(act==="clearImgs"){ S.imgDraft=[]; render(); }
    else if(act==="parse"){ const items=parseMenuText($("#menuText").value,{ocr:!!S.ocrText}); if(items.length){ S.draft.items=items; S.editing=true; toast(`Đọc được ${items.length} món. Kiểm tra lại trước khi đăng.`); render(); } else toast("Không tìm thấy món có giá. Mỗi dòng cần có tên món và giá."); }
    else if(act==="publishMenu"){ await publishMenu(); }
    else if(act==="newMenu"){ S.ocrText=""; S.draft=newDraft(); S.editing=true; S.imgDraft=null; render(); window.scrollTo({top:0}); }
    else if(act==="editMenu"){ S.ocrText=""; S.draft=menuDraft(); S.editing=true; S.imgDraft=null; render(); window.scrollTo({top:0}); }
    else if(act==="cancelDraft"){ S.editing=false; S.imgDraft=null; render(); window.scrollTo({top:0}); }
    else if(act==="insVar"){
      const ta=$("#remindTpl"); if(!ta) return;
      const a=ta.selectionStart??ta.value.length, z=ta.selectionEnd??a, v=b.dataset.v;
      ta.value=ta.value.slice(0,a)+v+ta.value.slice(z); ta.focus(); ta.setSelectionRange(a+v.length,a+v.length); onRemindInput();
    }
    else if(act==="saveRemind"){ b.disabled=true; await saveRemind(); render(); }
    else if(act==="copyRemindDraft"){ copy(fillRemind(S.remindDraft)); }
    else if(act==="resetRemind"){ S.remindDraft=REMIND_DEFAULT; S.remindDirty=REMIND_DEFAULT!==remindTpl(); render(); }
    else if(act==="saveClose"){ b.disabled=true; try{ await saveClose(); } finally{ render(); } }
    else if(act==="deleteMenu"){ await deleteMenu(); }
    else if(act==="status"){ await setDoc(doc(fs,"menus",dayKey()),{status:b.dataset.v},{merge:true}); toast(b.dataset.v==="closed"?"Đã chốt đơn":b.dataset.v==="open"?"Đã mở thêm giờ đặt món":"Sẽ tự chốt theo giờ"); }
    else if(act==="saveSettings"){ await saveSettings(); }
    else if(act==="enablePush"){ await enablePush(); }
    else if(act==="retryPush"){ await checkPush(); }
    else if(act==="testPush"){ b.disabled=true; const j=await pushApi("/test"); toast(`Sẽ gửi sau 5 giây tới ${j.queued} máy. Khoá màn hình ngay để thử!`); }
    else if(act==="pushRemind"){ b.disabled=true; try{ toast(sentMsg(await pushApi("/remind"))); } finally{ b.disabled=false; } }
    else if(act==="closePushInfo"){ S.pushInfo=false; render(); }
    else if(act==="reload"){ location.reload(); }
    else if(act==="retryLoad"){ subscribeDay(); render(); }
    else if(act==="hideNotify"){ lsSet("notifyHiddenAt",String(Date.now())); S.forceNotify=false; render(); }
  }catch(err){ handleErr(err); }
});
$("#barBtn").addEventListener("click",async()=>{
  const items=(S.menu?.items||[]).filter(i=>S.cart[i.id]>0).map(i=>({id:i.id,name:i.name,price:i.price,qty:S.cart[i.id]}));
  if(!items.length) return;
  const total=items.reduce((a,i)=>a+i.qty*i.price,0);
  S.busy=true; updateBar();
  try{
    // Giữ "đã thanh toán" chỉ khi món và tổng tiền y như lúc admin xác nhận (rules cũng chặn trường hợp khác)
    const raw=S.orders[S.uid], same=raw?.paid===true && raw.total===total && Array.isArray(raw.items) && raw.items.length===items.length
      && raw.items.every((r,k)=>r && r.id===items[k].id && r.name===items[k].name && r.price===items[k].price && r.qty===items[k].qty);
    await saveMine(()=>({items,note:S.note.trim(),total,at:Date.now(),paidClaim:false,paid:S.isAdmin||same}));
    S.cartDirty=false; toast(S.isAdmin?"Đã đặt món":"Đã đặt món. Quét mã QR để chuyển khoản nhé"); render(); window.scrollTo({top:0,behavior:"smooth"});
  }catch(err){ handleErr(err); }
  S.busy=false; updateBar();
});
$("#signOut").addEventListener("click",()=>{ if(!S.authUser) return; S.tab="me"; S.survey=null; pending=false; render(); window.scrollTo({top:0}); });
$("#bell").addEventListener("click",()=>onBell().catch(handleErr));
// "toggle" không nổi bọt nên bắt ở pha capture
$("#view").addEventListener("toggle",e=>{
  if(e.target.matches?.("[data-set]")){ S.setOpen=e.target.open; return; }
  if(e.target.matches?.("[data-remind]")){ S.remindOpen=e.target.open; return; }
  if(e.target.matches?.("[data-debt]")){ S.debtOpen=e.target.open; return; }
  if(!e.target.matches?.("[data-photos]")) return;
  S.photosOpen=e.target.open; if(e.target.open) loadImages();
},true);
function handleErr(err){
  console.error(err);
  if(err?.code==="permission-denied") toast("Bạn không có quyền thao tác này.");
  else if(err?.code==="auth/popup-closed-by-user") {}
  else if(err?.message && !err.code) toast(err.message);
  else toast("Chưa lưu được, kiểm tra mạng rồi thử lại.");
}

/* ---------- writes ---------- */
async function saveMine(fn){
  const next=fn(myDay());
  if(next) await setDoc(orderRef(S.uid),{name:S.myName.slice(0,100),uid:S.uid,...next});
  else await deleteDoc(orderRef(S.uid));
}
async function publishMenu(){
  const items=S.draft.items.map(i=>({id:i.id||uidShort(),name:String(i.name||"").trim().slice(0,120),price:Math.max(0,Math.round(+i.price||0))})).filter(i=>i.name);
  if(!items.length){ toast("Thêm ít nhất một món có tên"); return; }
  const day=S.draft.day, same=!!S.menu && day===dayKey(), cAt=Math.round(same ? closeAt() : +S.draft.closeAt||0);
  if(!isDayKey(day)){ toast("Chọn ngày cho menu"); return; }
  if(!same && day<vnNow().key){ toast("Không tạo menu cho ngày đã qua"); return; }
  if(!cAt){ toast("Chọn ngày giờ chốt đơn"); return; }
  if(!same && cAt<=Date.now() && !confirm(`Giờ chốt ${timeLabel(cAt)} đã qua, mọi người sẽ không đặt được. Vẫn đăng?`)) return;
  // Chuyển menu đang có sang ngày khác: mang theo ảnh và các đơn đã đặt (chỉ món có trong menu)
  const moving=!same && !!S.menu && S.draft.from===dayKey();
  const moveOrders=moving ? todayOrders() : [];
  if(!same && S.menu && !confirm(`Đăng menu ${dayWord(day)} (${dateLabel(day)})?\nMenu ${dateLabel(dayKey())} sẽ thôi hiện cho mọi người (vẫn lưu, không bị xoá).${moveOrders.length?`\n${moveOrders.length} đơn đã đặt sẽ được chuyển sang ${ddmm(day)}.`:""}`)) return;
  S.busy=true; render();
  try{
    if(moving && S.imgDraft==null && !currentImages() && (S.menu.imageCount||0)) await loadImages();
    const b=writeBatch(fs);
    const imgs = (S.imgDraft ?? (same||moving ? currentImages() : []))?.filter(safeImg) ?? null;
    const menu={date:day,items,note:S.draft.note.trim().slice(0,300),status:same?(S.menu.status||"auto"):"auto",postedAt:Date.now(),closeAt:cAt,imageCount:imgs?imgs.length:(S.menu?.imageCount||0)};
    b.set(doc(fs,"menus",day),menu);
    b.delete(priceDoc(day)); // đăng lại menu cho ngày từng bị xoá: menu mới là chuẩn
    // Ghi ảnh khi admin vừa đổi ảnh, menu ngày mới, hoặc chuyển menu kiểu cũ (ảnh trong doc menu) sang chỗ mới
    if(S.imgDraft || !same || Array.isArray(S.menu?.images)) b.set(doc(fs,"menuImages",day),{images:imgs||[]});
    // Chỉ giữ ảnh của menu đang hiện: đăng menu ngày khác thì xoá ảnh menu cũ (ảnh cần mang theo đã ghi sang ngày mới ở trên)
    if(!same && S.menu && dayKey()!==day){
      b.delete(doc(fs,"menuImages",dayKey()));
      b.set(doc(fs,"menus",dayKey()),{imageCount:0,images:deleteField()},{merge:true});
    }
    // Ngày đang nhận đơn: mọi người chuyển sang menu này
    for(const o of moveOrders) b.set(doc(fs,"days",day,"orders",o.uid),{name:String(o.name||"").slice(0,100),uid:o.uid,items:o.items,note:String(o.note||""),total:o.total,at:+o.at||Date.now(),paidClaim:!!o.paidClaim,paid:!!o.paid});
    // …và xoá đơn ở ngày cũ, không thì mỗi bữa bị tính nợ 2 lần (ngày cũ + ngày mới)
    if(dayKey()!==day) for(const o of moveOrders) b.delete(doc(fs,"days",dayKey(),"orders",o.uid));
    b.set(doc(fs,"config","current"),{day,at:Date.now()});
    await b.commit();
    if(imgs){ S.images=imgs; S.imagesDay=day; }
    S.editing=false; S.imgDraft=null; toast(same?"Đã cập nhật menu":`Đã đăng menu ${dayWord(day)}`);
    if(PUSH_WORKER_URL) pushApi("/notify").then(j=>toast(sentMsg(j))).catch(e=>{ console.warn("notify:",e); toast("Đã đăng menu. Chưa gửi được thông báo ("+e.message+"), vài phút nữa máy chủ sẽ tự gửi + tự đặt món."); });
  }catch(err){ handleErr(err); }
  S.busy=false; render();
}
// Chỉ xoá khi admin bấm xoá (qua ngày mới menu cũ vẫn giữ). Đơn đã đặt của ngày đó vẫn lưu trong days/{ngày}/orders.
async function deleteMenu(){
  const day=dayKey();
  if(!S.menu || !confirm(`Xoá menu ${dateLabel(day)}?\nMọi người sẽ không thấy menu này nữa. Không hoàn tác được.`)) return;
  const b=writeBatch(fs);
  b.delete(doc(fs,"menus",day)); b.delete(doc(fs,"menuImages",day)); b.delete(doc(fs,"config","current"));
  // Giữ lại giá để công nợ các đơn của ngày này vẫn tính theo menu, không theo số người dùng tự ghi trong đơn
  b.set(priceDoc(day),{date:day,deletedAt:Date.now(),items:(S.menu.items||[]).map(i=>({id:String(i.id),name:String(i.name||"").slice(0,120),price:toInt(i.price)}))});
  await b.commit();
  S.editing=false; S.imgDraft=null; toast("Đã xoá menu");
}
async function saveSettings(){
  const sd=S.setDraft;
  if(sd.accountNo && !/^\d{4,19}$/.test(sd.accountNo)){ toast("Số tài khoản chỉ gồm chữ số"); return; }
  if(sd.bankBin && !BANKS.some(b=>b[1]===sd.bankBin)){ toast("Ngân hàng không hợp lệ"); return; }
  if(!/^\d{1,2}:\d{2}$/.test(sd.deadline||"")){ toast("Giờ chốt không hợp lệ"); return; }
  // deadlineMin dùng trong firestore.rules để chặn đặt/sửa đơn sau giờ chốt
  await setDoc(doc(fs,"config","settings"),{...sd,accountName:ascii(sd.accountName).slice(0,50),deadlineMin:parseHM(sd.deadline)});
  S.setDirty=false; toast("Đã lưu cài đặt");
}

/* ---------- auth & data ---------- */
async function doSignIn(){
  const p=new GoogleAuthProvider(); p.setCustomParameters({prompt:"select_account"});
  try{ await signInWithPopup(auth,p); }
  catch(err){ if(/popup-blocked|operation-not-supported/.test(err?.code||"")) await signInWithRedirect(auth,p); else throw err; }
}
let unsubs=[], dayUnsubs=[], unsubUsers=null;
// Chỉ nghe menu + đơn của ngày đang nhận đơn (không tải lịch sử, không tải ảnh)
function subscribeDay(){
  dayUnsubs.forEach(u=>u()); dayUnsubs=[];
  const day=dayKey();
  S.menu=null; S.orders={}; S.images=null; S.imagesDay=null; S.photosOpen=false; S.loaded={menu:false,orders:false};
  loadCache(S.uid);
  S.slow=false; S.loadErr=null; clearTimeout(subscribeDay._t);
  subscribeDay._t=setTimeout(()=>{ if(!S.loaded.menu||!S.loaded.orders){ S.slow=true; safeRender(); } },8000);
  dayUnsubs.push(onSnapshot(doc(fs,"menus",day),s=>{
    if(s.metadata.fromCache && !s.exists()) return;
    const prev=S.menu, wasLive=S.menuLive; S.menu=s.exists()?s.data():null; S.loaded.menu=true; S.menuLive=true; S._locked=isLocked();
    // Đang mở app thì báo ngay khi admin vừa đăng menu (không báo lại cho chính admin)
    if(wasLive && !prev && S.menu && !s.metadata.hasPendingWrites && !S.isAdmin) announceMenu(S.menu);
    saveCache();
    if(prev && prev.postedAt!==S.menu?.postedAt && S.imagesDay===day && !s.metadata.hasPendingWrites){ S.images=null; S.imagesDay=null; if(S.photosOpen) loadImages(); }
    safeRender();
  },err=>dataError(err,"menu")));
  dayUnsubs.push(onSnapshot(collection(fs,"days",day,"orders"),s=>{
    if(s.metadata.fromCache && s.empty) return;
    const o={}; s.forEach(d=>o[d.id]=d.data()); S.orders=o; S.loaded.orders=true; S.loadErr=null; saveCache();
    try{ sessionStorage.removeItem("fsRecover"); }catch(e){}
    safeRender();
  },err=>dataError(err,"orders")));
}
function dataError(err,what){
  console.warn(what+":",err);
  S.loaded[what]=true; S.loadErr=err?.code||err?.message||"unknown";
  if(/INTERNAL ASSERTION/i.test(err?.message||"")) return recoverFirestore();
  safeRender();
}
// Firestore bị treo (lỗi nội bộ SDK): tải lại trang một lần để khởi động lại kết nối
function recoverFirestore(){
  let n=0; try{ n=+sessionStorage.getItem("fsRecover")||0; }catch(e){}
  if(n>=2){ S.loadErr="internal"; safeRender(); return; }
  try{ sessionStorage.setItem("fsRecover",String(n+1)); }catch(e){}
  toast("Đang kết nối lại…"); setTimeout(()=>location.reload(),800);
}
window.addEventListener("unhandledrejection",e=>{ if(/INTERNAL ASSERTION/i.test(e.reason?.message||"")) recoverFirestore(); });
window.addEventListener("error",e=>{ if(/INTERNAL ASSERTION/i.test(e.message||"")) recoverFirestore(); });
const LOAD_ERR = {
  "permission-denied":"Không có quyền đọc dữ liệu. Admin cần deploy firestore.rules mới (và tạo tài liệu admins).",
  "unavailable":"Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại.",
  "internal":"Kết nối Firestore bị lỗi nhiều lần. Bấm Thử lại hoặc mở lại app."
};
const loadErrBanner = () => S.loadErr ? `<p class="note lock"><span aria-hidden="true">⚠️</span><span>${esc(LOAD_ERR[S.loadErr]||`Lỗi tải dữ liệu: ${S.loadErr}`)} <button class="link" data-act="retryLoad" style="padding:0">Thử lại</button></span></p>` : "";
function subscribeUsers(){
  unsubUsers?.();
  const u1=onSnapshot(collection(fs,"users"),s=>{ const o={}; s.forEach(d=>o[d.id]=d.data()); S.users=o; safeRender(); },e=>console.warn("users:",e.code));
  // Mẫu tin nhắc admin đã soạn
  const u2=onSnapshot(doc(fs,"config","remind"),s=>{ S.remindTpl=s.exists()?String(s.data().text||""):""; safeRender(); },e=>console.warn("remind:",e.code));
  // Công nợ: đơn chưa trả 62 ngày gần nhất (cần index trong firestore.indexes.json)
  const u3=onSnapshot(query(collectionGroup(fs,"orders"),where("paid","==",false),where("at",">=",Date.now()-62*864e5)),s=>{
    S.unpaidErr=null; S.unpaid=s.docs.map(d=>({...d.data(),path:d.ref.path,uid:d.id,day:d.ref.parent.parent.id})).filter(o=>isDayKey(o.day)); safeRender();
  },e=>{ console.warn("unpaid:",e.code||e); S.unpaidErr=e.code||"err"; safeRender(); });
  unsubUsers=()=>{ u1(); u2(); u3(); };
}
function startData(){
  unsubs.push(onSnapshot(doc(fs,"config","settings"),s=>{
    S.settings=s.exists()?s.data():null; saveCache();
    // Cài đặt cũ chưa có deadlineMin (rules cần): admin tự bổ sung
    if(S.isAdmin && S.settings?.deadline && S.settings.deadlineMin==null) setDoc(doc(fs,"config","settings"),{deadlineMin:parseHM(S.settings.deadline)},{merge:true}).catch(e=>console.warn(e));
    safeRender();
  },e=>console.warn(e)));
  // Các bữa chưa trả của chính mình (mọi ngày) để trả gộp. Đơn cũ chưa có trường uid thì không hiện ở đây.
  unsubs.push(onSnapshot(query(collectionGroup(fs,"orders"),where("uid","==",S.uid),where("paid","==",false)),s=>{
    S.debt=s.docs.map(d=>({...d.data(),day:d.ref.parent.parent.id})).filter(o=>isDayKey(o.day)); safeRender();
  },e=>console.warn("debt:",e.code||e)));
  // Ngày đang nhận đơn (admin chọn). Không có thì là hôm nay.
  unsubs.push(onSnapshot(doc(fs,"config","current"),s=>{
    if(s.metadata.fromCache && !s.exists()) return;
    const d=s.exists() && isDayKey(s.data().day) ? s.data().day : vnNow().key;
    lsSet("activeDay",d);
    if(d!==dayKey()){ S.day=d; S.cart={}; S.note=""; S.cartDirty=false; S.editing=false; S.imgDraft=null; subscribeDay(); safeRender(); }
  },e=>console.warn("current:",e.code||e)));
  subscribeDay();
}
function stopData(){
  unsubs.forEach(u=>u()); unsubs=[]; dayUnsubs.forEach(u=>u()); dayUnsubs=[]; unsubUsers?.(); unsubUsers=null;
  S.orders={}; S.users={}; S.debt=null; S.unpaid=null; S.unpaidErr=null; S.menu=null; S.settings=null; S.images=null; S.imagesDay=null; S.loaded={menu:false,orders:false};
}
/* ---------- bộ nhớ đệm cục bộ: mở app hiện dữ liệu ngay (vài ms), server trả về thì cập nhật ---------- */
const CACHE_V=1;
function saveCache(){
  if(!S.uid) return;
  clearTimeout(saveCache._t);
  saveCache._t=setTimeout(()=>{
    const menu = S.menu ? { ...S.menu, images: undefined } : null; // không lưu ảnh (nặng)
    lsSet("cache:"+S.uid, JSON.stringify({ v:CACHE_V, day:dayKey(), menu, orders:S.orders, settings:S.settings, mL:S.loaded.menu, oL:S.loaded.orders }));
  },250);
}
function loadCache(uid){
  let c=null; try{ c=JSON.parse(lsGet("cache:"+uid)||"null"); }catch(e){}
  if(!c || c.v!==CACHE_V) return false;
  if(c.settings && !S.settings) S.settings=c.settings;
  if(c.day!==dayKey()) return false; // dữ liệu của ngày khác: không dùng
  S.menu=c.menu||null; S.orders=c.orders||{};
  S.loaded={menu:!!c.mL, orders:!!c.oL}; S.menuLive=false;
  return true;
}
// Quyền admin do firestore.rules quyết định (collection admins). Ở đây chỉ để hiện/ẩn giao diện.
async function checkAdmin(u){
  const email=(u.email||"").toLowerCase(), key="adm:"+u.uid;
  if(lsGet(key)==="1") setAdmin(u,true); // hiện tab Quản lý ngay, không chờ mạng
  try{
    const s=await getDoc(doc(fs,"admins",email));
    setAdmin(u,s.exists()); lsSet(key,s.exists()?"1":null);
  }catch(e){ console.warn("admins:",e.code||e); }
}
function setAdmin(u,on){
  if(S.uid!==u.uid || S.isAdmin===on) return;
  S.isAdmin=on;
  if(on) subscribeUsers(); else { unsubUsers?.(); unsubUsers=null; S.users={}; if(S.tab==="admin") S.tab="order"; }
  safeRender();
}

/* ---------- PWA & thông báo ---------- */
// Service worker: cache để mở nhanh + nhận thông báo đẩy khi app đóng
/* Bản mới: GitHub Pages cho trình duyệt giữ index.html tới 10 phút, còn app cài trên màn hình chính chỉ "thức dậy"
   chứ không tải lại trang. Nên mỗi lần mở lại app (tối đa 1 lần/phút) hỏi lại index.html (no-cache: không đổi thì máy chủ
   chỉ trả 304, không tải lại file, không tốn lượt đọc Firebase); khác phiên bản app.js đang chạy thì tải lại, trừ khi người dùng đang dở tay (giỏ hàng, khảo sát, soạn menu). */
const APP_V=new URL(import.meta.url).searchParams.get("v");
let updAt=0;
async function checkUpdate(){
  if(!APP_V || Date.now()-updAt<60000) return; updAt=Date.now();
  try{
    const r=await fetch("./",{cache:"no-cache"}); if(!r.ok) return;
    const v=((await r.text()).match(/app\.js\?v=(\d+)/)||[])[1];
    if(!v || v===APP_V || sessionStorage.getItem("updTo")===v) return; // đã tải lại cho bản này rồi thì thôi, tránh lặp
    if(S.cartDirty||S.survey||S.editing||S.busy||editing()){ toast("Có bản mới, đóng hẳn rồi mở lại app để cập nhật"); return; }
    sessionStorage.setItem("updTo",v); location.reload();
  }catch(e){ console.warn("update check:",e); }
}
document.addEventListener("visibilitychange",()=>{ if(document.visibilityState==="visible") checkUpdate(); });
setTimeout(checkUpdate,4000);
const swReady = ("serviceWorker" in navigator)
  ? navigator.serviceWorker.register("./sw.js").catch(e=>{ console.warn("sw:",e); return null; })
  : Promise.resolve(null);
const isIOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform==="MacIntel" && navigator.maxTouchPoints>1);
const isStandalone = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone===true;
const pushCapable = () => "Notification" in window && "serviceWorker" in navigator && "PushManager" in window;
function pushState(){
  if(isIOS && !isStandalone()) return "ios-install"; // iPhone chỉ nhận thông báo khi đã thêm vào Màn hình chính
  if(!pushCapable()) return "unsupported";
  return Notification.permission; // default | granted | denied
}
// "Để sau" chỉ ẩn 3 ngày; bấm chuông thì hiện lại ngay
const notifyHidden = () => !S.forceNotify && Date.now() - (+lsGet("notifyHiddenAt")||0) < 3*864e5;
function notifyPanel(){
  const st=pushState();
  if(S.pushInfo && st==="granted") return pushInfoPanel();
  if(notifyHidden() || !["ios-install","default"].includes(st)) return "";
  if(st==="ios-install") return `<section class="remind notify" id="notifyPanel"><span class="ic">🔔</span><div class="body">
    <p class="r-title">Nhận thông báo khi có menu</p>
    <p class="hint">iPhone cần cài app trước: bấm nút <b>Chia sẻ</b> <svg class="i" viewBox="0 0 24 24" style="width:16px;height:16px;vertical-align:-3px"><path d="M12 3v13M7 8l5-5 5 5"/><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/></svg> của Safari → <b>Thêm vào MH chính</b> → mở app từ icon BonBon → bấm <b>Bật thông báo</b>.</p>
    <div class="row"><button class="link muted" data-act="hideNotify">Để sau</button></div></div></section>`;
  return `<section class="remind notify" id="notifyPanel"><span class="ic">🔔</span><div class="body">
    <p class="r-title">Bật thông báo</p>
    <p class="hint">Báo ngay khi admin đăng menu và nhắc 15 phút trước giờ chốt.</p>
    <div class="row"><button class="btn small press" data-act="enablePush">Cho phép thông báo</button><button class="link muted" data-act="hideNotify">Để sau</button></div></div></section>`;
}
async function onBell(){
  const st=pushState();
  if(st==="default"){ await enablePush(); return; }
  if(st==="granted"){ await checkPush(); return; }
  if(st==="denied"){ toast(isIOS?"Đã chặn thông báo. Vào Cài đặt → Thông báo → Cơm trưa để bật lại.":"Đã chặn thông báo. Bấm biểu tượng ổ khoá trên thanh địa chỉ để bật lại."); return; }
  if(st==="unsupported"){ toast("Trình duyệt này chưa hỗ trợ thông báo (iPhone cần iOS 16.4 trở lên)"); return; }
  // ios-install: hiện hướng dẫn cài app
  S.forceNotify=true; S.tab="order"; render(); window.scrollTo({top:0,behavior:"smooth"});
}
let messagingP=null;
async function pushToken(){
  const reg=await swReady; if(!reg) throw new Error("no-sw");
  messagingP ||= import("https://www.gstatic.com/firebasejs/10.12.2/firebase-messaging.js").then(async m=>{
    if(!(await m.isSupported())) throw new Error("unsupported");
    return m;
  });
  const m=await messagingP;
  await navigator.serviceWorker.ready;
  // Không có VAPID_KEY riêng thì Firebase dùng khoá mặc định của project
  return m.getToken(m.getMessaging(app),VAPID_KEY?{vapidKey:VAPID_KEY,serviceWorkerRegistration:reg}:{serviceWorkerRegistration:reg});
}
// Lưu token vào pushTokens/{token}: chỉ n8n (service account) đọc được, không ai khác thấy
/* Gọi Cloudflare Worker gửi thông báo (kèm ID token để Worker biết ai gọi) */
async function pushApi(path,body){
  if(!PUSH_WORKER_URL) throw new Error("chưa cấu hình PUSH_WORKER_URL trong config.js");
  if(!auth.currentUser) throw new Error("đang đăng nhập, thử lại sau giây lát");
  const t=await auth.currentUser.getIdToken();
  let r;
  try{ r=await fetch(PUSH_WORKER_URL.replace(/\/+$/,"")+path,{method:"POST",headers:{authorization:"Bearer "+t,...(body?{"content-type":"application/json"}:{})},body:body?JSON.stringify(body):undefined}); }
  catch(e){ throw new Error(navigator.onLine===false?"máy đang mất mạng":"không kết nối được máy chủ (mạng 4G/5G có thể đang chặn, thử Wi-Fi)"); } // fetch chỉ ném lỗi khi không tới được Worker
  const j=await r.json().catch(()=>({}));
  if(!r.ok) throw new Error(j.error||("lỗi "+r.status));
  return j;
}
const sentMsg = j => (j.skipped ? j.skipped : `🔔 Đã gửi thông báo tới ${j.ok}/${j.total} máy`)+(j.auto?` · 🤖 đã tự đặt cho ${j.auto} người`:j.autoSkipped?` · 🤖 ${j.autoSkipped}`:"");
async function saveToken(token){
  await setDoc(doc(fs,"pushTokens",token),{uid:S.uid,ua:navigator.userAgent.slice(0,200),updatedAt:Date.now()});
  lsSet("push:"+S.uid,S.today.key+"|"+token);
}
// Ghi lại kết quả đăng ký để người dùng tự kiểm tra (bấm chuông)
function pushResult(err){
  S.pushErr = err ? (err.code || err.message || String(err)) : null;
  if(!err) S.pushOkAt = Date.now();
}
const PUSH_ERR = {
  "permission-denied":"Firebase từ chối lưu đăng ký. Admin cần deploy firestore.rules mới.",
  "unsupported":"Trình duyệt này không hỗ trợ nhận thông báo đẩy.",
  "no-sw":"Không khởi động được service worker. Hãy tải lại app.",
  "messaging/permission-blocked":"Thông báo đang bị chặn trong cài đặt điện thoại.",
  "messaging/token-subscribe-failed":"Không đăng ký được với Firebase Cloud Messaging. Kiểm tra mạng rồi thử lại."
};
async function registerPush(){
  try{ await saveToken(await pushToken()); pushResult(null); return true; }
  catch(e){ console.warn("push:",e); pushResult(e); return false; }
}
async function enablePush(){
  if(!pushCapable()){ toast("Trình duyệt này chưa hỗ trợ thông báo"); return; }
  const p=await Notification.requestPermission(); // phải gọi trực tiếp từ cú bấm (yêu cầu của iOS)
  if(p!=="granted"){ toast("Bạn chưa cho phép thông báo. Có thể bật lại trong Cài đặt."); render(); return; }
  const ok=await registerPush();
  if(!ok) S.pushInfo=true;
  toast(ok?"Đã bật thông báo 🔔":"Chưa đăng ký được thông báo, xem chi tiết bên dưới");
  render();
}
// Token có thể đổi: mỗi ngày kiểm tra lại một lần
async function refreshPushToken(force){
  if(pushState()!=="granted" || !S.uid) return;
  try{
    const t=await pushToken(), saved=lsGet("push:"+S.uid)||"";
    if(force || saved!==S.today.key+"|"+t) await saveToken(t);
    pushResult(null);
  }catch(e){ console.warn("push:",e); pushResult(e); }
  renderHeader();
}
function pushInfoPanel(){
  const err=S.pushErr, t=S.pushOkAt?new Date(S.pushOkAt).toLocaleTimeString("vi-VN",{hour:"2-digit",minute:"2-digit"}):"";
  const head = S.pushChecking ? ["⏳","Đang kiểm tra…",""]
    : err ? ["⚠️","Chưa đăng ký được thông báo", esc(PUSH_ERR[err]||`Lỗi: ${err}`)]
    : ["✅","Điện thoại đã đăng ký nhận thông báo", `Kiểm tra lúc ${t}. Bạn sẽ nhận tin khi admin đăng menu hoặc thêm món, và 15 phút trước giờ chốt.`];
  return `<section class="remind notify" id="notifyPanel"><span class="ic">${head[0]}</span><div class="body">
    <p class="r-title">${head[1]}</p>${head[2]?`<p class="hint">${head[2]}</p>`:""}
    <div class="row">${!err&&!S.pushChecking&&PUSH_WORKER_URL?`<button class="btn small press" data-act="testPush">Gửi thử cho máy này</button>`:""}<button class="btn small ghost press" data-act="retryPush" ${S.pushChecking?"disabled":""}>Kiểm tra lại</button><button class="link muted" data-act="closePushInfo">Đóng</button></div></div></section>`;
}
async function checkPush(){
  S.pushInfo=true; S.pushChecking=true; S.tab="order"; render(); window.scrollTo({top:0,behavior:"smooth"});
  await refreshPushToken(true);
  S.pushChecking=false; render();
}
async function announceMenu(menu){
  const body=(menu.items||[]).slice(0,4).map(i=>i.name).join(", ")+((menu.items||[]).length>4?"…":"");
  toast(`Admin vừa đăng menu ${dayWord(dayKey())}`);
  if(document.hidden && "Notification" in window && Notification.permission==="granted"){
    const reg=await swReady;
    reg?.showNotification(`Menu cơm trưa ${dayWord(dayKey())} đã có`,{body,icon:"icons/icon-192.png",tag:"menu"});
  }
}

// Người dùng lần trước (chỉ để hiện giao diện ngay; quyền thật vẫn do Firebase Auth + rules quyết định)
function bootFromCache(){
  let last=null; try{ last=JSON.parse(lsGet("lastUser")||"null"); }catch(e){}
  if(!last?.uid) return;
  S.authReady=true; S.authUser={ uid:last.uid, email:last.email, displayName:last.name, cached:true };
  S.uid=last.uid; S.myName=last.name||"Bạn"; S.isAdmin=lsGet("adm:"+last.uid)==="1";
  loadCache(last.uid);
}
if(configured){
  bootFromCache();
  getRedirectResult(auth).catch(err=>console.warn(err));
  onAuthStateChanged(auth,async u=>{
    if(u && ALLOWED_DOMAIN && !(u.email||"").toLowerCase().endsWith("@"+ALLOWED_DOMAIN.toLowerCase())){
      toast(`Chỉ dùng được email @${ALLOWED_DOMAIN}`); await signOut(auth); return;
    }
    S.authReady=true; S.authUser=u||null;
    stopData();
    if(u) lsSet("lastUser",JSON.stringify({uid:u.uid,email:u.email||"",name:(u.displayName||u.email||"Bạn").slice(0,100)}));
    else lsSet("lastUser",null);
    if(u){
      S.uid=u.uid; S.myName=(u.displayName||u.email||"Bạn").slice(0,100); S.isAdmin=false;
      startData();
      checkAdmin(u);
      refreshPushToken();
      // Ghi lại tên để admin biết ai chưa đặt, mỗi ngày tối đa một lần (đỡ tốn lượt ghi)
      const seenKey="seen:"+u.uid;
      if(lsGet(seenKey)!==S.today.key){
        setDoc(doc(fs,"users",u.uid),{name:S.myName,email:u.email||"",lastSeen:Date.now()}).then(()=>lsSet(seenKey,S.today.key)).catch(e=>console.warn("users:",e.code));
      }
    } else { S.uid=null; S.isAdmin=false; }
    render();
  });
}
render();
