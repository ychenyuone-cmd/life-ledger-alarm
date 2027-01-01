export default function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ detail: 'Method not allowed' });
  }
  const b = req.body && typeof req.body === 'object' ? req.body : {};
  const insights = [];

  const overdueCount = Number.isFinite(Number(b.overdueCount)) ? Number(b.overdueCount) : 0;
  const expiringNames = Array.isArray(b.expiringNames)
    ? b.expiringNames.filter((x) => typeof x === 'string')
    : [];
  const proteinRatio = Number.isFinite(Number(b.proteinRatio)) ? Number(b.proteinRatio) : 0;
  const veggieRatio = Number.isFinite(Number(b.veggieRatio)) ? Number(b.veggieRatio) : 0;
  const budgetLimit = Number.isFinite(Number(b.budgetLimit)) ? Number(b.budgetLimit) : 0;
  const totalExpense = Number.isFinite(Number(b.totalExpense)) ? Number(b.totalExpense) : 0;

  if (overdueCount > 0) {
    insights.push(`你有 ${overdueCount} 项日程已到点未完成，建议优先点完成或推迟。`);
  }
  if (expiringNames.length > 0) {
    insights.push(`冰箱临期预警：${expiringNames.join('、')}，建议今天优先做掉。`);
  }
  if (proteinRatio < 0.5) {
    insights.push('今日蛋白质摄入偏低，跑单间隙记得补充牛肉/鸡蛋/鸡胸肉。');
  } else if (veggieRatio < 0.5) {
    insights.push('今日蔬菜摄入偏少，晚上建议加一份清炒绿叶菜。');
  }
  if (budgetLimit > 0 && b.totalExpense !== undefined) {
    const pct = Math.round((totalExpense / budgetLimit) * 100);
    insights.push(`本月已支出 ¥${totalExpense}（占预算 ${pct}%）。`);
  }
  if (insights.length === 0) {
    insights.push('云端在线服务已连接！今日跑单、特产代销与饮食节奏平稳。');
  }

  res.status(200).json({
    generated_at: new Date().toISOString(),
    mode: 'vercel-cloud',
    overdue_count: overdueCount,
    expiring_count: expiringNames.length,
    insights,
  });
}
