const db = require("./db");

function upgradeDatabase() {
  const checkTableExists = (tableName) => {
    const result = db
      .prepare(`SELECT name FROM sqlite_master WHERE type='table' AND name=?`)
      .get(tableName);
    return !!result;
  };

  const checkColumn = (tableName, columnName) => {
    if (!checkTableExists(tableName)) return true;
    const columns = db.prepare(`PRAGMA table_info(${tableName})`).all();
    return columns.some((col) => col.name === columnName);
  };

  if (checkTableExists("key_people")) {
    if (!checkColumn("key_people", "has_app")) {
      db.exec(`ALTER TABLE key_people ADD COLUMN has_app INTEGER DEFAULT 0`);
      console.log("数据库升级: key_people 表新增 has_app 字段");
    }

    if (!checkColumn("key_people", "risk_score")) {
      db.exec(
        `ALTER TABLE key_people ADD COLUMN risk_score INTEGER DEFAULT 50`,
      );
      console.log("数据库升级: key_people 表新增 risk_score 字段");
    }
  }

  if (checkTableExists("visits")) {
    if (!checkColumn("visits", "anti_fraud_awareness")) {
      db.exec(
        `ALTER TABLE visits ADD COLUMN anti_fraud_awareness TEXT DEFAULT 'medium'`,
      );
      console.log("数据库升级: visits 表新增 anti_fraud_awareness 字段");
    }
  }

  console.log("数据库升级检查完成");
}

module.exports = { upgradeDatabase };
