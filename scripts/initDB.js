const fs = require("fs");
const path = require("path");
const db = require("../db");

const dataDir = path.join(__dirname, "..", "data");
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const uploadsDir = path.join(__dirname, "..", "uploads");
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

db.exec(`
  CREATE TABLE IF NOT EXISTS grids (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    code TEXT UNIQUE NOT NULL,
    area TEXT,
    address TEXT,
    household_count INTEGER DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS grid_workers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    phone TEXT,
    grid_id INTEGER,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (grid_id) REFERENCES grids(id)
  );

  CREATE TABLE IF NOT EXISTS key_people (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    gender TEXT,
    age INTEGER,
    phone TEXT,
    id_card TEXT,
    address TEXT,
    grid_id INTEGER NOT NULL,
    people_type TEXT NOT NULL,
    risk_level TEXT DEFAULT 'medium',
    risk_score INTEGER DEFAULT 50,
    has_app INTEGER DEFAULT 0,
    notes TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (grid_id) REFERENCES grids(id)
  );

  CREATE TABLE IF NOT EXISTS visits (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    grid_id INTEGER NOT NULL,
    worker_id INTEGER,
    people_id INTEGER,
    people_name TEXT,
    visit_time DATETIME NOT NULL,
    content TEXT,
    has_app INTEGER DEFAULT 0,
    encountered_fraud INTEGER DEFAULT 0,
    fraud_type TEXT,
    anti_fraud_awareness TEXT DEFAULT 'medium',
    is_followup INTEGER DEFAULT 0,
    notes TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (grid_id) REFERENCES grids(id),
    FOREIGN KEY (worker_id) REFERENCES grid_workers(id),
    FOREIGN KEY (people_id) REFERENCES key_people(id)
  );

  CREATE TABLE IF NOT EXISTS followup_plans (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    people_id INTEGER NOT NULL,
    grid_id INTEGER NOT NULL,
    reason TEXT,
    plan_date DATE NOT NULL,
    status TEXT DEFAULT 'pending',
    actual_date DATE,
    visit_id INTEGER,
    notes TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (people_id) REFERENCES key_people(id),
    FOREIGN KEY (grid_id) REFERENCES grids(id),
    FOREIGN KEY (visit_id) REFERENCES visits(id)
  );

  CREATE TABLE IF NOT EXISTS tasks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    description TEXT,
    case_type TEXT,
    case_content TEXT,
    publish_time DATETIME DEFAULT CURRENT_TIMESTAMP,
    deadline DATE,
    status TEXT DEFAULT 'published',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS task_assignments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    task_id INTEGER NOT NULL,
    grid_id INTEGER NOT NULL,
    worker_id INTEGER,
    status TEXT DEFAULT 'assigned',
    received_at DATETIME,
    completed_at DATETIME,
    evidence_description TEXT,
    evidence_images TEXT,
    notes TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (task_id) REFERENCES tasks(id),
    FOREIGN KEY (grid_id) REFERENCES grids(id),
    FOREIGN KEY (worker_id) REFERENCES grid_workers(id)
  );
`);

console.log("✅ 数据库表创建完成");
console.log("\n📋 下一步操作：");
console.log("  如需灌入演示数据，请执行: npm run db:seed");
