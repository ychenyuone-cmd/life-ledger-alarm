interface Req {
  method?: string;
  body?: {
    overdueCount?: number;
    expiringNames?: string[];
    proteinRatio?: number;
    veggieRatio?: number;
    totalExpense?: number;
    budgetLimit?: number | null;
  };
}

interface Res {
  status: (code: number) => { json: (body: unknown) => void };
}

export default function handler(req: Req, res: Res) {
  const b = req.body || {};
  const insights: string[] = [];

  if ((b.overdueCount || 0) > 0) {
    insights.push(`你有 ${b.overdueCount} 项日程已到点未完成，建议优先点完成或推迟。`);
  }
  if (b.expiringNames && b.expiringNames.length > 0) {
    insights.push(`冰箱临期预警：${b.expiringNames.join('、')}，建议今天优先做掉。`);
  }
  if ((b.proteinRatio ?? 0) < 0.5) {
    insights.push('今日蛋白质摄入偏低，跑单间隙记得补充牛肉/鸡蛋/鸡胸肉。');
  } else if ((b.veggieRatio ?? 0) < 0.5) {
    insights.push('今日蔬菜摄入偏少，晚上建议加一份清炒绿叶菜。');
  }
  if (b.budgetLimit && b.budgetLimit > 0 && b.totalExpense !== undefined) {
    const pct = Math.round((b.totalExpense / b.budgetLimit) * 100);
    insights.push(`本月已支出 ¥${b.totalExpense}（占预算 ${pct}%）。`);
  }
  if (insights.length === 0) {
    insights.push('云端在线服务已连接！今日跑单、特产代销与饮食节奏平稳。');
  }

  res.status(200).json({
    generated_at: new Date().toISOString(),
    mode: 'vercel-cloud',
    overdue_count: b.overdueCount || 0,
    expiring_count: b.expiringNames?.length || 0,
    insights,
  });
}
