const express = require("express");
const router = express.Router();
const db = require("../db");

router.get("/", (req, res) => {
  const { page = 1, pageSize = 10, keyword = "" } = req.query;
  const offset = (page - 1) * pageSize;

  let whereSql = "";
  const params = [];
  if (keyword) {
    whereSql = "WHERE name LIKE ? OR code LIKE ?";
    params.push(`%${keyword}%`, `%${keyword}%`);
  }

  const total = db
    .prepare(`SELECT COUNT(*) as count FROM grids ${whereSql}`)
    .get(...params).count;

  const list = db
    .prepare(
      `
    SELECT g.*, 
           (SELECT COUNT(*) FROM key_people WHERE grid_id = g.id) as people_count,
           (SELECT COUNT(*) FROM grid_workers WHERE grid_id = g.id) as worker_count
    FROM grids g
    ${whereSql}
    ORDER BY g.id ASC
    LIMIT ? OFFSET ?
  `,
    )
    .all(...params, parseInt(pageSize), offset);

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

router.get("/all", (req, res) => {
  const list = db
    .prepare(`SELECT id, name, code FROM grids ORDER BY id ASC`)
    .all();
  res.json({
    code: 0,
    message: "success",
    data: list,
  });
});

router.get("/:id", (req, res) => {
  const { id } = req.params;
  const grid = db.prepare(`SELECT * FROM grids WHERE id = ?`).get(id);

  if (!grid) {
    return res.json({ code: 404, message: "网格不存在", data: null });
  }

  const workers = db
    .prepare(`SELECT * FROM grid_workers WHERE grid_id = ?`)
    .all(id);
  const peopleCount = db
    .prepare(`SELECT COUNT(*) as count FROM key_people WHERE grid_id = ?`)
    .get(id).count;
  const visitCount = db
    .prepare(`SELECT COUNT(*) as count FROM visits WHERE grid_id = ?`)
    .get(id).count;

  res.json({
    code: 0,
    message: "success",
    data: {
      ...grid,
      workers,
      people_count: peopleCount,
      visit_count: visitCount,
    },
  });
});

router.post("/", (req, res) => {
  const { name, code, area, address, household_count = 0 } = req.body;

  if (!name || !code) {
    return res.json({
      code: 400,
      message: "网格名称和编号不能为空",
      data: null,
    });
  }

  const existing = db.prepare(`SELECT id FROM grids WHERE code = ?`).get(code);
  if (existing) {
    return res.json({ code: 400, message: "网格编号已存在", data: null });
  }

  const stmt = db.prepare(
    `INSERT INTO grids (name, code, area, address, household_count) VALUES (?, ?, ?, ?, ?)`,
  );
  const result = stmt.run(name, code, area, address, household_count);

  res.json({
    code: 0,
    message: "创建成功",
    data: { id: result.lastInsertRowid },
  });
});

router.put("/:id", (req, res) => {
  const { id } = req.params;
  const { name, code, area, address, household_count } = req.body;

  const grid = db.prepare(`SELECT * FROM grids WHERE id = ?`).get(id);
  if (!grid) {
    return res.json({ code: 404, message: "网格不存在", data: null });
  }

  if (code && code !== grid.code) {
    const existing = db
      .prepare(`SELECT id FROM grids WHERE code = ? AND id != ?`)
      .get(code, id);
    if (existing) {
      return res.json({ code: 400, message: "网格编号已存在", data: null });
    }
  }

  const stmt = db.prepare(`
    UPDATE grids SET name = ?, code = ?, area = ?, address = ?, household_count = ?
    WHERE id = ?
  `);
  stmt.run(
    name || grid.name,
    code || grid.code,
    area !== undefined ? area : grid.area,
    address !== undefined ? address : grid.address,
    household_count !== undefined ? household_count : grid.household_count,
    id,
  );

  res.json({ code: 0, message: "更新成功", data: null });
});

router.delete("/:id", (req, res) => {
  const { id } = req.params;

  const grid = db.prepare(`SELECT * FROM grids WHERE id = ?`).get(id);
  if (!grid) {
    return res.json({ code: 404, message: "网格不存在", data: null });
  }

  const peopleCount = db
    .prepare(`SELECT COUNT(*) as count FROM key_people WHERE grid_id = ?`)
    .get(id).count;
  if (peopleCount > 0) {
    return res.json({
      code: 400,
      message: "该网格下还有重点人群，无法删除",
      data: null,
    });
  }

  db.prepare(`DELETE FROM grids WHERE id = ?`).run(id);

  res.json({ code: 0, message: "删除成功", data: null });
});

module.exports = router;
