const express = require("express");
const router = express.Router();
const db = require("../db");

const PEOPLE_TYPES = {
  elderly: "独居老人",
  mom: "宝妈",
  graduate: "刚毕业找工作",
  small_business: "做小本生意",
};

const RISK_LEVELS = {
  low: "低风险",
  medium: "中风险",
  high: "高风险",
};

router.get("/", (req, res) => {
  const {
    page = 1,
    pageSize = 10,
    keyword = "",
    grid_id,
    people_type,
    risk_level,
  } = req.query;
  const offset = (page - 1) * pageSize;

  let whereSql = "WHERE 1=1";
  const params = [];

  if (keyword) {
    whereSql += " AND (kp.name LIKE ? OR kp.phone LIKE ?)";
    params.push(`%${keyword}%`, `%${keyword}%`);
  }
  if (grid_id) {
    whereSql += " AND kp.grid_id = ?";
    params.push(grid_id);
  }
  if (people_type) {
    whereSql += " AND kp.people_type = ?";
    params.push(people_type);
  }
  if (risk_level) {
    whereSql += " AND kp.risk_level = ?";
    params.push(risk_level);
  }

  const total = db
    .prepare(`SELECT COUNT(*) as count FROM key_people kp ${whereSql}`)
    .get(...params).count;

  const list = db
    .prepare(
      `
    SELECT kp.*, g.name as grid_name, g.code as grid_code
    FROM key_people kp
    LEFT JOIN grids g ON kp.grid_id = g.id
    ${whereSql}
    ORDER BY kp.id DESC
    LIMIT ? OFFSET ?
  `,
    )
    .all(...params, parseInt(pageSize), offset);

  list.forEach((item) => {
    item.people_type_text = PEOPLE_TYPES[item.people_type] || item.people_type;
    item.risk_level_text = RISK_LEVELS[item.risk_level] || item.risk_level;
  });

  res.json({
    code: 0,
    message: "success",
    data: {
      list,
      total,
      page: parseInt(page),
      pageSize: parseInt(pageSize),
    },
  });
});

router.get("/types", (req, res) => {
  const types = Object.entries(PEOPLE_TYPES).map(([key, value]) => ({
    key,
    value,
  }));
  res.json({ code: 0, message: "success", data: types });
});

router.get("/:id", (req, res) => {
  const { id } = req.params;
  const person = db
    .prepare(
      `
    SELECT kp.*, g.name as grid_name, g.code as grid_code
    FROM key_people kp
    LEFT JOIN grids g ON kp.grid_id = g.id
    WHERE kp.id = ?
  `,
    )
    .get(id);

  if (!person) {
    return res.json({ code: 404, message: "重点人群不存在", data: null });
  }

  person.people_type_text =
    PEOPLE_TYPES[person.people_type] || person.people_type;
  person.risk_level_text = RISK_LEVELS[person.risk_level] || person.risk_level;

  const visits = db
    .prepare(
      `
    SELECT v.*, gw.name as worker_name
    FROM visits v
    LEFT JOIN grid_workers gw ON v.worker_id = gw.id
    WHERE v.people_id = ?
    ORDER BY v.visit_time DESC
    LIMIT 10
  `,
    )
    .all(id);

  const followups = db
    .prepare(
      `
    SELECT fp.*
    FROM followup_plans fp
    WHERE fp.people_id = ?
    ORDER BY fp.plan_date DESC
    LIMIT 10
  `,
    )
    .all(id);

  res.json({
    code: 0,
    message: "success",
    data: {
      ...person,
      visits,
      followups,
    },
  });
});

router.post("/", (req, res) => {
  const {
    name,
    gender,
    age,
    phone,
    id_card,
    address,
    grid_id,
    people_type,
    risk_level = "normal",
    notes,
  } = req.body;

  if (!name || !grid_id || !people_type) {
    return res.json({
      code: 400,
      message: "姓名、网格、人群类型不能为空",
      data: null,
    });
  }

  if (!PEOPLE_TYPES[people_type]) {
    return res.json({ code: 400, message: "人群类型不正确", data: null });
  }

  const grid = db.prepare(`SELECT id FROM grids WHERE id = ?`).get(grid_id);
  if (!grid) {
    return res.json({ code: 400, message: "网格不存在", data: null });
  }

  const stmt = db.prepare(`
    INSERT INTO key_people (name, gender, age, phone, id_card, address, grid_id, people_type, risk_level, notes)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const result = stmt.run(
    name,
    gender,
    age,
    phone,
    id_card,
    address,
    grid_id,
    people_type,
    risk_level,
    notes,
  );

  res.json({
    code: 0,
    message: "创建成功",
    data: { id: result.lastInsertRowid },
  });
});

router.put("/:id", (req, res) => {
  const { id } = req.params;
  const {
    name,
    gender,
    age,
    phone,
    id_card,
    address,
    grid_id,
    people_type,
    risk_level,
    notes,
  } = req.body;

  const person = db.prepare(`SELECT * FROM key_people WHERE id = ?`).get(id);
  if (!person) {
    return res.json({ code: 404, message: "重点人群不存在", data: null });
  }

  if (people_type && !PEOPLE_TYPES[people_type]) {
    return res.json({ code: 400, message: "人群类型不正确", data: null });
  }

  if (grid_id) {
    const grid = db.prepare(`SELECT id FROM grids WHERE id = ?`).get(grid_id);
    if (!grid) {
      return res.json({ code: 400, message: "网格不存在", data: null });
    }
  }

  const stmt = db.prepare(`
    UPDATE key_people SET name = ?, gender = ?, age = ?, phone = ?, id_card = ?,
    address = ?, grid_id = ?, people_type = ?, risk_level = ?, notes = ?
    WHERE id = ?
  `);
  stmt.run(
    name !== undefined ? name : person.name,
    gender !== undefined ? gender : person.gender,
    age !== undefined ? age : person.age,
    phone !== undefined ? phone : person.phone,
    id_card !== undefined ? id_card : person.id_card,
    address !== undefined ? address : person.address,
    grid_id !== undefined ? grid_id : person.grid_id,
    people_type !== undefined ? people_type : person.people_type,
    risk_level !== undefined ? risk_level : person.risk_level,
    notes !== undefined ? notes : person.notes,
    id,
  );

  res.json({ code: 0, message: "更新成功", data: null });
});

router.delete("/:id", (req, res) => {
  const { id } = req.params;

  const person = db.prepare(`SELECT * FROM key_people WHERE id = ?`).get(id);
  if (!person) {
    return res.json({ code: 404, message: "重点人群不存在", data: null });
  }

  db.prepare(`DELETE FROM key_people WHERE id = ?`).run(id);

  res.json({ code: 0, message: "删除成功", data: null });
});

module.exports = router;
