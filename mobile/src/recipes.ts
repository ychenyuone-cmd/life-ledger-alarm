export interface RecipeIngredient {
  name: string;
  amount: string;
  group: '主料' | '调料';
}

export interface RecipeStep {
  title: string;
  detail: string;
  heat?: string;
  timerMinutes?: number;
}

export interface RichMealOption {
  dish_name: string;
  mode: 'home' | 'takeout';
  focus: 'protein' | 'veggies' | 'balanced';
  difficulty: string;
  cook_minutes: number;
  reason: string;
  tips: string;
  ingredients_detail: RecipeIngredient[];
  rich_steps: RecipeStep[];
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  veggies_g: number;
  est_cost: number;
  matched_pantry?: string[];
  to_buy?: string[];
}

export const RICH_RECIPES: RichMealOption[] = [
  {
    dish_name: '番茄滑牛配西兰花杂粮饭',
    mode: 'home',
    focus: 'protein',
    difficulty: '家常快手',
    cook_minutes: 18,
    reason: '高蛋白补体力，番茄维C促进铁吸收，跑单不犯困',
    tips: '牛肉逆纹理切片，加少许清水抓匀再锁淀粉，炒出来滑嫩不柴；番茄顶部划十字烫 30 秒轻松去皮。',
    ingredients_detail: [
      { name: '牛里脊', amount: '150g', group: '主料' },
      { name: '番茄', amount: '2个（约260g）', group: '主料' },
      { name: '鸡蛋', amount: '2颗', group: '主料' },
      { name: '西兰花', amount: '150g', group: '主料' },
      { name: '蒜末', amount: '3瓣', group: '调料' },
      { name: '生抽 / 蚝油', amount: '各1勺', group: '调料' },
      { name: '玉米淀粉 / 食用油', amount: '淀粉1小勺 / 油10g', group: '调料' },
    ],
    rich_steps: [
      {
        title: '备菜与腌肉',
        detail: '牛肉逆纹切薄片，加1勺生抽、1小勺淀粉和2勺清水抓拌上浆腌制；西兰花掰小朵，番茄去皮切滚刀块。',
        timerMinutes: 5,
      },
      {
        title: '焯水西兰花',
        detail: '锅中水开加几滴油和少许盐，放入西兰花焯烫 1 分钟捞出控水，保持翠绿。',
        heat: '大火',
        timerMinutes: 1,
      },
      {
        title: '滑炒牛肉与炒蛋',
        detail: '锅喷少许油烧热，下牛肉片快速滑炒至 8 分熟变色立即盛出；再下打散的蛋液炒成大块盛出。',
        heat: '中大火',
      },
      {
        title: '熬番茄汁收尾',
        detail: '余油炒香蒜末，下番茄块压出浓汁，加1勺蚝油和半碗温水煮沸，倒回牛肉和鸡蛋翻匀裹汁即可出锅。',
        heat: '中火',
        timerMinutes: 3,
      },
    ],
    calories: 620,
    protein_g: 38,
    carbs_g: 62,
    fat_g: 18,
    veggies_g: 220,
    est_cost: 22,
  },
  {
    dish_name: '黑椒香煎鸡腿排 + 蒜蓉油麦菜 + 蒸南瓜',
    mode: 'home',
    focus: 'veggies',
    difficulty: '零失败',
    cook_minutes: 15,
    reason: '免油烟好收拾，优质蛋白配足量深色绿叶菜',
    tips: '鸡腿排提前用牙签在鸡皮面扎几个小孔，冷锅下锅皮朝下不用放油，能逼出多余鸡油更香脆。',
    ingredients_detail: [
      { name: '去骨鸡腿排', amount: '1块（约180g）', group: '主料' },
      { name: '油麦菜', amount: '250g', group: '主料' },
      { name: '贝贝南瓜', amount: '150g', group: '主料' },
      { name: '黑胡椒海盐', amount: '适量', group: '调料' },
      { name: '蒜蓉 / 料酒', amount: '蒜3瓣 / 料酒1勺', group: '调料' },
    ],
    rich_steps: [
      {
        title: '南瓜上锅蒸熟',
        detail: '贝贝南瓜洗净去籽切厚块，冷水或热水上锅蒸制至筷子能轻松扎透。',
        heat: '中大火',
        timerMinutes: 12,
      },
      {
        title: '鸡排腌制与冷锅煎制',
        detail: '鸡腿肉划两刀抹匀黑胡椒海盐和1勺料酒；不粘锅不放油，鸡皮朝下小火慢煎出油至金黄，翻面煎熟。',
        heat: '中小火',
        timerMinutes: 6,
      },
      {
        title: '余油快炒油麦菜',
        detail: '鸡排盛出切条；用锅里煎出的鸡油爆香蒜末，大火下油麦菜翻炒 40 秒断生，加少许盐立即出锅。',
        heat: '大火',
        timerMinutes: 1,
      },
    ],
    calories: 540,
    protein_g: 36,
    carbs_g: 52,
    fat_g: 15,
    veggies_g: 250,
    est_cost: 18,
  },
  {
    dish_name: '清蒸鲈鱼 + 白灼菜心 + 紫米饭',
    mode: 'home',
    focus: 'balanced',
    difficulty: '清爽低脂',
    cook_minutes: 16,
    reason: '高蛋白极低脂肪，Omega-3 护心抗疲劳，适合晚间',
    tips: '蒸好后盘底那碗腥水一定要倒掉！然后再淋蒸鱼豉油和葱丝热油，鱼肉才鲜甜不腥。',
    ingredients_detail: [
      { name: '海鲈鱼', amount: '1条（约450g）', group: '主料' },
      { name: '广东菜心', amount: '220g', group: '主料' },
      { name: '姜片 / 大葱丝', amount: '姜5片 / 葱1根', group: '调料' },
      { name: '蒸鱼豉油 / 料酒', amount: '豉油2勺 / 料酒1勺', group: '调料' },
    ],
    rich_steps: [
      {
        title: '处理鱼身去腥',
        detail: '鲈鱼洗净腹部黑膜，两面斜划两刀，鱼身抹少许料酒，盘底垫筷子或姜片架空鱼身，放上姜丝。',
      },
      {
        title: '水开大火足汽蒸',
        detail: '蒸锅水必须大开后再放鱼，盖严锅盖全程大火蒸 8 分钟，关火焖 2 分钟。',
        heat: '大火',
        timerMinutes: 8,
      },
      {
        title: '倒腥汤浇热油',
        detail: '端出倒掉盘底腥水、挑走旧姜葱，铺上新鲜葱丝，沿盘边淋 2 勺蒸鱼豉油，浇 1 小勺热油激香。',
      },
      {
        title: '白灼菜心',
        detail: '沸水烫熟菜心 1 分钟摆盘，淋少许豉油即可。',
        heat: '大火',
        timerMinutes: 1,
      },
    ],
    calories: 560,
    protein_g: 34,
    carbs_g: 58,
    fat_g: 16,
    veggies_g: 200,
    est_cost: 28,
  },
  {
    dish_name: '虾仁豆腐菌菇汤 + 全麦馒头（10分钟晚归餐）',
    mode: 'home',
    focus: 'protein',
    difficulty: '极简省事',
    cook_minutes: 10,
    reason: '跑完晚高峰 10 分钟出锅，热汤暖胃好消化不长肉',
    tips: '豆腐切块先用淡盐水泡一下不容易碎，菌菇先干炒出鲜味再加水煮，汤色奶白鲜美。',
    ingredients_detail: [
      { name: '鲜虾仁', amount: '120g', group: '主料' },
      { name: '嫩豆腐', amount: '1盒（200g）', group: '主料' },
      { name: '白玉菇 / 口蘑', amount: '150g', group: '主料' },
      { name: '小白菜', amount: '100g', group: '主料' },
      { name: '白胡椒粉 / 盐 / 香油', amount: '各少许', group: '调料' },
    ],
    rich_steps: [
      {
        title: '煸香菌菇',
        detail: '锅内少许油下菌菇片中火翻炒 1 分钟至出水分发软，倒入 500ml 开水煮出鲜汤。',
        heat: '中火',
        timerMinutes: 2,
      },
      {
        title: '煮豆腐与虾仁',
        detail: '下嫩豆腐块和腌好的虾仁，中火煮沸 3 分钟至虾仁变红卷曲。',
        heat: '中火',
        timerMinutes: 3,
      },
      {
        title: '下青菜调味',
        detail: '放入小白菜烫 30 秒，加盐、白胡椒粉和几滴香油，配1个全麦馒头即可。',
      },
    ],
    calories: 470,
    protein_g: 34,
    carbs_g: 48,
    fat_g: 12,
    veggies_g: 250,
    est_cost: 19,
  },
  {
    dish_name: '轻食能量碗（烤鸡腿/牛排 + 双份时蔬 + 藜麦）',
    mode: 'takeout',
    focus: 'protein',
    difficulty: '外卖优选',
    cook_minutes: 0,
    reason: '高蛋白饱腹不犯困，跑单高峰前吃不油腻',
    tips: '点外卖时避开凯撒酱/千岛酱（热量炸弹），优先选油醋汁、黑椒汁或焙煎芝麻酱分装。',
    ingredients_detail: [
      { name: '主蛋白', amount: '烤鸡腿排或煎牛排 150g', group: '主料' },
      { name: '复合碳水', amount: '藜麦糙米饭 / 红薯 150g', group: '主料' },
      { name: '膳食蔬菜', amount: '西兰花/生菜/圣女果 220g', group: '主料' },
    ],
    rich_steps: [
      { title: '下单备注', detail: '备注：酱汁请单独分装，不要沙拉酱；主食换成藜麦/紫薯。' },
      { title: '科学进食顺序', detail: '先吃一半蔬菜垫胃，再吃肉和蛋，最后吃主食，血糖最稳不犯困。' },
    ],
    calories: 580,
    protein_g: 35,
    carbs_g: 55,
    fat_g: 17,
    veggies_g: 220,
    est_cost: 32,
  },
  {
    dish_name: '潮汕鲜牛肉粿条汤（少油多青菜加牛肉丸）',
    mode: 'takeout',
    focus: 'balanced',
    difficulty: '外卖优选',
    cook_minutes: 0,
    reason: '热汤暖胃、出餐快，碳水蛋白一次补齐',
    tips: '牛骨清汤本身脂肪低，记得备注免炸蒜油、多放一份生菜或西洋菜。',
    ingredients_detail: [
      { name: '鲜牛肉片 + 牛肉丸', amount: '约120g', group: '主料' },
      { name: '粿条', amount: '150g', group: '主料' },
      { name: '生菜 / 西洋菜', amount: '150g', group: '主料' },
    ],
    rich_steps: [
      { title: '下单备注', detail: '备注：不要炸蒜油、少盐、加一份青菜；沙茶酱蘸着吃别全倒汤里。' },
      { title: '进食建议', detail: '先喝两口清汤吃肉和青菜，再吃粿条，暖胃又顶饿。' },
    ],
    calories: 550,
    protein_g: 28,
    carbs_g: 68,
    fat_g: 14,
    veggies_g: 150,
    est_cost: 26,
  },
];
