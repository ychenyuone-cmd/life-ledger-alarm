interface Req {
  method?: string;
  body?: { text?: string };
}

interface Res {
  status: (code: number) => { json: (body: unknown) => void };
}

function parseTxText(text: string) {
  const m = text.match(/(\d+(?:\.\d{1,2})?)/);
  if (!m) return null;
  const amount = Number(m[1]);
  if (!amount || amount <= 0) return null;

  const isIncome =
    /(工资|收入|报销|赚了|收款|奖金|跑单|代销|代发|利润|佣金)/.test(text) &&
    !/(加油|充电|花了|支出|成本|买)/.test(text);

  const account = text.includes('支付宝')
    ? '支付宝'
    : text.includes('信用卡') || text.includes('花呗')
      ? '信用卡'
      : text.includes('银行卡')
        ? '银行卡'
        : '微信';

  const category = isIncome
    ? text.includes('跑单')
      ? '跑单收入'
      : /(代销|特产|代发)/.test(text)
        ? '特产代销'
        : '其他收入'
    : /(加油|充电|保养)/.test(text)
      ? '跑单成本'
      : text.includes('买菜')
        ? '买菜'
        : /(饭|外卖|吃|奶茶|咖啡)/.test(text)
          ? '餐饮'
          : /(车|地铁|公交)/.test(text)
            ? '交通'
            : '其他';

  return {
    tx_type: isIncome ? ('income' as const) : ('expense' as const),
    amount: Number(amount.toFixed(2)),
    category,
    account,
    note: text.trim(),
  };
}

export default function handler(req: Req, res: Res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ detail: 'Method not allowed' });
  }
  const text = (req.body?.text || '').trim();
  if (!text) {
    return res.status(400).json({ detail: '请输入指令内容' });
  }

  // 1. 安排一天日常（午晚高峰跑单 + 网络特产一件代销 + 科学饮食）
  if (/(安排|规划|一天|日常|计划)/.test(text) && !/花了?\d+/.test(text)) {
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    const fmt = (h: number, m: number) => {
      const t = new Date(now.getTime() + 8 * 3600 * 1000);
      t.setUTCHours(h, m, 0, 0);
      if (t.getTime() <= now.getTime() + 8 * 3600 * 1000) t.setUTCDate(t.getUTCDate() + 1);
      return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}T${pad(h)}:${pad(m)}:00`;
    };
    const alarms = [
      { title: '特产代销：选品发圈/店铺上新', description: '上午黄金浏览时段，发1-2款高转化特产图文', task_type: 'general', remind_at: fmt(9, 30) },
      { title: '错峰早午饭（营养备战午高峰）', description: '吃好优质蛋白+主食，避免午高峰低血糖', task_type: 'meal', remind_at: fmt(10, 45) },
      { title: '午高峰跑单收工与记账', description: '11:15-14:00 午高峰冲单结束，记得记录本时段跑单收入', task_type: 'bill', remind_at: fmt(14, 0), tx_type: 'income', category: '跑单收入' },
      { title: '特产代销：核对订单发厂家一件代发', description: '趁下午厂家截单前提交订单并记录代销利润', task_type: 'bill', remind_at: fmt(14, 40), tx_type: 'income', category: '特产代销' },
      { title: '晚高峰前顺路买菜', description: '买菜完成后可一键入库冰箱并记账', task_type: 'grocery', remind_at: fmt(16, 40) },
      { title: '晚高峰跑单收工与记账', description: '17:30-20:30 晚高峰结束，记得记录晚高峰跑单收入', task_type: 'bill', remind_at: fmt(20, 30), tx_type: 'income', category: '跑单收入' },
      { title: '快手营养晚餐提醒', description: '结合冰箱食材15分钟做顿热饭，注意补蔬菜', task_type: 'meal', remind_at: fmt(20, 50) },
      { title: '全天账单与代销售后复盘', description: '核对跑单/代销总利润、油电成本与明日备货', task_type: 'general', remind_at: fmt(22, 0) },
    ];
    return res.status(200).json({
      action: 'plan_day',
      message: `云端 AI 已为你排好 ${alarms.length} 项专属日常（午晚高峰跑单+特产代销+饮食）`,
      alarms,
    });
  }

  // 2. 单条日程
  if (/(提醒|闹铃|闹钟|买菜|吃饭|还款)/.test(text) && !/(花了|消费|支出|付了)/.test(text)) {
    const task_type = text.includes('买菜')
      ? 'grocery'
      : /(吃饭|午饭|晚饭|早餐)/.test(text)
        ? 'meal'
        : text.includes('还')
          ? 'bill'
          : 'general';
    const d = new Date(Date.now() + 8 * 3600 * 1000 + 30 * 60000);
    const m = text.match(/(\d{1,2})[点:：](\d{1,2})?/);
    if (m) {
      d.setUTCHours(Math.min(23, Number(m[1])), m[2] ? Math.min(59, Number(m[2])) : 0, 0, 0);
    }
    const pad = (n: number) => String(n).padStart(2, '0');
    const remind_at = `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:00`;
    return res.status(200).json({
      action: 'create_alarm',
      message: `云端已创建日程：${text}`,
      alarm: { title: text, description: '由云端智能指令创建', task_type, remind_at },
    });
  }

  // 3. 智能记账
  const parsed = parseTxText(text);
  if (!parsed) {
    return res.status(400).json({ detail: '未识别到金额或日程关键词，例如：跑单赚了180 / 安排今天日常' });
  }
  return res.status(200).json({
    action: 'transaction',
    message: `云端已识别记账：${parsed.category} ¥${parsed.amount}（${parsed.account}）`,
    transaction: parsed,
  });
}
