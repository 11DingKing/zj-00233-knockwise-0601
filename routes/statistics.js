const express = require("express");
const router = express.Router();
const db = require("../db");

const PEOPLE_TYPES = {
  elderly: "独居老人",
  mom: "宝妈",
  graduate: "刚毕业找工作",
  small_business: "做小本生意",
};

router.get("/overview", (req, res) => {
  const gridCount = db
    .prepare(`SELECT COUNT(*) as count FROM grids`)
    .get().count;
  const peopleCount = db
    .prepare(`SELECT COUNT(*) as count FROM key_people`)
    .get().count;
  const visitCount = db
    .prepare(`SELECT COUNT(*) as count FROM visits`)
    .get().count;
  const taskCount = db
    .prepare(`SELECT COUNT(*) as count FROM tasks`)
    .get().count;
  const pendingFollowup = db
    .prepare(
      `SELECT COUNT(*) as count FROM followup_plans WHERE status = 'pending'`,
    )
    .get().count;
  const highRiskCount = db
    .prepare(
      `SELECT COUNT(*) as count FROM key_people WHERE risk_level = 'high'`,
    )
    .get().count;
  const mediumRiskCount = db
    .prepare(
      `SELECT COUNT(*) as count FROM key_people WHERE risk_level = 'medium'`,
    )
    .get().count;
  const lowRiskCount = db
    .prepare(
      `SELECT COUNT(*) as count FROM key_people WHERE risk_level = 'low'`,
    )
    .get().count;

  const highRiskFollowups = db
    .prepare(
      `
    SELECT COUNT(*) as total,
           SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) as completed
    FROM followup_plans fp
    INNER JOIN key_people kp ON fp.people_id = kp.id
    WHERE kp.risk_level = 'high'
  `,
    )
    .get();

  const totalAppInstalled = db
    .prepare(
      `
    SELECT COUNT(DISTINCT people_id) as count 
    FROM visits 
    WHERE people_id IS NOT NULL AND has_app = 1
  `,
    )
    .get().count;

  const appInstallRate =
    peopleCount > 0 ? ((totalAppInstalled / peopleCount) * 100).toFixed(1) : 0;

  res.json({
    code: 0,
    message: "success",
    data: {
      grid_count: gridCount,
      people_count: peopleCount,
      visit_count: visitCount,
      task_count: taskCount,
      pending_followup: pendingFollowup,
      high_risk_count: highRiskCount,
      medium_risk_count: mediumRiskCount,
      low_risk_count: lowRiskCount,
      risk_distribution: {
        high: highRiskCount,
        medium: mediumRiskCount,
        low: lowRiskCount,
      },
      high_risk_followup_total: highRiskFollowups.total || 0,
      high_risk_followup_completed: highRiskFollowups.completed || 0,
      high_risk_followup_rate:
        highRiskFollowups.total > 0
          ? parseFloat(
              (
                (highRiskFollowups.completed / highRiskFollowups.total) *
                100
              ).toFixed(1),
            )
          : 0,
      app_install_rate: parseFloat(appInstallRate),
    },
  });
});

router.get("/by-grid", (req, res) => {
  const grids = db
    .prepare(
      `SELECT id, name, code, household_count FROM grids ORDER BY id ASC`,
    )
    .all();

  const result = grids.map((grid) => {
    const peopleCount = db
      .prepare(`SELECT COUNT(*) as count FROM key_people WHERE grid_id = ?`)
      .get(grid.id).count;

    const riskByLevel = db
      .prepare(
        `
      SELECT risk_level, COUNT(*) as count 
      FROM key_people 
      WHERE grid_id = ? 
      GROUP BY risk_level
    `,
      )
      .all(grid.id);

    const riskDistribution = { high: 0, medium: 0, low: 0 };
    riskByLevel.forEach((r) => {
      riskDistribution[r.risk_level] = r.count;
    });

    const eligibleCount = db
      .prepare(
        `
      SELECT COUNT(*) as count FROM key_people kp
      WHERE kp.grid_id = ?
      AND (EXISTS (SELECT 1 FROM visits v WHERE v.people_id = kp.id)
           OR EXISTS (SELECT 1 FROM followup_plans fp WHERE fp.people_id = kp.id))
    `,
      )
      .get(grid.id).count;

    const visitedPeople = db
      .prepare(
        `
      SELECT COUNT(DISTINCT people_id) as count 
      FROM visits 
      WHERE grid_id = ? AND people_id IS NOT NULL
    `,
      )
      .get(grid.id).count;

    const visitCoverage =
      eligibleCount > 0
        ? ((visitedPeople / eligibleCount) * 100).toFixed(1)
        : 0;

    const appInstalled = db
      .prepare(
        `
      SELECT COUNT(DISTINCT people_id) as count 
      FROM visits 
      WHERE grid_id = ? AND people_id IS NOT NULL AND has_app = 1
    `,
      )
      .get(grid.id).count;

    const appInstallRate =
      eligibleCount > 0 ? ((appInstalled / eligibleCount) * 100).toFixed(1) : 0;

    const totalFollowups = db
      .prepare(
        `
      SELECT COUNT(*) as count FROM followup_plans WHERE grid_id = ?
    `,
      )
      .get(grid.id).count;

    const completedFollowups = db
      .prepare(
        `
      SELECT COUNT(*) as count FROM followup_plans WHERE grid_id = ? AND status = 'completed'
    `,
      )
      .get(grid.id).count;

    const followupRate =
      totalFollowups > 0
        ? ((completedFollowups / totalFollowups) * 100).toFixed(1)
        : 0;

    const highRiskFollowups = db
      .prepare(
        `
      SELECT COUNT(*) as total,
             SUM(CASE WHEN fp.status = 'completed' THEN 1 ELSE 0 END) as completed
      FROM followup_plans fp
      INNER JOIN key_people kp ON fp.people_id = kp.id
      WHERE fp.grid_id = ? AND kp.risk_level = 'high'
    `,
      )
      .get(grid.id);

    const totalVisits = db
      .prepare(`SELECT COUNT(*) as count FROM visits WHERE grid_id = ?`)
      .get(grid.id).count;

    return {
      grid_id: grid.id,
      grid_name: grid.name,
      grid_code: grid.code,
      household_count: grid.household_count,
      people_count: peopleCount,
      risk_distribution: riskDistribution,
      visited_people: visitedPeople,
      visit_coverage: parseFloat(visitCoverage),
      app_installed: appInstalled,
      app_install_rate: parseFloat(appInstallRate),
      total_followups: totalFollowups,
      completed_followups: completedFollowups,
      followup_complete_rate: parseFloat(followupRate),
      high_risk_followup_total: highRiskFollowups.total || 0,
      high_risk_followup_completed: highRiskFollowups.completed || 0,
      high_risk_followup_rate:
        highRiskFollowups.total > 0
          ? parseFloat(
              (
                (highRiskFollowups.completed / highRiskFollowups.total) *
                100
              ).toFixed(1),
            )
          : 0,
      total_visits: totalVisits,
    };
  });

  res.json({
    code: 0,
    message: "success",
    data: result,
  });
});

router.get("/by-people-type", (req, res) => {
  const types = Object.keys(PEOPLE_TYPES);

  const result = types.map((type) => {
    const peopleCount = db
      .prepare(
        `
      SELECT COUNT(*) as count FROM key_people WHERE people_type = ?
    `,
      )
      .get(type).count;

    const riskByLevel = db
      .prepare(
        `
      SELECT risk_level, COUNT(*) as count 
      FROM key_people 
      WHERE people_type = ? 
      GROUP BY risk_level
    `,
      )
      .all(type);

    const riskDistribution = { high: 0, medium: 0, low: 0 };
    riskByLevel.forEach((r) => {
      riskDistribution[r.risk_level] = r.count;
    });

    const eligibleCount = db
      .prepare(
        `
      SELECT COUNT(*) as count FROM key_people kp
      WHERE kp.people_type = ?
      AND (EXISTS (SELECT 1 FROM visits v WHERE v.people_id = kp.id)
           OR EXISTS (SELECT 1 FROM followup_plans fp WHERE fp.people_id = kp.id))
    `,
      )
      .get(type).count;

    const visitedPeople = db
      .prepare(
        `
      SELECT COUNT(DISTINCT v.people_id) as count 
      FROM visits v
      INNER JOIN key_people kp ON v.people_id = kp.id
      WHERE kp.people_type = ? AND v.people_id IS NOT NULL
    `,
      )
      .get(type).count;

    const visitCoverage =
      eligibleCount > 0
        ? ((visitedPeople / eligibleCount) * 100).toFixed(1)
        : 0;

    const appInstalled = db
      .prepare(
        `
      SELECT COUNT(DISTINCT v.people_id) as count 
      FROM visits v
      INNER JOIN key_people kp ON v.people_id = kp.id
      WHERE kp.people_type = ? AND v.people_id IS NOT NULL AND v.has_app = 1
    `,
      )
      .get(type).count;

    const appInstallRate =
      eligibleCount > 0 ? ((appInstalled / eligibleCount) * 100).toFixed(1) : 0;

    const encounteredFraud = db
      .prepare(
        `
      SELECT COUNT(DISTINCT v.people_id) as count 
      FROM visits v
      INNER JOIN key_people kp ON v.people_id = kp.id
      WHERE kp.people_type = ? AND v.people_id IS NOT NULL AND v.encountered_fraud = 1
    `,
      )
      .get(type).count;

    const fraudRate =
      eligibleCount > 0
        ? ((encounteredFraud / eligibleCount) * 100).toFixed(1)
        : 0;

    const highRiskFollowups = db
      .prepare(
        `
      SELECT COUNT(*) as total,
             SUM(CASE WHEN fp.status = 'completed' THEN 1 ELSE 0 END) as completed
      FROM followup_plans fp
      INNER JOIN key_people kp ON fp.people_id = kp.id
      WHERE kp.people_type = ? AND kp.risk_level = 'high'
    `,
      )
      .get(type);

    return {
      people_type: type,
      people_type_text: PEOPLE_TYPES[type],
      people_count: peopleCount,
      risk_distribution: riskDistribution,
      visited_people: visitedPeople,
      visit_coverage: parseFloat(visitCoverage),
      app_installed: appInstalled,
      app_install_rate: parseFloat(appInstallRate),
      encountered_fraud: encounteredFraud,
      fraud_rate: parseFloat(fraudRate),
      high_risk_followup_total: highRiskFollowups.total || 0,
      high_risk_followup_completed: highRiskFollowups.completed || 0,
      high_risk_followup_rate:
        highRiskFollowups.total > 0
          ? parseFloat(
              (
                (highRiskFollowups.completed / highRiskFollowups.total) *
                100
              ).toFixed(1),
            )
          : 0,
    };
  });

  res.json({
    code: 0,
    message: "success",
    data: result,
  });
});

router.get("/visit-trend", (req, res) => {
  const { days = 7 } = req.query;
  const numDays = parseInt(days);

  const results = db
    .prepare(
      `
    SELECT 
      date(visit_time) as visit_date,
      COUNT(*) as visit_count,
      COUNT(DISTINCT people_id) as people_count
    FROM visits
    WHERE visit_time >= date('now', ?)
    GROUP BY date(visit_time)
    ORDER BY visit_date ASC
  `,
    )
    .all(`-${numDays} days`);

  const dateMap = {};
  results.forEach((r) => {
    dateMap[r.visit_date] = r;
  });

  const trend = [];
  for (let i = numDays - 1; i >= 0; i--) {
    const date = new Date();
    date.setDate(date.getDate() - i);
    const dateStr = date.toISOString().split("T")[0];

    if (dateMap[dateStr]) {
      trend.push({
        date: dateStr,
        visit_count: dateMap[dateStr].visit_count,
        people_count: dateMap[dateStr].people_count,
      });
    } else {
      trend.push({
        date: dateStr,
        visit_count: 0,
        people_count: 0,
      });
    }
  }

  res.json({
    code: 0,
    message: "success",
    data: trend,
  });
});

router.get("/task-completion", (req, res) => {
  const tasks = db
    .prepare(
      `
    SELECT t.id, t.title, t.status, t.deadline, t.publish_time,
           (SELECT COUNT(*) FROM task_assignments WHERE task_id = t.id) as total,
           (SELECT COUNT(*) FROM task_assignments WHERE task_id = t.id AND status = 'completed') as completed,
           (SELECT COUNT(*) FROM task_assignments WHERE task_id = t.id AND status = 'assigned') as pending
    FROM tasks t
    ORDER BY t.publish_time DESC
    LIMIT 10
  `,
    )
    .all();

  const result = tasks.map((task) => ({
    task_id: task.id,
    title: task.title,
    status: task.status,
    deadline: task.deadline,
    publish_time: task.publish_time,
    total_grids: task.total,
    completed_grids: task.completed,
    pending_grids: task.pending,
    completion_rate:
      task.total > 0
        ? parseFloat(((task.completed / task.total) * 100).toFixed(1))
        : 0,
  }));

  res.json({
    code: 0,
    message: "success",
    data: result,
  });
});

router.get("/grid/:id", (req, res) => {
  const { id } = req.params;

  const grid = db.prepare(`SELECT * FROM grids WHERE id = ?`).get(id);
  if (!grid) {
    return res.json({ code: 404, message: "网格不存在", data: null });
  }

  const peopleByType = db
    .prepare(
      `
    SELECT people_type, COUNT(*) as count 
    FROM key_people 
    WHERE grid_id = ? 
    GROUP BY people_type
  `,
    )
    .all(id);

  const peopleTypeStats = {};
  peopleByType.forEach((item) => {
    peopleTypeStats[item.people_type] = item.count;
    peopleTypeStats[item.people_type + "_text"] =
      PEOPLE_TYPES[item.people_type];
  });

  const riskByLevel = db
    .prepare(
      `
    SELECT risk_level, COUNT(*) as count 
    FROM key_people 
    WHERE grid_id = ? 
    GROUP BY risk_level
  `,
    )
    .all(id);

  const riskDistribution = { high: 0, medium: 0, low: 0 };
  riskByLevel.forEach((r) => {
    riskDistribution[r.risk_level] = r.count;
  });

  const totalPeople = db
    .prepare(`SELECT COUNT(*) as count FROM key_people WHERE grid_id = ?`)
    .get(id).count;

  const eligiblePeople = db
    .prepare(
      `
    SELECT COUNT(*) as count FROM key_people kp
    WHERE kp.grid_id = ?
    AND (EXISTS (SELECT 1 FROM visits v WHERE v.people_id = kp.id)
         OR EXISTS (SELECT 1 FROM followup_plans fp WHERE fp.people_id = kp.id))
  `,
    )
    .get(id).count;

  const visitedPeople = db
    .prepare(
      `
    SELECT COUNT(DISTINCT people_id) as count 
    FROM visits WHERE grid_id = ? AND people_id IS NOT NULL
  `,
    )
    .get(id).count;

  const appInstalled = db
    .prepare(
      `
    SELECT COUNT(DISTINCT people_id) as count 
    FROM visits WHERE grid_id = ? AND people_id IS NOT NULL AND has_app = 1
  `,
    )
    .get(id).count;

  const totalFollowups = db
    .prepare(`SELECT COUNT(*) as count FROM followup_plans WHERE grid_id = ?`)
    .get(id).count;
  const completedFollowups = db
    .prepare(
      `SELECT COUNT(*) as count FROM followup_plans WHERE grid_id = ? AND status = 'completed'`,
    )
    .get(id).count;

  const highRiskCount = db
    .prepare(
      `SELECT COUNT(*) as count FROM key_people WHERE grid_id = ? AND risk_level = 'high'`,
    )
    .get(id).count;
  const encounteredFraudCount = db
    .prepare(
      `
    SELECT COUNT(DISTINCT people_id) as count 
    FROM visits WHERE grid_id = ? AND people_id IS NOT NULL AND encountered_fraud = 1
  `,
    )
    .get(id).count;

  const highRiskFollowups = db
    .prepare(
      `
    SELECT COUNT(*) as total,
           SUM(CASE WHEN fp.status = 'completed' THEN 1 ELSE 0 END) as completed
    FROM followup_plans fp
    INNER JOIN key_people kp ON fp.people_id = kp.id
    WHERE fp.grid_id = ? AND kp.risk_level = 'high'
  `,
    )
    .get(id);

  res.json({
    code: 0,
    message: "success",
    data: {
      grid_id: grid.id,
      grid_name: grid.name,
      grid_code: grid.code,
      household_count: grid.household_count,
      total_people: totalPeople,
      risk_distribution: riskDistribution,
      visited_people: visitedPeople,
      visit_coverage:
        eligiblePeople > 0
          ? parseFloat(((visitedPeople / eligiblePeople) * 100).toFixed(1))
          : 0,
      app_installed: appInstalled,
      app_install_rate:
        eligiblePeople > 0
          ? parseFloat(((appInstalled / eligiblePeople) * 100).toFixed(1))
          : 0,
      total_followups: totalFollowups,
      completed_followups: completedFollowups,
      followup_complete_rate:
        totalFollowups > 0
          ? parseFloat(((completedFollowups / totalFollowups) * 100).toFixed(1))
          : 0,
      high_risk_count: highRiskCount,
      high_risk_followup_total: highRiskFollowups.total || 0,
      high_risk_followup_completed: highRiskFollowups.completed || 0,
      high_risk_followup_rate:
        highRiskFollowups.total > 0
          ? parseFloat(
              (
                (highRiskFollowups.completed / highRiskFollowups.total) *
                100
              ).toFixed(1),
            )
          : 0,
      encountered_fraud_count: encounteredFraudCount,
      people_by_type: peopleTypeStats,
    },
  });
});

module.exports = router;
