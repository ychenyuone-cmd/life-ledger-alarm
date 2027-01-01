function parseTxText(text) {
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
    tx_type: isIncome ? 'income' : 'expense',
    amount: Number(amount.toFixed(2)),
    category,
    account,
    note: text.trim(),
  };
}

export default function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ detail: 'Method not allowed' });
  }
  const rawText = req.body?.text;
  if (typeof rawText !== 'string') {
    return res.status(400).json({ detail: '请输入有效文本指令' });
  }
  const text = rawText.trim().slice(0, 300);
  if (!text) {
    return res.status(400).json({ detail: '请输入指令内容' });
  }

  if (/(安排|规划|一天|日常|计划)/.test(text) && !/花了?\d+/.test(text)) {
    const nowUtc = Date.now() + 8 * 3600 * 1000;
    const now = new Date(nowUtc);
    const pad = (n) => String(n).padStart(2, '0');
    const template = [
      [8, 0, '起床洗漱 + 喝温水', '拉开窗帘通风，开启元气一天', 'general'],
      [8, 30, '打扫卫生 + 启动洗衣机', '整理卧室桌面、扫地拖地，顺手把衣服丢进洗衣机', 'general'],
      [9, 30, '开始：特产代销选品发圈 + 晾衣服', '发1-2款高转化特产图文，顺手把洗好的衣服晾起来', 'general'],
      [10, 30, '开始做早午饭 + 吃饭', '错峰吃好优质蛋白+主食，避免午高峰低血糖', 'meal'],
      [11, 15, '开始：午高峰跑单', '专注接单，下一日程开始时再填本时段跑单收入', 'bill', 'income', '跑单收入'],
      [14, 0, '开始：特产代销核对订单发厂家', '提交一件代发订单，下一项开始时填代销利润', 'bill', 'income', '特产代销'],
      [16, 40, '开始：晚高峰前顺路买菜', '按采购核对单买菜，结束后填花费并入库', 'grocery'],
      [17, 30, '开始：晚高峰跑单', '专注晚高峰冲单，20:30 做晚饭时再填跑单收入', 'bill', 'income', '跑单收入'],
      [20, 30, '开始做晚饭 + 吃饭', '结合冰箱食材15分钟做顿热饭，注意补蔬菜', 'meal'],
      [21, 30, '收衣服 / 清理厨房 + 全天收支核对', '洗碗擦灶台、收晾干的衣服，核对跑单与代销利润', 'general'],
      [22, 30, '洗漱准备休息', '放下手机早点睡，明天精神饱满', 'general'],
    ];
    const upcomingToday = template.filter(([h, m]) => {
      const t = new Date(nowUtc);
      t.setUTCHours(h, m, 0, 0);
      return t.getTime() > nowUtc;
    });
    const useTomorrow = upcomingToday.length === 0;
    const base = new Date(nowUtc);
    if (useTomorrow) base.setUTCDate(base.getUTCDate() + 1);
    const picked = useTomorrow ? template : upcomingToday;
    const dateStr = `${base.getUTCFullYear()}-${pad(base.getUTCMonth() + 1)}-${pad(base.getUTCDate())}`;
    const alarms = picked.map(([h, m, title, description, task_type, tx_type, category]) => ({
      title,
      description,
      task_type,
      remind_at: `${dateStr}T${pad(h)}:${pad(m)}:00`,
      ...(tx_type ? { tx_type, category } : {}),
    }));
    return res.status(200).json({
      action: 'plan_day',
      message: useTomorrow
        ? `今日时段已过，已为你排好明日 ${alarms.length} 项日常`
        : `已排好今日剩余 ${alarms.length} 项专属日常（已跳过过点时段）`,
      alarms,
    });
  }

  if (/(提醒|闹铃|闹钟|买菜|吃饭|还款)/.test(text) && !/(花了|消费|支出|付了)/.test(text)) {
    const task_type = text.includes('买菜')
      ? 'grocery'
      : /(吃饭|午饭|晚饭|早餐)/.test(text)
        ? 'meal'
        : text.includes('还')
          ? 'bill'
          : 'general';
    const nowBjt = Date.now() + 8 * 3600 * 1000;
    const d = new Date(nowBjt + 30 * 60000);
    const m = text.match(/(\d{1,2})[点:：](\d{1,2})?/);
    if (m) {
      d.setUTCHours(Math.min(23, Number(m[1])), m[2] ? Math.min(59, Number(m[2])) : 0, 0, 0);
      if (d.getTime() <= nowBjt) {
        d.setUTCDate(d.getUTCDate() + 1);
      }
    }
    const pad = (n) => String(n).padStart(2, '0');
    const remind_at = `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:00`;
    return res.status(200).json({
      action: 'create_alarm',
      message: `云端已创建日程：${text}`,
      alarm: { title: text, description: '由云端智能指令创建', task_type, remind_at },
    });
  }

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
