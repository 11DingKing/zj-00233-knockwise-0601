const express = require("express");
const router = express.Router();
const db = require("../db");
const multer = require("multer");
const path = require("path");
const fs = require("fs");

const uploadDir = path.join(__dirname, "..", "uploads", "evidence");
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + "-" + Math.round(Math.random() * 1e9);
    cb(null, "evidence-" + uniqueSuffix + path.extname(file.originalname));
  },
});

const upload = multer({
  storage: storage,
  limits: { fileSize: 10 * 1024 * 1024 },
});

const TASK_STATUS = {
  published: "已发布",
  in_progress: "进行中",
  completed: "已完成",
  archived: "已归档",
};

const ASSIGNMENT_STATUS = {
  assigned: "待领取",
  received: "已领取",
  in_progress: "进行中",
  completed: "已完成",
};

router.get("/", (req, res) => {
  const {
    page = 1,
    pageSize = 10,
    keyword = "",
    status,
    case_type,
  } = req.query;
  const offset = (page - 1) * pageSize;

  let whereSql = "WHERE 1=1";
  const params = [];

  if (keyword) {
    whereSql += " AND (title LIKE ? OR description LIKE ?)";
    params.push(`%${keyword}%`, `%${keyword}%`);
  }
  if (status) {
    whereSql += " AND status = ?";
    params.push(status);
  }
  if (case_type) {
    whereSql += " AND case_type = ?";
    params.push(case_type);
  }

  const total = db
    .prepare(`SELECT COUNT(*) as count FROM tasks ${whereSql}`)
    .get(...params).count;

  const list = db
    .prepare(
      `
    SELECT t.*,
           (SELECT COUNT(*) FROM task_assignments WHERE task_id = t.id) as grid_count,
           (SELECT COUNT(*) FROM task_assignments WHERE task_id = t.id AND status = 'completed') as completed_count
    FROM tasks t
    ${whereSql}
    ORDER BY t.publish_time DESC
    LIMIT ? OFFSET ?
  `,
    )
    .all(...params, parseInt(pageSize), offset);

  list.forEach((item) => {
    item.status_text = TASK_STATUS[item.status] || item.status;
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
  const task = db.prepare(`SELECT * FROM tasks WHERE id = ?`).get(id);

  if (!task) {
    return res.json({ code: 404, message: "任务不存在", data: null });
  }

  task.status_text = TASK_STATUS[task.status] || task.status;

  const assignments = db
    .prepare(
      `
    SELECT ta.*, g.name as grid_name, g.code as grid_code, gw.name as worker_name
    FROM task_assignments ta
    LEFT JOIN grids g ON ta.grid_id = g.id
    LEFT JOIN grid_workers gw ON ta.worker_id = gw.id
    WHERE ta.task_id = ?
    ORDER BY ta.id ASC
  `,
    )
    .all(id);

  assignments.forEach((item) => {
    item.status_text = ASSIGNMENT_STATUS[item.status] || item.status;
    if (item.evidence_images) {
      try {
        item.evidence_images = JSON.parse(item.evidence_images);
      } catch (e) {
        item.evidence_images = [];
      }
    }
  });

  res.json({
    code: 0,
    message: "success",
    data: {
      ...task,
      assignments,
    },
  });
});

router.post("/", (req, res) => {
  const { title, description, case_type, case_content, deadline, grid_ids } =
    req.body;

  if (!title) {
    return res.json({ code: 400, message: "任务标题不能为空", data: null });
  }

  const stmt = db.prepare(`
    INSERT INTO tasks (title, description, case_type, case_content, deadline, status)
    VALUES (?, ?, ?, ?, ?, 'published')
  `);
  const result = stmt.run(
    title,
    description,
    case_type,
    case_content,
    deadline,
  );
  const taskId = result.lastInsertRowid;

  let targetGridIds = grid_ids;
  if (!targetGridIds || targetGridIds.length === 0) {
    const grids = db.prepare(`SELECT id FROM grids`).all();
    targetGridIds = grids.map((g) => g.id);
  }

  const insertAssignment = db.prepare(`
    INSERT INTO task_assignments (task_id, grid_id, status)
    VALUES (?, ?, 'assigned')
  `);

  const insertMany = db.transaction((ids) => {
    ids.forEach((gridId) => {
      insertAssignment.run(taskId, gridId);
    });
  });
  insertMany(targetGridIds);

  res.json({
    code: 0,
    message: "任务发布成功",
    data: { id: taskId },
  });
});

router.put("/:id", (req, res) => {
  const { id } = req.params;
  const { title, description, case_type, case_content, deadline, status } =
    req.body;

  const task = db.prepare(`SELECT * FROM tasks WHERE id = ?`).get(id);
  if (!task) {
    return res.json({ code: 404, message: "任务不存在", data: null });
  }

  const stmt = db.prepare(`
    UPDATE tasks SET title = ?, description = ?, case_type = ?, case_content = ?, deadline = ?, status = ?
    WHERE id = ?
  `);
  stmt.run(
    title !== undefined ? title : task.title,
    description !== undefined ? description : task.description,
    case_type !== undefined ? case_type : task.case_type,
    case_content !== undefined ? case_content : task.case_content,
    deadline !== undefined ? deadline : task.deadline,
    status !== undefined ? status : task.status,
    id,
  );

  res.json({ code: 0, message: "更新成功", data: null });
});

router.delete("/:id", (req, res) => {
  const { id } = req.params;

  const task = db.prepare(`SELECT * FROM tasks WHERE id = ?`).get(id);
  if (!task) {
    return res.json({ code: 404, message: "任务不存在", data: null });
  }

  db.prepare(`DELETE FROM task_assignments WHERE task_id = ?`).run(id);
  db.prepare(`DELETE FROM tasks WHERE id = ?`).run(id);

  res.json({ code: 0, message: "删除成功", data: null });
});

router.get("/assignments/my", (req, res) => {
  const { grid_id, worker_id, status } = req.query;

  let whereSql = "WHERE 1=1";
  const params = [];

  if (grid_id) {
    whereSql += " AND ta.grid_id = ?";
    params.push(grid_id);
  }
  if (worker_id) {
    whereSql += " AND ta.worker_id = ?";
    params.push(worker_id);
  }
  if (status) {
    whereSql += " AND ta.status = ?";
    params.push(status);
  }

  const list = db
    .prepare(
      `
    SELECT ta.*, t.title, t.description, t.case_type, t.case_content,
           t.deadline, t.publish_time, g.name as grid_name
    FROM task_assignments ta
    LEFT JOIN tasks t ON ta.task_id = t.id
    LEFT JOIN grids g ON ta.grid_id = g.id
    ${whereSql}
    ORDER BY t.publish_time DESC
  `,
    )
    .all(...params);

  list.forEach((item) => {
    item.status_text = ASSIGNMENT_STATUS[item.status] || item.status;
    if (item.evidence_images) {
      try {
        item.evidence_images = JSON.parse(item.evidence_images);
      } catch (e) {
        item.evidence_images = [];
      }
    }
  });

  res.json({
    code: 0,
    message: "success",
    data: list,
  });
});

router.post("/assignments/:id/receive", (req, res) => {
  const { id } = req.params;
  const { worker_id } = req.body;

  const assignment = db
    .prepare(`SELECT * FROM task_assignments WHERE id = ?`)
    .get(id);
  if (!assignment) {
    return res.json({ code: 404, message: "任务分配不存在", data: null });
  }

  if (assignment.status !== "assigned") {
    return res.json({ code: 400, message: "该任务已被领取", data: null });
  }

  const stmt = db.prepare(`
    UPDATE task_assignments SET status = 'received', worker_id = ?, received_at = datetime('now')
    WHERE id = ?
  `);
  stmt.run(worker_id, id);

  res.json({ code: 0, message: "领取成功", data: null });
});

router.post(
  "/assignments/:id/complete",
  upload.array("evidence", 9),
  (req, res) => {
    const { id } = req.params;
    const { evidence_description, notes } = req.body;

    const assignment = db
      .prepare(`SELECT * FROM task_assignments WHERE id = ?`)
      .get(id);
    if (!assignment) {
      return res.json({ code: 404, message: "任务分配不存在", data: null });
    }

    if (assignment.status === "completed") {
      return res.json({ code: 400, message: "该任务已完成", data: null });
    }

    let evidenceImages = [];
    if (req.files && req.files.length > 0) {
      evidenceImages = req.files.map(
        (file) => `/uploads/evidence/${file.filename}`,
      );
    }

    if (assignment.evidence_images) {
      try {
        const existingImages = JSON.parse(assignment.evidence_images);
        evidenceImages = [...existingImages, ...evidenceImages];
      } catch (e) {}
    }

    const stmt = db.prepare(`
    UPDATE task_assignments SET status = 'completed', completed_at = datetime('now'),
    evidence_description = ?, evidence_images = ?, notes = ?
    WHERE id = ?
  `);
    stmt.run(evidence_description, JSON.stringify(evidenceImages), notes, id);

    const taskId = assignment.task_id;
    const pendingCount = db
      .prepare(
        `
    SELECT COUNT(*) as count FROM task_assignments 
    WHERE task_id = ? AND status != 'completed'
  `,
      )
      .get(taskId).count;

    if (pendingCount === 0) {
      db.prepare(`UPDATE tasks SET status = 'completed' WHERE id = ?`).run(
        taskId,
      );
    }

    res.json({ code: 0, message: "任务完成", data: null });
  },
);

router.post(
  "/assignments/:id/upload-evidence",
  upload.array("evidence", 9),
  (req, res) => {
    const { id } = req.params;

    const assignment = db
      .prepare(`SELECT * FROM task_assignments WHERE id = ?`)
      .get(id);
    if (!assignment) {
      return res.json({ code: 404, message: "任务分配不存在", data: null });
    }

    let evidenceImages = [];
    if (req.files && req.files.length > 0) {
      evidenceImages = req.files.map(
        (file) => `/uploads/evidence/${file.filename}`,
      );
    }

    if (assignment.evidence_images) {
      try {
        const existingImages = JSON.parse(assignment.evidence_images);
        evidenceImages = [...existingImages, ...evidenceImages];
      } catch (e) {}
    }

    db.prepare(
      `UPDATE task_assignments SET evidence_images = ?, status = 'completed', completed_at = datetime('now') WHERE id = ?`,
    ).run(JSON.stringify(evidenceImages), id);

    const taskId = assignment.task_id;
    const pendingCount = db
      .prepare(
        `
    SELECT COUNT(*) as count FROM task_assignments 
    WHERE task_id = ? AND status != 'completed'
  `,
      )
      .get(taskId).count;

    if (pendingCount === 0) {
      db.prepare(`UPDATE tasks SET status = 'completed' WHERE id = ?`).run(
        taskId,
      );
    }

    res.json({
      code: 0,
      message: "上传成功",
      data: { evidence_images: evidenceImages },
    });
  },
);

router.get("/assignments/:id", (req, res) => {
  const { id } = req.params;
  const assignment = db
    .prepare(
      `
    SELECT ta.*, t.title, t.description, t.case_type, t.case_content,
           t.deadline, t.publish_time, g.name as grid_name, g.code as grid_code,
           gw.name as worker_name
    FROM task_assignments ta
    LEFT JOIN tasks t ON ta.task_id = t.id
    LEFT JOIN grids g ON ta.grid_id = g.id
    LEFT JOIN grid_workers gw ON ta.worker_id = gw.id
    WHERE ta.id = ?
  `,
    )
    .get(id);

  if (!assignment) {
    return res.json({ code: 404, message: "任务分配不存在", data: null });
  }

  assignment.status_text =
    ASSIGNMENT_STATUS[assignment.status] || assignment.status;
  if (assignment.evidence_images) {
    try {
      assignment.evidence_images = JSON.parse(assignment.evidence_images);
    } catch (e) {
      assignment.evidence_images = [];
    }
  }

  res.json({
    code: 0,
    message: "success",
    data: assignment,
  });
});

module.exports = router;
