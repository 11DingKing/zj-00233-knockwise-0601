const express = require("express");
const cors = require("cors");
const path = require("path");
const fs = require("fs");

const app = express();
const PORT = process.env.PORT || 3002;

app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use("/uploads", express.static(path.join(__dirname, "uploads")));

const dbPath = path.join(__dirname, "data", "antifraud.db");
const db = require("./db");
const tableCount = db
  .prepare(
    `SELECT COUNT(*) as count FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'`,
  )
  .get().count;

if (tableCount === 0) {
  console.log("数据库为空，正在初始化...");
  require("./scripts/initDB");
}

const { upgradeDatabase } = require("./dbUpgrade");
upgradeDatabase();

app.get("/api", (req, res) => {
  res.json({
    code: 0,
    message: "社区网格员反诈宣传管理系统 API",
    version: "1.0.0",
    endpoints: {
      grids: "/api/grids - 网格管理",
      "key-people": "/api/key-people - 重点人群管理",
      visits: "/api/visits - 走访记录管理",
      "followup-plans": "/api/followup-plans - 回访计划管理",
      tasks: "/api/tasks - 宣传任务管理",
      statistics: "/api/statistics - 统计报表",
    },
  });
});

app.use("/api/grids", require("./routes/grids"));
app.use("/api/key-people", require("./routes/keyPeople"));
app.use("/api/visits", require("./routes/visits"));
app.use("/api/followup-plans", require("./routes/followupPlans"));
app.use("/api/tasks", require("./routes/tasks"));
app.use("/api/statistics", require("./routes/statistics"));

app.use((err, req, res, next) => {
  console.error(err.stack);
  res.json({
    code: 500,
    message: err.message || "服务器内部错误",
    data: null,
  });
});

app.use((req, res) => {
  res.status(404).json({
    code: 404,
    message: "接口不存在",
    data: null,
  });
});

app.listen(PORT, () => {
  console.log(`\n🚀 社区网格员反诈宣传管理系统服务已启动`);
  console.log(`📍 服务地址: http://localhost:${PORT}`);
  console.log(`📡 API 根路径: http://localhost:${PORT}/api`);
  console.log(`\n📋 可用接口:`);
  console.log(`   • 网格管理:     GET/POST /api/grids`);
  console.log(`   • 重点人群:     GET/POST /api/key-people`);
  console.log(`   • 走访记录:     GET/POST /api/visits`);
  console.log(`   • 回访计划:     GET/POST /api/followup-plans`);
  console.log(`   • 宣传任务:     GET/POST /api/tasks`);
  console.log(`   • 统计报表:     GET /api/statistics/overview`);
  console.log(`\n🎯 快速体验:`);
  console.log(`   打开浏览器访问: http://localhost:${PORT}/api`);
  console.log();
});
