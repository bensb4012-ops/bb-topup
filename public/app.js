const $=s=>document.querySelector(s);
let allProducts=[], selectedGame="ทั้งหมด";
const gameNames=["ทั้งหมด","Free Fire","Mobile Legends","PUBG Mobile","Roblox","Genshin Impact","Honor of Kings"];
const money=n=>Number(n).toLocaleString("th-TH",{minimumFractionDigits:2,maximumFractionDigits:2});
async function load(){
  const r=await fetch("/api/products");allProducts=await r.json();
  $("#year").textContent=new Date().getFullYear();
  $("#gameTabs").innerHTML=gameNames.map(g=>`<button class="tab ${g===selectedGame?"active":""}" data-game="${g}">${g}</button>`).join("");
  document.querySelectorAll(".tab").forEach(b=>b.onclick=()=>{selectedGame=b.dataset.game;render()});
  render();
}
function render(){
 $("#gameTabs").innerHTML=gameNames.map(g=>`<button class="tab ${g===selectedGame?"active":""}" data-game="${g}">${g}</button>`).join("");
 document.querySelectorAll(".tab").forEach(b=>b.onclick=()=>{selectedGame=b.dataset.game;render()});
 const list=allProducts.filter(p=>selectedGame==="ทั้งหมด"||p.game===selectedGame);
 $("#products").innerHTML=list.length?list.map(p=>`<article class="product"><div class="game-icon">${p.game.split(" ").map(x=>x[0]).join("").slice(0,2)}</div><h3>${esc(p.title)}</h3><div class="muted">${esc(p.game)}</div><div class="price">${money(p.price)} <small>บาท</small></div><button class="btn" data-buy="${p.id}">เลือกแพ็กเกจ</button></article>`).join(""):"<p class='muted'>ยังไม่มีแพ็กเกจ</p>";
 document.querySelectorAll("[data-buy]").forEach(b=>b.onclick=()=>openOrder(Number(b.dataset.buy)));
}
function esc(s){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
function openOrder(id){const p=allProducts.find(x=>x.id===id);if(!p)return;$("#productId").value=id;$("#modalTitle").textContent=`${p.game} · ${p.title} · ${money(p.price)} บาท`;$("#orderResult").innerHTML="";$("#orderForm").classList.remove("hidden");$("#modal").classList.remove("hidden")}
$("#closeModal").onclick=()=>$("#modal").classList.add("hidden");
$("#orderForm").onsubmit=async e=>{e.preventDefault();const body={product_id:Number($("#productId").value),customer_name:$("#customer").value,contact:$("#contact").value,player_id:$("#player").value,server_id:$("#server").value,payment_method:$("#payment").value};const r=await fetch("/api/orders",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});const d=await r.json();if(!r.ok){$("#orderResult").innerHTML=`<div class="notice">${esc(d.error)}</div>`;return}$("#orderForm").classList.add("hidden");$("#orderResult").innerHTML=`<div class="notice"><b>สร้างออเดอร์แล้ว</b><br>รหัส: <b>${esc(d.order_code)}</b><br>ยอดชำระ: <b>${money(d.price)} บาท</b><br>${esc(d.payment_instructions)}<br><br>กรุณาติดต่อร้านเพื่อส่งหลักฐานการชำระเงินและรอแอดมินตรวจสอบ เก็บรหัสออเดอร์ไว้ติดตามสถานะ</div>`};
$("#trackForm").onsubmit=async e=>{e.preventDefault();const code=$("#trackCode").value.trim();const r=await fetch("/api/orders/"+encodeURIComponent(code));const d=await r.json();$("#trackResult").innerHTML=r.ok?`<div class="notice">ออเดอร์ <b>${esc(d.order_code)}</b><br>${esc(d.game)} · ${esc(d.package_name)}<br>${money(d.price)} บาท<br>สถานะ: <span class="status ${d.status}">${esc(statusName(d.status))}</span></div>`:`<div class="notice">${esc(d.error||"เกิดข้อผิดพลาด")}</div>`};
function statusName(s){return ({pending_payment:"รอชำระเงิน",paid:"ชำระเงินแล้ว",processing:"กำลังดำเนินการ",completed:"เติมสำเร็จ",rejected:"ปฏิเสธ",refunded:"คืนเงิน"})[s]||s}
load().catch(()=>$("#products").innerHTML="โหลดสินค้าไม่สำเร็จ");
