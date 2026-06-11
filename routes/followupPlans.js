const express = require("express");
const router = express.Router();
const db = require("../db");
const {
  updatePersonRiskLevel,
  generateFollowupPlan,
} = require("../riskCalculator");

const STATUS_MAP = {
  pending: "待回访",
  completed: "已完成",
  cancelled: "已取消",
};

router.get("/", (req, res) => {
  const {
    page = 1,
    pageSize = 10,
    grid_id,
    people_id,
    status,
    start_date,
    end_date,
    overdue_only,
  } = req.query;

  const offset = (page - 1) * pageSize;

  let whereSql = "WHERE 1=1";
  const params = [];

  if (grid_id) {
    whereSql += " AND fp.grid_id = ?";
    params.push(grid_id);
  }
  if (people_id) {
    whereSql += " AND fp.people_id = ?";
    params.push(people_id);
  }
  if (status) {
    whereSql += " AND fp.status = ?";
    params.push(status);
  }
  if (start_date) {
    whereSql += " AND fp.plan_date >= date(?)";
    params.push(start_date);
  }
  if (end_date) {
    whereSql += " AND fp.plan_date <= date(?)";
    params.push(end_date);
  }
  if (overdue_only === "true") {
    whereSql += " AND fp.status = 'pending' AND fp.plan_date < date('now')";
  }

  const total = db
    .prepare(`SELECT COUNT(*) as count FROM followup_plans fp ${whereSql}`)
    .get(...params).count;

  const list = db
    .prepare(
      `
    SELECT fp.*, kp.name as people_name, kp.people_type, kp.phone as people_phone,
           kp.address as people_address, kp.risk_level, g.name as grid_name
    FROM followup_plans fp
    LEFT JOIN key_people kp ON fp.people_id = kp.id
    LEFT JOIN grids g ON fp.grid_id = g.id
    ${whereSql}
    ORDER BY fp.plan_date ASC
    LIMIT ? OFFSET ?
  `,
    )
    .all(...params, parseInt(pageSize), offset);

  list.forEach((item) => {
    item.status_text = STATUS_MAP[item.status] || item.status;
    const today = new Date().toISOString().split("T")[0];
    item.is_overdue = item.status === "pending" && item.plan_date < today;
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

router.get("/weekly", (req, res) => {
  const { grid_id } = req.query;

  let whereSql = "WHERE fp.status = 'pending'";
  const params = [];

  if (grid_id) {
    whereSql += " AND fp.grid_id = ?";
    params.push(grid_id);
  }

  whereSql += " AND fp.plan_date <= date('now')";

  const list = db
    .prepare(
      `
    SELECT fp.*, kp.name as people_name, kp.people_type, kp.phone as people_phone,
           g.name as grid_name
    FROM followup_plans fp
    LEFT JOIN key_people kp ON fp.people_id = kp.id
    LEFT JOIN grids g ON fp.grid_id = g.id
    ${whereSql}
    ORDER BY fp.plan_date ASC
  `,
    )
    .all(...params);

  list.forEach((item) => {
    item.status_text = STATUS_MAP[item.status] || item.status;
  });

  res.json({
    code: 0,
    message: "success",
    data: list,
  });
});

router.get("/:id", (req, res) => {
  const { id } = req.params;
  const plan = db
    .prepare(
      `
    SELECT fp.*, kp.name as people_name, kp.people_type, kp.phone as people_phone,
           kp.address as people_address, kp.risk_level, kp.notes as people_notes,
           g.name as grid_name
    FROM followup_plans fp
    LEFT JOIN key_people kp ON fp.people_id = kp.id
    LEFT JOIN grids g ON fp.grid_id = g.id
    WHERE fp.id = ?
  `,
    )
    .get(id);

  if (!plan) {
    return res.json({ code: 404, message: "回访计划不存在", data: null });
  }

  plan.status_text = STATUS_MAP[plan.status] || plan.status;
  const today = new Date().toISOString().split("T")[0];
  plan.is_overdue = plan.status === "pending" && plan.plan_date < today;

  res.json({
    code: 0,
    message: "success",
    data: plan,
  });
});

router.post("/", (req, res) => {
  const { people_id, grid_id, reason, plan_date, notes } = req.body;

  if (!people_id || !plan_date) {
    return res.json({
      code: 400,
      message: "回访对象和计划日期不能为空",
      data: null,
    });
  }

  const person = db
    .prepare(`SELECT id, grid_id FROM key_people WHERE id = ?`)
    .get(people_id);
  if (!person) {
    return res.json({ code: 400, message: "回访对象不存在", data: null });
  }

  const finalGridId = grid_id || person.grid_id;

  const stmt = db.prepare(`
    INSERT INTO followup_plans (people_id, grid_id, reason, plan_date, status, notes)
    VALUES (?, ?, ?, ?, 'pending', ?)
  `);
  const result = stmt.run(people_id, finalGridId, reason, plan_date, notes);

  res.json({
    code: 0,
    message: "创建成功",
    data: { id: result.lastInsertRowid },
  });
});

router.put("/:id", (req, res) => {
  const { id } = req.params;
  const { reason, plan_date, status, notes } = req.body;

  const plan = db.prepare(`SELECT * FROM followup_plans WHERE id = ?`).get(id);
  if (!plan) {
    return res.json({ code: 404, message: "回访计划不存在", data: null });
  }

  const stmt = db.prepare(`
    UPDATE followup_plans SET reason = ?, plan_date = ?, status = ?, notes = ?
    WHERE id = ?
  `);
  stmt.run(
    reason !== undefined ? reason : plan.reason,
    plan_date !== undefined ? plan_date : plan.plan_date,
    status !== undefined ? status : plan.status,
    notes !== undefined ? notes : plan.notes,
    id,
  );

  res.json({ code: 0, message: "更新成功", data: null });
});

router.post("/:id/complete", (req, res) => {
  const { id } = req.params;
  const { visit_id, actual_date, notes } = req.body;

  const plan = db.prepare(`SELECT * FROM followup_plans WHERE id = ?`).get(id);
  if (!plan) {
    return res.json({ code: 404, message: "回访计划不存在", data: null });
  }

  if (plan.status === "completed") {
    return res.json({ code: 400, message: "该回访计划已完成", data: null });
  }

  const finalDate = actual_date || new Date().toISOString().split("T")[0];

  const stmt = db.prepare(`
    UPDATE followup_plans SET status = 'completed', actual_date = ?, visit_id = ?, notes = ?
    WHERE id = ?
  `);
  stmt.run(finalDate, visit_id, notes, id);

  let riskUpdate = null;
  let nextFollowupPlan = null;
  if (plan.people_id) {
    riskUpdate = updatePersonRiskLevel(plan.people_id);
    nextFollowupPlan = generateFollowupPlan(plan.people_id);
  }

  res.json({
    code: 0,
    message: "回访完成",
    data: {
      risk_update: riskUpdate,
      next_followup_plan: nextFollowupPlan,
    },
  });
});

router.delete("/:id", (req, res) => {
  const { id } = req.params;

  const plan = db.prepare(`SELECT * FROM followup_plans WHERE id = ?`).get(id);
  if (!plan) {
    return res.json({ code: 404, message: "回访计划不存在", data: null });
  }

  db.prepare(`DELETE FROM followup_plans WHERE id = ?`).run(id);

  res.json({ code: 0, message: "删除成功", data: null });
});

module.exports = router;
