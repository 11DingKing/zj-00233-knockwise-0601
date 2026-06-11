# 社区网格员反诈宣传管理系统 - 架构梳理文档

## 一、项目概述

本项目是一个基于 Node.js + Express + SQLite 的社区反诈宣传管理后台系统，用于管理网格划片、重点人群名册、入户走访、回访计划和宣传任务下发等核心业务。

**技术栈**：
- 后端框架：Express.js 4.18.2
- 数据库：SQLite (better-sqlite3 9.2.2)
- 文件上传：Multer 1.4.5-lts.1
- 跨域：CORS 2.8.5

**核心模块**：
- [grids.js](file:///Users/huangding/Documents/SOLOCODE%203/0611/mbp/zj-00233-knockwise-4/routes/grids.js) - 网格划片管理
- [keyPeople.js](file:///Users/huangding/Documents/SOLOCODE%203/0611/mbp/zj-00233-knockwise-4/routes/keyPeople.js) - 重点人群名册
- [visits.js](file:///Users/huangding/Documents/SOLOCODE%203/0611/mbp/zj-00233-knockwise-4/routes/visits.js) - 入户走访记录
- [followupPlans.js](file:///Users/huangding/Documents/SOLOCODE%203/0611/mbp/zj-00233-knockwise-4/routes/followupPlans.js) - 回访计划管理
- [tasks.js](file:///Users/huangding/Documents/SOLOCODE%203/0611/mbp/zj-00233-knockwise-4/routes/tasks.js) - 宣传任务下发
- [statistics.js](file:///Users/huangding/Documents/SOLOCODE%203/0611/mbp/zj-00233-knockwise-4/routes/statistics.js) - 统计报表
- [riskCalculator.js](file:///Users/huangding/Documents/SOLOCODE%203/061/mbp/zj-00233-knockwise-4/riskCalculator.js) - 风险计算引擎

---

## 二、模块调用关系图

```
┌───────────────────────────────────────────────────────────────────────────┐
│                              [server.js]                                  │
│                        路由注册与请求分发入口                              │
└─────────────┬─────────────┬─────────────┬─────────────┬───────────────────┘
              │             │             │             │
              ▼             ▼             ▼             ▼
┌──────────────────┐ ┌──────────────┐ ┌───────────┐ ┌──────────────────┐
│   [grids.js]     │ │ [keyPeople.js]│ │ [visits.js]│ │ [followupPlans.js]│
│   网格划片管理    │ │  重点人群名册  │ │ 入户走访   │ │   回访计划管理    │
└────────┬─────────┘ └──────┬───────┘ └─────┬─────┘ └────────┬─────────┘
         │                  │                 │                 │
         │                  │                 │                 │
         └──────────────────┼─────────────────┼─────────────────┘
                            │                 │
                            ▼                 ▼
                    ┌───────────────────────────────────┐
                    │       [riskCalculator.js]         │
                    │   风险计算引擎（核心联动点）        │
                    │  - calculateRiskScore()           │
                    │  - updatePersonRiskLevel()        │
                    │  - generateFollowupPlan()         │
                    └───────────────┬───────────────────┘
                                    │
                                    ▼
                          ┌──────────────────┐
                          │  [tasks.js]      │
                          │  宣传任务下发     │
                          └────────┬─────────┘
                                   │
                                   ▼
                          ┌──────────────────┐
                          │ [statistics.js]  │
                          │   统计报表        │
                          └──────────────────┘
```

### 数据库表关系图

```
┌─────────────┐       ┌────────────────┐       ┌───────────────┐
│   grids     │       │ grid_workers   │       │  key_people   │
│────────────│       │────────────────│       │───────────────│
│ id (PK)    │◄──────│ grid_id (FK)   │       │ id (PK)       │
│ name       │       │ name           │       │ name          │
│ code       │       │ phone          │       │ grid_id (FK)  │◄──┐
│ area       │       └────────────────┘       │ people_type   │   │
│ address    │                                │ risk_level    │   │
└─────┬──────┘                                │ risk_score    │   │
      │                                       │ has_app       │   │
      │                                       └───────┬───────┘   │
      │                                               │           │
      │                                               │           │
      ▼                                               ▼           │
┌─────────────┐       ┌──────────────────┐       ┌───────────────┐ │
│ task_assign │       │ followup_plans   │       │    visits     │ │
│────────────│       │──────────────────│       │───────────────│ │
│ id (PK)    │       │ id (PK)          │       │ id (PK)       │ │
│ task_id(FK)│       │ people_id (FK)   │◄──────│ people_id(FK) │ │
│ grid_id(FK)│◄──────│ grid_id (FK)     │       │ grid_id (FK)  │─┘
│ worker_id  │       │ visit_id (FK)    │◄──────│ worker_id(FK) │
│ status     │       │ plan_date        │       │ visit_time    │
└─────┬──────┘       │ status           │       │ has_app       │
      │              └──────────────────┘       │ encountered_fraud │
      │                                         │ anti_fraud_awareness │
      ▼                                         └───────────────┘
┌─────────────┐
│   tasks     │
│────────────│
│ id (PK)    │
│ title      │
│ case_type  │
│ deadline   │
│ status     │
└─────────────┘
```

---

## 三、核心业务联动详解

### 3.1 网格划片：一个网格底下挂着哪些人？

**模块**：[grids.js](file:///Users/huangding/Documents/SOLOCODE%203/0611/mbp/zj-00233-knockwise-4/routes/grids.js)

**数据结构**（[initDB.js](file:///Users/huangding/Documents/SOLOCODE%203/0611/mbp/zj-00233-knockwise-4/scripts/initDB.js#L15-L33)）：
- `grids` 表：存储网格基本信息（名称、编号、区域、地址、户数）
- `grid_workers` 表：存储网格员信息，通过 `grid_id` 外键关联到网格
- `key_people` 表：存储重点人群，通过 `grid_id` 外键关联到网格

**挂靠关系**：
```
网格 (grids)
  ├─ 网格员 (grid_workers)  →  通过 grid_id 一对多关联
  └─ 重点人群 (key_people)  →  通过 grid_id 一对多关联
      ├─ 走访记录 (visits)  →  通过 people_id 一对多关联
      └─ 回访计划 (followup_plans) → 通过 people_id 一对多关联
```

**关键查询**（[grids.js#L20-L32](file:///Users/huangding/Documents/SOLOCODE%203/0611/mbp/zj-00233-knockwise-4/routes/grids.js#L20-L32)）：
```sql
SELECT g.*, 
       (SELECT COUNT(*) FROM key_people WHERE grid_id = g.id) as people_count,
       (SELECT COUNT(*) FROM grid_workers WHERE grid_id = g.id) as worker_count
FROM grids g
```

---

### 3.2 入户走访：走访记录怎么落到具体对象？

**模块**：[visits.js](file:///Users/huangding/Documents/SOLOCODE%203/0611/mbp/zj-00233-knockwise-4/routes/visits.js)

**关联机制**：
- `visits` 表通过 `people_id` 外键直接关联到 `key_people` 表
- 走访记录同时记录 `grid_id`（所属网格）和 `worker_id`（执行网格员）
- 每次走访会采集以下关键数据：
  - `has_app`：是否安装国家反诈中心 APP
  - `encountered_fraud`：是否遇到过诈骗
  - `fraud_type`：遇到的诈骗类型
  - `anti_fraud_awareness`：反诈意识等级（very_weak/weak/medium/good/very_good）
  - `is_followup`：是否为回访走访

**落点逻辑**（[visits.js#L188-L194](file:///Users/huangding/Documents/SOLOCODE%203/0611/mbp/zj-00233-knockwise-4/routes/visits.js#L188-L194)）：
```javascript
// 如果传入了 people_id 但没有 people_name，自动从 key_people 表获取
let finalPeopleName = people_name;
if (people_id && !finalPeopleName) {
  const person = db.prepare(`SELECT name FROM key_people WHERE id = ?`).get(people_id);
  if (person) finalPeopleName = person.name;
}
```

**重要联动**（[visits.js#L216-L221](file:///Users/huangding/Documents/SOLOCODE%203/0611/mbp/zj-00233-knockwise-4/routes/visits.js#L216-L221)）：
```javascript
// 每次走访后，自动触发：
// 1. 重新计算该人的风险等级
// 2. 自动生成回访计划（如果需要）
if (people_id) {
  riskUpdate = updatePersonRiskLevel(people_id);
  followupPlan = generateFollowupPlan(people_id);
}
```

---

### 3.3 回访计划：识别出易受骗的人怎么生成回访计划？

**模块**：[followupPlans.js](file:///Users/huangding/Documents/SOLOCODE%203/0611/mbp/zj-00233-knockwise-4/routes/followupPlans.js)  
**核心引擎**：[riskCalculator.js](file:///Users/huangding/Documents/SOLOCODE%203/0611/mbp/zj-00233-knockwise-4/riskCalculator.js)

#### 风险评分算法（[riskCalculator.js#L31-L53](file:///Users/huangding/Documents/SOLOCODE%203/0611/mbp/zj-00233-knockwise-4/riskCalculator.js#L31-L53)）

```
基础分：50分

加分项（增加风险）：
  - 遇到过诈骗（encountered_fraud = 1）：+30分
  - 未安装反诈 APP（has_app = 0）：+20分
  - 反诈意识等级：
    - very_weak（很差）：+25分
    - weak（较差）：+15分
    - medium（一般）：+5分

减分项（降低风险）：
  - 已安装反诈 APP（has_app = 1）：-15分
  - 反诈意识等级：
    - good（较好）：-10分
    - very_good（很强）：-20分

最终得分范围：0 - 100分
```

#### 风险等级划分（[riskCalculator.js#L11-L15](file:///Users/huangding/Documents/SOLOCODE%203/0611/mbp/zj-00233-knockwise-4/riskCalculator.js#L11-L15)）

| 风险等级 | 分数范围 | 回访周期 |
|---------|---------|---------|
| low（低风险） | ≤ 40分 | 30天（不自动生成计划） |
| medium（中风险） | 41 - 70分 | 14天 |
| high（高风险） | ≥ 71分 | 7天 |

#### 自动生成回访计划逻辑（[riskCalculator.js#L101-L166](file:///Users/huangding/Documents/SOLOCODE%203/0611/mbp/zj-00233-knockwise-4/riskCalculator.js#L101-L166)）

```
触发时机：
  1. 创建/更新重点人群信息后
  2. 新增/更新走访记录后
  3. 手动调用 /api/key-people/:id/recalculate-risk

生成条件：
  1. 风险等级为 high 或 medium
  2. 该人当前没有待处理（pending）的回访计划

生成逻辑：
  - 计划日期 = 当前日期 + 回访周期（7天或14天）
  - 自动记录生成原因（包含风险评分）
  - 状态设置为 pending（待回访）
```

#### 回访完成闭环（[followupPlans.js#L219-L255](file:///Users/huangding/Documents/SOLOCODE%203/0611/mbp/zj-00233-knockwise-4/routes/followupPlans.js#L219-L255)）

```
调用 /api/followup-plans/:id/complete 后：
  1. 更新回访计划状态为 completed
  2. 记录实际回访日期和关联的走访记录 ID
  3. 重新计算该人的风险等级
  4. 自动生成下一次回访计划（形成闭环）
```

---

### 3.4 宣传任务下发：任务下发到网格后完成情况怎么回收？

**模块**：[tasks.js](file:///Users/huangding/Documents/SOLOCODE%203/0611/mbp/zj-00233-knockwise-4/routes/tasks.js)

#### 任务下发流程

**1. 创建任务并自动分配**（[tasks.js#L146-L190](file:///Users/huangding/Documents/SOLOCODE%203/0611/mbp/zj-00233-knockwise-4/routes/tasks.js#L146-L190)）：
```
POST /api/tasks
  ├─ 插入 tasks 表（任务主体信息）
  └─ 批量插入 task_assignments 表
      ├─ 如果指定了 grid_ids，则仅分配给指定网格
      └─ 如果未指定，则分配给所有网格
      └─ 初始状态均为 assigned（待领取）
```

**2. 网格员领取任务**（[tasks.js#L284-L306](file:///Users/huangding/Documents/SOLOCODE%203/0611/mbp/zj-00233-knockwise-4/routes/tasks.js#L284-L306)）：
```
POST /api/tasks/assignments/:id/receive
  ├─ 状态从 assigned → received
  ├─ 记录 worker_id（领取人）
  └─ 记录 received_at（领取时间）
```

**3. 网格员完成任务并上传证据**（[tasks.js#L308-L365](file:///Users/huangding/Documents/SOLOCODE%203/0611/mbp/zj-00233-knockwise-4/routes/tasks.js#L308-L365)）：
```
POST /api/tasks/assignments/:id/complete (支持多图上传)
  ├─ 上传佐证图片到 /uploads/evidence/ 目录
  ├─ 更新 task_assignments 状态为 completed
  ├─ 记录 completed_at（完成时间）
  ├─ 保存 evidence_description 和 evidence_images
  └─ 检查：如果该任务所有网格都已完成
      └─ 更新 tasks 表状态为 completed
```

#### 任务状态流转

```
任务主状态（tasks.status）：
  published → in_progress → completed → archived

任务分配状态（task_assignments.status）：
  assigned（待领取） → received（已领取） → in_progress（进行中） → completed（已完成）
```

---

## 四、指标计算公式详解

**模块**：[statistics.js](file:///Users/huangding/Documents/SOLOCODE%203/0611/mbp/zj-00233-knockwise-4/routes/statistics.js)

### 4.1 分母定义：符合条件人数（eligibleCount）

**计算公式**（[statistics.js#L132-L141](file:///Users/huangding/Documents/SOLOCODE%203/0611/mbp/zj-00233-knockwise-4/routes/statistics.js#L132-L141)）：
```sql
SELECT COUNT(*) as count FROM key_people kp
WHERE kp.grid_id = ?
AND (EXISTS (SELECT 1 FROM visits v WHERE v.people_id = kp.id)
     OR EXISTS (SELECT 1 FROM followup_plans fp WHERE fp.people_id = kp.id))
```

**含义**：该网格下有走访记录 **或** 有回访计划的重点人群数量。  
**意义**：排除了只登记但从未实际走访过的人群，确保统计基数准确。

---

### 4.2 走访覆盖率（visit_coverage）

**计算公式**（[statistics.js#L143-L156](file:///Users/huangding/Documents/SOLOCODE%203/0611/mbp/zj-00233-knockwise-4/routes/statistics.js#L143-L156)）：
```
走访覆盖率 = 已走访人数 / 符合条件人数 × 100%

其中：
  已走访人数 = COUNT(DISTINCT people_id) FROM visits 
              WHERE grid_id = ? AND people_id IS NOT NULL
  符合条件人数 = 见 4.1 定义
```

**含义**：衡量应走访对象中实际已完成走访的比例。

---

### 4.3 APP 安装率（app_install_rate）

**计算公式**（[statistics.js#L158-L169](file:///Users/huangding/Documents/SOLOCODE%203/0611/mbp/zj-00233-knockwise-4/routes/statistics.js#L158-L169)）：
```
APP 安装率 = 已安装APP人数 / 符合条件人数 × 100%

其中：
  已安装APP人数 = COUNT(DISTINCT people_id) FROM visits 
                  WHERE grid_id = ? AND people_id IS NOT NULL AND has_app = 1
  符合条件人数 = 见 4.1 定义
```

**注意**：取最新一次走访记录中的 `has_app` 状态为准（通过 DISTINCT 去重）。

---

### 4.4 回访完成率（followup_complete_rate）

**计算公式**（[statistics.js#L171-L190](file:///Users/huangding/Documents/SOLOCODE%203/0611/mbp/zj-00233-knockwise-4/routes/statistics.js#L171-L190)）：
```
回访完成率 = 已完成回访数 / 总回访计划数 × 100%

其中：
  总回访计划数 = COUNT(*) FROM followup_plans WHERE grid_id = ?
  已完成回访数 = COUNT(*) FROM followup_plans 
                 WHERE grid_id = ? AND status = 'completed'
```

---

### 4.5 高风险回访完成率（high_risk_followup_rate）

**计算公式**（[statistics.js#L192-L232](file:///Users/huangding/Documents/SOLOCODE%203/0611/mbp/zj-00233-knockwise-4/routes/statistics.js#L192-L232)）：
```
高风险回访完成率 = 高风险人群中已完成回访数 / 高风险人群总回访计划数 × 100%

其中：
  高风险人群总回访计划数 = COUNT(*) FROM followup_plans fp
                           INNER JOIN key_people kp ON fp.people_id = kp.id
                           WHERE fp.grid_id = ? AND kp.risk_level = 'high'
  已完成数 = SUM(CASE WHEN fp.status = 'completed' THEN 1 ELSE 0 END)
```

**意义**：重点监控高风险人群的回访执行情况，是反诈工作的核心KPI。

---

## 五、关键联动触发点汇总

| 操作 | 触发模块 | 自动执行动作 | 代码位置 |
|-----|---------|-------------|---------|
| 创建重点人群 | keyPeople.js | 1. 计算风险等级<br>2. 生成回访计划 | [keyPeople.js#L249-L250](file:///Users/huangding/Documents/SOLOCODE%203/0611/mbp/zj-00233-knockwise-4/routes/keyPeople.js#L249-L250) |
| 更新重点人群 | keyPeople.js | 1. 重新计算风险等级<br>2. 生成回访计划 | [keyPeople.js#L315-L316](file:///Users/huangding/Documents/SOLOCODE%203/0611/mbp/zj-00233-knockwise-4/routes/keyPeople.js#L315-L316) |
| 新增走访记录 | visits.js | 1. 重新计算风险等级<br>2. 生成回访计划 | [visits.js#L218-L221](file:///Users/huangding/Documents/SOLOCODE%203/0611/mbp/zj-00233-knockwise-4/routes/visits.js#L218-L221) |
| 更新走访记录 | visits.js | 1. 重新计算风险等级<br>2. 生成回访计划 | [visits.js#L297-L303](file:///Users/huangding/Documents/SOLOCODE%203/0611/mbp/zj-00233-knockwise-4/routes/visits.js#L297-L303) |
| 完成回访 | followupPlans.js | 1. 重新计算风险等级<br>2. 生成下一次回访计划 | [followupPlans.js#L240-L245](file:///Users/huangding/Documents/SOLOCODE%203/0611/mbp/zj-00233-knockwise-4/routes/followupPlans.js#L240-L245) |
| 完成任务分配 | tasks.js | 检查所有网格是否完成，<br>自动更新任务主状态 | [tasks.js#L347-L361](file:///Users/huangding/Documents/SOLOCODE%203/0611/mbp/zj-00233-knockwise-4/routes/tasks.js#L347-L361) |

---

## 六、API 接口总览

| 模块 | 接口 | 方法 | 说明 |
|-----|------|------|-----|
| 网格 | `/api/grids` | GET/POST | 网格列表查询/新增 |
| 网格 | `/api/grids/:id` | GET/PUT/DELETE | 网格详情/更新/删除 |
| 重点人群 | `/api/key-people` | GET/POST | 人群列表查询/新增 |
| 重点人群 | `/api/key-people/:id` | GET/PUT/DELETE | 人群详情/更新/删除 |
| 重点人群 | `/api/key-people/:id/recalculate-risk` | POST | 手动重算风险 |
| 走访 | `/api/visits` | GET/POST | 走访记录查询/新增 |
| 走访 | `/api/visits/:id` | GET/PUT/DELETE | 走访详情/更新/删除 |
| 回访计划 | `/api/followup-plans` | GET/POST | 回访计划查询/新增 |
| 回访计划 | `/api/followup-plans/:id` | GET/PUT/DELETE | 回访详情/更新/删除 |
| 回访计划 | `/api/followup-plans/:id/complete` | POST | 完成回访 |
| 任务 | `/api/tasks` | GET/POST | 任务列表查询/发布 |
| 任务 | `/api/tasks/:id` | GET/PUT/DELETE | 任务详情/更新/删除 |
| 任务分配 | `/api/tasks/assignments/my` | GET | 我的任务列表 |
| 任务分配 | `/api/tasks/assignments/:id/receive` | POST | 领取任务 |
| 任务分配 | `/api/tasks/assignments/:id/complete` | POST | 完成任务（支持上传图片） |
| 统计 | `/api/statistics/overview` | GET | 全局统计概览 |
| 统计 | `/api/statistics/by-grid` | GET | 按网格统计 |
| 统计 | `/api/statistics/by-people-type` | GET | 按人群类型统计 |
| 统计 | `/api/statistics/visit-trend` | GET | 走访趋势 |
| 统计 | `/api/statistics/task-completion` | GET | 任务完成情况 |
| 统计 | `/api/statistics/grid/:id` | GET | 单个网格统计详情 |

---

## 七、数据流转全链路示例

以"王奶奶"为例（高风险独居老人）：

```
1. 网格划分阶段
   ├─ 创建"第一网格"（grid_id=1）
   └─ 分配网格员"张桂英"（worker_id=1）

2. 重点人群登记
   ├─ 登记"王奶奶"（people_id=1），归属第一网格
   ├─ 人群类型：elderly（独居老人）
   ├─ 【自动触发】计算风险等级 → 初始为 medium（50分）
   └─ 【自动触发】生成回访计划 → 14天后回访

3. 首次入户走访
   ├─ 张桂英上门走访，记录：
   │   ├─ has_app = 0（未安装）
   │   ├─ encountered_fraud = 0（未遇到）
   │   └─ anti_fraud_awareness = very_weak（意识很差）
   ├─ 【自动触发】重算风险等级：
   │   50 + 20(未安装) + 25(意识差) = 95分 → high
   └─ 【自动触发】生成回访计划：
       ├─ 取消原14天计划（如存在）
       └─ 生成7天后的回访计划

4. 回访计划执行
   ├─ 7天后，回访计划到期提醒
   ├─ 张桂英再次上门（is_followup=1）
   ├─ 帮王奶奶安装反诈 APP（has_app=1）
   ├─ 调用 /api/followup-plans/:id/complete
   ├─ 【自动触发】重算风险等级：
   │   50 - 15(已安装) + 15(意识改为weak) = 50分 → medium
   └─ 【自动触发】生成下一次回访计划：14天后

5. 宣传任务下发
   ├─ 发布"养老诈骗专项宣传"任务
   ├─ 自动分配给所有网格（包括第一网格）
   ├─ 张桂英领取任务，上门宣传
   ├─ 上传宣传照片，标记任务完成
   └─ 所有网格完成后，任务状态变为 completed

6. 统计报表
   ├─ 走访覆盖率 = 已走访 / 符合条件人数
   ├─ APP安装率 = 已安装 / 符合条件人数 → 王奶奶从0变为1
   ├─ 回访完成率 = 已完成 / 总计划数
   └─ 高风险回访完成率 → 重点监控王奶奶这类人群
```

---

## 八、核心设计亮点

1. **风险驱动闭环**：通过 `riskCalculator.js` 实现风险自动评估 → 回访计划自动生成 → 回访完成后重算风险的完整闭环

2. **事件触发联动**：走访记录、人群信息更新等操作会自动触发下游逻辑，无需人工干预

3. **多维度统计**：支持按网格、按人群类型、按时间趋势等多维度统计分析

4. **任务闭环管理**：任务发布 → 网格分配 → 领取 → 执行 → 完成 → 自动汇总的完整生命周期

5. **证据留存**：支持上传任务完成佐证图片，确保工作可追溯

---

## 九、新人快速上手路径

1. 先阅读本文档，理解整体架构和联动关系
2. 查看 [initDB.js](file:///Users/huangding/Documents/SOLOCODE%203/0611/mbp/zj-00233-knockwise-4/scripts/initDB.js) 理解数据库表结构和示例数据
3. 重点研究 [riskCalculator.js](file:///Users/huangding/Documents/SOLOCODE%203/0611/mbp/zj-00233-knockwise-4/riskCalculator.js)，掌握风险计算逻辑
4. 按顺序阅读各路由模块：grids → keyPeople → visits → followupPlans → tasks → statistics
5. 启动服务（`npm start`），通过 `http://localhost:3002/api` 查看可用接口
6. 使用 Postman 或类似工具调用接口，体验完整业务流程
