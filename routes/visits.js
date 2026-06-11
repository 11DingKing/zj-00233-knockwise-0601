const express = require("express");
const router = express.Router();
const db = require("../db");
const {
  AWARENESS_LEVELS,
  updatePersonRiskLevel,
  generateFollowupPlan,
} = require("../riskCalculator");

router.get("/awareness-levels", (req, res) => {
  const levels = Object.entries(AWARENESS_LEVELS).map(([key, value]) => ({
    key,
    value: value.text,
    score: value.score,
  }));
  res.json({ code: 0, message: "success", data: levels });
});

router.get("/", (req, res) => {
  const {
    page = 1,
    pageSize = 10,
    grid_id,
    worker_id,
    people_id,
    people_name,
    start_date,
    end_date,
    has_app,
    encountered_fraud,
    is_followup,
  } = req.query;

  const offset = (page - 1) * pageSize;

  let whereSql = "WHERE 1=1";
  const params = [];

  if (grid_id) {
    whereSql += " AND v.grid_id = ?";
    params.push(grid_id);
  }
  if (worker_id) {
    whereSql += " AND v.worker_id = ?";
    params.push(worker_id);
  }
  if (people_id) {
    whereSql += " AND v.people_id = ?";
    params.push(people_id);
  }
  if (people_name) {
    whereSql += " AND v.people_name LIKE ?";
    params.push(`%${people_name}%`);
  }
  if (start_date) {
    whereSql += " AND date(v.visit_time) >= date(?)";
    params.push(start_date);
  }
  if (end_date) {
    whereSql += " AND date(v.visit_time) <= date(?)";
    params.push(end_date);
  }
  if (has_app !== undefined && has_app !== "") {
    whereSql += " AND v.has_app = ?";
    params.push(parseInt(has_app));
  }
  if (encountered_fraud !== undefined && encountered_fraud !== "") {
    whereSql += " AND v.encountered_fraud = ?";
    params.push(parseInt(encountered_fraud));
  }
  if (is_followup !== undefined && is_followup !== "") {
    whereSql += " AND v.is_followup = ?";
    params.push(parseInt(is_followup));
  }

  const total = db
    .prepare(`SELECT COUNT(*) as count FROM visits v ${whereSql}`)
    .get(...params).count;

  const list = db
    .prepare(
      `
    SELECT v.*, g.name as grid_name, gw.name as worker_name, kp.people_type
    FROM visits v
    LEFT JOIN grids g ON v.grid_id = g.id
    LEFT JOIN grid_workers gw ON v.worker_id = gw.id
    LEFT JOIN key_people kp ON v.people_id = kp.id
    ${whereSql}
    ORDER BY v.visit_time DESC
    LIMIT ? OFFSET ?
  `,
    )
    .all(...params, parseInt(pageSize), offset);

  list.forEach((item) => {
    item.has_app_text = item.has_app ? "已安装" : "未安装";
    item.encountered_fraud_text = item.encountered_fraud ? "是" : "否";
    item.is_followup_text = item.is_followup ? "是" : "否";
    item.anti_fraud_awareness_text =
      AWARENESS_LEVELS[item.anti_fraud_awareness]?.text ||
      item.anti_fraud_awareness ||
      "未记录";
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

router.get("/:id", (req, res) => {
  const { id } = req.params;
  const visit = db
    .prepare(
      `
    SELECT v.*, g.name as grid_name, gw.name as worker_name, gw.phone as worker_phone,
           kp.people_type, kp.risk_level, kp.address as people_address
    FROM visits v
    LEFT JOIN grids g ON v.grid_id = g.id
    LEFT JOIN grid_workers gw ON v.worker_id = gw.id
    LEFT JOIN key_people kp ON v.people_id = kp.id
    WHERE v.id = ?
  `,
    )
    .get(id);

  if (!visit) {
    return res.json({ code: 404, message: "走访记录不存在", data: null });
  }

  visit.has_app_text = visit.has_app ? "已安装" : "未安装";
  visit.encountered_fraud_text = visit.encountered_fraud ? "是" : "否";
  visit.is_followup_text = visit.is_followup ? "是" : "否";
  visit.anti_fraud_awareness_text =
    AWARENESS_LEVELS[visit.anti_fraud_awareness]?.text ||
    visit.anti_fraud_awareness ||
    "未记录";

  res.json({
    code: 0,
    message: "success",
    data: visit,
  });
});

router.post("/", (req, res) => {
  const {
    grid_id,
    worker_id,
    people_id,
    people_name,
    visit_time,
    content,
    has_app = 0,
    encountered_fraud = 0,
    fraud_type,
    is_followup = 0,
    anti_fraud_awareness = "medium",
    notes,
  } = req.body;

  if (!grid_id || !visit_time) {
    return res.json({
      code: 400,
      message: "网格和走访时间不能为空",
      data: null,
    });
  }

  const grid = db.prepare(`SELECT id FROM grids WHERE id = ?`).get(grid_id);
  if (!grid) {
    return res.json({ code: 400, message: "网格不存在", data: null });
  }

  if (
    anti_fraud_awareness &&
    !AWARENESS_LEVELS.hasOwnProperty(anti_fraud_awareness)
  ) {
    return res.json({ code: 400, message: "反诈意识等级不正确", data: null });
  }

  let finalPeopleName = people_name;
  if (people_id && !finalPeopleName) {
    const person = db
      .prepare(`SELECT name FROM key_people WHERE id = ?`)
      .get(people_id);
    if (person) finalPeopleName = person.name;
  }

  const stmt = db.prepare(`
    INSERT INTO visits (grid_id, worker_id, people_id, people_name, visit_time,
                       content, has_app, encountered_fraud, fraud_type, is_followup, anti_fraud_awareness, notes)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const result = stmt.run(
    grid_id,
    worker_id,
    people_id,
    finalPeopleName,
    visit_time,
    content,
    has_app ? 1 : 0,
    encountered_fraud ? 1 : 0,
    fraud_type,
    is_followup ? 1 : 0,
    anti_fraud_awareness,
    notes,
  );

  let riskUpdate = null;
  let followupPlan = null;
  if (people_id) {
    riskUpdate = updatePersonRiskLevel(people_id);
    followupPlan = generateFollowupPlan(people_id);
  }

  res.json({
    code: 0,
    message: "创建成功",
    data: {
      id: result.lastInsertRowid,
      risk_update: riskUpdate,
      followup_plan: followupPlan,
    },
  });
});

router.put("/:id", (req, res) => {
  const { id } = req.params;
  const {
    grid_id,
    worker_id,
    people_id,
    people_name,
    visit_time,
    content,
    has_app,
    encountered_fraud,
    fraud_type,
    is_followup,
    anti_fraud_awareness,
    notes,
  } = req.body;

  const visit = db.prepare(`SELECT * FROM visits WHERE id = ?`).get(id);
  if (!visit) {
    return res.json({ code: 404, message: "走访记录不存在", data: null });
  }

  if (grid_id) {
    const grid = db.prepare(`SELECT id FROM grids WHERE id = ?`).get(grid_id);
    if (!grid) {
      return res.json({ code: 400, message: "网格不存在", data: null });
    }
  }

  if (
    anti_fraud_awareness &&
    !AWARENESS_LEVELS.hasOwnProperty(anti_fraud_awareness)
  ) {
    return res.json({ code: 400, message: "反诈意识等级不正确", data: null });
  }

  const stmt = db.prepare(`
    UPDATE visits SET grid_id = ?, worker_id = ?, people_id = ?, people_name = ?, visit_time = ?,
    content = ?, has_app = ?, encountered_fraud = ?, fraud_type = ?, is_followup = ?, anti_fraud_awareness = ?, notes = ?
    WHERE id = ?
  `);
  stmt.run(
    grid_id !== undefined ? grid_id : visit.grid_id,
    worker_id !== undefined ? worker_id : visit.worker_id,
    people_id !== undefined ? people_id : visit.people_id,
    people_name !== undefined ? people_name : visit.people_name,
    visit_time !== undefined ? visit_time : visit.visit_time,
    content !== undefined ? content : visit.content,
    has_app !== undefined ? (has_app ? 1 : 0) : visit.has_app,
    encountered_fraud !== undefined
      ? encountered_fraud
        ? 1
        : 0
      : visit.encountered_fraud,
    fraud_type !== undefined ? fraud_type : visit.fraud_type,
    is_followup !== undefined ? (is_followup ? 1 : 0) : visit.is_followup,
    anti_fraud_awareness !== undefined
      ? anti_fraud_awareness
      : visit.anti_fraud_awareness,
    notes !== undefined ? notes : visit.notes,
    id,
  );

  const targetPeopleId = people_id !== undefined ? people_id : visit.people_id;
  let riskUpdate = null;
  let followupPlan = null;
  if (targetPeopleId) {
    riskUpdate = updatePersonRiskLevel(targetPeopleId);
    followupPlan = generateFollowupPlan(targetPeopleId);
  }

  res.json({
    code: 0,
    message: "更新成功",
    data: {
      risk_update: riskUpdate,
      followup_plan: followupPlan,
    },
  });
});

router.delete("/:id", (req, res) => {
  const { id } = req.params;

  const visit = db.prepare(`SELECT * FROM visits WHERE id = ?`).get(id);
  if (!visit) {
    return res.json({ code: 404, message: "走访记录不存在", data: null });
  }

  db.prepare(`DELETE FROM visits WHERE id = ?`).run(id);

  res.json({ code: 0, message: "删除成功", data: null });
});

module.exports = router;
