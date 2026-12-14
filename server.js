require("dotenv").config();
const express = require("express");
const session = require("express-session");
const helmet = require("helmet");
const bcrypt = require("bcryptjs");
const Database = require("better-sqlite3");
const path = require("path");
const fs = require("fs");

const app = express();
const PORT = Number(process.env.PORT || 3000);
const dataDir = path.join(__dirname, "data");
fs.mkdirSync(dataDir, { recursive: true });
const db = new Database(path.join(dataDir, "bb-topup.db"));
db.pragma("journal_mode = WAL");
db.exec(`
CREATE TABLE IF NOT EXISTS admins (
  id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT UNIQUE NOT NULL, password_hash TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS products (
  id INTEGER PRIMARY KEY AUTOINCREMENT, game TEXT NOT NULL, title TEXT NOT NULL,
  price REAL NOT NULL CHECK(price >= 0), cost REAL NOT NULL DEFAULT 0,
  delivery_mode TEXT NOT NULL DEFAULT 'manual', active INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT, order_code TEXT UNIQUE NOT NULL,
  customer_name TEXT NOT NULL, contact TEXT NOT NULL, game TEXT NOT NULL,
  package_name TEXT NOT NULL, price REAL NOT NULL, player_id TEXT NOT NULL,
  server_id TEXT DEFAULT '', payment_method TEXT NOT NULL, slip_note TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending_payment', delivery_mode TEXT NOT NULL DEFAULT 'manual',
  provider_ref TEXT DEFAULT '', created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
`);
const adminCount = db.prepare("SELECT COUNT(*) n FROM admins").get().n;
if (!adminCount) {
  const username = process.env.ADMIN_USERNAME || "admin";
  const password = process.env.ADMIN_PASSWORD || "ChangeThisPassword123!";
  db.prepare("INSERT INTO admins(username,password_hash) VALUES(?,?)")
    .run(username, bcrypt.hashSync(password, 12));
  console.log(`Created admin account: ${username}. Change the password after first login.`);
}
const seed = [
  ["Free Fire","100 Diamonds",39,0],["Free Fire","310 Diamonds",109,0],["Free Fire","520 Diamonds",179,0],
  ["Mobile Legends","86 Diamonds",49,0],["Mobile Legends","172 Diamonds",95,0],["Mobile Legends","257 Diamonds",139,0],
  ["PUBG Mobile","60 UC",35,0],["PUBG Mobile","325 UC",179,0],
  ["Roblox","400 Robux",199,0],["Roblox","800 Robux",399,0],
  ["Genshin Impact","Blessing of the Welkin Moon",159,0],["Genshin Impact","60 Genesis Crystals",35,0],
  ["Honor of Kings","80 Tokens",35,0],["Honor of Kings","400 Tokens",159,0]
];
if (!db.prepare("SELECT COUNT(*) n FROM products").get().n) {
  const ins = db.prepare("INSERT INTO products(game,title,price,cost,delivery_mode) VALUES(?,?,?,?,?)");
  seed.forEach(p => ins.run(p[0],p[1],p[2],p[3],"manual"));
}

app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: "200kb" }));
app.use(express.urlencoded({ extended: false }));
app.use(session({
  secret: process.env.SESSION_SECRET || "dev-only-change-this-secret",
  resave: false, saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: 8*60*60*1000 }
}));
app.use(express.static(path.join(__dirname, "public")));

const games = ["Free Fire","Mobile Legends","PUBG Mobile","Roblox","Genshin Impact","Honor of Kings"];
const clean = (v, max=120) => String(v ?? "").trim().slice(0,max);
const isAdmin = (req,res,next) => req.session.admin ? next() : res.status(401).json({error:"กรุณาเข้าสู่ระบบแอดมิน"});
const code = () => "BB" + Date.now().toString().slice(-8) + Math.floor(Math.random()*90+10);

app.get("/api/config", (req,res) => res.json({
  storeName: process.env.STORE_NAME || "BB TOPUP",
  promptpayReady: Boolean(process.env.PROMPTPAY_ID),
  bankReady: Boolean(process.env.BANK_ACCOUNT_NUMBER),
  autoTopupEnabled: process.env.AUTO_TOPUP_ENABLED === "true"
}));
app.get("/api/products", (req,res) => {
  const rows = db.prepare("SELECT id,game,title,price,delivery_mode FROM products WHERE active=1 ORDER BY game,id").all();
  res.json(rows);
});
app.post("/api/orders", (req,res) => {
  const customer = clean(req.body.customer_name,80), contact = clean(req.body.contact,100);
  const player = clean(req.body.player_id,80), server = clean(req.body.server_id,40);
  const payment = clean(req.body.payment_method,30), productId = Number(req.body.product_id);
  if (!customer || !contact || !player || !["promptpay","bank"].includes(payment) || !Number.isInteger(productId))
    return res.status(400).json({error:"กรุณากรอกข้อมูลให้ครบถ้วน"});
  const product = db.prepare("SELECT * FROM products WHERE id=? AND active=1").get(productId);
  if (!product) return res.status(404).json({error:"ไม่พบแพ็กเกจนี้"});
  const orderCode = code();
  db.prepare(`INSERT INTO orders(order_code,customer_name,contact,game,package_name,price,player_id,server_id,payment_method,delivery_mode)
    VALUES(?,?,?,?,?,?,?,?,?,?)`).run(orderCode,customer,contact,product.game,product.title,product.price,player,server,payment,product.delivery_mode);
  res.status(201).json({order_code:orderCode, price:product.price, status:"pending_payment",
    payment_instructions: payment==="promptpay"
      ? (process.env.PROMPTPAY_ID ? `โอน/สแกน PromptPay: ${process.env.PROMPTPAY_ID}` : "ร้านค้ายังไม่ได้ตั้งค่า PromptPay กรุณาติดต่อแอดมินก่อนชำระเงิน")
      : (process.env.BANK_ACCOUNT_NUMBER ? `${process.env.BANK_NAME || ""} ${process.env.BANK_ACCOUNT_NAME || ""} เลขบัญชี ${process.env.BANK_ACCOUNT_NUMBER}` : "ร้านค้ายังไม่ได้ตั้งค่าบัญชีธนาคาร กรุณาติดต่อแอดมินก่อนชำระเงิน")
  });
});
app.get("/api/orders/:code", (req,res) => {
  const row = db.prepare("SELECT order_code,game,package_name,price,status,created_at,updated_at FROM orders WHERE order_code=?").get(clean(req.params.code,30));
  if (!row) return res.status(404).json({error:"ไม่พบรายการสั่งซื้อ"});
  res.json(row);
});
app.post("/api/admin/login", (req,res) => {
  const username=clean(req.body.username,60), password=String(req.body.password||"");
  const admin=db.prepare("SELECT * FROM admins WHERE username=?").get(username);
  if (!admin || !bcrypt.compareSync(password,admin.password_hash)) return res.status(401).json({error:"ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง"});
  req.session.regenerate(err => {
    if (err) return res.status(500).json({error:"เข้าสู่ระบบไม่สำเร็จ"});
    req.session.admin={id:admin.id,username:admin.username};
    res.json({ok:true,username:admin.username});
  });
});
app.post("/api/admin/logout", isAdmin, (req,res) => req.session.destroy(()=>res.json({ok:true})));
app.get("/api/admin/me", (req,res) => res.json({admin:req.session.admin || null}));
app.get("/api/admin/orders", isAdmin, (req,res) => {
  res.json(db.prepare("SELECT * FROM orders ORDER BY id DESC LIMIT 300").all());
});
app.patch("/api/admin/orders/:id", isAdmin, (req,res) => {
  const status=clean(req.body.status,30);
  const allowed=["pending_payment","paid","processing","completed","rejected","refunded"];
  if (!allowed.includes(status)) return res.status(400).json({error:"สถานะไม่ถูกต้อง"});
  const result=db.prepare("UPDATE orders SET status=?,updated_at=CURRENT_TIMESTAMP WHERE id=?").run(status,Number(req.params.id));
  if (!result.changes) return res.status(404).json({error:"ไม่พบออเดอร์"});
  res.json({ok:true});
});
app.post("/api/admin/products", isAdmin, (req,res) => {
  const game=clean(req.body.game,60), title=clean(req.body.title,100), price=Number(req.body.price), cost=Number(req.body.cost||0);
  const mode=clean(req.body.delivery_mode,20);
  if (!games.includes(game)||!title||!Number.isFinite(price)||price<0||!Number.isFinite(cost)||cost<0||!["manual","auto"].includes(mode))
    return res.status(400).json({error:"ข้อมูลสินค้าไม่ถูกต้อง"});
  const result=db.prepare("INSERT INTO products(game,title,price,cost,delivery_mode) VALUES(?,?,?,?,?)").run(game,title,price,cost,mode);
  res.json({id:result.lastInsertRowid});
});
app.get("/api/admin/products", isAdmin, (req,res) => res.json(db.prepare("SELECT * FROM products ORDER BY game,id").all()));
app.patch("/api/admin/products/:id", isAdmin, (req,res) => {
  const active=req.body.active ? 1 : 0;
  db.prepare("UPDATE products SET active=? WHERE id=?").run(active,Number(req.params.id));
  res.json({ok:true});
});
app.get("/api/admin/summary", isAdmin, (req,res) => {
  const total=db.prepare("SELECT COUNT(*) n FROM orders").get().n;
  const paid=db.prepare("SELECT COUNT(*) n FROM orders WHERE status IN ('paid','processing','completed')").get().n;
  const revenue=db.prepare("SELECT COALESCE(SUM(price),0) n FROM orders WHERE status IN ('paid','processing','completed')").get().n;
  res.json({total,paid,revenue});
});
app.get("*", (req,res) => res.sendFile(path.join(__dirname,"public","index.html")));
app.listen(PORT, () => console.log(`BB TOPUP running at http://localhost:${PORT}`));
