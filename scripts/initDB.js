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
    risk_level TEXT DEFAULT 'normal',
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

console.log("数据库表创建完成");

const insertGrid = db.prepare(
  `INSERT INTO grids (name, code, area, address, household_count) VALUES (?, ?, ?, ?, ?)`,
);
const grids = [
  ["第一网格", "GRID001", "幸福小区1-10号楼", "幸福路1号", 320],
  ["第二网格", "GRID002", "幸福小区11-20号楼", "幸福路2号", 280],
  ["第三网格", "GRID003", "和平社区东区", "和平街15号", 450],
  ["第四网格", "GRID004", "和平社区西区", "和平街30号", 380],
];
grids.forEach((g) => insertGrid.run(g[0], g[1], g[2], g[3], g[4]));
console.log("网格数据插入完成");

const insertWorker = db.prepare(
  `INSERT INTO grid_workers (name, phone, grid_id) VALUES (?, ?, ?)`,
);
const workers = [
  ["张桂英", "13800138001", 1],
  ["李美玲", "13800138002", 1],
  ["王建国", "13800138003", 2],
  ["赵丽华", "13800138004", 2],
  ["陈志强", "13800138005", 3],
  ["刘芳芳", "13800138006", 3],
  ["周明辉", "13800138007", 4],
  ["吴晓燕", "13800138008", 4],
];
workers.forEach((w) => insertWorker.run(w[0], w[1], w[2]));
console.log("网格员数据插入完成");

const insertPeople = db.prepare(
  `INSERT INTO key_people (name, gender, age, phone, id_card, address, grid_id, people_type, risk_level, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
);

const keyPeople = [
  [
    "王奶奶",
    "女",
    78,
    "13900139001",
    "110101194601011234",
    "幸福小区3号楼2单元101",
    1,
    "elderly",
    "high",
    "独居老人，子女在外地，听力不好",
  ],
  [
    "李爷爷",
    "男",
    72,
    "13900139002",
    "110101195203151234",
    "幸福小区5号楼1单元302",
    1,
    "elderly",
    "medium",
    "退休教师，平时关注健康养生类信息",
  ],
  [
    "张宝妈",
    "女",
    32,
    "13900139003",
    "110101199205201234",
    "幸福小区7号楼3单元501",
    1,
    "mom",
    "medium",
    "全职妈妈，孩子3岁，经常网购",
  ],
  [
    "刘宝妈",
    "女",
    29,
    "13900139004",
    "110101199508101234",
    "幸福小区8号楼2单元203",
    1,
    "mom",
    "high",
    "双胞胎妈妈，做微商，经常接触网络兼职信息",
  ],
  [
    "小陈",
    "男",
    23,
    "13900139005",
    "110101200102141234",
    "幸福小区9号楼1单元601",
    1,
    "graduate",
    "high",
    "刚毕业找工作，求职心切",
  ],
  [
    "赵老板",
    "男",
    45,
    "13900139006",
    "110101197909091234",
    "幸福小区沿街商铺102",
    1,
    "small_business",
    "medium",
    "开小超市，经常进货渠道多",
  ],
  [
    "孙奶奶",
    "女",
    82,
    "13900139007",
    "110101194201011234",
    "幸福小区12号楼1单元101",
    2,
    "elderly",
    "high",
    "独居老人，有高血压，经常买保健品",
  ],
  [
    "钱爷爷",
    "男",
    75,
    "13900139008",
    "110101194906061234",
    "幸福小区15号楼2单元402",
    2,
    "elderly",
    "medium",
    "退休干部，喜欢参加社区活动",
  ],
  [
    "王宝妈",
    "女",
    35,
    "13900139009",
    "110101198903031234",
    "幸福小区18号楼3单元301",
    2,
    "mom",
    "medium",
    "孩子上小学，关注教育类信息",
  ],
  [
    "小周",
    "女",
    22,
    "13900139010",
    "110101200204041234",
    "幸福小区20号楼1单元502",
    2,
    "graduate",
    "high",
    "应届毕业生，正在找工作",
  ],
  [
    "李老板",
    "女",
    38,
    "13900139011",
    "110101198607071234",
    "幸福小区16号楼底商",
    2,
    "small_business",
    "medium",
    "开理发店，老顾客多",
  ],
  [
    "陈奶奶",
    "女",
    76,
    "13900139012",
    "110101194802021234",
    "和平社区东区5号院3号楼",
    3,
    "elderly",
    "high",
    "独居老人，视力不好",
  ],
  [
    "郑爷爷",
    "男",
    70,
    "13900139013",
    "110101195405051234",
    "和平社区东区8号院1号楼",
    3,
    "elderly",
    "medium",
    "喜欢下棋，社交活动多",
  ],
  [
    "张宝妈",
    "女",
    31,
    "13900139014",
    "110101199308081234",
    "和平社区东区6号院2号楼",
    3,
    "mom",
    "medium",
    "孩子2岁，在家带娃",
  ],
  [
    "小林",
    "男",
    24,
    "13900139015",
    "110101200001011234",
    "和平社区东区9号院4号楼",
    3,
    "graduate",
    "medium",
    "刚毕业，实习中",
  ],
  [
    "王老板",
    "男",
    50,
    "13900139016",
    "110101197404041234",
    "和平社区东区商业街12号",
    3,
    "small_business",
    "high",
    "开饭店，资金周转需求大",
  ],
  [
    "刘奶奶",
    "女",
    79,
    "13900139017",
    "110101194506061234",
    "和平社区西区2号楼",
    4,
    "elderly",
    "high",
    "独居老人，经常接到陌生电话",
  ],
  [
    "黄爷爷",
    "男",
    73,
    "13900139018",
    "110101195103031234",
    "和平社区西区5号楼",
    4,
    "elderly",
    "medium",
    "退休工人，喜欢看报纸",
  ],
  [
    "李宝妈",
    "女",
    34,
    "13900139019",
    "110101199009091234",
    "和平社区西区7号楼",
    4,
    "mom",
    "high",
    "做网络兼职，刷单被骗过",
  ],
  [
    "小吴",
    "女",
    23,
    "13900139020",
    "110101200110101234",
    "和平社区西区9号楼",
    4,
    "graduate",
    "medium",
    "刚毕业，想找稳定工作",
  ],
  [
    "周老板",
    "女",
    42,
    "13900139021",
    "110101198202021234",
    "和平社区西区商业街8号",
    4,
    "small_business",
    "medium",
    "开服装店，进货渠道杂",
  ],
];
keyPeople.forEach((p) =>
  insertPeople.run(p[0], p[1], p[2], p[3], p[4], p[5], p[6], p[7], p[8], p[9]),
);
console.log("重点人群数据插入完成");

const insertVisit = db.prepare(
  `INSERT INTO visits (grid_id, worker_id, people_id, people_name, visit_time, content, has_app, encountered_fraud, fraud_type, is_followup, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
);

const visits = [
  [
    1,
    1,
    1,
    "王奶奶",
    "2024-06-01 09:30:00",
    "上门宣传反诈知识，讲解养老诈骗案例",
    0,
    0,
    null,
    0,
    "老人听力不好，反复讲解",
  ],
  [
    1,
    1,
    3,
    "张宝妈",
    "2024-06-02 14:00:00",
    "宣传刷单诈骗、网购退款诈骗",
    1,
    0,
    null,
    0,
    "已安装国家反诈中心APP",
  ],
  [
    1,
    2,
    5,
    "小陈",
    "2024-06-03 10:00:00",
    "求职诈骗、培训贷诈骗案例宣传",
    0,
    1,
    "求职诈骗",
    0,
    "之前遇到过网上招聘刷单的，差点上当",
  ],
  [
    1,
    2,
    6,
    "赵老板",
    "2024-06-04 16:00:00",
    "冒充领导诈骗、虚假投资诈骗宣传",
    1,
    0,
    null,
    0,
    "老板时间紧，简单讲解了几种常见诈骗类型",
  ],
  [
    2,
    3,
    7,
    "孙奶奶",
    "2024-06-05 09:00:00",
    "保健品诈骗、养老服务诈骗宣传",
    0,
    1,
    "保健品诈骗",
    0,
    "之前买过保健品，花了不少钱",
  ],
  [
    2,
    3,
    9,
    "王宝妈",
    "2024-06-06 15:00:00",
    "校园诈骗、冒充老师收费诈骗",
    1,
    0,
    null,
    0,
    "孩子上小学，提醒注意校园相关诈骗",
  ],
  [
    2,
    4,
    10,
    "小周",
    "2024-06-07 11:00:00",
    "求职诈骗、网络兼职诈骗",
    0,
    0,
    null,
    0,
    "应届毕业生，正在找工作",
  ],
  [
    3,
    5,
    12,
    "陈奶奶",
    "2024-06-08 10:30:00",
    "电话诈骗、冒充公检法诈骗",
    0,
    0,
    null,
    0,
    "独居老人，视力不好",
  ],
  [
    3,
    5,
    15,
    "王老板",
    "2024-06-09 17:00:00",
    "冒充客户诈骗、虚假投资诈骗",
    1,
    0,
    null,
    0,
    "开饭店，资金周转需注意",
  ],
  [
    3,
    6,
    14,
    "小林",
    "2024-06-10 14:00:00",
    "实习诈骗、培训贷诈骗",
    0,
    0,
    null,
    0,
    "刚毕业实习中",
  ],
  [
    4,
    7,
    16,
    "刘奶奶",
    "2024-06-10 09:00:00",
    "电话诈骗、冒充亲友诈骗",
    0,
    1,
    "电话诈骗",
    0,
    "经常接到陌生电话，之前被骗过2000元",
  ],
  [
    4,
    8,
    18,
    "李宝妈",
    "2024-06-11 15:30:00",
    "刷单诈骗、网络兼职诈骗",
    0,
    1,
    "刷单诈骗",
    0,
    "之前刷单被骗过3000元，重点回访对象",
  ],
  [
    1,
    1,
    1,
    "王奶奶",
    "2024-06-08 10:00:00",
    "回访，再次讲解反诈知识，帮安装反诈APP",
    1,
    0,
    null,
    1,
    "已安装国家反诈中心APP，设置了来电预警",
  ],
  [
    2,
    3,
    7,
    "孙奶奶",
    "2024-06-12 09:30:00",
    "回访，提醒不要再买保健品",
    0,
    0,
    null,
    1,
    "老人说最近没再买保健品了",
  ],
];
visits.forEach((v) =>
  insertVisit.run(
    v[0],
    v[1],
    v[2],
    v[3],
    v[4],
    v[5],
    v[6],
    v[7],
    v[8],
    v[9],
    v[10],
  ),
);
console.log("走访记录插入完成");

const insertFollowup = db.prepare(
  `INSERT INTO followup_plans (people_id, grid_id, reason, plan_date, status, actual_date, visit_id, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
);

const followups = [
  [
    1,
    1,
    "独居老人，听力不好，需反复宣传反诈知识",
    "2024-06-08",
    "completed",
    "2024-06-08",
    13,
    "一周回访一次",
  ],
  [
    5,
    1,
    "遇到过求职诈骗，求职心切",
    "2024-06-17",
    "pending",
    null,
    null,
    "两周回访一次",
  ],
  [
    7,
    2,
    "买过保健品，容易再次上当",
    "2024-06-12",
    "completed",
    "2024-06-12",
    14,
    "一周回访一次",
  ],
  [
    10,
    2,
    "应届毕业生，求职中",
    "2024-06-24",
    "pending",
    null,
    null,
    "两周回访一次",
  ],
  [
    12,
    3,
    "独居老人，视力不好",
    "2024-06-15",
    "pending",
    null,
    null,
    "一周回访一次",
  ],
  [
    15,
    3,
    "做小生意，资金周转需求大",
    "2024-06-16",
    "pending",
    null,
    null,
    "两周回访一次",
  ],
  [
    16,
    4,
    "之前被骗过2000元",
    "2024-06-17",
    "pending",
    null,
    null,
    "一周回访一次",
  ],
  [
    18,
    4,
    "刷单被骗过3000元",
    "2024-06-18",
    "pending",
    null,
    null,
    "重点回访对象，一周一次",
  ],
];
followups.forEach((f) =>
  insertFollowup.run(f[0], f[1], f[2], f[3], f[4], f[5], f[6], f[7]),
);
console.log("回访计划插入完成");

const insertTask = db.prepare(
  `INSERT INTO tasks (title, description, case_type, case_content, deadline, status) VALUES (?, ?, ?, ?, ?, ?)`,
);

const tasks = [
  [
    "养老诈骗专项宣传",
    "针对老年人群体，重点宣传养老诈骗、保健品诈骗",
    "elderly_fraud",
    '近期我市发生多起养老诈骗案件，骗子以"养老服务"、"养老床位"、"保健品"等名义，骗取老年人钱财。请各网格重点关注独居老人，上门宣讲典型案例，提醒老人不轻信、不转账、不透露个人信息。',
    "2024-06-30",
    "published",
  ],
  [
    "刷单诈骗宣传",
    "针对宝妈、毕业生群体，宣传刷单诈骗危害",
    "brush_order",
    '刷单诈骗是当前高发的网络诈骗类型，骗子以"足不出户、日赚百元"为诱饵，先给小额返利，再让你刷大额任务，最后以各种理由不返款。请各网格重点宣传，提醒居民凡是刷单都是诈骗！',
    "2024-06-25",
    "published",
  ],
  [
    "求职诈骗宣传",
    "针对刚毕业找工作的群体，宣传求职诈骗",
    "job_fraud",
    '毕业季是求职诈骗高发期，骗子以"高薪工作"、"内部推荐"、"培训费"等名义诈骗。请各网格重点宣传，提醒求职者：凡是先交钱的都是诈骗！',
    "2024-07-15",
    "published",
  ],
];
tasks.forEach((t) => insertTask.run(t[0], t[1], t[2], t[3], t[4], t[5]));
console.log("宣传任务插入完成");

const insertAssignment = db.prepare(
  `INSERT INTO task_assignments (task_id, grid_id, worker_id, status, received_at, completed_at, evidence_description, evidence_images, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
);

const assignments = [
  [
    1,
    1,
    1,
    "completed",
    "2024-06-01 10:00:00",
    "2024-06-05 16:00:00",
    "已走访第一网格所有独居老人，发放宣传手册",
    "[]",
    "完成情况良好",
  ],
  [
    1,
    2,
    3,
    "completed",
    "2024-06-01 10:30:00",
    "2024-06-07 14:00:00",
    "已走访第二网格老年人，讲解典型案例",
    "[]",
    "孙奶奶印象深刻",
  ],
  [
    1,
    3,
    5,
    "in_progress",
    "2024-06-02 09:00:00",
    null,
    "正在走访中",
    null,
    "已走访一半",
  ],
  [1, 4, 7, "assigned", null, null, null, null, "待领取"],
  [
    2,
    1,
    2,
    "completed",
    "2024-06-03 11:00:00",
    "2024-06-08 15:00:00",
    "已宣传宝妈和毕业生群体",
    "[]",
    "小陈表示很有帮助",
  ],
  [
    2,
    2,
    4,
    "in_progress",
    "2024-06-04 14:00:00",
    null,
    "正在进行中",
    null,
    "小周已走访",
  ],
  [2, 3, 6, "assigned", null, null, null, null, "待领取"],
  [
    2,
    4,
    8,
    "in_progress",
    "2024-06-05 10:00:00",
    null,
    "李宝妈已重点宣传",
    null,
    "李宝妈之前被骗过",
  ],
  [3, 1, 1, "assigned", null, null, null, null, "待领取"],
  [3, 2, 3, "assigned", null, null, null, null, "待领取"],
  [3, 3, 5, "assigned", null, null, null, null, "待领取"],
  [3, 4, 7, "assigned", null, null, null, null, "待领取"],
];
assignments.forEach((a) =>
  insertAssignment.run(a[0], a[1], a[2], a[3], a[4], a[5], a[6], a[7], a[8]),
);
console.log("任务分配数据插入完成");

console.log("数据库初始化完成！");
console.log("演示数据已插入：");
console.log("  - 4个网格");
console.log("  - 8名网格员");
console.log("  - 21名重点人群");
console.log("  - 14条走访记录");
console.log("  - 8条回访计划");
console.log("  - 3个宣传任务");
console.log("  - 12条任务分配记录");
