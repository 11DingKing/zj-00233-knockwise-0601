const fs = require("fs");
const path = require("path");

const dbPath = path.join(__dirname, "..", "data", "antifraud.db");

if (fs.existsSync(dbPath)) {
  fs.unlinkSync(dbPath);
  console.log("✅ 旧数据库文件已删除");
}

const shmPath = dbPath + "-shm";
const walPath = dbPath + "-wal";
if (fs.existsSync(shmPath)) fs.unlinkSync(shmPath);
if (fs.existsSync(walPath)) fs.unlinkSync(walPath);

require("./initDB");
