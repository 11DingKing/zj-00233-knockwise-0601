const fs = require("fs");
const path = require("path");

const routesDir = path.join(__dirname, "..", "routes");
const files = fs.readdirSync(routesDir).filter((f) => f.endsWith(".js"));

const replacements = [
  { from: /"pending"/g, to: "'pending'" },
  { from: /"completed"/g, to: "'completed'" },
  { from: /"published"/g, to: "'published'" },
  { from: /"assigned"/g, to: "'assigned'" },
  { from: /"received"/g, to: "'received'" },
  { from: /"in_progress"/g, to: "'in_progress'" },
  { from: /"cancelled"/g, to: "'cancelled'" },
  { from: /"archived"/g, to: "'archived'" },
  { from: /"now"/g, to: "'now'" },
  { from: /"high"/g, to: "'high'" },
  { from: /"normal"/g, to: "'normal'" },
  { from: /"low"/g, to: "'low'" },
  { from: /"weekday 1"/g, to: "'weekday 1'" },
  { from: /"weekday 0"/g, to: "'weekday 0'" },
  { from: /"-7 days"/g, to: "'-7 days'" },
];

function fixSqlStrings(content) {
  let result = content;

  const sqlRegex = /(`[^`]*`)/g;
  result = result.replace(sqlRegex, (match) => {
    let sql = match;
    replacements.forEach((r) => {
      sql = sql.replace(r.from, r.to);
    });
    return sql;
  });

  return result;
}

files.forEach((file) => {
  const filePath = path.join(routesDir, file);
  const content = fs.readFileSync(filePath, "utf-8");
  const fixed = fixSqlStrings(content);
  if (fixed !== content) {
    fs.writeFileSync(filePath, fixed, "utf-8");
    console.log(`已修复: ${file}`);
  } else {
    console.log(`无需修复: ${file}`);
  }
});

console.log("SQL 字符串修复完成！");
