const db = require("./db");

const AWARENESS_LEVELS = {
  very_weak: { score: 25, text: "很差", days: 0 },
  weak: { score: 15, text: "较差", days: 1 },
  medium: { score: 5, text: "一般", days: 2 },
  good: { score: -10, text: "较好", days: 3 },
  very_good: { score: -20, text: "很强", days: 4 },
};

const RISK_LEVELS = {
  low: { text: "低风险", minScore: -100, maxScore: 40, followupDays: 30 },
  medium: { text: "中风险", minScore: 41, maxScore: 70, followupDays: 14 },
  high: { text: "高风险", minScore: 71, maxScore: 200, followupDays: 7 },
};

function getLatestVisitData(peopleId) {
  return db
    .prepare(
      `
    SELECT has_app, encountered_fraud, anti_fraud_awareness
    FROM visits
    WHERE people_id = ?
    ORDER BY visit_time DESC
    LIMIT 1
  `,
    )
    .get(peopleId);
}

function calculateRiskScore({
  has_app,
  encountered_fraud,
  anti_fraud_awareness,
}) {
  let score = 50;

  if (encountered_fraud === 1) {
    score += 30;
  }

  if (has_app === 1) {
    score -= 15;
  } else {
    score += 20;
  }

  if (anti_fraud_awareness && AWARENESS_LEVELS[anti_fraud_awareness]) {
    score += AWARENESS_LEVELS[anti_fraud_awareness].score;
  }

  return Math.max(0, Math.min(100, score));
}

function getRiskLevelByScore(score) {
  if (score <= RISK_LEVELS.low.maxScore) return "low";
  if (score <= RISK_LEVELS.medium.maxScore) return "medium";
  return "high";
}

function calculateRiskLevel(peopleId) {
  const latestVisit = getLatestVisitData(peopleId);

  if (!latestVisit) {
    return { risk_level: "medium", risk_score: 50, followup_days: 14 };
  }

  const riskScore = calculateRiskScore(latestVisit);
  const riskLevel = getRiskLevelByScore(riskScore);
  const followupDays = RISK_LEVELS[riskLevel].followupDays;

  return {
    risk_level: riskLevel,
    risk_score: riskScore,
    followup_days: followupDays,
    latest_has_app: latestVisit.has_app,
    latest_encountered_fraud: latestVisit.encountered_fraud,
    latest_awareness: latestVisit.anti_fraud_awareness,
  };
}

function updatePersonRiskLevel(peopleId) {
  const result = calculateRiskLevel(peopleId);

  db.prepare(
    `
    UPDATE key_people 
    SET risk_level = ?, risk_score = ?, has_app = ?
    WHERE id = ?
  `,
  ).run(
    result.risk_level,
    result.risk_score,
    result.latest_has_app || 0,
    peopleId,
  );

  return result;
}

function generateFollowupPlan(peopleId) {
  const person = db
    .prepare(
      `
    SELECT kp.*, g.name as grid_name
    FROM key_people kp
    LEFT JOIN grids g ON kp.grid_id = g.id
    WHERE kp.id = ?
  `,
    )
    .get(peopleId);

  if (!person) return null;

  const riskInfo = calculateRiskLevel(peopleId);
  const riskLevel = riskInfo.risk_level;

  if (riskLevel !== "high" && riskLevel !== "medium") {
    return null;
  }

  const existingPending = db
    .prepare(
      `
    SELECT id FROM followup_plans 
    WHERE people_id = ? AND status = 'pending'
  `,
    )
    .get(peopleId);

  if (existingPending) {
    return null;
  }

  const followupDays = RISK_LEVELS[riskLevel].followupDays;
  const planDate = new Date();
  planDate.setDate(planDate.getDate() + followupDays);
  const planDateStr = planDate.toISOString().split("T")[0];

  const reasons = {
    high: `高风险对象（风险评分${riskInfo.risk_score}），需重点回访`,
    medium: `中风险对象（风险评分${riskInfo.risk_score}），需定期回访`,
  };

  const result = db
    .prepare(
      `
    INSERT INTO followup_plans (people_id, grid_id, reason, plan_date, status, notes)
    VALUES (?, ?, ?, ?, 'pending', ?)
  `,
    )
    .run(
      peopleId,
      person.grid_id,
      reasons[riskLevel],
      planDateStr,
      `风险等级: ${RISK_LEVELS[riskLevel].text}, 自动生成回访计划`,
    );

  return {
    followup_id: result.lastInsertRowid,
    plan_date: planDateStr,
    risk_level: riskLevel,
    risk_score: riskInfo.risk_score,
  };
}

module.exports = {
  AWARENESS_LEVELS,
  RISK_LEVELS,
  calculateRiskScore,
  getRiskLevelByScore,
  calculateRiskLevel,
  updatePersonRiskLevel,
  generateFollowupPlan,
  getLatestVisitData,
};
