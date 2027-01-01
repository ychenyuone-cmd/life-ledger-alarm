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
  cookware: string[];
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
  missing_seasonings?: string[];
  missing_cookware?: string[];
}

export const COMMON_SEASONINGS = [
  '盐',
  '生抽',
  '蚝油',
  '料酒',
  '玉米淀粉',
  '食用油',
  '黑胡椒海盐',
  '蒸鱼豉油',
  '白胡椒粉',
  '香油',
  '蒜',
  '姜',
  '葱',
];

export const COMMON_COOKWARE = ['炒锅', '平底不粘锅', '蒸锅', '汤锅', '电饭煲'];

export const RICH_RECIPES: RichMealOption[] = [
  {
    dish_name: '番茄滑牛配西兰花杂粮饭',
    mode: 'home',
    focus: 'protein',
    difficulty: '家常快手',
    cook_minutes: 18,
    cookware: ['炒锅', '汤锅', '电饭煲'],
    reason: '高蛋白补体力，番茄维C促进铁吸收，跑单不犯困',
    tips: '牛肉逆纹理切片，加 20g 清水抓匀再锁 5g 淀粉，炒出来滑嫩不柴；番茄顶部划十字烫 30 秒轻松去皮。',
    ingredients_detail: [
      { name: '牛里脊', amount: '150g', group: '主料' },
      { name: '番茄', amount: '260g（约2个）', group: '主料' },
      { name: '鸡蛋', amount: '110g（2颗）', group: '主料' },
      { name: '西兰花', amount: '150g', group: '主料' },
      { name: '杂粮米', amount: '100g（生重）', group: '主料' },
      { name: '蒜', amount: '15g（3瓣）', group: '调料' },
      { name: '生抽', amount: '15g（约15ml）', group: '调料' },
      { name: '蚝油', amount: '15g', group: '调料' },
      { name: '玉米淀粉', amount: '5g', group: '调料' },
      { name: '食用油', amount: '10g', group: '调料' },
      { name: '盐', amount: '2g', group: '调料' },
    ],
    rich_steps: [
      {
        title: '备菜与腌肉',
        detail: '牛肉逆纹切薄片，加生抽 15g、玉米淀粉 5g 和清水 20g 抓拌上浆腌制；西兰花掰小朵，番茄去皮切块。',
        timerMinutes: 5,
      },
      {
        title: '汤锅焯水西兰花',
        detail: '汤锅烧开 600ml 水，加盐 2g 和食用油 2g，放入西兰花 150g 焯烫 1 分钟捞出控水。',
        heat: '大火',
        timerMinutes: 1,
      },
      {
        title: '滑炒牛肉与炒蛋',
        detail: '炒锅放食用油 8g 烧热，下牛肉片滑炒至 8 分熟变色盛出；再下打散蛋液 110g 炒成大块盛出。',
        heat: '中大火',
      },
      {
        title: '熬番茄汁收尾',
        detail: '余油爆香蒜末 15g，下番茄 260g 压出浓汁，加蚝油 15g 和温水 80g 煮沸，倒回牛肉和鸡蛋翻匀裹汁出锅。',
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
    cookware: ['平底不粘锅', '蒸锅'],
    reason: '免油烟好收拾，优质蛋白配足量深色绿叶菜',
    tips: '鸡腿排提前用牙签在鸡皮面扎孔，冷锅下锅皮朝下不用放油，能逼出多余鸡油来炒油麦菜。',
    ingredients_detail: [
      { name: '去骨鸡腿排', amount: '180g', group: '主料' },
      { name: '油麦菜', amount: '250g', group: '主料' },
      { name: '贝贝南瓜', amount: '150g', group: '主料' },
      { name: '黑胡椒海盐', amount: '3g', group: '调料' },
      { name: '料酒', amount: '10g', group: '调料' },
      { name: '蒜', amount: '15g（3瓣）', group: '调料' },
      { name: '盐', amount: '2g', group: '调料' },
    ],
    rich_steps: [
      {
        title: '蒸锅蒸熟南瓜',
        detail: '贝贝南瓜 150g 洗净切厚块，蒸锅水开后上锅蒸制至筷子能轻松扎透。',
        heat: '中大火',
        timerMinutes: 12,
      },
      {
        title: '冷锅香煎鸡腿排',
        detail: '鸡腿排 180g 抹匀黑胡椒海盐 3g 和料酒 10g；平底不粘锅不放油，鸡皮朝下小火慢煎出油至金黄，翻面煎熟。',
        heat: '中小火',
        timerMinutes: 6,
      },
      {
        title: '余油快炒油麦菜',
        detail: '鸡排盛出切条；用锅内逼出的鸡油爆香蒜末 15g，大火下油麦菜 250g 翻炒 40 秒断生，加盐 2g 出锅。',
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
    cookware: ['蒸锅', '汤锅', '电饭煲'],
    reason: '高蛋白极低脂肪，Omega-3 护心抗疲劳，适合晚间',
    tips: '蒸好后盘底那碗腥水一定要倒掉！然后再淋蒸鱼豉油 25g 和葱丝热油 8g，鱼肉才鲜甜不腥。',
    ingredients_detail: [
      { name: '海鲈鱼', amount: '450g（1条）', group: '主料' },
      { name: '广东菜心', amount: '220g', group: '主料' },
      { name: '紫米', amount: '90g（生重）', group: '主料' },
      { name: '姜', amount: '15g（5片）', group: '调料' },
      { name: '葱', amount: '20g（1根）', group: '调料' },
      { name: '蒸鱼豉油', amount: '25g', group: '调料' },
      { name: '料酒', amount: '15g', group: '调料' },
      { name: '食用油', amount: '8g', group: '调料' },
    ],
    rich_steps: [
      {
        title: '处理鱼身去腥',
        detail: '海鲈鱼 450g 洗净腹部黑膜，两面斜划两刀抹料酒 15g，盘底垫姜片 15g 架空鱼身。',
      },
      {
        title: '蒸锅足汽大火蒸',
        detail: '蒸锅水大开后放入鱼盘，盖严锅盖全程大火蒸 8 分钟，关火虚蒸 2 分钟。',
        heat: '大火',
        timerMinutes: 8,
      },
      {
        title: '倒腥汤浇热油',
        detail: '倒掉盘底腥水、挑走旧姜片，铺葱丝 20g，沿盘边淋蒸鱼豉油 25g，浇烧热的食用油 8g 激香。',
      },
      {
        title: '汤锅白灼菜心',
        detail: '汤锅沸水烫熟菜心 220g 约 1 分钟摆盘即可。',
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
    cookware: ['汤锅'],
    reason: '跑完晚高峰 10 分钟出锅，只洗一个汤锅，热汤暖胃不长肉',
    tips: '豆腐切块先用淡盐水泡一下不容易碎，菌菇先干炒出鲜味再加水煮，汤色奶白鲜美。',
    ingredients_detail: [
      { name: '鲜虾仁', amount: '120g', group: '主料' },
      { name: '嫩豆腐', amount: '200g', group: '主料' },
      { name: '白玉菇', amount: '150g', group: '主料' },
      { name: '小白菜', amount: '100g', group: '主料' },
      { name: '全麦馒头', amount: '80g（1个）', group: '主料' },
      { name: '食用油', amount: '5g', group: '调料' },
      { name: '盐', amount: '3g', group: '调料' },
      { name: '白胡椒粉', amount: '1g', group: '调料' },
      { name: '香油', amount: '3g', group: '调料' },
    ],
    rich_steps: [
      {
        title: '煸香菌菇煮汤底',
        detail: '汤锅放食用油 5g 下白玉菇 150g 中火翻炒 1 分钟至出水分发软，倒入开水 500g 煮出鲜汤。',
        heat: '中火',
        timerMinutes: 2,
      },
      {
        title: '煮豆腐与虾仁',
        detail: '下嫩豆腐 200g 和鲜虾仁 120g，中火煮沸 3 分钟至虾仁变红卷曲。',
        heat: '中火',
        timerMinutes: 3,
      },
      {
        title: '下青菜调味出锅',
        detail: '放入小白菜 100g 烫 30 秒，加盐 3g、白胡椒粉 1g 和香油 3g，配全麦馒头 80g 即可。',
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
    cookware: ['免开火'],
    reason: '高蛋白饱腹不犯困，跑单高峰前吃不油腻',
    tips: '点外卖时避开凯撒酱/千岛酱，优先选油醋汁 20g 或黑椒汁分装。',
    ingredients_detail: [
      { name: '主蛋白（烤鸡腿/牛排）', amount: '150g', group: '主料' },
      { name: '藜麦糙米饭', amount: '150g', group: '主料' },
      { name: '时蔬拼盘', amount: '220g', group: '主料' },
      { name: '油醋汁', amount: '20g（分装）', group: '调料' },
    ],
    rich_steps: [
      { title: '下单备注', detail: '备注：油醋汁 20g 单独分装，不要沙拉酱；主食换成藜麦/紫薯。' },
      { title: '科学进食顺序', detail: '先吃一半蔬菜 110g 垫胃，再吃肉和蛋，最后吃主食，血糖最稳不犯困。' },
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
    cookware: ['免开火'],
    reason: '热汤暖胃、出餐快，碳水蛋白一次补齐',
    tips: '牛骨清汤本身脂肪低，记得备注免炸蒜油、沙茶酱分装别全倒汤里。',
    ingredients_detail: [
      { name: '鲜牛肉片 + 牛肉丸', amount: '120g', group: '主料' },
      { name: '粿条', amount: '150g', group: '主料' },
      { name: '生菜 / 西洋菜', amount: '150g', group: '主料' },
    ],
    rich_steps: [
      { title: '下单备注', detail: '备注：不要炸蒜油、少盐、加一份青菜；沙茶酱单独装。' },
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
